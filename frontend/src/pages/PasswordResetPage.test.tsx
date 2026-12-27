import { render, screen, fireEvent } from '@testing-library/react'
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
