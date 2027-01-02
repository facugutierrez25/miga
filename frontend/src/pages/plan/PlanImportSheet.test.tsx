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
  expect(screen.getByLabelText('Elegir PDF')).toBeEnabled()
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Texto de tu plan'), { target: { value: 'Comida: Cena\n2 PRO' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar plan' }))
  expect(screen.getByRole('region', { name: 'Vista previa del plan' })).toHaveTextContent('2 Proteínas')
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar y reemplazar comidas' }))
  expect(onSave).toHaveBeenCalledWith([expect.objectContaining({ name: 'Cena', portions: { 1: 2 } })])
})

it('conserva el borrador hasta elegir explícitamente reemplazarlo por el nuevo PDF', async () => {
  const { onSave } = setup()
  const replacement = 'Comida: Almuerzo\n2 PRO'
  extract.mockResolvedValue(replacement)
  fireEvent.change(screen.getByLabelText('Texto de tu plan'), { target: { value: text } })
  expect(screen.getByLabelText('Elegir PDF')).toBeEnabled()
  choose()
  const confirm = await screen.findByRole('button', { name: 'Reemplazar texto' })
  expect(screen.getByRole('heading', { name: '¿Reemplazar el texto actual?' })).toHaveFocus()
  expect(screen.getByLabelText('Texto de tu plan')).toHaveValue(text)
  expect(screen.getByRole('button', { name: 'Revisar plan' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Conservar mi texto' }))
  expect(screen.getByLabelText('Texto de tu plan')).toHaveValue(text)
  expect(screen.getByLabelText('Texto de tu plan')).toHaveFocus()
  choose()
  await screen.findByRole('button', { name: 'Reemplazar texto' })
  fireEvent.click(screen.getByRole('button', { name: 'Reemplazar texto' }))
  expect(confirm).not.toBeInTheDocument()
  expect(screen.getByLabelText('Texto de tu plan')).toHaveValue(replacement)
  expect(screen.getByLabelText('Texto de tu plan')).toHaveFocus()
  expect(screen.queryByRole('region', { name: 'Vista previa del plan' })).not.toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()
})

it('un PDF de reemplazo fallido o cancelado no borra el texto existente', async () => {
  const { onSave } = setup()
  const replacement = 'Comida: Almuerzo\n2 PRO'
  const editor = screen.getByLabelText('Texto de tu plan')
  fireEvent.change(editor, { target: { value: text } })
  extract.mockRejectedValueOnce(new Error('No pude leer el PDF.'))
  choose()
  expect(await screen.findByRole('alert')).toHaveTextContent('No pude leer el PDF.')
  expect(editor).toHaveValue(text)
  expect(editor).toBeEnabled()
  let resolve!: (value: string) => void
  extract.mockImplementationOnce(() => new Promise(r => { resolve = r }))
  choose()
  expect(editor).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar lectura' }))
  expect(extract.mock.calls[1][1].aborted).toBe(true)
  await act(async () => resolve(replacement))
  expect(editor).toHaveValue(text)
  expect(editor).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Reemplazar texto' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Revisar plan' })).toBeEnabled()
  expect(onSave).not.toHaveBeenCalled()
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

it('permite ir a la línea con error y conserva la lista de errores al corregir el texto', () => {
  const { onSave } = setup()
  const source = 'Comida: Cena\n1 PRO\n200 g pollo\n1 Frutas'
  fireEvent.change(screen.getByLabelText('Texto de tu plan'), { target: { value: source } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar plan' }))
  const heading = screen.getByRole('heading', { name: 'Corregí estas líneas antes de continuar.' })
  expect(heading).toHaveFocus()
  const error = screen.getByRole('button', { name: /Línea 3:/ })
  fireEvent.click(error)
  const editor = screen.getByLabelText('Texto de tu plan') as HTMLTextAreaElement
  expect(editor).toHaveFocus()
  expect(editor.value.slice(editor.selectionStart, editor.selectionEnd)).toBe('200 g pollo')
  fireEvent.change(editor, { target: { value: 'Comida: Cena\n1 PRO\n1 Frutas' } })
  expect(screen.queryByRole('button', { name: /Línea 4:/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Línea 3:/ })).toBeInTheDocument()
  fireEvent.change(editor, { target: { value: text } })
  expect(screen.queryByText('Corregí estas líneas antes de continuar.')).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Vista previa del plan' })).not.toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Revisar plan' }))
  expect(screen.getByRole('heading', { name: 'Revisá las comidas antes de guardar' })).toHaveFocus()
})

it('volver desde la revisión devuelve el foco al texto conservando lo escrito', () => {
  const { onSave } = setup()
  fireEvent.change(screen.getByLabelText('Texto de tu plan'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar plan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar texto' }))
  expect(screen.getByLabelText('Texto de tu plan')).toHaveFocus()
  expect(screen.getByLabelText('Texto de tu plan')).toHaveValue(text)
  expect(onSave).not.toHaveBeenCalled()
})
