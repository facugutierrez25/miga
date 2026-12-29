import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import PrivacyPage from './PrivacyPage'

const auth = vi.hoisted(() => ({ token: null as string | null, restoring: false }))
vi.mock('../auth/authTypes', () => ({ useAuth: () => auth }))
afterEach(() => { auth.token = null; auth.restoring = false })

function show() {
  return render(<MemoryRouter initialEntries={['/privacidad']}><Routes>
    <Route path="/privacidad" element={<PrivacyPage />} />
    <Route path="/perfil" element={<p>Perfil abierto</p>} />
    <Route path="/" element={<p>Inicio abierto</p>} />
  </Routes></MemoryRouter>)
}

test.each([0, 1])('con sesión, se puede volver a Perfil desde cualquiera de los dos enlaces (%i)', index => {
  auth.token = 'synthetic-session'
  show()
  const links = screen.getAllByRole('link', { name: 'Volver a Perfil' })
  expect(links).toHaveLength(2)
  expect(screen.queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
  expect(links[index]).toHaveAttribute('href', '/perfil')
  fireEvent.click(links[index])
  expect(screen.getByText('Perfil abierto')).toBeVisible()
})

test.each([0, 1])('sin sesión, acceso público con regreso a inicio desde ambos enlaces (%i)', index => {
  show()
  expect(screen.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/register')
  expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login')
  const links = screen.getAllByRole('link', { name: 'Volver al inicio' })
  expect(links).toHaveLength(2)
  expect(links[index]).toHaveAttribute('href', '/')
  fireEvent.click(links[index])
  expect(screen.getByText('Inicio abierto')).toBeVisible()
})

test('mantiene el contenido y enlace de contacto; no muestra acceso durante la restauración', () => {
  auth.restoring = true
  show()
  expect(screen.getByRole('heading', { name: 'Privacidad y términos' })).toBeVisible()
  expect(screen.getAllByRole('link', { name: 'hola@miga.uy' })).toHaveLength(2)
  expect(screen.queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
})
