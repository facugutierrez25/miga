import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useAuth } from '../../auth/authTypes'
import { useAccreditation } from './useAccreditation'
import ProfessionalPreviewPage from './ProfessionalPreviewPage'
import ProfessionalAccreditationEntry from './ProfessionalAccreditationEntry'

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
  vi.stubGlobal('fetch',vi.fn())
})
afterEach(() => vi.unstubAllGlobals())

test('acceso interno sólo con capacidad confirmada, sin consultar ni modificar datos reales', async () => {
  render(route())
  expect(screen.getByText('Miga Profesional Beta')).toBeVisible()
  expect(screen.getByText('No hay pacientes vinculados en esta página.')).toBeVisible()
  expect(screen.queryByText('Sofía Martínez')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Ver ejemplo de la interfaz'}))
  fireEvent.click(screen.getByRole('button',{name:/Sofía Martínez/}))
  expect(screen.getByRole('heading',{name:'Sofía Martínez'})).toBeVisible()
  expect(screen.getByText('Información compartida')).toBeVisible()
  expect(screen.queryByText(/Datos simulados|Datos de ejemplo|Persona de ejemplo/i)).not.toBeInTheDocument()
  expect(screen.getByText(/Acceso interno de prueba/)).toBeVisible()
  for (const meal of ['Desayuno','Almuerzo','Merienda','Cena']) expect(screen.getByRole('heading',{name:meal})).toBeVisible()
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
  expect(fetch).not.toHaveBeenCalled()
})
test('sin capacidad, acceso directo vuelve a Perfil y no revela el panel', async () => {
  vi.mocked(useAccreditation).mockReturnValue({status:{...status,internalPreview:false},unavailable:false,setStatus:vi.fn()})
  render(route())
  expect(await screen.findByText('Perfil normal')).toBeVisible()
  expect(screen.queryByText('Miga Profesional Beta')).not.toBeInTheDocument()
})
test('Perfil conserva Miga Gratis y añade únicamente el enlace de prueba autorizado', () => {
  render(<MemoryRouter><ProfessionalAccreditationEntry token="synthetic-token"/></MemoryRouter>)
  expect(screen.getByText('Miga Gratis')).toBeVisible()
  expect(screen.getByRole('link',{name:/Miga Profesional Beta/})).toHaveAttribute('href','/profesional-prueba')
})
