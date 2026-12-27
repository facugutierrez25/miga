import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import PlanImportSheet from './PlanImportSheet'
import { extractPdfText } from './extractPdfText'

vi.mock('./extractPdfText')
const extract = vi.mocked(extractPdfText)
const text = 'Comida: Cena\n1 PRO'
const file = new File(['%PDF-'], 'sintetico.pdf', { type: 'application/pdf' })
const setup = () => {
  const onSave = vi.fn()
  const onClose = vi.fn()
  render(<PlanImportSheet groups={[{ id: 1, name: 'Proteínas', abbreviation: 'PRO', displayOrder: 1, color: null }]}
    replacing busy={false} error={null} conflict={false} onSave={onSave} onClose={onClose} onDirtyChange={vi.fn()} onReload={vi.fn()} />)
  return { onSave, onClose }
}
const choose = () => fireEvent.change(screen.getByLabelText('Elegir PDF'), { target: { files: [file] } })
beforeEach(() => vi.resetAllMocks())

it('lee y deja editar el texto del PDF antes de revisar y confirmar', async () => {
  const { onSave } = setup()
  extract.mockResolvedValue(text)
  choose()
  await waitFor(() => expect(screen.getByLabelText('Texto de tu plan')).toHaveValue(text))
  expect(screen.getByLabelText('Elegir PDF')).toBeDisabled()
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Texto de tu plan'), { target: { value: 'Comida: Cena\n2 PRO' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar plan' }))
  expect(screen.getByRole('region', { name: 'Vista previa del plan' })).toHaveTextContent('2 Proteínas')
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar y reemplazar comidas' }))
  expect(onSave).toHaveBeenCalledWith([expect.objectContaining({ name: 'Cena', portions: { 1: 2 } })])
})

it('no reemplaza un borrador ya escrito', () => {
  setup()
  fireEvent.change(screen.getByLabelText('Texto de tu plan'), { target: { value: text } })
  expect(screen.getByLabelText('Elegir PDF')).toBeDisabled()
  choose()
  expect(extract).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Texto de tu plan')).toHaveValue(text)
})

it('cancelar una lectura ignora respuestas obsoletas y permite volver a elegir el mismo archivo', async () => {
  const { onSave } = setup()
  let resolve!: (value: string) => void
  extract.mockImplementationOnce(() => new Promise(r => { resolve = r }))
  choose()
  const signal = extract.mock.calls[0][1]
  expect(screen.getByRole('button', { name: 'Revisar plan' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar lectura' }))
  expect(signal.aborted).toBe(true)
  await act(async () => resolve(text))
  expect(screen.getByLabelText('Texto de tu plan')).toHaveValue('')
  extract.mockResolvedValueOnce(text)
  choose()
  await waitFor(() => expect(screen.getByLabelText('Texto de tu plan')).toHaveValue(text))
  expect(onSave).not.toHaveBeenCalled()
})

it('cerrar durante la lectura aborta sin guardar', () => {
  const { onClose, onSave } = setup()
  extract.mockImplementation(() => new Promise(() => {}))
  choose()
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(extract.mock.calls[0][1].aborted).toBe(true)
  expect(onClose).toHaveBeenCalledOnce()
  expect(onSave).not.toHaveBeenCalled()
})

it('permite pegar texto o reintentar tras error de PDF', async () => {
  setup()
  extract.mockRejectedValue(new Error('No pude leer el PDF.'))
  choose()
  expect(await screen.findByRole('alert')).toHaveTextContent('No pude leer el PDF.')
  expect(screen.getByLabelText('Elegir PDF')).toBeEnabled()
  expect(screen.getByLabelText('Texto de tu plan')).toBeEnabled()
})
