import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import * as users from '../api/users'
import LoginPage from './LoginPage'

vi.mock('../auth/authTypes', () => ({ useAuth: () => ({ login: vi.fn(), sessionExpired: false }) }))
afterEach(() => vi.restoreAllMocks())

test('anuncia el fallo de reenvío y el éxito al reintentar', async () => {
  vi.spyOn(users, 'login').mockRejectedValue(new Error('EMAIL_NOT_VERIFIED'))
  vi.spyOn(users, 'resendVerification')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(undefined)
  render(<MemoryRouter><LoginPage /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@miga.uy' } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Reenviar link de verificación' }))
  expect(await screen.findByText('No se pudo reenviar el link. Probá de nuevo.')).toHaveAttribute('role', 'alert')
  fireEvent.click(screen.getByRole('button', { name: 'Reenviar link de verificación' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Link reenviado')
})

test('mantiene los datos del intento y no duplica el inicio de sesión', async () => {
  let reject!: (error: Error) => void
  const request = vi.spyOn(users, 'login').mockImplementationOnce(() => new Promise((_, r) => { reject = r }))
    .mockRejectedValueOnce(new Error('Email o contraseña incorrectos.'))
  render(<MemoryRouter><LoginPage /></MemoryRouter>)
  const email = screen.getByLabelText('Email')
  const password = screen.getByLabelText('Contraseña')
  fireEvent.change(email, { target: { value: 'uno@example.test' } })
  fireEvent.change(password, { target: { value: 'test-password' } })
  const form = email.closest('form')!
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect(request).toHaveBeenCalledTimes(1)
  expect(form).toHaveAttribute('aria-busy', 'true')
  expect(email).toBeDisabled()
  expect(password).toBeDisabled()
  reject(new Error('Sin conexión'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
  expect(email).not.toBeDisabled()
  expect(email).toHaveValue('uno@example.test')
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Email o contraseña incorrectos'))
  expect(request).toHaveBeenCalledTimes(2)
})

test('no ofrece reenviar para otro email sin comprobarlo primero', async () => {
  vi.spyOn(users, 'login').mockRejectedValue(new Error('EMAIL_NOT_VERIFIED'))
  const resend = vi.spyOn(users, 'resendVerification').mockResolvedValue(undefined)
  render(<MemoryRouter><LoginPage /></MemoryRouter>)
  const email = screen.getByLabelText('Email')
  fireEvent.change(email, { target: { value: 'uno@example.test' } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'test-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
  await screen.findByRole('button', { name: 'Reenviar link de verificación' })
  fireEvent.change(email, { target: { value: 'dos@example.test' } })
  expect(screen.queryByRole('button', { name: 'Reenviar link de verificación' })).not.toBeInTheDocument()
  expect(screen.queryByText('Verificá tu email antes de ingresar.')).not.toBeInTheDocument()
  expect(resend).not.toHaveBeenCalled()
})

test('el reenvío en curso no permite otro intento de login ni cambiar email', async () => {
  const login = vi.spyOn(users, 'login').mockRejectedValue(new Error('EMAIL_NOT_VERIFIED'))
  let finish!: () => void
  const resend = vi.spyOn(users, 'resendVerification').mockImplementation(() => new Promise(resolve => { finish = resolve }))
  render(<MemoryRouter><LoginPage /></MemoryRouter>)
  const email = screen.getByLabelText('Email')
  fireEvent.change(email, { target: { value: 'uno@example.test' } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'test-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
  const button = await screen.findByRole('button', { name: 'Reenviar link de verificación' })
  fireEvent.click(button)
  fireEvent.submit(email.closest('form')!)
  expect(login).toHaveBeenCalledTimes(1)
  expect(resend).toHaveBeenCalledExactlyOnceWith('uno@example.test')
  expect(email).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeDisabled()
  finish()
  expect(await screen.findByRole('status')).toHaveTextContent('Link reenviado')
  expect(email).not.toBeDisabled()
  fireEvent.change(email, { target: { value: 'dos@example.test' } })
  expect(screen.queryByText('Link reenviado, revisá tu bandeja.')).not.toBeInTheDocument()
})
