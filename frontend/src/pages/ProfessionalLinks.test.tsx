import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ProfessionalInvitationPage from './ProfessionalInvitationPage'
import ProfessionalInvitePanel from './ProfessionalInvitePanel'
import ProfessionalLinksPanel from './ProfessionalLinksPanel'
import { useAuth } from '../auth/authTypes'
import { getMe, login } from '../api/users'

vi.mock('../auth/authTypes')
vi.mock('../api/users')

const BEARER = 'a'.repeat(43)
const SESSION = 'synthetic-session'
const root = '/api/v1/professional'
const preview = {
  professionalName: 'Lucía Profesional', professionalEmail: 'synthetic-pro@example.test',
  consentVersion: 'miga-professional-v2', expiresAt: '2026-12-29T02:30:00Z', recordsFrom: '2026-12-28',
}
const linked = {
  consentId: 42, professionalName: 'Lucía Profesional', professionalVerified: true,
  choices: { currentPlan: false, weekSummary: true, mealRecords: true, proposePlan: false }, recordsFrom: '2026-12-28',
}
const auth = {
  token: SESSION, email:'patient@example.test', firstName:'Paciente', restoring:false, sessionExpired:false,
  logout:vi.fn(), login:vi.fn(), setFirstName:vi.fn(),
}
let fetchMock: Mock<(input: unknown, init?: RequestInit) => Promise<Response>>
let revoked = false
function uri(input: unknown) { return new URL(String(input), 'https://miga.test') }
function reply(data: unknown, status = 200) {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(data), {status,headers:{'Content-Type':'application/json'}}))
}
function invitationRoute() {
  return <MemoryRouter initialEntries={['/invitacion-profesional#token=' + BEARER]}><Routes>
    <Route path="/invitacion-profesional" element={<ProfessionalInvitationPage />} />
    <Route path="/" element={<p>Inicio</p>} />
  </Routes></MemoryRouter>
}
function requestBody(path: string) {
  const call = fetchMock.mock.calls.find(call => uri(call[0]).pathname === root + path)
  return JSON.parse(String(call?.[1]?.body))
}
beforeEach(() => {
  vi.stubEnv('VITE_PROFESSIONALS_ENABLED','true')
  vi.mocked(useAuth).mockReturnValue(auth)
  revoked = false
  fetchMock = vi.fn((input, init) => {
    expect(init?.cache).toBe('no-store')
    expect(init?.credentials).toBe('omit')
    expect(init?.headers).toMatchObject({Authorization:'Bearer ' + SESSION})
    const url = uri(input)
    expect(url.href).not.toContain(BEARER)
    expect(url.href).not.toContain('synthetic-pro@example.test')
    if (url.pathname === root + '/invitations/preview') return reply(preview)
    if (url.pathname === root + '/invitations/accept') return reply({consentId:42})
    if (url.pathname === root + '/invitations/decline') return reply(null,204)
    if (url.pathname === root + '/invitations') return reply(null,202)
    if (url.pathname === root + '/links') return reply({links:revoked ? [] : [linked],nextCursor:null})
    if (url.pathname === root + '/links/42' && init?.method === 'DELETE') { revoked=true; return reply(null,204) }
    throw new Error('Unexpected URL ' + url.pathname)
  })
  vi.stubGlobal('fetch',fetchMock)
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks() })

test('flag disabled invitation does not mount or fetch',async()=>{
  vi.stubEnv('VITE_PROFESSIONALS_ENABLED','false')
  render(invitationRoute())
  expect(await screen.findByText('Inicio')).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('authentic preview, all four choices unchecked, explicitly sends only selected permissions',async()=>{
  render(invitationRoute())
  expect(await screen.findByText(preview.professionalName)).toBeInTheDocument()
  expect(screen.getByText(preview.professionalEmail)).toBeInTheDocument()
  expect(requestBody('/invitations/preview')).toEqual({token:BEARER})
  expect(screen.getByText(/acompañe entre consultas/)).toBeInTheDocument()
  expect(screen.getByText(/detiene el acceso futuro en Miga/)).toBeInTheDocument()
  expect(screen.getByText(/Si rechazás la invitación, podés seguir usando Miga/)).toBeInTheDocument()
  const checks=screen.getAllByRole('checkbox')
  expect(checks).toHaveLength(4)
  checks.forEach(check=>expect(check).not.toBeChecked())
  fireEvent.click(screen.getByRole('checkbox',{name:/Ver mi resumen alimentario/}))
  fireEvent.click(screen.getByRole('checkbox',{name:/Leer mis anotaciones/}))
  fireEvent.click(screen.getByRole('button',{name:'Aceptar invitación'}))
  expect(await screen.findByText(/Vínculo aceptado/)).toBeInTheDocument()
  expect(requestBody('/invitations/accept')).toEqual({token:BEARER,consentVersion:preview.consentVersion,
    currentPlan:false,weekSummary:true,mealRecords:true,proposePlan:false})
  expect(screen.queryByText(preview.professionalEmail)).not.toBeInTheDocument()
  expect(screen.queryByText(preview.professionalName)).not.toBeInTheDocument()
})

test('wrong account preview does not reveal identity, and can change session',async()=>{
  fetchMock.mockImplementation(()=>reply({error:'hidden'},404))
  render(invitationRoute())
  expect(await screen.findByRole('alert')).toHaveTextContent(/no está disponible/)
  expect(screen.queryByText(preview.professionalName)).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Aceptar invitación'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Ingresar con otra cuenta'}))
  expect(auth.logout).toHaveBeenCalled()
})

test('decline sends token only and removes preview identity',async()=>{
  render(invitationRoute())
  expect(await screen.findByText(preview.professionalName)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Rechazar invitación'}))
  expect(await screen.findByText(/Invitación rechazada/)).toBeInTheDocument()
  expect(requestBody('/invitations/decline')).toEqual({token:BEARER})
  expect(screen.queryByText(preview.professionalName)).not.toBeInTheDocument()
})

test('unauthenticated invitation permits sign-in in memory without preview or navigating away',async()=>{
  vi.mocked(useAuth).mockReturnValue({...auth,token:null,email:null})
  vi.mocked(login).mockResolvedValue(SESSION)
  vi.mocked(getMe).mockResolvedValue({email:'patient@example.test',firstName:'Paciente',lastName:null,birthDate:null})
  const {rerender}=render(invitationRoute())
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'patient@example.test'}})
  fireEvent.change(screen.getByLabelText('Contraseña'),{target:{value:'Synthetic123!'}})
  fireEvent.click(screen.getByRole('button',{name:'Iniciar sesión'}))
  await waitFor(()=>expect(auth.login).toHaveBeenCalledWith(SESSION,'Paciente'))
  expect(vi.mocked(login)).toHaveBeenCalledWith('patient@example.test','Synthetic123!')
  expect(fetchMock).not.toHaveBeenCalled()
  vi.mocked(useAuth).mockReturnValue(auth)
  rerender(invitationRoute())
  expect(await screen.findByText(preview.professionalName)).toBeInTheDocument()
  expect(requestBody('/invitations/preview')).toEqual({token:BEARER})
})

test('pagehide removes bearer and displayed identity from history snapshot',async()=>{
  render(invitationRoute())
  expect(await screen.findByText(preview.professionalName)).toBeInTheDocument()
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText(preview.professionalName)).not.toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent(/Volvé a abrir el correo/)
})

test('professional invite submits an email and generic result without revealing recipient data',async()=>{
  render(<ProfessionalInvitePanel token={SESSION}/>)
  fireEvent.change(screen.getByLabelText('Email del paciente'),{target:{value:'patient@example.test'}})
  fireEvent.click(screen.getByRole('button',{name:'Enviar invitación'}))
  expect(await screen.findByRole('status')).toHaveTextContent(/Si corresponde/)
  expect(requestBody('/invitations')).toEqual({email:'patient@example.test'})
  expect(screen.getByLabelText('Email del paciente')).toHaveValue('')
})

test('profile lists grants only, requires explicit revocation confirmation, then rechecks backend',async()=>{
  render(<ProfessionalLinksPanel token={SESSION}/>)
  expect(await screen.findByText(linked.professionalName)).toBeInTheDocument()
  expect(screen.getByText('Ver mi resumen alimentario')).toBeInTheDocument()
  expect(screen.queryByText('Ver mi plan vigente')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Revocar acceso'}))
  fireEvent.click(screen.getByRole('button',{name:'Volver'}))
  expect(fetchMock.mock.calls.some(call=>call[1]?.method==='DELETE')).toBe(false)
  fireEvent.click(screen.getByRole('button',{name:'Revocar acceso'}))
  fireEvent.click(screen.getByRole('button',{name:'Sí, revocar'}))
  expect(await screen.findByText('No tenés vínculos activos.')).toBeInTheDocument()
  expect(screen.queryByText(linked.professionalName)).not.toBeInTheDocument()
  expect(screen.getByText(/Acceso revocado/)).toBeInTheDocument()
  expect(fetchMock.mock.calls.filter(call=>call[1]?.method==='DELETE')).toHaveLength(1)
})

test('profile 404 hides section when backend capability absent',async()=>{
  fetchMock.mockImplementation(()=>reply({error:'unavailable'},404))
  render(<ProfessionalLinksPanel token={SESSION}/>)
  await waitFor(()=>expect(screen.queryByRole('heading',{name:'Vínculos profesionales'})).not.toBeInTheDocument())
})

test('profile cleans links on pagehide and rechecks on history restoration',async()=>{
  render(<ProfessionalLinksPanel token={SESSION}/>)
  expect(await screen.findByText(linked.professionalName)).toBeInTheDocument()
  fireEvent(window,new Event('pagehide'))
  expect(screen.queryByText(linked.professionalName)).not.toBeInTheDocument()
  revoked=true
  await act(async()=>{fireEvent(window,new Event('pageshow'))})
  expect(await screen.findByText('No tenés vínculos activos.')).toBeInTheDocument()
})

test('initial invitation fragment is captured and scrubbed before session restoration, then memory is cleared',async()=>{
  const original=window.location.pathname + window.location.search + window.location.hash
  const { captureInitialProfessionalInvitation, initialProfessionalInvitationHash, clearInitialProfessionalInvitation } =
    await import('./professionalInvitationMemory')
  try {
    window.history.replaceState(null,'','/invitacion-profesional#token='+BEARER)
    captureInitialProfessionalInvitation()
    expect(window.location.hash).toBe('')
    expect(window.location.search).toBe('')
    expect(initialProfessionalInvitationHash()).toBe('#token='+BEARER)
    render(<MemoryRouter initialEntries={['/invitacion-profesional']}><Routes>
      <Route path="/invitacion-profesional" element={<ProfessionalInvitationPage/>}/>
    </Routes></MemoryRouter>)
    expect(await screen.findByText(preview.professionalName)).toBeInTheDocument()
    expect(initialProfessionalInvitationHash()).toBe('')
    expect(requestBody('/invitations/preview')).toEqual({token:BEARER})
  } finally { clearInitialProfessionalInvitation(); window.history.replaceState(null,'',original) }
})
