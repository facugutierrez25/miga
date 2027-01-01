import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import * as users from '../api/users'
import VerifyEmailPage from './VerifyEmailPage'

afterEach(() => vi.restoreAllMocks())

test('anuncia el error de reenvío y permite reintentar', async () => {
  vi.spyOn(users, 'resendVerification')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(undefined)
  render(
    <MemoryRouter initialEntries={[{ pathname: '/verificar-email', state: { email: 'user@miga.uy' } }]}>
      <VerifyEmailPage />
    </MemoryRouter>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Reenviar link' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo reenviar')
  fireEvent.click(screen.getByRole('button', { name: 'Reenviar link' }))
  expect(await screen.findByText('Listo, revisá tu bandeja de entrada.')).toHaveAttribute('role', 'status')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('mantiene un título y anuncia la verificación en curso', () => {
  vi.spyOn(users, 'verifyEmail').mockReturnValue(new Promise(() => {}))
  render(
    <MemoryRouter initialEntries={['/verificar-email?token=token']}>
      <VerifyEmailPage />
    </MemoryRouter>
  )
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Verificá tu email')
  expect(screen.getByRole('status')).toHaveTextContent('Verificando tu email')
})

test.each(['pendiente', 'expirado'])('el reenvío %s no se duplica y conserva el email si falla', async scenario => {
  let reject!: (error: Error) => void
  const resend = vi.spyOn(users, 'resendVerification')
    .mockImplementationOnce(() => new Promise((_, r) => { reject = r }))
    .mockResolvedValueOnce(undefined)
  vi.spyOn(users, 'verifyEmail').mockRejectedValue(new Error('expired'))
  render(
    <MemoryRouter initialEntries={[{ pathname: '/verificar-email', search: scenario === 'expirado' ? '?token=expired' : '', state: { email: 'uno@example.test' } }]}>
      <VerifyEmailPage />
    </MemoryRouter>
  )
  const email = await screen.findByLabelText('Email')
  const form = email.closest('form')!
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect(resend).toHaveBeenCalledExactlyOnceWith('uno@example.test')
  expect(form).toHaveAttribute('aria-busy', 'true')
  expect(email).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Enviando…' })).toBeDisabled()
  reject(new Error('offline'))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo reenviar')
  expect(email).not.toBeDisabled()
  expect(form).toHaveAttribute('aria-busy', 'false')
  expect(email).toHaveValue('uno@example.test')
  fireEvent.change(email, { target: { value: 'dos@example.test' } })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  fireEvent.submit(form)
  expect(await screen.findByText('Listo, revisá tu bandeja de entrada.')).toHaveAttribute('role', 'status')
  expect(resend.mock.calls).toEqual([['uno@example.test'], ['dos@example.test']])
})
