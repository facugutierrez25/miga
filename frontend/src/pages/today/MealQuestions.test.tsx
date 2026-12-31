import { mockGetMyPlan, mockGetDayRecord, planWithMeal, renderToday, openNote } from './test-utils'
import { act, screen, fireEvent, within } from '@testing-library/react'
import { vi, test, expect } from 'vitest'
import * as recordsApi from '../../api/records'

test.each([true, false])('responde si el catálogo cuenta como flexible desde Hoy (%s)', async flexible => {
  const item: recordsApi.EntryItemDto = { id: 7, food: 'jamón', quantity: 60, unit: 'g',
    foodGroupId: 1, portions: 1, origin: 'REGLA', countsFlexible: false, uncertain: false, ruleType: 'PREGUNTAR', ruleSource: 'CATALOGO' }
  const updated = { ...item, ruleType: flexible ? 'FLEXIBLE' as const : 'NORMAL' as const, ruleSource: 'USUARIO' as const }
  vi.mocked(recordsApi.answerFlexible).mockResolvedValue({ replacedItemIds: [7], items: [updated],
    status: flexible ? 'FLEXIBLE' : 'REGISTRADA' })
  mockGetMyPlan.mockResolvedValue(planWithMeal)
  mockGetDayRecord.mockResolvedValue({ date: '2025-01-01', summary: [], meals: [{ mealId: 1,
    status: 'PREGUNTAR', noteId: 1, noteText: '60 g jamón', noteVersion: 1, items: [item], comparison: [] }] })
  renderToday()
  await openNote()
  expect(screen.getByText('¿Tu plan cuenta «jamón» como comida flexible?')).toBeInTheDocument()
  mockGetDayRecord.mockResolvedValue({ date: '2025-01-01', summary: [], meals: [{ mealId: 1,
    status: flexible ? 'FLEXIBLE' : 'REGISTRADA', noteId: 1, noteText: '60 g jamón', noteVersion: 1,
    items: [updated], comparison: [] }] })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: flexible ? 'Sí, jamón cuenta como comida flexible' : 'No, jamón no cuenta como comida flexible' })) })
  expect(recordsApi.answerFlexible).toHaveBeenCalledWith('tok', expect.any(String), 7, flexible)
  expect(screen.queryByText('¿Tu plan cuenta «jamón» como comida flexible?')).not.toBeInTheDocument()
})
test.each([true, false])('responde antes de guardar y reconcilia o revierte la pregunta: %s', async success => {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const request = vi.mocked(recordsApi.saveAnswer).mockReturnValue(new Promise<void>((res, rej) => { resolve = res; reject = rej }))
  mockGetMyPlan.mockResolvedValue(planWithMeal)
  const day = {
    date: '2025-01-01', summary: [],
    meals: [{ mealId: 1, status: 'PREGUNTAR' as const, noteId: 1, noteText: 'leche', noteVersion: 1, items: [],
      comparison: [{ foodGroupId: 1, name: 'Proteínas', expected: 1, recorded: 0, status: 'PREGUNTAR' }] }],
  }
  mockGetDayRecord.mockResolvedValue(day)
  renderToday()
  await openNote()
  fireEvent.click(screen.getByRole('button', { name: 'Sí, comí Proteínas' }))
  expect(screen.queryByRole('button', { name: 'Sí, comí Proteínas' })).not.toBeInTheDocument()
  expect(request).toHaveBeenCalledTimes(1)
  if (success) mockGetDayRecord.mockResolvedValue({ ...day, meals: [{ ...day.meals[0], comparison: [] }] })
  await act(async () => { if (success) resolve(); else reject(new Error('offline')) })
  if (success) {
    expect(screen.queryByRole('button', { name: 'Sí, comí Proteínas' })).not.toBeInTheDocument()
    expect(mockGetDayRecord).toHaveBeenCalledTimes(2)
  } else {
    expect(screen.getByRole('button', { name: 'Sí, comí Proteínas' })).toBeEnabled()
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo guardar la respuesta')
  }
})

test('identifica cada respuesta por su grupo cuando hay varias preguntas', async () => {
  mockGetMyPlan.mockResolvedValue(planWithMeal)
  mockGetDayRecord.mockResolvedValue({
    date: '2025-01-01', summary: [], meals: [{ mealId: 1, status: 'PREGUNTAR', noteId: 1,
      noteText: 'leche y pan', noteVersion: 1, items: [], comparison: [
        { foodGroupId: 1, name: 'Proteínas', expected: 1, recorded: 0, status: 'PREGUNTAR' },
        { foodGroupId: 2, name: 'Cereales', expected: 1, recorded: 0, status: 'PREGUNTAR' },
      ] }],
  })
  renderToday()
  await openNote()
  const protein = screen.getByRole('group', { name: '¿Comiste Proteínas?' })
  const cereal = screen.getByRole('group', { name: '¿Comiste Cereales?' })
  expect(within(protein).getByRole('button', { name: 'Sí, comí Proteínas' })).toHaveTextContent('Sí')
  expect(within(cereal).getByRole('button', { name: 'No, no comí Cereales' })).toHaveTextContent('No')
  vi.mocked(recordsApi.saveAnswer).mockResolvedValue(undefined)
  await act(async () => fireEvent.click(within(cereal).getByRole('button', { name: 'No, no comí Cereales' })))
  expect(recordsApi.saveAnswer).toHaveBeenCalledWith('tok', expect.any(String), 1, { foodGroupId: 2, consumed: false })
})

test('evita responder otra pregunta mientras se actualiza la comparación de la primera', async () => {
  const day: recordsApi.DayRecordDto = {
    date: '2025-01-01', summary: [], meals: [{ mealId: 1, status: 'PREGUNTAR', noteId: 1,
      noteText: 'leche y pan', noteVersion: 1, items: [], comparison: [
        { foodGroupId: 1, name: 'Proteínas', expected: 1, recorded: 0, status: 'PREGUNTAR' },
        { foodGroupId: 2, name: 'Cereales', expected: 1, recorded: 0, status: 'PREGUNTAR' },
      ] }],
  }
  let finishReload!: (value: recordsApi.DayRecordDto) => void
  mockGetMyPlan.mockResolvedValue(planWithMeal)
  mockGetDayRecord.mockResolvedValueOnce(day).mockReturnValueOnce(new Promise(resolve => { finishReload = resolve }))
  vi.mocked(recordsApi.saveAnswer).mockResolvedValue(undefined)
  renderToday()
  await openNote()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sí, comí Proteínas' })))
  expect(mockGetDayRecord).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('button', { name: 'Sí, comí Proteínas' })).not.toBeInTheDocument()
  const cereal = screen.getByRole('button', { name: 'No, no comí Cereales' })
  expect(cereal).toBeDisabled()
  fireEvent.click(cereal)
  expect(recordsApi.saveAnswer).toHaveBeenCalledTimes(1)
  await act(async () => finishReload({ ...day, meals: [{ ...day.meals[0], comparison: [day.meals[0].comparison[1]] }] }))
  expect(cereal).toBeEnabled()
  mockGetDayRecord.mockResolvedValue({ ...day, meals: [{ ...day.meals[0], comparison: [] }] })
  await act(async () => fireEvent.click(cereal))
  expect(recordsApi.saveAnswer).toHaveBeenCalledTimes(2)
  expect(recordsApi.saveAnswer).toHaveBeenLastCalledWith('tok', expect.any(String), 1, { foodGroupId: 2, consumed: false })
})

test('si sólo falla la recarga, conserva la respuesta guardada y permite reintentar', async () => {
  const day: recordsApi.DayRecordDto = {
    date: '2025-01-01', summary: [], meals: [{ mealId: 1, status: 'PREGUNTAR', noteId: 1,
      noteText: 'leche y pan', noteVersion: 1, items: [], comparison: [
        { foodGroupId: 1, name: 'Proteínas', expected: 1, recorded: 0, status: 'PREGUNTAR' },
        { foodGroupId: 2, name: 'Cereales', expected: 1, recorded: 0, status: 'PREGUNTAR' },
      ] }],
  }
  mockGetMyPlan.mockResolvedValue(planWithMeal)
  mockGetDayRecord.mockResolvedValueOnce(day).mockRejectedValueOnce(new Error('sin red'))
  vi.mocked(recordsApi.saveAnswer).mockResolvedValue(undefined)
  renderToday()
  await openNote()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sí, comí Proteínas' })))
  expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Sí, comí Proteínas' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'No, no comí Cereales' })).toBeEnabled()
  expect(screen.queryByText('No se pudo guardar la respuesta. Intentá de nuevo.')).not.toBeInTheDocument()
  mockGetDayRecord.mockResolvedValue({ ...day, meals: [{ ...day.meals[0], comparison: [day.meals[0].comparison[1]] }] })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })))
  expect(mockGetDayRecord).toHaveBeenCalledTimes(3)
  expect(recordsApi.saveAnswer).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('button', { name: 'Sí, comí Proteínas' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'No, no comí Cereales' })).toBeEnabled()
})
