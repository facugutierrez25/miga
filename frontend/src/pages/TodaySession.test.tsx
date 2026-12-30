import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { AuthProvider } from '../auth/AuthContext'
import { useAuth } from '../auth/authTypes'
import PrivateRoute from '../auth/PrivateRoute'
import TodayPage from './TodayPage'
import AppLayout from '../components/AppLayout'

afterEach(() => vi.unstubAllGlobals())

function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()
  return <button onClick={() => { login('a.eyJzdWIiOiJhbmFAbWlnYS51eSJ9.b', 'Ana'); navigate('/today') }}>Entrar</button>
}

test('un 401 al guardar Hoy vence la sesión y redirige al login vía AuthContext', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    if (init?.method === 'PUT') return new Response('{}', { status: 401 })
    const data = input.includes('my-plan') ? { foodGroups: [], meals: [{ id: 1, name: 'Desayuno', displayOrder: 1, portions: [] }] }
      : input.includes('sugerencias') ? ['mate'] : { date: '2026-10-30', meals: [], summary: [] }
    return new Response(JSON.stringify(data), { status: 200 })
  }))
  render(<MemoryRouter><AuthProvider><Routes>
    <Route path="/" element={<Login />} />
    <Route path="/today" element={<PrivateRoute><TodayPage /></PrivateRoute>} />
    <Route path="/login" element={<p>Login</p>} />
  </Routes></AuthProvider></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  await screen.findByRole('heading', { name: 'Desayuno', level: 2 })
  fireEvent.click(await screen.findByRole('button', { name: 'Anotar: mate' }))
  expect(await screen.findByText('Login')).toBeInTheDocument()
})

test('recargar un conflicto después de volver a Hoy consulta el servidor aunque haya datos en caché', async () => {
  let noteVersion = 2
  let recordReads = 0
  let planReads = 0
  const written: number[] = []
  const plan = { foodGroups: [], meals: [{ id: 1, name: 'Desayuno', displayOrder: 1, portions: [] }] }
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = String(input)
    if (path.includes('/auth/refresh')) return json({})
    if (path.includes('/my-plan')) { planReads++; return json(plan) }
    if (path.includes('/sugerencias') || path.includes('/habitos')) return json([])
    if (path.includes('/semana')) return json({ weekStart: '2026-10-26', weekEnd: '2026-11-01', habits: [], days: [] })
    if (path.includes('/comidas/1/nota') && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body))
      written.push(body.version)
      if (body.version !== noteVersion) return json({ code: 'NOTE_CONFLICT', error: 'Esta nota cambió en otro dispositivo.' }, 409)
      noteVersion++
      return json({ date: path.match(/registro\/(\d{4}-\d{2}-\d{2})/)?.[1], mealId: 1, noteId: 1, version: noteVersion,
        text: body.text, status: 'REGISTRADA', entries: [], items: [], comparison: [] })
    }
    if (path.includes('/registro/')) {
      recordReads++
      return json({ date: '2026-10-30', summary: [], meals: [{ mealId: 1, noteId: 1, noteVersion,
        status: 'REGISTRADA', noteText: 'pan', items: [], comparison: [] }] })
    }
    return json([])
  }))
  render(<MemoryRouter><AuthProvider><Routes>
    <Route path="/" element={<Login />} />
    <Route element={<PrivateRoute><AppLayout /></PrivateRoute>}>
      <Route path="/today" element={<TodayPage />} />
      <Route path="/hoy" element={<TodayPage />} />
      <Route path="/semana" element={<p>Otra pestaña</p>} />
    </Route>
  </Routes></AuthProvider></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Editar' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'mi borrador' } })
  noteVersion = 3
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Esta nota cambió')
  fireEvent.click(screen.getByRole('link', { name: 'Semana' }))
  await screen.findByText('Otra pestaña')
  fireEvent.click(screen.getByRole('link', { name: 'Hoy' }))
  await screen.findByRole('button', { name: 'Recargar' })
  expect(recordReads).toBe(2)
  expect(planReads).toBe(2)
  expect(screen.getByRole('textbox')).toHaveValue('mi borrador')
  // Otro dispositivo modifica la nota después de que la vista volvió a cargar.
  noteVersion = 4
  fireEvent.click(screen.getByRole('button', { name: 'Recargar' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Recargar' })).not.toBeInTheDocument())
  expect(recordReads).toBe(3)
  expect(planReads).toBe(3)
  expect(screen.getByRole('textbox')).toHaveValue('mi borrador')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await waitFor(() => expect(written).toEqual([2, 4]))
  expect(await screen.findByText('mi borrador', { selector: '.comida__texto' })).toBeInTheDocument()
})
