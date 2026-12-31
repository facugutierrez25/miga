import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import OnboardingPage from './OnboardingPage'
import { updateMe, type UserProfile } from '../api/users'

vi.mock('../api/users')

const profile = vi.hoisted(() => ({ firstName: 'Ana' as string | null, setFirstName: vi.fn() }))
vi.mock('../auth/authTypes', () => ({ useAuth: () => ({ firstName: profile.firstName, token: 'token', setFirstName: profile.setFirstName }) }))
afterEach(() => { profile.firstName = 'Ana'; vi.clearAllMocks() })

test('explica el uso del nombre sin prometer que nunca se comparte', () => {
  profile.firstName = null
  render(<MemoryRouter><OnboardingPage /></MemoryRouter>)
  expect(screen.getByText('Usamos tu nombre para personalizar la app.')).toBeVisible()
  expect(screen.queryByText(/No lo compartimos con nadie/)).not.toBeInTheDocument()
})

test('lleva el foco al título al avanzar y volver entre pasos', () => {
  render(<MemoryRouter><OnboardingPage /></MemoryRouter>)
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  expect(screen.getByText(/Si tenés un plan, tenelo a mano/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
  expect(screen.getByRole('heading', { name: '¿Cuántas comidas tiene tu plan?' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByRole('heading', { name: '¿Cómo se llaman tus comidas?' })).toHaveFocus()
  expect(screen.getByText(/Poneles nombres que reconozcas/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  expect(screen.getByRole('heading', { name: '¿Cuántas comidas tiene tu plan?' })).toHaveFocus()
})

function PlanPreview() {
  const { state } = useLocation()
  return <pre data-testid="plan-draft">{JSON.stringify(state.meals)}</pre>
}

function renderWizard() {
  render(<MemoryRouter initialEntries={['/onboarding']}><Routes>
    <Route path="/onboarding" element={<OnboardingPage />} />
    <Route path="/mi-plan" element={<PlanPreview />} />
  </Routes></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
}

test('recupera nombres y horarios al reducir y volver a aumentar la cantidad', () => {
  renderWizard()
  expect(screen.getByText('1 de 3')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByText('2 de 3')).toBeVisible()
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre de la comida 4' }), { target: { value: 'Cena especial' } })
  fireEvent.change(screen.getByLabelText('Hora de la comida 4'), { target: { value: '21:15' } })
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
  fireEvent.click(screen.getByRole('button', { name: 'Menos comidas' }))
  fireEvent.click(screen.getByRole('button', { name: 'Más comidas' }))
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByLabelText('Nombre de la comida 4')).toHaveValue('Cena especial')
  expect(screen.getByLabelText('Hora de la comida 4')).toHaveValue('21:15')
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getByText('3 de 3')).toBeVisible()
  expect(screen.getByText(/Si tenés equivalencias de tu nutricionista, usalas/)).toBeVisible()
  expect(screen.queryByText(/100.*g de pollo/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cargar porciones' }))
  expect(JSON.parse(screen.getByTestId('plan-draft').textContent!)).toHaveLength(4)
  expect(JSON.parse(screen.getByTestId('plan-draft').textContent!)[3]).toEqual({ name: 'Cena especial', suggestedTime: '21:15' })
})

test('permite cargar una sola comida y no envía las comidas ocultas', () => {
  renderWizard()
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Menos comidas' }))
  expect(screen.getByLabelText('Cantidad de comidas')).toHaveTextContent('1')
  expect(screen.getByRole('button', { name: 'Menos comidas' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(screen.getAllByRole('textbox')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cargar porciones' }))
  expect(JSON.parse(screen.getByTestId('plan-draft').textContent!)).toEqual([{ name: 'Desayuno', suggestedTime: null }])
})

test('permite abrir el importador sin transportar contenido en el historial', () => {
  function ImportTarget() {
    const { state } = useLocation()
    return <pre>{JSON.stringify(state)}</pre>
  }
  render(<MemoryRouter initialEntries={['/onboarding']}><Routes>
    <Route path="/onboarding" element={<OnboardingPage />} />
    <Route path="/mi-plan" element={<ImportTarget />} />
  </Routes></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Importar plan desde PDF o texto' }))
  expect(screen.getByText('{"importPlan":true}')).toBeVisible()
})

const savedProfile: UserProfile = { email: 'ana@example.test', firstName: 'Ana', lastName: 'Ejemplo', birthDate: null }

test('bloquea edición y envíos repetidos mientras guarda el perfil', async () => {
  profile.firstName = null
  let finish!: () => void
  vi.mocked(updateMe).mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve(savedProfile)
  }))
  render(<MemoryRouter><OnboardingPage /></MemoryRouter>)
  const name = screen.getByLabelText(/Nombre/)
  const surname = screen.getByLabelText('Apellido')
  const birth = screen.getByLabelText('Fecha de nacimiento')
  fireEvent.change(name, { target: { value: 'Ana' } })
  fireEvent.change(surname, { target: { value: 'Ejemplo' } })
  const form = name.closest('form')!
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect(updateMe).toHaveBeenCalledTimes(1)
  expect(updateMe).toHaveBeenCalledWith('token', { firstName: 'Ana', lastName: 'Ejemplo', birthDate: undefined })
  expect(name).toBeDisabled()
  expect(surname).toBeDisabled()
  expect(birth).toBeDisabled()
  expect(form).toHaveAttribute('aria-busy', 'true')
  finish()
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Vamos a cargar tu plan juntos' })).toHaveFocus())
  expect(profile.setFirstName).toHaveBeenCalledWith('Ana')
})

test('conserva los campos y habilita reintentar si no pudo guardar el perfil', async () => {
  profile.firstName = null
  vi.mocked(updateMe).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(savedProfile)
  render(<MemoryRouter><OnboardingPage /></MemoryRouter>)
  const name = screen.getByLabelText(/Nombre/)
  const surname = screen.getByLabelText('Apellido')
  fireEvent.change(name, { target: { value: 'Ana' } })
  fireEvent.change(surname, { target: { value: 'Ejemplo' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
  expect(name).toHaveValue('Ana')
  expect(surname).toHaveValue('Ejemplo')
  expect(name).not.toBeDisabled()
  expect(surname).not.toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Vamos a cargar tu plan juntos' })).toBeVisible())
  expect(updateMe).toHaveBeenCalledTimes(2)
})
