import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ProfessionalPage, { ProfessionalDashboard, MealRecordsView, PlanView, SummaryView } from './ProfessionalPage'
import type { PatientLink } from '../api/professionals'
import { useAuth } from '../auth/authTypes'

vi.mock('../auth/authTypes')

const A: PatientLink = {
  consentId: 1, patientId: 11, firstName: 'Sofía', recordsFrom: '2026-12-26',
  choices: { proposePlan: false, weekSummary: false, currentPlan: false, mealRecords: true },
}
const B: PatientLink = {
  consentId: 2, patientId: 12, firstName: 'Martín', recordsFrom: '2026-12-26',
  choices: { proposePlan: true, weekSummary: true, currentPlan: true, mealRecords: false },
}
const record = {
  date: '2026-12-27', meal: 'Desayuno', noteText: 'Anotación de prueba: dos manzanas',
  items: [{ food: 'Manzana corregida', quantity: 2, unit: 'u', group: 'Frutas', portions: 2, origin: 'USUARIO', ruleType: 'NORMAL', userDefined: true }],
}
const plan = { plan: { createdAt: '2026-12-01', mode: 'PORCIONES', meals: [{name: 'Merienda', suggestedTime: '17:00:00', weekdays: null, portions: [{group: 'Frutas', portions: 1}]}] } }
const summary = [{ date: '2026-12-27', hasData: false, hasPlan: true, totalRecorded: 0, totalGoal: 3 }]
const path = '/api/v1/professional/patients'
const aPath = path + '/11/consents/1'
const bPath = path + '/12/consents/2'

function reply(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), {status, headers: {'Content-Type':'application/json'}}))
}

let revoked: boolean
let fetchMock: Mock<(input: unknown, init?: RequestInit) => Promise<Response>>
function urlOf(input: unknown) { return new URL(String(input), 'http://miga.test') }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-12-27T15:00:00Z'))
  revoked = false
  fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
    expect(init?.cache).toBe('no-store')
    expect(init?.credentials).toBe('omit')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer synthetic-token' })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    const url = urlOf(input)
    if (url.pathname === '/api/v1/professional/trial') return reply({state: 'BETA_INDEFINITE', startedAt: '2026-12-01T00:00:00Z', endsAt: null})
    if (url.pathname === path) return reply({patients: revoked ? [B] : [A, B], nextCursor: null})
    if (url.pathname === aPath) return revoked ? reply({error: 'private'}, 404) : reply(A)
    if (url.pathname === bPath) return reply(B)
    if (url.pathname === aPath + '/meal-records') return reply([record])
    if (url.pathname === bPath + '/plan') return reply(plan)
    if (url.pathname === bPath + '/summary') return reply(summary)
    throw new Error('Unexpected request ' + url.pathname)
  })
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(useAuth).mockReturnValue({
    token: 'synthetic-token', email: 'synthetic@example.test', firstName: null,
    restoring: false, sessionExpired: false, logout: vi.fn(), login: vi.fn(), setFirstName: vi.fn(),
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function paths() {
  return fetchMock.mock.calls.map(call => urlOf(call[0]).pathname)
}

test('feature off does not mount or request professional data', async () => {
  vi.stubEnv('VITE_PROFESSIONALS_ENABLED', 'false')
  render(<MemoryRouter initialEntries={['/profesional']}><Routes>
    <Route path="/profesional" element={<ProfessionalPage />} />
    <Route path="/" element={<p>Inicio</p>} />
  </Routes></MemoryRouter>)
  expect(await screen.findByText('Inicio')).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('only fetches a permitted tab and displays original notes, then changes patient without stale notes', async () => {
  render(<ProfessionalDashboard token="synthetic-token" />)
  fireEvent.click(await screen.findByRole('button', {name:'Sofía'}))
  expect(await screen.findByText(record.noteText)).toBeInTheDocument()
  expect(screen.getByText('Manzana corregida')).toBeInTheDocument()
  expect(screen.getByText(/2 porciones/)).toBeInTheDocument()
  expect(screen.queryByText(/porciónes/)).not.toBeInTheDocument()
  expect(screen.getByText('Definido por el paciente')).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Resumen'})).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Plan vigente'})).not.toBeInTheDocument()
  expect(paths()).not.toContain(aPath + '/summary')
  expect(paths()).not.toContain(aPath + '/plan')

  fireEvent.click(screen.getByRole('button', {name:'Martín'}))
  expect(screen.queryByText(record.noteText)).not.toBeInTheDocument()
  expect(await screen.findByText('Merienda')).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Anotaciones'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name:'Resumen'}))
  expect(await screen.findByText('Sin registro')).toBeInTheDocument()
  expect(paths()).not.toContain(bPath + '/meal-records')
  expect(screen.queryByText(record.noteText)).not.toBeInTheDocument()
})

test('abort and ignore a previous patient response arriving after replacement', async () => {
  let complete: ((value: Response) => void) | undefined
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation((input: unknown, init?: RequestInit) => {
    if (urlOf(input).pathname === aPath + '/meal-records') return new Promise<Response>(resolve => { complete = resolve })
    return original(input, init)
  })
  render(<ProfessionalDashboard token="synthetic-token" />)
  fireEvent.click(await screen.findByRole('button', {name:'Sofía'}))
  await screen.findByText("Cargando información…")
  await act(async () => { await Promise.resolve() })
  expect(paths()).toContain(aPath + "/meal-records")
  expect(complete).toBeDefined()
  fireEvent.click(screen.getByRole('button', {name:'Martín'}))
  expect(await screen.findByText('Merienda')).toBeInTheDocument()
  await act(async () => { complete!(new Response(JSON.stringify([record]), {status:200})) })
  expect(screen.queryByText(record.noteText)).not.toBeInTheDocument()
  const pending = fetchMock.mock.calls.find(call => urlOf(call[0]).pathname === aPath + '/meal-records')
  expect(pending?.[1]?.signal?.aborted).toBe(true)
})

test('periodic permission check clears revoked data and list even in an open tab', async () => {
  render(<ProfessionalDashboard token="synthetic-token" />)
  fireEvent.click(await screen.findByRole('button', {name:'Sofía'}))
  expect(await screen.findByText(record.noteText)).toBeInTheDocument()
  revoked = true
  await act(async () => { vi.advanceTimersByTime(15_000) })
  await waitFor(() => expect(screen.queryByText(record.noteText)).not.toBeInTheDocument())
  expect(screen.queryByRole('button', { name:'Sofía' })).not.toBeInTheDocument()
  expect(paths().filter(p => p === aPath).length).toBeGreaterThanOrEqual(2)
})

test('blur purges all patient content and focus rechecks backend rather than using previous data', async () => {
  render(<ProfessionalDashboard token="synthetic-token" />)
  fireEvent.click(await screen.findByRole('button', {name:'Sofía'}))
  expect(await screen.findByText(record.noteText)).toBeInTheDocument()
  fireEvent(window, new Event('blur'))
  expect(screen.queryByText(record.noteText)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Sofía'})).not.toBeInTheDocument()
  revoked = true
  fireEvent(window, new Event('focus'))
  expect(await screen.findByRole('button', {name:'Martín'})).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Sofía'})).not.toBeInTheDocument()
  expect(paths().filter(p => p === path).length).toBeGreaterThanOrEqual(2)
})

test('denied detail response removes patient info and never fetches other sections', async () => {
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation((input: unknown, init?: RequestInit) => {
    if (urlOf(input).pathname === aPath + '/meal-records') return reply({error: 'Detalle interno'}, 404)
    return original(input, init)
  })
  render(<ProfessionalDashboard token="synthetic-token" />)
  fireEvent.click(await screen.findByRole('button', {name:'Sofía'}))
  expect(await screen.findByText('Información no disponible')).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Sofía'})).not.toBeInTheDocument()
  expect(screen.queryByText('Detalle interno')).not.toBeInTheDocument()
  expect(paths()).not.toContain(aPath + '/plan')
  expect(paths()).not.toContain(aPath + '/summary')
})

test('pagehide purges cached DOM before history restore and pageshow revalidates', async () => {
  render(<ProfessionalDashboard token="synthetic-token" />)
  fireEvent.click(await screen.findByRole('button', {name:'Sofía'}))
  expect(await screen.findByText(record.noteText)).toBeInTheDocument()
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText(record.noteText)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Sofía'})).not.toBeInTheDocument()
  revoked = true
  fireEvent(window, new Event('pageshow'))
  expect(await screen.findByRole('button', {name:'Martín'})).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Sofía'})).not.toBeInTheDocument()
})

test('enabled route still requires a session and clears patient state on logout', async () => {
  vi.stubEnv('VITE_PROFESSIONALS_ENABLED', 'true')
  const logout = vi.fn()
  const auth = {
    token: 'synthetic-token', email: 'synthetic@example.test', firstName: null,
    restoring: false, sessionExpired: false, logout, login: vi.fn(), setFirstName: vi.fn(),
  }
  vi.mocked(useAuth).mockReturnValue(auth)
  function route() {
    return <MemoryRouter initialEntries={['/profesional']}><Routes>
      <Route path="/profesional" element={<ProfessionalPage />} />
      <Route path="/" element={<p>Inicio</p>} />
    </Routes></MemoryRouter>
  }
  const { rerender } = render(route())
  fireEvent.click(await screen.findByRole('button', {name:'Sofía'}))
  expect(await screen.findByText(record.noteText)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name:'Cerrar sesión'}))
  expect(logout).toHaveBeenCalled()
  vi.mocked(useAuth).mockReturnValue({...auth, token:null, email:null})
  rerender(route())
  expect(await screen.findByText('Inicio')).toBeInTheDocument()
  expect(screen.queryByText(record.noteText)).not.toBeInTheDocument()
})

test('compact patient list exposes granted sections and secondary invitation without requesting other data', async () => {
  const { container } = render(<ProfessionalDashboard token="synthetic-token" />)
  const sofia = await screen.findByRole('button', { name: 'Sofía' })
  expect(sofia).toHaveTextContent('Anotaciones')
  expect(screen.getByRole('button', { name: 'Martín' })).toHaveTextContent('2 secciones')
  const invite = container.querySelector<HTMLDetailsElement>('.pro-invite-disclosure')!
  expect(invite.open).toBe(false)
  expect(paths()).not.toContain('/api/v1/professional/invitations')
  fireEvent.click(invite.querySelector('summary')!)
  // Native disclosure mounts the existing form; no invitation is sent by opening.
  expect(screen.getByLabelText('Email del paciente')).toBeInTheDocument()
  expect(paths()).not.toContain('/api/v1/professional/invitations')
  fireEvent.click(sofia)
  expect(sofia).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findByText(record.noteText)).toBeInTheDocument()
  expect(paths()).not.toContain(aPath + '/summary')
})

test('weekly summary uses one scale, distinguishes missing from zero and does not infer compliance', async () => {
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation((input, init) => {
    if (urlOf(input).pathname === bPath + '/summary') return reply([
      { date: '2026-12-23', hasData: false, hasPlan: true, totalRecorded: 0, totalGoal: 0 },
      { date: '2026-12-24', hasData: true, hasPlan: true, totalRecorded: 1, totalGoal: 3 },
      { date: '2026-12-25', hasData: true, hasPlan: true, totalRecorded: 0, totalGoal: 3 },
      { date: '2026-12-26', hasData: false, hasPlan: true, totalRecorded: 0, totalGoal: 3 },
      { date: '2026-12-27', hasData: true, hasPlan: false, totalRecorded: 5, totalGoal: null },
    ])
    return original(input, init)
  })
  const { container } = render(<ProfessionalDashboard token="synthetic-token" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Martín' }))
  expect(await screen.findByText('Merienda')).toBeInTheDocument()
  expect(screen.getByText('1 porción')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Resumen' }))
  expect(await screen.findByText('Días con registro')).toBeInTheDocument()
  expect(screen.getByText('1 registrada')).toBeInTheDocument()
  expect(screen.getByText('0 registradas')).toBeInTheDocument()
  expect(screen.getAllByText('Sin registro')).toHaveLength(2)
  expect(screen.getByText('Meta 0')).toBeInTheDocument()
  expect(screen.getByText('Sin plan ese día')).toBeInTheDocument()
  expect(screen.getByText(/Sin registro no significa cero/)).toBeInTheDocument()
  expect(container.querySelectorAll('.pro-bar-recorded')).toHaveLength(2)
  expect(container.querySelectorAll('.pro-summary-missing')).toHaveLength(2)
  expect(container.querySelectorAll('.pro-bar-target')).toHaveLength(3)
  expect(container.querySelector('.pro-summary-section')).not.toHaveTextContent('%')
  expect(paths()).not.toContain(bPath + '/meal-records')
})

test('al elegir una persona enfoca su ficha y volver restaura el foco sin ampliar permisos', async () => {
  render(<ProfessionalDashboard token="synthetic-token" />)
  const trigger = await screen.findByRole('button', { name: 'Sofía' })
  fireEvent.click(trigger)
  expect(await screen.findByRole('heading', { name: 'Sofía' })).toHaveFocus()
  await screen.findByText(record.noteText)
  const back = screen.getByRole('button', { name: 'Volver a pacientes' })
  back.focus()
  await act(async () => { vi.advanceTimersByTime(15_000) })
  expect(back).toHaveFocus()
  fireEvent.click(back)
  expect(trigger).toHaveFocus()
  expect(trigger).toHaveAttribute('aria-pressed', 'false')
  expect(screen.queryByText(record.noteText)).not.toBeInTheDocument()
  expect(paths()).not.toContain(aPath + '/plan')
  expect(paths()).not.toContain(aPath + '/summary')
  fireEvent.click(trigger)
  expect(await screen.findByRole('heading', { name: 'Sofía' })).toHaveFocus()
})

test('agrupa las anotaciones por fecha con año histórico y conserva cada comida', () => {
  vi.setSystemTime(new Date('2027-01-02T12:00:00Z'))
  render(<MealRecordsView data={[
    record, { ...record, meal: 'Cena', noteText: 'Cena sintética' },
    { ...record, date: '2027-01-01', meal: 'Merienda', noteText: 'Merienda sintética' },
  ]} />)
  const past = screen.getByRole('region', { name: '27 de diciembre de 2026' })
  expect(within(past).getByRole('heading', { name: 'Desayuno' })).toBeInTheDocument()
  expect(within(past).getByRole('heading', { name: 'Cena' })).toBeInTheDocument()
  expect(within(past).getAllByText('27 de diciembre de 2026')).toHaveLength(1)
  const current = screen.getByRole('region', { name: '1 de enero' })
  expect(within(current).getByText('Merienda sintética')).toBeInTheDocument()
  expect(within(current).queryByText('Cena sintética')).not.toBeInTheDocument()
})

test('el plan vigente muestra el año si corresponde y no separadores sin horario', () => {
  vi.setSystemTime(new Date('2027-01-02T12:00:00Z'))
  render(<PlanView data={{ plan: { ...plan.plan, meals: [
    { ...plan.plan.meals[0], suggestedTime: null, weekdays: [1,3] },
    { ...plan.plan.meals[0], name: 'Cena', suggestedTime: null, weekdays: null },
  ] } }} />)
  expect(screen.getByText('Vigente desde el 1 de diciembre de 2026')).toBeInTheDocument()
  expect(screen.getByText('Lun, Mié', { exact: true })).toBeInTheDocument()
  expect(screen.getByRole('heading', {name:'Cena'}).parentElement?.querySelector('p')).toBeNull()
})

test('el resumen muestra las fechas reales del período, incluido el cruce de año', () => {
  vi.setSystemTime(new Date('2027-01-02T12:00:00Z'))
  render(<SummaryView data={[
    { ...summary[0], date: '2026-12-31' },
    { ...summary[0], date: '2027-01-01' },
  ]} />)
  expect(screen.getByText('31 de diciembre de 2026 al 1 de enero de 2027')).toBeInTheDocument()
  expect(screen.getByTitle('31 de diciembre de 2026')).toBeInTheDocument()
})
