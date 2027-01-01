import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import * as users from '../api/users'
import { RequestPasswordResetPage, ResetPasswordPage } from './PasswordResetPage'

afterEach(() => vi.restoreAllMocks())

test('request responds generically, including after a failed attempt', async () => {
  const request = vi.spyOn(users, 'requestPasswordReset').mockRejectedValueOnce(new Error('Sin conexión')).mockResolvedValueOnce(undefined)
  render(<MemoryRouter><RequestPasswordResetPage /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.test' } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
  fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Si el email pertenece a una cuenta verificada')
  expect(request).toHaveBeenCalledWith('test@example.test')
})

test('reset requires confirmation and posts only valid token and password', async () => {
  const reset = vi.spyOn(users, 'resetPassword').mockResolvedValue(undefined)
  const token = 'a'.repeat(43)
  render(<MemoryRouter initialEntries={['/restablecer-contrasena#token=' + token]}><ResetPasswordPage /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Contraseña nueva'), { target: { value: 'Nueva9876!' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
  expect(screen.getByRole('alert')).toHaveTextContent('no coinciden')
  expect(reset).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Repetí la contraseña'), { target: { value: 'Nueva9876!' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Contraseña cambiada')
  expect(reset).toHaveBeenCalledWith(token, 'Nueva9876!')
})

test('missing token offers a fresh link without a password form', () => {
  render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>)
  expect(screen.getByRole('alert')).toHaveTextContent('no es válido')
  expect(screen.getByRole('link', { name: 'Pedir otro enlace' })).toHaveAttribute('href', '/recuperar-contrasena')
  expect(screen.queryByRole('button', { name: 'Cambiar contraseña' })).not.toBeInTheDocument()
})

test('la solicitud de enlace conserva el correo y evita envíos simultáneos', async () => {
  let reject!: (error: Error) => void
  const request = vi.spyOn(users, 'requestPasswordReset')
    .mockImplementationOnce(() => new Promise((_, r) => { reject = r }))
    .mockResolvedValueOnce(undefined)
  render(<MemoryRouter><RequestPasswordResetPage /></MemoryRouter>)
  const email = screen.getByLabelText('Email')
  fireEvent.change(email, { target: { value: 'uno@example.test' } })
  const form = email.closest('form')!
  act(() => {
    fireEvent.submit(form)
    fireEvent.submit(form)
  })
  expect(request).toHaveBeenCalledExactlyOnceWith('uno@example.test')
  expect(form).toHaveAttribute('aria-busy', 'true')
  expect(email).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Enviando…' })).toBeDisabled()
  reject(new Error('Sin conexión'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
  expect(form).toHaveAttribute('aria-busy', 'false')
  expect(email).not.toBeDisabled()
  expect(email).toHaveValue('uno@example.test')
  fireEvent.change(email, { target: { value: 'dos@example.test' } })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  fireEvent.submit(form)
  expect(await screen.findByRole('status')).toHaveTextContent('Si el email pertenece a una cuenta verificada')
  expect(request.mock.calls).toEqual([['uno@example.test'], ['dos@example.test']])
  fireEvent.click(screen.getByRole('button', { name: 'Volver a solicitar' }))
  expect(screen.getByLabelText('Email')).toHaveValue('dos@example.test')
})

test('el cambio de contraseña evita envíos simultáneos y conserva los campos si falla', async () => {
  let reject!: (error: Error) => void
  const reset = vi.spyOn(users, 'resetPassword')
    .mockImplementationOnce(() => new Promise((_, r) => { reject = r }))
    .mockResolvedValueOnce(undefined)
  const token = 'b'.repeat(43)
  render(<MemoryRouter initialEntries={['/restablecer-contrasena#token=' + token]}><ResetPasswordPage /></MemoryRouter>)
  const password = screen.getByLabelText('Contraseña nueva')
  const confirm = screen.getByLabelText('Repetí la contraseña')
  fireEvent.change(password, { target: { value: 'Prueba9876!' } })
  fireEvent.change(confirm, { target: { value: 'Prueba9876!' } })
  const form = password.closest('form')!
  act(() => {
    fireEvent.submit(form)
    fireEvent.submit(form)
  })
  expect(reset).toHaveBeenCalledExactlyOnceWith(token, 'Prueba9876!')
  expect(form).toHaveAttribute('aria-busy', 'true')
  expect(password).toBeDisabled()
  expect(confirm).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
  reject(new Error('Sin conexión'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
  expect(password).not.toBeDisabled()
  expect(confirm).not.toBeDisabled()
  expect(password).toHaveValue('Prueba9876!')
  expect(confirm).toHaveValue('Prueba9876!')
  fireEvent.change(password, { target: { value: 'Nueva9876!' } })
  fireEvent.change(confirm, { target: { value: 'Nueva9876!' } })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  fireEvent.submit(form)
  expect(await screen.findByRole('status')).toHaveTextContent('Contraseña cambiada')
  expect(reset.mock.calls).toEqual([[token, 'Prueba9876!'], [token, 'Nueva9876!']])
  expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Repetí la contraseña')).not.toBeInTheDocument()
})
