import { readFileSync } from 'node:fs'
import { mockGetMyPlan, mockGetDayRecord, mockGetSuggestions, mockSaveNote, mockDeleteNote, proteinGroups, emptyDay, dayWithNote } from './test-utils'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import AppLayout from '../../components/AppLayout'
import { useAuth } from '../../auth/authTypes'
import { expect, test, vi, afterEach } from 'vitest'
import TodayPage from '../TodayPage'

const meals = ['Desayuno', 'Almuerzo', 'Merienda', 'Cena', 'Extra'].map((name, index) => ({
  id: index + 1, name, displayOrder: index, suggestedTime: ['08:00', '13:00', '17:00', '23:00', undefined][index],
  portions: index === 4 ? [] : [{ foodGroupId: 1, portions: 1 }],
}))

test('reconcilia el borrador si el guardado termina con otra comida abierta', async () => {
  const saved = { status: 'REGISTRADA' as const, noteId: 1, version: 4, text: 'leche', date: '2026-11-09', mealId: 4, items: [], entries: [], comparison: [] }
  let resolveSave!: (value: typeof saved) => void
  mockSaveNote.mockReturnValueOnce(new Promise(resolve => { resolveSave = resolve }))
  setup()
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'leche' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(mockSaveNote).toHaveBeenLastCalledWith('tok', saved.date, 4, 'leche', null)
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  await act(async () => { resolveSave(saved) })
  fireEvent.click(screen.getByRole('button', { name: /^Cena, 23:00:/ }))
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.getByText('leche')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
  expect(screen.getByRole('textbox')).toHaveValue('leche')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'leche y pan' } })
  mockSaveNote.mockResolvedValueOnce({ ...saved, version: 5, text: 'leche y pan' })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  expect(mockSaveNote).toHaveBeenLastCalledWith('tok', saved.date, 4, 'leche y pan', 4)
  await screen.findByRole('button', { name: 'Editar' })
})
test('limpia el borrador al volver sin editar antes de que termine el guardado', async () => {
  const saved = { status: 'REGISTRADA' as const, noteId: 1, version: 4, text: 'A', date: '2026-11-09', mealId: 4, items: [], entries: [], comparison: [] }
  let resolveSave!: (value: typeof saved) => void
  mockSaveNote.mockReturnValueOnce(new Promise(resolve => { resolveSave = resolve }))
  setup()
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'A' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  fireEvent.click(screen.getByRole('button', { name: /^Cena, 23:00:/ }))
  expect(screen.getByRole('textbox')).toHaveValue('A')
  await act(async () => { resolveSave(saved) })
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Guardar/ })).not.toBeInTheDocument()
  expect(screen.getByText('A')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Editar' })).toBeVisible()

  // Al remontar, el borrador compartido también debe seguir limpio.
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  fireEvent.click(screen.getByRole('button', { name: /^Cena, 23:00:/ }))
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.getByText('A')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Editar' })).toBeVisible()
})

test.each([false, true])('conserva las ediciones al volver a una comida con un guardado pendiente (remontar: %s)', async remount => {
  const saved = { status: 'REGISTRADA' as const, noteId: 1, version: 4, text: 'A', date: '2026-11-09', mealId: 4, items: [], entries: [], comparison: [] }
  let resolveSave!: (value: typeof saved) => void
  mockSaveNote.mockReturnValueOnce(new Promise(resolve => { resolveSave = resolve }))
  setup()
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'A' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(mockSaveNote).toHaveBeenLastCalledWith('tok', saved.date, 4, 'A', null)
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  fireEvent.click(screen.getByRole('button', { name: /^Cena, 23:00:/ }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'AB' } })
  await act(async () => { resolveSave(saved) })
  expect(screen.getByRole('textbox')).toHaveValue('AB')
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled()
  if (remount) {
    // El borrador compartido también debe seguir sucio al volver a montar.
    fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
    fireEvent.click(screen.getByRole('button', { name: /^Cena, 23:00:/ }))
    expect(screen.getByRole('textbox')).toHaveValue('AB')
  }
  mockSaveNote.mockResolvedValueOnce({ ...saved, version: 5, text: 'AB' })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  expect(mockSaveNote).toHaveBeenLastCalledWith('tok', saved.date, 4, 'AB', 4)
  await screen.findByRole('button', { name: 'Editar' })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test.each([false, true])('reconcilia el borrador si el borrado termina con otra comida abierta (edición posterior: %s)', async editAfterDelete => {
  mockGetDayRecord.mockResolvedValue({ ...dayWithNote, date: '2026-11-09', meals: [{ ...dayWithNote.meals[0], mealId: 4 }] })
  let resolveDelete!: (version: number) => void
  mockDeleteNote.mockReturnValueOnce(new Promise(resolve => { resolveDelete = resolve }))
  setup()
  fireEvent.click(await screen.findByRole('button', { name: /^Cena, 23:00:/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'edición antes de borrar' } })
  fireEvent.click(screen.getByRole('button', { name: 'Borrar lo anotado' }))
  fireEvent.click(screen.getByRole('button', { name: /^Borrar$/ }))
  expect(mockDeleteNote).toHaveBeenLastCalledWith('tok', '2026-11-09', 4, 3)
  if (editAfterDelete) {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'edición posterior' } })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  await act(async () => { resolveDelete(4) })
  fireEvent.click(screen.getByRole('button', { name: /^Cena, 23:00:/ }))
  expect(screen.getByRole('textbox')).toHaveValue(editAfterDelete ? 'edición posterior' : '')
  if (!editAfterDelete) {
    // La edición anterior no resucita como borrador sin guardar al remontar.
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    expect(screen.queryByText('leche y pan')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'nota nueva' } })
  }
  const text = editAfterDelete ? 'edición posterior' : 'nota nueva'
  mockSaveNote.mockResolvedValueOnce({ status: 'REGISTRADA', noteId: 1, version: 5, text, date: '2026-11-09', mealId: 4, items: [], entries: [], comparison: [] })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(mockSaveNote).toHaveBeenLastCalledWith('tok', '2026-11-09', 4, text, 4)
  await screen.findByRole('button', { name: 'Editar' })
})

function setup(path = '/hoy', time = '19:04') {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`2026-11-09T${time}:00`))
  mockGetMyPlan.mockResolvedValue({ foodGroups: proteinGroups, meals })
  render(<MemoryRouter initialEntries={[path]}><TodayPage /></MemoryRouter>)
}
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

test('tira ordenada, banda, punto Sigue y Extra con más; resumen cerrado dentro de la tarjeta', async () => {
  setup()
  const strip = await screen.findByRole('group', { name: 'Comidas del día' })
  const buttons = within(strip).getAllByRole('button')
  expect(buttons.map(button => button.textContent?.replace('+', ''))).toEqual(['Desayuno08:00', 'Almuerzo13:00', 'Merienda17:00', 'Cena23:00', 'Extra'])
  expect(buttons[3]).toHaveAttribute('aria-pressed', 'true')
  expect(buttons[3]).toHaveAttribute('data-sigue')
  expect(buttons[3]).toHaveAccessibleName('Cena, 23:00: sin anotar')
  expect(buttons[4]).not.toHaveAttribute('data-sigue')
  expect(within(buttons[4]).getByText('+')).toBeInTheDocument()
  expect(strip.querySelector('.banda')).toHaveStyle({ transform: 'translateX(300%)' })
  const summary = screen.getByRole('button', { name: /Tu día por grupo/ })
  expect(summary).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(summary)
  expect(summary).toHaveAttribute('aria-expanded', 'true')
  expect(document.getElementById('hoy-grupos')?.parentElement).toBe(strip.parentElement)
  expect(screen.queryByText(/^(Ahora|Antes|Después)$/)).not.toBeInTheDocument()
  expect(document.querySelector('.meal-card')).not.toBeInTheDocument()
})

test('escribir y guardar sin toque previo, sugerencias y dictado; conserva el borrador al cambiar de miga', async () => {
  vi.stubGlobal('SpeechRecognition', class { start() {} abort() {} })
  mockGetSuggestions.mockResolvedValue(['leche con pan'])
  mockSaveNote.mockResolvedValue({ status: 'REGISTRADA', noteId: 1, version: 1, text: 'leche', date: emptyDay.date, mealId: 4, items: [], entries: [], comparison: [] })
  setup()
  const input = await screen.findByRole('textbox', { name: '¿Qué comiste?' })
  expect(screen.getByLabelText('Te toca')).toHaveTextContent('1 Proteínas')
  expect(await screen.findByRole('heading', { name: 'Lo de siempre' })).toBeVisible()
  expect(screen.getByRole('button', { name: /Dictar/ })).toBeInTheDocument()
  fireEvent.change(input, { target: { value: 'leche' } })
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cena, 23:00: sin anotar' }))
  expect(screen.getByRole('textbox')).toHaveValue('leche')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(mockSaveNote).toHaveBeenCalledWith('tok', expect.any(String), 4, 'leche', null)
})

test('nota guardada con estado y diferencias; editar, cancelar y confirmar borrado', async () => {
  mockGetDayRecord.mockResolvedValue({ ...dayWithNote, meals: [{ ...dayWithNote.meals[0], mealId: 4, status: 'CASI', comparison: [{ foodGroupId: 1, name: 'Proteínas', expected: 2, recorded: 1, status: 'CASI' }] }] })
  setup()
  fireEvent.click(await screen.findByRole('button', { name: 'Cena, 23:00: faltó algo' }))
  expect(screen.getByText('leche y pan')).toBeVisible()
  expect(screen.getByText('Faltó algo')).toBeVisible()
  expect(screen.getByText('Faltó 1 porción de Proteínas')).toBeVisible()
  const difference = screen.getByText('Faltó 1 porción de Proteínas')
  expect(difference.tagName).toBe('LI')
  expect(difference.parentElement).toHaveClass('dif')
  expect(difference.querySelector('i.nota-item__dot')).toHaveAttribute('aria-hidden', 'true')

  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'otra cosa' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(screen.getByRole('button', { name: 'Editar' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
  expect(screen.getByRole('textbox')).toHaveValue('leche y pan')
  fireEvent.click(screen.getByRole('button', { name: 'Borrar lo anotado' }))
  expect(mockDeleteNote).not.toHaveBeenCalled()
  mockDeleteNote.mockResolvedValue(4)
  fireEvent.click(screen.getByRole('button', { name: /^Borrar$/ }))
  expect(mockDeleteNote).toHaveBeenCalledWith('tok', expect.any(String), 4, 3)
})

test.each(['2026-11-10', '2026-02-30', 'invalida'])('fecha %s abre hoy y deshabilita siguiente', async value => {
  setup(`/hoy?fecha=${value}`)
  await screen.findByRole('group', { name: 'Comidas del día' })
  expect(mockGetDayRecord).toHaveBeenCalledWith('tok', '2026-11-09', expect.anything())
  expect(screen.getAllByRole('button', { name: 'Día siguiente' }).every(button => button.hasAttribute('disabled'))).toBe(true)
})

test('fecha pasada desde URL, título largo y navegación', async () => {
  setup('/hoy?fecha=2026-11-06')
  await screen.findByRole('group', { name: 'Comidas del día' })
  expect(mockGetDayRecord).toHaveBeenCalledWith('tok', '2026-11-06', expect.anything())
  expect(screen.getAllByRole('heading', { level: 1 })[0]).toHaveTextContent('viernes, 6 de noviembre')
  expect(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText('Sigue')).not.toBeInTheDocument()
  fireEvent.click(screen.getAllByRole('button', { name: 'Día siguiente' })[0])
  expect((await screen.findAllByRole('heading', { name: /sábado, 7 de noviembre/ }))[0]).toBeInTheDocument()
})

test('desde un día pasado vuelve a hoy en un toque, elige la comida actual y conserva el borrador anterior', async () => {
  setup('/hoy?fecha=2026-11-08')
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'borrador de ayer' } })
  fireEvent.click(screen.getByRole('button', { name: 'Volver a hoy' }))
  expect(await screen.findByRole('heading', { name: 'Cena', level: 2 })).toBeVisible()
  expect(mockGetDayRecord).toHaveBeenCalledWith('tok', '2026-11-09', expect.anything())
  expect(screen.queryByRole('button', { name: 'Volver a hoy' })).not.toBeInTheDocument()
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(mockSaveNote).not.toHaveBeenCalled()
  fireEvent.click(screen.getAllByRole('button', { name: 'Día anterior' })[0])
  expect(await screen.findByRole('textbox')).toHaveValue('borrador de ayer')
})

test('guardar mantiene el panel abierto y el reloj luego sigue la nueva comida pendiente', async () => {
  mockSaveNote.mockResolvedValue({ status: 'REGISTRADA', noteId: 1, version: 1, text: 'leche', date: '2026-11-09', mealId: 1, items: [], entries: [], comparison: [] })
  setup('/hoy', '08:00')
  const breakfast = await screen.findByRole('button', { name: 'Desayuno, 08:00: sin anotar' })
  expect(breakfast).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'leche' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(await screen.findByRole('button', { name: 'Editar' })).toBeVisible()
  expect(screen.getByText('leche')).toBeVisible()
  expect(breakfast).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Almuerzo, 13:00: sin anotar' })).toHaveAttribute('data-sigue')

  vi.setSystemTime(new Date('2026-11-09T16:00:00'))
  fireEvent.focus(window)
  const snack = screen.getByRole('button', { name: 'Merienda, 17:00: sin anotar' })
  expect(snack).toHaveAttribute('data-sigue')
  expect(snack).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('heading', { name: 'Merienda', level: 2 })).toBeVisible()
})

test('el reloj no cambia el panel mientras existe un borrador sin guardar', async () => {
  setup('/hoy', '09:00')
  const breakfast = await screen.findByRole('button', { name: 'Desayuno, 08:00: sin anotar' })
  expect(breakfast).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'borrador pendiente' } })
  vi.setSystemTime(new Date('2026-11-09T10:00:00'))
  fireEvent.focus(window)
  expect(screen.getByRole('button', { name: 'Almuerzo, 13:00: sin anotar' })).toHaveAttribute('data-sigue')
  expect(breakfast).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('textbox')).toHaveValue('borrador pendiente')
})

test('la tira mantiene blancos de 44 px y la pantalla una columna de hasta 480 px', async () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('src/pages/TodayPage.css', 'utf8') + readFileSync('src/pages/today/DayStrip.css', 'utf8')
  document.head.append(style)
  try {
    setup()
    const meal = await screen.findByRole('button', { name: 'Cena, 23:00: sin anotar' })
    expect(Number.parseFloat(getComputedStyle(meal).minWidth)).toBeGreaterThanOrEqual(44)
    expect(Number.parseFloat(getComputedStyle(meal).minHeight)).toBeGreaterThanOrEqual(44)
    expect(getComputedStyle(document.querySelector('.hoy-page')!).maxWidth).toBe('480px')
  } finally {
    style.remove()
  }
})

test('save toast stays at page level while the understood sheet is open and expires', async () => {
  const saved = { status: 'REGISTRADA' as const, noteId: 1, version: 4, text: 'leche', date: '2026-11-09', mealId: 4, items: [], entries: [], comparison: [] }
  mockSaveNote.mockResolvedValueOnce(saved)
  setup()
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'leche' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  const toast = await screen.findByText('Guardado. Anotada.')
  expect(toast).toHaveClass('toast')
  expect(toast).toHaveAttribute('role', 'status')
  expect(toast.parentElement).toHaveClass('hoy-page')
  expect(toast.closest('.comida')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Así lo entendí' }))
  expect(within(screen.getByRole('dialog')).queryByText('Guardado. Anotada.')).toBeNull()
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 3300)) })
  expect(screen.queryByText('Guardado. Anotada.')).toBeNull()
})

test('conserva el borrador al navegar por las pestañas sin guardarlo ni compartirlo con otra sesión',async()=>{
  mockGetMyPlan.mockResolvedValue({foodGroups:proteinGroups,meals:meals.slice(0,2)})
  mockGetDayRecord.mockResolvedValue(emptyDay)
  const auth=vi.mocked(useAuth)
  const original=auth()
  function route(){
    return <MemoryRouter initialEntries={['/hoy']}><Routes><Route element={<AppLayout/>}>
      <Route path="/hoy" element={<TodayPage/>}/>
      <Route path="/semana" element={<h1>Semana</h1>}/>
      <Route path="/mi-plan" element={<h1>Mi plan</h1>}/>
    </Route></Routes></MemoryRouter>
  }
  const view=render(route())
  fireEvent.click(await screen.findByRole('button',{name:/Almuerzo, 13:00/}))
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'borrador privado de prueba'}})
  fireEvent.click(screen.getByRole('link',{name:'Semana'}))
  expect(screen.getByRole('heading',{name:'Semana'})).toBeVisible()
  fireEvent.click(screen.getByRole('link',{name:'Mi plan'}))
  fireEvent.click(screen.getByRole('link',{name:'Hoy'}))
  expect(await screen.findByRole('textbox')).toHaveValue('borrador privado de prueba')
  expect(screen.getByRole('heading',{name:'Almuerzo',level:2})).toBeVisible()
  expect(mockSaveNote).not.toHaveBeenCalled()
  expect(JSON.stringify(localStorage)).not.toContain('borrador privado de prueba')
  expect(JSON.stringify(sessionStorage)).not.toContain('borrador privado de prueba')
  auth.mockReturnValue({...original,email:'otra@example.test',token:'otro-token'})
  view.rerender(route())
  expect(await screen.findByRole('textbox')).toHaveValue('')
})

test('permite descartar un borrador de comida sin guardar ni borrar registros', async () => {
  setup()
  const input = await screen.findByRole('textbox')
  expect(screen.queryByRole('button', { name: 'Descartar borrador' })).not.toBeInTheDocument()
  fireEvent.change(input, { target: { value: 'borrador de cena' } })
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'otro borrador' } })
  fireEvent.click(screen.getByRole('button', { name: 'Descartar borrador' }))
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(screen.getByRole('textbox')).toHaveFocus()
  expect(screen.queryByRole('button', { name: 'Descartar borrador' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cena, 23:00: sin anotar' }))
  expect(screen.getByRole('textbox')).toHaveValue('borrador de cena')
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(mockSaveNote).not.toHaveBeenCalled()
  expect(mockDeleteNote).not.toHaveBeenCalled()
})

test('si ya se envió un guardado, descartar una edición posterior no deshace la nota guardada', async () => {
  const saved = { status: 'REGISTRADA' as const, noteId: 1, version: 4, text: 'A', date: '2026-11-09', mealId: 4, items: [], entries: [], comparison: [] }
  let resolveSave!: (value: typeof saved) => void
  mockSaveNote.mockReturnValueOnce(new Promise(resolve => { resolveSave = resolve }))
  setup()
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'A' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Desayuno, 08:00: sin anotar' }))
  fireEvent.click(screen.getByRole('button', { name: /^Cena, 23:00:/ }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'AB' } })
  fireEvent.click(screen.getByRole('button', { name: 'Descartar borrador' }))
  await act(async () => { resolveSave(saved) })
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.getByText('A')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Editar' })).toBeVisible()
  expect(mockSaveNote).toHaveBeenCalledTimes(1)
  expect(mockDeleteNote).not.toHaveBeenCalled()
})

test('Extra sin porciones se presenta como opcional, no como una comida pendiente', async () => {
  setup()
  const strip = await screen.findByRole('group', { name: 'Comidas del día' })
  const extra = within(strip).getByRole('button', { name: 'Extra: opcional' })
  expect(extra).not.toHaveAttribute('data-sigue')
  expect(within(extra).getByText('+')).toBeVisible()
  fireEvent.click(extra)
  const panel = screen.getByRole('region', { name: 'Extra' })
  expect(within(panel).getByText('Opcional', { selector: '.status-chip' })).toBeVisible()
  expect(within(panel).getByRole('textbox', { name: '¿Qué comiste?' })).toBeVisible()
  expect(within(panel).queryByText('Sigue')).not.toBeInTheDocument()
  expect(mockSaveNote).not.toHaveBeenCalled()
})

test('al consultar un día de otro año, el encabezado muestra el año del registro', async () => {
  setup('/hoy?fecha=2025-12-31')
  await screen.findByRole('group', { name: 'Comidas del día' })
  expect(screen.getAllByRole('heading', { level: 1 })[0]).toHaveTextContent('miércoles, 31 de diciembre de 2025')
  expect(mockGetDayRecord).toHaveBeenCalledWith('tok', '2025-12-31', expect.anything())
})
