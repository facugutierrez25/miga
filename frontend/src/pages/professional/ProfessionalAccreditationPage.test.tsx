import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ProfessionalAccreditationPage from './ProfessionalAccreditationPage'
import ProfessionalAccreditationEntry from './ProfessionalAccreditationEntry'
import { useAuth } from '../../auth/authTypes'
import type { AdminOverview } from '../../api/adminMetrics'
import type { OwnAccreditation, AccreditationReview } from '../../api/professionalAccreditation'

vi.mock('../../auth/authTypes')
const SESSION = 'synthetic-session'
const INVITE = 'A'.repeat(43)
const root = '/api/v1/professional/accreditation'
const own = (status: OwnAccreditation['status']): OwnAccreditation => ({
  status, legalName: status === 'PENDING' ? 'Nombre Ficticio' : null, registrationNumber: status === 'PENDING' ? 'TEST123' : null,
  revision: status === 'PENDING' ? 1 : null, admissionEnabled:true,
})
const overview: AdminOverview = {
 date:'2026-12-27',accounts:{total:12,verified:8,new7:3,new30:10,professionals:2,linkedPeople:4},
 memberships:{free:10,beta:2,trialActive:0,trialEnded:0,unknown:0,premium:0,premiumAvailable:false},
 invitations:{open:1,claimed:1,activated:1,revoked:0,denied:0,expired:1,clinicalPending:0,clinicalAccepted:1,clinicalDeclined:0,clinicalCancelled:0,clinicalExpired:0},
 conversion:{from:'2026-11-27',to:'2026-12-19',claimed:{numerator:1,denominator:3,percent:null}},
 usage:{status:'DISABLED',eligible:8,optedIn:0,dau:null,wau:null,mau:null,inactive14:null,inactive30:null,observed90:null,return7:null,returnFrom:null,returnTo:null,observedFrom:null,complete7:false,complete30:false},
 registrations:[{from:'2026-12-01',to:'2026-12-07',registrations:2},{from:'2026-12-08',to:'2026-12-14',registrations:3}],
}
let status: OwnAccreditation
let rows: AccreditationReview[]
let available: boolean
let fetchMock: Mock<(input: unknown, init?: RequestInit) => Promise<Response>>
const auth = { token: SESSION, email:'test@example.test', firstName:'Ficticio', restoring:false, sessionExpired:false, logout:vi.fn(), login:vi.fn(), setFirstName:vi.fn() }
function route(withInvite = false) {
  return <MemoryRouter initialEntries={['/acceso-profesional' + (withInvite ? '#beta='+INVITE : '')]}><Routes>
    <Route path="/acceso-profesional" element={<ProfessionalAccreditationPage />} />
    <Route path="/" element={<p>Inicio</p>} />
    <Route path="/login" element={<p>Ingreso</p>} />
  </Routes></MemoryRouter>
}
function reply(data: unknown, code=200) { return Promise.resolve(new Response(code===204?null:JSON.stringify(data),{status:code,headers:{'Content-Type':'application/json'}})) }
function sent(path: string) {
  return fetchMock.mock.calls.filter(([input,init]) => new URL(String(input),'https://miga.test').pathname===root+path && init?.method==='POST')
    .map(([,init])=>JSON.parse(String(init?.body)))
}
beforeEach(() => {
  vi.stubEnv('VITE_PROFESSIONALS_ENABLED','true')
  vi.stubEnv('VITE_PROFESSIONAL_ACCREDITATION_ENABLED','true')
  vi.mocked(useAuth).mockReturnValue(auth)
  status=own('NONE'); available=true
  rows=[{subjectId:12,legalName:'Profesional Ficticio',registrationNumber:'TEST456',email:'test-pro@example.test',status:'PENDING',revision:1,submittedAt:'2026-12-27T12:00:00Z',reviewedAt:null}]
  fetchMock=vi.fn((input,init)=>{
    const url=new URL(String(input),'https://miga.test')
    expect(url.search).toBe('')
    expect(url.href).not.toContain('TEST456')
    expect(init?.cache).toBe('no-store')
    expect(init?.credentials).toBe('omit')
    expect(init?.headers).toMatchObject({Authorization:'Bearer '+SESSION})
    if (!available) return reply({},404)
    if(url.pathname===root && init?.method==='GET') return reply(status)
    if(url.pathname===root && init?.method==='POST') {status=own('PENDING');return reply(status)}
    if(url.pathname==='/api/v1/professional/demo') return status.status==='ADMIN'?reply({revision:0,data:null}):reply({},404)
    if(url.pathname==='/api/v1/professional/admin/overview') return status.status==='ADMIN'?reply(overview):reply({},404)
    if(url.pathname===root+'/admin/beta/list') return reply({invitations:[{id:91,status:'OPEN',createdAt:'2026-12-27T12:00:00Z',expiresAt:'2027-01-03T12:00:00Z'}],nextCursor:null,admissionEnabled:true})
    if(url.pathname===root+'/admin/beta/issue') return reply({id:91,token:INVITE,expiresAt:'2027-01-03T12:00:00Z'})
    if(url.pathname===root+'/admin/beta/revoke') return reply(null,204)
    if(url.pathname===root+'/admin/list') return status.status==='ADMIN'?reply({requests:rows,nextCursor:null}):reply({},404)
    if(url.pathname===root+'/admin/review'){
      const data=JSON.parse(String(init?.body))
      rows=rows.map(r=>r.subjectId===data.subjectId?{...r,status:data.action==='APPROVE'?'APPROVED':data.action==='SUSPEND'?'SUSPENDED':'DENIED',revision:r.revision+1}:r)
      return reply(null,204)
    }
    throw new Error('No mock for '+url.pathname)
  })
  vi.stubGlobal('fetch',fetchMock)
})
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.clearAllMocks()})

test('requires both compile flags and does not fetch when one is off',async()=>{
  vi.stubEnv('VITE_PROFESSIONAL_ACCREDITATION_ENABLED','false')
  render(route())
  expect(await screen.findByText('Inicio')).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})
test('verified account request submits only minimal fields and cannot self-promote',async()=>{
  render(route(true))
  fireEvent.change(await screen.findByLabelText('Nombre y apellido como figuran en el MSP'),{target:{value:'Nombre Ficticio'}})
  fireEvent.change(screen.getByLabelText('Número de registro profesional (MSP)'),{target:{value:'TEST123'}})
  fireEvent.click(screen.getByRole('button',{name:'Solicitar acceso'}))
  expect(await screen.findByText('En revisión')).toBeInTheDocument()
  expect(sent('')).toEqual([{legalName:'Nombre Ficticio',registrationNumber:'TEST123', invitationToken:INVITE}])
  expect(screen.queryByRole('button',{name:'Aprobar acreditación'})).not.toBeInTheDocument()
  expect(sent('/admin/list')).toHaveLength(0)
  expect(screen.queryByText('Ir a tus pacientes')).not.toBeInTheDocument()
})
test('admin needs explicit two checks, revision, and separate suspension confirmation',async()=>{
  status=own('ADMIN')
  render(route())
  fireEvent.click(await screen.findByRole('button',{name:'Acreditaciones'}))
  fireEvent.click(await screen.findByRole('button',{name:'Revisar Profesional Ficticio'}))
  const approve=screen.getByRole('button',{name:'Aprobar acreditación'})
  expect(approve).toBeDisabled()
  const checks=screen.getAllByRole('checkbox')
  expect(checks.every(c=>!(c as HTMLInputElement).checked)).toBe(true)
  fireEvent.click(checks[0])
  expect(approve).toBeDisabled()
  fireEvent.click(checks[1])
  expect(approve).not.toBeDisabled()
  fireEvent.click(approve)
  expect(await screen.findByText('Acreditada')).toBeInTheDocument()
  expect(sent('/admin/review')).toEqual([{subjectId:12,revision:1,action:'APPROVE',mspChecked:true,holderChecked:true}])
  fireEvent.click(screen.getByRole('button',{name:'Revisar Profesional Ficticio'}))
  fireEvent.click(screen.getByRole('button',{name:'Suspender acceso'}))
  expect(sent('/admin/review')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'Confirmar suspensión'}))
  expect(await screen.findByText('Acceso suspendido')).toBeInTheDocument()
  expect(sent('/admin/review')[1]).toMatchObject({revision:2,action:'SUSPEND',reason:'ACCESS_REVIEW',mspChecked:false,holderChecked:false})
})
test('blur clears admin metadata and focus rechecks capability before exposing it again',async()=>{
  status=own('ADMIN')
  render(route())
  expect(await screen.findByText('Medición de uso desactivada')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Acreditaciones'}))
  expect(await screen.findByText('Profesional Ficticio')).toBeInTheDocument()
  act(()=>window.dispatchEvent(new Event('blur')))
  expect(screen.queryByText('Profesional Ficticio')).not.toBeInTheDocument()
  available=false
  act(()=>window.dispatchEvent(new Event('focus')))
  expect(await screen.findByRole('alert')).toHaveTextContent('El acceso no está disponible')
  expect(screen.queryByText('test-pro@example.test')).not.toBeInTheDocument()
})
test('profile entry absent on denied backend capability',async()=>{
  available=false
  render(<MemoryRouter><ProfessionalAccreditationEntry token={SESSION}/></MemoryRouter>)
  await waitFor(()=>expect(fetchMock).toHaveBeenCalled())
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})

test('regular free account cannot open an accreditation form without invitation',async()=>{
  render(route())
  expect(await screen.findByRole('heading',{name:'Miga Gratis'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Solicitar acceso'})).not.toBeInTheDocument()
  expect(sent('')).toHaveLength(0)
})
test('admin creates one link, sees it once, closes it and revokes with confirmation',async()=>{
  status=own('ADMIN')
  render(route())
  fireEvent.click(await screen.findByRole('button',{name:'Invitaciones'}))
  fireEvent.change(await screen.findByLabelText('Email del nutricionista'),{target:{value:'beta@example.test'}})
  fireEvent.click(screen.getByRole('button',{name:'Crear enlace de beta'}))
  expect(await screen.findByLabelText('Enlace privado')).toHaveValue(window.location.origin+'/acceso-profesional#beta='+INVITE)
  expect(sent('/admin/beta/issue')).toEqual([{email:'beta@example.test'}])
  fireEvent.click(screen.getByRole('button',{name:'Cerrar enlace'}))
  expect(screen.queryByLabelText('Enlace privado')).not.toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button',{name:'Revocar enlace #91'}))
  expect(sent('/admin/beta/revoke')).toHaveLength(0)
  fireEvent.click(screen.getByRole('button',{name:'Confirmar revocación'}))
  await waitFor(()=>expect(sent('/admin/beta/revoke')).toEqual([{id:91}]))
})

test('profile free membership is static and admin is a separate capability', async()=>{
  render(<MemoryRouter><ProfessionalAccreditationEntry token={SESSION}/></MemoryRouter>)
  expect(await screen.findByText('Miga Gratis')).toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
test('admin sees personal free membership and separate administration entry', async()=>{
  status=own('ADMIN')
  render(<MemoryRouter><ProfessionalAccreditationEntry token={SESSION}/></MemoryRouter>)
  expect(await screen.findByText('Miga Gratis')).toBeInTheDocument()
  expect(screen.getByRole('link',{name:/Administración de Miga/})).toHaveAttribute('href','/acceso-profesional')
})

test('overview is the admin default, shows disabled usage and suppresses small cohort ratios',async()=>{
  status=own('ADMIN');render(route())
  expect(await screen.findByText('Cuentas totales')).toBeInTheDocument()
  expect(screen.getByText('Medición de uso desactivada')).toBeInTheDocument()
  expect(screen.getByText(/porcentaje no disponible/)).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Resumen'})).toHaveAttribute('aria-pressed','true')
  expect(sent('/admin/list')).toHaveLength(0)
  expect(screen.queryByText('Profesional Ficticio')).not.toBeInTheDocument()
  act(()=>window.dispatchEvent(new Event('blur')))
  expect(screen.queryByText('Cuentas totales')).not.toBeInTheDocument()
})

test('administración puede abrir el editor de la demo sin consultar registros clínicos',async()=>{
  status=own('ADMIN')
  render(route())
  fireEvent.click(await screen.findByRole('button',{name:'Demo'}))
  expect(await screen.findByRole('heading',{name:'Configurar demo'})).toBeVisible()
  expect(screen.getByLabelText('Nombre',{exact:true})).toHaveValue('Sofía Martínez')
  expect(fetchMock.mock.calls.some(([url])=>String(url).endsWith('/api/v1/professional/demo'))).toBe(true)
  expect(fetchMock.mock.calls.some(([url])=>String(url).includes('/professional/patients'))).toBe(false)
})
