import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import TodayHabits from './TodayHabits'
import * as api from '../api/week'

vi.mock('../auth/authTypes', () => ({ useAuth: () => ({ token: 'tok', email: 'user@example.test' }) }))
vi.mock('../api/week')

function week(value: number): api.WeekSummaryDto {
  return {
    weekStart: '2026-10-26', weekEnd: '2026-11-01',
    habits: [{ id: 2, name: 'Agua', habitType: 'CONTADOR', step: 250, unit: 'ml', dailyGoal: null, period: 'DIA', displayOrder: 1 }],
    days: [{ date: '2026-10-26', hasData: true, totalRecorded: 0, totalGoal: 0,
      habitIds: [2], habitLogs: [{ habitId: 2, date: '2026-10-26', value }] }],
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return { promise, resolve }
}
beforeEach(() => vi.resetAllMocks())

test('la recarga tras una nota espera a que se confirme el hábito y no pierde el registro', async () => {
  const saving = deferred<api.HabitLogDto>()
  const refresh = deferred<api.WeekSummaryDto>()
  vi.mocked(api.getWeek).mockResolvedValueOnce(week(500)).mockReturnValueOnce(refresh.promise)
  vi.mocked(api.logHabit).mockReturnValueOnce(saving.promise)
  const { rerender } = render(<TodayHabits date="2026-10-26" revision={1} />)
  const plus = await screen.findByRole('button', { name: /Sumar 250 ml a Agua/ })
  fireEvent.click(plus)
  expect(screen.getByText('750 ml')).toBeInTheDocument()
  rerender(<TodayHabits date="2026-10-26" revision={2} />)
  expect(api.getWeek).toHaveBeenCalledTimes(1)
  expect(plus).toBeDisabled()
  await act(async () => saving.resolve({ habitId: 2, date: '2026-10-26', value: 750 }))
  await waitFor(() => expect(api.getWeek).toHaveBeenCalledTimes(2))
  expect(plus).toBeDisabled()
  await act(async () => refresh.resolve(week(750)))
  expect(screen.getByText('750 ml')).toBeInTheDocument()
  expect(plus).toBeEnabled()
  expect(api.logHabit).toHaveBeenCalledTimes(1)
})

test('no registra un incremento basado en datos anteriores mientras se recargan los hábitos', async () => {
  const refresh = deferred<api.WeekSummaryDto>()
  vi.mocked(api.getWeek).mockResolvedValueOnce(week(500)).mockReturnValueOnce(refresh.promise)
  vi.mocked(api.logHabit).mockResolvedValue({ habitId: 2, date: '2026-10-26', value: 1000 })
  const { rerender } = render(<TodayHabits date="2026-10-26" revision={1} />)
  const plus = await screen.findByRole('button', { name: /Sumar 250 ml a Agua/ })
  rerender(<TodayHabits date="2026-10-26" revision={2} />)
  await waitFor(() => expect(api.getWeek).toHaveBeenCalledTimes(2))
  expect(plus).toBeDisabled()
  fireEvent.click(plus)
  expect(api.logHabit).not.toHaveBeenCalled()
  await act(async () => refresh.resolve(week(750)))
  expect(plus).toBeEnabled()
  fireEvent.click(plus)
  await waitFor(() => expect(api.logHabit).toHaveBeenCalledWith('tok', 2, '2026-10-26', 1000))
})
