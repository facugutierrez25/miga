import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import ProfessionalProposalComposer from './ProfessionalProposalComposer'
import PatientProposals from '../plan/PatientProposals'
import type { ProposalDetail } from '../../api/proposals'

const fixture: ProposalDetail = {
  id: 42, professionalName: 'Nutricionista sintético', createdAt: '2026-12-27T12:00:00Z',
  expiresAt: '2027-01-03T12:00:00Z', canAccept: true, blockedReason: null,
  plan: { meals: [{ name: 'Desayuno propuesto', suggestedTime: '08:00:00', weekdays: [1,3,5],
    portions: [{ standardKey: 'frutas', portions: 1.5 }] }] },
}
let detail: ProposalDetail
let pending: boolean
let deny: boolean
let acceptance: ((init: RequestInit | undefined) => Promise<Response>) | null
const fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
  const url = String(input)
  if (url.endsWith('/patients/9/consents/7/proposals')) return Promise.resolve(new Response(null,{status:202}))
  if (url.endsWith('/proposals/42/accept') || url.endsWith('/proposals/42/reject')) {
    if (url.endsWith('/accept') && acceptance) return acceptance(init)
    pending = false
    return Promise.resolve(new Response(null,{status:204}))
  }
  if (url.endsWith('/proposals/42')) return Promise.resolve(new Response(
    JSON.stringify(detail),{status:deny?404:200}))
  if (url.includes('/proposals?')) return Promise.resolve(new Response(JSON.stringify({
    proposals: pending ? [{ id: detail.id, professionalName: detail.professionalName,
      createdAt: detail.createdAt, expiresAt: detail.expiresAt }] : [],
    nextCursor: null,
  }),{status:200}))
  return Promise.reject(new Error(url + ' ' + String(init?.method)))
})

beforeEach(() => {
  detail = fixture; pending = true; deny = false; acceptance = null
  fetchMock.mockClear()
  vi.stubGlobal('fetch',fetchMock)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

test('professional sends only structured standard groups after an explicit action', async () => {
  render(<ProfessionalProposalComposer token="synthetic" patientId={9} consentId={7}/>)
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Crear propuesta'}))
  expect(screen.getByRole('button',{name:'Enviar propuesta'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Nombre de la comida 1'),{target:{value:'Desayuno'}})
  fireEvent.change(screen.getByLabelText('Horario de la comida 1'),{target:{value:'08:00'}})
  fireEvent.click(screen.getByLabelText('Lun'))
  fireEvent.change(screen.getByLabelText('Frutas de la comida 1'),{target:{value:'1.5'}})
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Enviar propuesta'}))
  expect(await screen.findByText(/Propuesta enviada para revisión/)).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][0]).toContain('/patients/9/consents/7/proposals')
  expect(fetchMock.mock.calls[0][1]).toMatchObject({method:'POST',cache:'no-store',credentials:'omit',
    headers:{Authorization:'Bearer synthetic'}})
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ meals:[
    {name:'Desayuno',suggestedTime:'08:00:00',weekdays:[1],portions:[{standardKey:'frutas',portions:1.5}]}
  ]})
})

test('invalid portions and hiding the form do not send or retain a draft', () => {
  render(<ProfessionalProposalComposer token="synthetic" patientId={9} consentId={7}/>)
  fireEvent.click(screen.getByRole('button',{name:'Crear propuesta'}))
  fireEvent.change(screen.getByLabelText('Nombre de la comida 1'),{target:{value:'Comida privada sintética'}})
  fireEvent.change(screen.getByLabelText('Frutas de la comida 1'),{target:{value:'1.2'}})
  expect(screen.getByRole('button',{name:'Enviar propuesta'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Proteínas de la comida 1'),{target:{value:'10'}})
  fireEvent.change(screen.getByLabelText('Frutas de la comida 1'),{target:{value:'3'}})
  expect(screen.getByRole('button',{name:'Enviar propuesta'})).toBeDisabled()
  fireEvent(window,new Event('pagehide'))
  fireEvent.click(screen.getByRole('button',{name:'Crear propuesta'}))
  expect(screen.getByLabelText('Nombre de la comida 1')).toHaveValue('')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('patient previews and confirms explicitly before applying the plan', async () => {
  const accepted = vi.fn(), busy = vi.fn()
  render(<PatientProposals token="synthetic" onAccepted={accepted} onBusyChange={busy} onRecheck={vi.fn()}/>)
  fireEvent.click(await screen.findByRole('button',{name:/Nutricionista sintético/}))
  expect(await screen.findByText('Desayuno propuesto')).toBeInTheDocument()
  expect(screen.getByText('1,5 porciones')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Aceptar propuesta'})).toBeDisabled()
  expect(fetchMock.mock.calls.filter(c=>String(c[0]).endsWith('/accept'))).toHaveLength(0)
  fireEvent.click(screen.getByLabelText(/Revisé la propuesta/))
  fireEvent.click(screen.getByRole('button',{name:'Aceptar propuesta'}))
  expect(await screen.findByText('Plan aceptado.')).toBeInTheDocument()
  expect(accepted).toHaveBeenCalledTimes(1)
  const request = fetchMock.mock.calls.find(c=>String(c[0]).endsWith('/accept'))
  expect(request?.[1]).toMatchObject({method:'POST',cache:'no-store',credentials:'omit',body:'{"confirmed":true}'})
})

test('blocked today may still reject without changing plan', async () => {
  detail={...fixture,canAccept:false,blockedReason:'RECORDED_TODAY'}
  const accepted=vi.fn()
  render(<PatientProposals token="synthetic" onAccepted={accepted} onBusyChange={vi.fn()} onRecheck={vi.fn()}/>)
  fireEvent.click(await screen.findByRole('button',{name:/Nutricionista sintético/}))
  expect(await screen.findByText(/Ya registraste comidas hoy/)).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Aceptar propuesta'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Rechazar propuesta'}))
  expect(await screen.findByText(/Tu plan no cambió/)).toBeInTheDocument()
  expect(accepted).not.toHaveBeenCalled()
  expect(fetchMock.mock.calls.some(c=>String(c[0]).endsWith('/accept'))).toBe(false)
})

test('revalidation and page hide clear proposals and their confirmation', async () => {
  const busy=vi.fn()
  render(<PatientProposals token="synthetic" onAccepted={vi.fn()} onBusyChange={busy} onRecheck={vi.fn()}/>)
  fireEvent.click(await screen.findByRole('button',{name:/Nutricionista sintético/}))
  expect(await screen.findByText('Desayuno propuesto')).toBeInTheDocument()
  fireEvent.click(screen.getByLabelText(/Revisé la propuesta/))
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText('Desayuno propuesto')).not.toBeInTheDocument()
  deny=true
  fireEvent(window,new Event('pageshow'))
  fireEvent.click(await screen.findByRole('button',{name:/Nutricionista sintético/}))
  await waitFor(()=>expect(screen.queryByText('Desayuno propuesto')).not.toBeInTheDocument())
  expect(screen.queryByRole('button',{name:'Aceptar propuesta'})).not.toBeInTheDocument()
})

test('an interrupted acceptance reloads the actual plan on return without reporting success or resending', async () => {
  const accepted=vi.fn(), recheck=vi.fn(), busy=vi.fn()
  let fail: ((error: Error) => void) | null = null
  acceptance = () => new Promise<Response>((_resolve,reject) => { fail=reject })
  render(<PatientProposals token="synthetic" onAccepted={accepted} onBusyChange={busy} onRecheck={recheck}/>)
  fireEvent.click(await screen.findByRole('button',{name:/Nutricionista sintético/}))
  expect(await screen.findByText('Desayuno propuesto')).toBeInTheDocument()
  fireEvent.click(screen.getByLabelText(/Revisé la propuesta/))
  fireEvent.click(screen.getByRole('button',{name:'Aceptar propuesta'}))
  expect(busy).toHaveBeenLastCalledWith(true)
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText('Desayuno propuesto')).not.toBeInTheDocument()
  expect(busy).toHaveBeenLastCalledWith(true)
  await act(async () => { fail!(new Error('request aborted')) })
  expect(recheck).not.toHaveBeenCalled()
  fireEvent(window,new Event('pageshow'))
  expect(recheck).toHaveBeenCalledTimes(1)
  expect(busy).toHaveBeenLastCalledWith(false)
  expect(accepted).not.toHaveBeenCalled()
  expect(fetchMock.mock.calls.filter(c=>String(c[0]).endsWith('/accept'))).toHaveLength(1)
  fireEvent(window,new Event('focus'))
  expect(recheck).toHaveBeenCalledTimes(1)
})

test('an acceptance whose response is lost while visible requests a refresh instead of false success', async () => {
  const accepted=vi.fn(), recheck=vi.fn(), busy=vi.fn()
  acceptance = () => Promise.reject(new Error('timeout'))
  render(<PatientProposals token="synthetic" onAccepted={accepted} onBusyChange={busy} onRecheck={recheck}/>)
  fireEvent.click(await screen.findByRole('button',{name:/Nutricionista sintético/}))
  expect(await screen.findByText('Desayuno propuesto')).toBeInTheDocument()
  fireEvent.click(screen.getByLabelText(/Revisé la propuesta/))
  fireEvent.click(screen.getByRole('button',{name:'Aceptar propuesta'}))
  await waitFor(()=>expect(recheck).toHaveBeenCalledTimes(1))
  expect(accepted).not.toHaveBeenCalled()
  expect(busy).toHaveBeenLastCalledWith(false)
  expect(fetchMock.mock.calls.filter(c=>String(c[0]).endsWith('/accept'))).toHaveLength(1)
})
