import { render, fireEvent, screen, waitFor } from '@testing-library/react'
import { expect, test, vi, beforeEach } from 'vitest'
import FeedbackPanel from './FeedbackPanel'
import { sendFeedback } from '../api/feedback'

vi.mock('../api/feedback')
beforeEach(() => vi.resetAllMocks())

test('no envía sin descripción y confirma después del envío', async () => {
  vi.mocked(sendFeedback).mockResolvedValue(undefined)
  const close = vi.fn()
  render(<FeedbackPanel token="synthetic" onClose={close} />)
  const submit = screen.getByRole('button', { name: 'Enviar comentario' })
  expect(submit).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Contanos un poco más'), { target: { value: '  No carga la pantalla  ' } })
  fireEvent.click(submit)
  await waitFor(() => expect(sendFeedback).toHaveBeenCalledWith('synthetic', 'BUG', 'No carga la pantalla'))
  expect(await screen.findByRole('status')).toHaveTextContent('Recibimos tu comentario')
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(close).toHaveBeenCalledTimes(1)
})

test('conserva la mejora escrita cuando el servidor falla y permite reintentar', async () => {
  vi.mocked(sendFeedback).mockRejectedValueOnce(new Error('Sin conexión')).mockResolvedValueOnce(undefined)
  render(<FeedbackPanel token="synthetic" onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('radio', { name: 'Sugerir una mejora' }))
  const textarea = screen.getByLabelText('Contanos un poco más')
  fireEvent.change(textarea, { target: { value: 'Me gustaría ver más equivalencias' } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar comentario' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
  expect(textarea).toHaveValue('Me gustaría ver más equivalencias')
  fireEvent.click(screen.getByRole('button', { name: 'Enviar comentario' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Recibimos tu comentario')
  expect(sendFeedback).toHaveBeenLastCalledWith('synthetic', 'SUGGESTION', 'Me gustaría ver más equivalencias')
})

test('no duplica envíos mientras espera', async () => {
  let resolve!: () => void
  vi.mocked(sendFeedback).mockReturnValue(new Promise<void>(r => { resolve = r }))
  render(<FeedbackPanel token="synthetic" onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Contanos un poco más'), { target: { value: 'Error al abrir' } })
  const submit = screen.getByRole('button', { name: 'Enviar comentario' })
  fireEvent.click(submit)
  expect(screen.getByRole('button', { name: 'Enviando…' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
  fireEvent.click(submit)
  expect(sendFeedback).toHaveBeenCalledTimes(1)
  resolve()
  await screen.findByRole('status')
})
