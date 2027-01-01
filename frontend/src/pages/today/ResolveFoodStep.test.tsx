import {
  mockGetMyPlan,
  mockGetDayRecord,
  proteinGroups,
  planWithMeal,
  emptyDay,
  renderToday,
  removableItems,
  setupRemoval,
  openDetails,
  unknownFood,
  openResolution,
  mockResolution,
} from './test-utils'
import { screen, waitFor, fireEvent, within, act } from '@testing-library/react'
import { vi, test, expect } from 'vitest'
import { searchCatalog } from '../../api/planRules'
import * as recordsApi from '../../api/records'
test('cuenta y separa los alimentos sin reconocer del resumen', async () => {
  setupRemoval([unknownFood, { ...removableItems[0], countsFlexible: false, uncertain: true }])
  renderToday()
  expect(await screen.findByRole('button', { name: 'Así lo entendí' })).toBeInTheDocument()
  await openDetails()
  expect(screen.getByText('Sin reconocer: no suma porciones')).toBeVisible()
  expect(screen.getAllByText('«milanesa rara»')[0]).toBeInTheDocument()
  expect(screen.getByText('cantidad estimada')).toHaveClass('tag')
})

test('resuelve por catálogo y deshace restaurando el aviso', async () => {
  const resolved = mockResolution()
  vi.mocked(searchCatalog).mockResolvedValue([{ uid: 'milanesa', alcance: 'CATALOGO', alimento: 'Milanesa', sinonimos: [], tipo: 'NORMAL', groupUid: null, textoRegla: '1 porción', ajustadoPorUid: null }])
  await openResolution()
  expect(screen.getByRole('heading', { name: '¿Qué es «milanesa rara»?' })).toBeVisible()
  fireEvent.click(await screen.findByRole('button', { name: 'Es esto: Milanesa' }))
  await waitFor(() => expect(recordsApi.resolveItem).toHaveBeenCalledWith('tok', expect.any(String), 501, { kind: 'SAME_AS', ruleUid: 'milanesa', remember: true }))
  const notice = await screen.findByText('«milanesa rara»: cuenta como Milanesa. Se usará en próximas comidas.')
  expect(notice).toHaveAttribute('role', 'status')
  expect(within(notice).queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  vi.mocked(recordsApi.undoResolveItem).mockImplementation(async () => {
    mockGetDayRecord.mockResolvedValue({ ...emptyDay, meals: [{ mealId: 1, status: 'REGISTRADA' as const, noteId: 3, noteVersion: 7, noteText: 'nota', items: [unknownFood], comparison: [] }] })
    return { status: 'REGISTRADA' as const, replacedItemIds: [resolved.id], items: [unknownFood] }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
  expect(await screen.findByText('Corrección deshecha.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Así lo entendí' })).toHaveFocus()
  expect(recordsApi.undoResolveItem).toHaveBeenCalledWith('tok', expect.any(String), { occurrenceId: 'occ', ruleUid: 'rule' })
  expect(screen.getByRole('button', { name: 'Decime qué es «milanesa rara»' })).toBeInTheDocument()
})

test('resuelve dos grupos con porciones', async () => {
  mockResolution()
  setupRemoval([unknownFood])
  mockGetMyPlan.mockResolvedValue({ ...planWithMeal, foodGroups: [...proteinGroups, { id: 2, name: 'Cereales', abbreviation: 'CER', displayOrder: 2, color: null }] })
  renderToday()
  await openDetails()
  fireEvent.click(screen.getByRole('button', { name: 'Decime qué es «milanesa rara»' }))
  fireEvent.click(screen.getByRole('button', { name: 'Elegir grupos y porciones' }))
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar grupo' }))
  fireEvent.change(screen.getByLabelText('Porciones 2'), { target: { value: '1.5' } })
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Guardar$/ }))
  await waitFor(() => expect(recordsApi.resolveItem).toHaveBeenCalledWith('tok', expect.any(String), 501, { kind: 'GROUPS', groups: [{ foodGroupId: 1, portions: 1 }, { foodGroupId: 2, portions: 1.5 }], remember: true }))
})

test('muestra error y vuelve con foco mediante volver y Escape', async () => {
  vi.mocked(searchCatalog).mockResolvedValue([])
  vi.mocked(recordsApi.resolveItem).mockRejectedValue(new Error('error'))
  await openResolution()
  fireEvent.click(screen.getByRole('button', { name: 'Comida flexible' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar. Probá de nuevo.')
  fireEvent.click(screen.getByRole('button', { name: 'Volver a Así lo entendí' }))
  expect(screen.getByRole('button', { name: 'Decime qué es «milanesa rara»' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Decime qué es «milanesa rara»' }))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.getByRole('button', { name: 'Decime qué es «milanesa rara»' })).toHaveFocus()
})


test.each([['Comida flexible', 'FLEXIBLE'], ['No cuenta', 'NOT_COUNTED']])('resuelve %s sin recordar', async (label, kind) => {
  mockResolution()
  await openResolution()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Usar siempre' }))
  fireEvent.click(screen.getByRole('button', { name: label }))
  await waitFor(() => expect(recordsApi.resolveItem).toHaveBeenCalledWith('tok', expect.any(String), 501, { kind, remember: false }))
  expect(await screen.findByText(/«milanesa rara»:.*Solo esta comida\./)).not.toHaveTextContent('Se usará en próximas comidas')
})

test('permite decidir si recordar antes de elegir una coincidencia', async () => {
  mockResolution()
  vi.mocked(searchCatalog).mockResolvedValue([
    { uid: 'milanesa', alcance: 'CATALOGO', alimento: 'Milanesa', sinonimos: [], tipo: 'NORMAL', groupUid: null, textoRegla: '1 porción', ajustadoPorUid: null },
    { uid: 'pollo', alcance: 'CATALOGO', alimento: 'Pollo', sinonimos: [], tipo: 'NORMAL', groupUid: null, textoRegla: '2 porciones', ajustadoPorUid: null },
  ])
  await openResolution()
  const remember = screen.getByRole('checkbox', { name: 'Usar siempre' })
  const actions = await screen.findAllByRole('button', { name: /Es esto/ })
  expect(remember.compareDocumentPosition(actions[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(remember).toHaveAccessibleDescription('Se guarda en Tus alimentos.')
  fireEvent.click(remember)
  expect(remember).toHaveAccessibleDescription('Solo esta comida.')
  fireEvent.click(screen.getByRole('button', { name: 'Es esto: Milanesa' }))
  await waitFor(() => expect(recordsApi.resolveItem).toHaveBeenCalledWith('tok', expect.any(String), 501, { kind: 'SAME_AS', ruleUid: 'milanesa', remember: false }))
})

test('al corregir, reintenta el catálogo sin perder la búsqueda ni la selección de recordar', async () => {
  vi.mocked(searchCatalog).mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce([
    { uid: 'milanesa', alcance: 'CATALOGO', alimento: 'Milanesa', sinonimos: [], tipo: 'NORMAL', groupUid: null, textoRegla: '90.000 g = 1 porcion', ajustadoPorUid: null },
  ])
  mockResolution()
  await openResolution()
  const remember = screen.getByRole('checkbox', { name: 'Usar siempre' })
  fireEvent.click(remember)
  expect(await screen.findByText('No se pudo buscar. Intentá de nuevo.')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Volver a buscar' }))
  const result = await screen.findByRole('button', { name: 'Es esto: Milanesa' })
  expect(screen.getByText('90 g = 1 porción')).toBeVisible()
  expect(remember).not.toBeChecked()
  fireEvent.click(result)
  await waitFor(() => expect(recordsApi.resolveItem).toHaveBeenCalledWith('tok', expect.any(String), 501, { kind: 'SAME_AS', ruleUid: 'milanesa', remember: false }))
})

test('al fallar Deshacer, informa la acción que falló y permite reintentar', async () => {
  mockResolution()
  vi.mocked(searchCatalog).mockResolvedValue([])
  await openResolution()
  fireEvent.click(screen.getByRole('button', { name: 'Comida flexible' }))
  const undo = await screen.findByRole('button', { name: 'Deshacer' })
  vi.mocked(recordsApi.undoResolveItem).mockRejectedValueOnce(new Error('sin red'))
  fireEvent.click(undo)
  expect(await screen.findByText('No se pudo deshacer. Probá de nuevo.')).toBeVisible()
  expect(undo).toBeEnabled()
  expect(screen.getByText('«milanesa rara»: comida flexible. Se usará en próximas comidas.')).toBeVisible()
})

test('al resolver desde Hoy, Cerrar devuelve el foco a Así lo entendí si el disparador desapareció', async () => {
  mockResolution()
  setupRemoval([unknownFood])
  vi.mocked(searchCatalog).mockResolvedValue([])
  renderToday()
  const trigger = await screen.findByRole('button', { name: 'Decime qué es' })
  fireEvent.click(trigger)
  expect(screen.getByRole('heading', { name: '¿Qué es «milanesa rara»?' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Comida flexible' }))
  expect(await screen.findByText('«milanesa rara»: comida flexible. Se usará en próximas comidas.')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Así lo entendí' })).toHaveFocus()
  expect(trigger).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(screen.getByRole('button', { name: 'Así lo entendí' })).toHaveFocus()
})

test('al volver sin resolver desde Hoy, devuelve primero el foco a la opción y luego al disparador', async () => {
  setupRemoval([unknownFood])
  renderToday()
  const trigger = await screen.findByRole('button', { name: 'Decime qué es' })
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: 'Volver a Así lo entendí' }))
  expect(screen.getByRole('button', { name: 'Decime qué es «milanesa rara»' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(trigger).toHaveFocus()
})

test('serializa dos correcciones simultáneas y permite reintentar sin perder la elección', async () => {
  mockResolution()
  vi.mocked(searchCatalog).mockResolvedValue([])
  let reject!: (error: Error) => void
  vi.mocked(recordsApi.resolveItem).mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
  await openResolution()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Usar siempre' }))
  const flexible = screen.getByRole('button', { name: 'Comida flexible' })
  const notCounted = screen.getByRole('button', { name: 'No cuenta' })
  act(() => { flexible.click(); notCounted.click() })
  expect(recordsApi.resolveItem).toHaveBeenCalledTimes(1)
  expect(recordsApi.resolveItem).toHaveBeenLastCalledWith('tok', expect.any(String), 501, { kind: 'FLEXIBLE', remember: false })
  expect(notCounted).toBeDisabled()
  await act(async () => reject(new Error('Sin conexión')))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
  expect(screen.getByRole('checkbox', { name: 'Usar siempre' })).not.toBeChecked()
  expect(flexible).toBeEnabled()
  fireEvent.click(flexible)
  expect(await screen.findByText('«milanesa rara»: comida flexible. Solo esta comida.')).toBeVisible()
  expect(recordsApi.resolveItem).toHaveBeenCalledTimes(2)
})

test('Deshacer no repite la solicitud y conserva el botón si falla', async () => {
  const resolved = mockResolution()
  vi.mocked(searchCatalog).mockResolvedValue([])
  await openResolution()
  fireEvent.click(screen.getByRole('button', { name: 'Comida flexible' }))
  const undo = await screen.findByRole('button', { name: 'Deshacer' })
  let reject!: (error: Error) => void
  vi.mocked(recordsApi.undoResolveItem).mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
  act(() => { undo.click(); undo.click() })
  expect(recordsApi.undoResolveItem).toHaveBeenCalledTimes(1)
  expect(undo).toBeDisabled()
  await act(async () => reject(new Error('Sin conexión')))
  expect(await screen.findByText('No se pudo deshacer. Probá de nuevo.')).toBeVisible()
  expect(undo).toBeEnabled()
  vi.mocked(recordsApi.undoResolveItem).mockResolvedValue({ status: 'REGISTRADA', replacedItemIds: [resolved.id], items: [unknownFood] })
  fireEvent.click(undo)
  expect(await screen.findByText('Corrección deshecha.')).toBeVisible()
  expect(recordsApi.undoResolveItem).toHaveBeenCalledTimes(2)
})
