import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useAuth } from '../../auth/authTypes'
import { useAccreditation } from './useAccreditation'
import ProfessionalPreviewPage from './ProfessionalPreviewPage'
import ProfessionalAccreditationEntry from './ProfessionalAccreditationEntry'
import { defaultDemo } from './demoData'

vi.mock('../../auth/authTypes')
vi.mock('./useAccreditation')

const status = { status: 'NONE' as const, legalName: null, registrationNumber: null, revision: null, membership: 'FREE' as const, internalPreview: true }
const auth = { token: 'synthetic-token', email: 'preview@example.test', firstName: null, restoring: false, sessionExpired: false, logout: vi.fn(), login: vi.fn(), setFirstName: vi.fn() }
function route() {
  return <MemoryRouter initialEntries={['/profesional-prueba']}><Routes>
    <Route path="/profesional-prueba" element={<ProfessionalPreviewPage/>}/>
    <Route path="/perfil" element={<p>Perfil normal</p>}/>
    <Route path="/login" element={<p>Ingreso</p>}/>
  </Routes></MemoryRouter>
}
beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(auth)
  vi.mocked(useAccreditation).mockReturnValue({status,unavailable:false,setStatus:vi.fn()})
  vi.stubGlobal('fetch',vi.fn(async () => new Response(JSON.stringify({revision:0,data:null}),{status:200})))
})
afterEach(() => vi.unstubAllGlobals())

test('acceso interno sólo con capacidad confirmada, sin consultar ni modificar datos reales', async () => {
  render(route())
  expect(await screen.findByText('Miga Profesional Beta')).toBeVisible()
  expect(screen.getByText('No hay pacientes vinculados en esta página.')).toBeVisible()
  expect(screen.queryByText('Sofía Martínez')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Ver ejemplo de la interfaz'}))
  fireEvent.click(screen.getByRole('button',{name:/Sofía Martínez/}))
  expect(screen.getByRole('heading',{name:'Sofía Martínez'})).toBeVisible()
  expect(screen.getByText('Información compartida')).toBeVisible()
  expect(screen.queryByText(/Datos simulados|Datos de ejemplo|Persona de ejemplo/i)).not.toBeInTheDocument()
  expect(screen.getByText(/Acceso interno de prueba/)).toBeVisible()
  for (const meal of ['Desayuno','Almuerzo','Merienda','Cena']) expect(screen.getByRole('heading',{name:meal})).toBeVisible()
  expect(screen.getAllByText('1 porción').length).toBeGreaterThan(0)
  expect(screen.getAllByText('2 porciones')).toHaveLength(2)
  expect(screen.queryByText(/porciónes/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Resumen'}))
  expect(screen.getByText('Días con registro')).toBeVisible()
  expect(screen.getByText('Sin registro')).toBeVisible()
  expect(screen.getAllByText('Meta 13')).toHaveLength(7)
  expect(screen.getAllByText('13 registradas')).toHaveLength(3)
  expect(screen.getByText('8 registradas')).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'Anotaciones'}))
  expect(screen.getAllByText('Tostada, manzana y yogur natural.').length).toBeGreaterThan(1)
  expect(screen.getAllByText('Avena con leche y pera.').length).toBeGreaterThan(1)
  expect(screen.getAllByRole('heading',{name:'Cena'})).toHaveLength(3)
  fireEvent.click(screen.getByText('Invitar paciente',{selector:'summary'}))
  fireEvent.click(screen.getByRole('button',{name:'Simular invitación'}))
  expect(screen.getByText(/No se creó ninguna invitación/)).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/v1/professional/demo'),expect.objectContaining({method:'GET',cache:'no-store'}))
})
test('sin capacidad, acceso directo vuelve a Perfil y no revela el panel', async () => {
  vi.mocked(useAccreditation).mockReturnValue({status:{...status,internalPreview:false},unavailable:false,setStatus:vi.fn()})
  render(route())
  expect(await screen.findByText('Perfil normal')).toBeVisible()
  expect(screen.queryByText('Miga Profesional Beta')).not.toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
})
test('Perfil conserva Miga Gratis y añade únicamente el enlace de prueba autorizado', () => {
  render(<MemoryRouter><ProfessionalAccreditationEntry token="synthetic-token"/></MemoryRouter>)
  expect(screen.getByText('Miga Gratis')).toBeVisible()
  expect(screen.getByRole('link',{name:/Entorno de demostración/})).toHaveAttribute('href','/profesional-prueba')
})

test('la cuenta interna puede editar datos ficticios, cambiar vistas y no llama APIs clínicas ni administrativas', async () => {
  const sample=defaultDemo()
  vi.mocked(fetch).mockImplementation(async (_url,opts)=> {
    if(opts?.method==='PUT') {
      const body=JSON.parse(String(opts.body))
      return new Response(JSON.stringify({revision:1,data:body.data}),{status:200})
    }
    return new Response(JSON.stringify({revision:0,data:sample}),{status:200})
  })
  render(route())
  fireEvent.click(await screen.findByRole('button',{name:'Configurar demo'}))
  fireEvent.change(screen.getByLabelText('Nombre',{exact:true}),{target:{value:'Lucía Ficticia'}})
  fireEvent.click(screen.getByRole('button',{name:'Guardar demo'}))
  expect(await screen.findByText('Demo guardada.')).toBeVisible()
  const calls=vi.mocked(fetch).mock.calls
  expect(calls).toHaveLength(2)
  expect(JSON.parse(String(calls[1][1]?.body)).data.people[0].name).toBe('Lucía Ficticia')
  expect(JSON.parse(String(calls[1][1]?.body)).revision).toBe(0)
  fireEvent.click(screen.getByRole('button',{name:'Ver ejemplo de la interfaz'}))
  expect(screen.getByRole('button',{name:/Lucía Ficticia/})).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'Miga Gratis'}))
  expect(screen.getByRole('heading',{name:/Hola, Lucía/})).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'Semana'}))
  expect(screen.getByRole('heading',{name:'Semana'})).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'Mi plan'}))
  expect(screen.getByRole('heading',{name:'Mi plan'})).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'Administración'}))
  expect(screen.getByRole('heading',{name:'Administración de Miga'})).toBeVisible()
  expect(screen.getByText('Cuentas totales')).toBeVisible()
  expect(vi.mocked(fetch).mock.calls.every(call=>String(call[0]).endsWith('/api/v1/professional/demo'))).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(2)
})
test('una revisión desactualizada no sobrescribe cambios de otra persona',async()=>{
  vi.mocked(fetch).mockImplementation(async (_url,opts)=>opts?.method==='PUT'?new Response(null,{status:409}):new Response(JSON.stringify({revision:2,data:null}),{status:200}))
  render(route())
  fireEvent.click(await screen.findByRole('button',{name:'Configurar demo'}))
  fireEvent.click(screen.getByRole('button',{name:'Guardar demo'}))
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Otra persona modificó la demo'))
  expect(screen.getByRole('button',{name:'Guardar demo'})).toBeVisible()
  expect(screen.queryByText('Demo guardada.')).not.toBeInTheDocument()
})

test('registro en Miga Gratis guarda exclusivamente en el documento de demo y mantiene el modo captura',async()=>{
  const initial=defaultDemo()
  vi.mocked(fetch).mockImplementation(async (_url,opts)=>{
    if(opts?.method==='PUT')return new Response(JSON.stringify({revision:1,data:JSON.parse(String(opts.body)).data}),{status:200})
    return new Response(JSON.stringify({revision:0,data:initial}),{status:200})
  })
  render(route())
  fireEvent.click(await screen.findByRole('button',{name:'Miga Gratis'}))
  fireEvent.click(screen.getByRole('button',{name:/Merienda, 17:00/}))
  fireEvent.change(screen.getByLabelText('¿Qué comiste?'),{target:{value:'Anotación ficticia adicional'}})
  fireEvent.click(screen.getByRole('button',{name:'Guardar'}))
  expect(await screen.findByText('Anotación ficticia adicional',{selector:'p'})).toBeVisible()
  const body=JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body))
  expect(body.data.people[0].records).toContainEqual({dayAgo:0,mealIndex:2,note:'Anotación ficticia adicional',items:[]})
  fireEvent.click(screen.getByRole('button',{name:'Modo captura'}))
  expect(screen.queryByRole('navigation',{name:'Vistas de demostración'})).not.toBeInTheDocument()
  expect(screen.getByText(/Entorno de demostración/)).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'Salir del modo captura'}))
  expect(screen.getByRole('navigation',{name:'Vistas de demostración'})).toBeVisible()
  expect(vi.mocked(fetch).mock.calls.every(call=>String(call[0]).endsWith('/api/v1/professional/demo'))).toBe(true)
})
