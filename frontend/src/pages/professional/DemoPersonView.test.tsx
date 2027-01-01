import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import { DemoPersonView } from './DemoPersonView'
import type { DemoPerson } from '../../api/professionalDemo'

test('la demo conserva la distinción entre comidas planificadas y opcionales en Hoy y Semana', () => {
  const person: DemoPerson = {
    name: 'Sofía Ejemplo',
    meals: [
      { name: 'Extra', time: '10:00', portions: [{ group: 'Verduras', portions: 0 }] },
      { name: 'Almuerzo', time: '13:00', portions: [{ group: 'Verduras', portions: 2 }] },
    ],
    records: [{ dayAgo: 1, mealIndex: 0, note: 'Mate', items: [] }],
  }
  const save = vi.fn()
  render(<MemoryRouter><DemoPersonView person={person} busy={false} configure={vi.fn()} save={save} /></MemoryRouter>)
  const strip = screen.getByRole('group', { name: 'Comidas del día' })
  expect(within(strip).getByRole('button', { name: 'Extra, 10:00: opcional' })).not.toHaveAttribute('data-sigue')
  expect(within(strip).getByRole('button', { name: 'Almuerzo, 13:00: sin anotar' })).toHaveAttribute('data-sigue')
  const panel = screen.getByRole('region', { name: 'Extra' })
  expect(within(panel).getByText('Opcional', { selector: '.status-chip' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Día anterior' }))
  expect(within(strip).getByRole('button', { name: 'Extra, 10:00: anotada' })).toBeVisible()
  expect(within(panel).getByText('Anotada', { selector: '.status-chip' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Día siguiente' }))
  fireEvent.click(screen.getByRole('button', { name: 'Semana' }))
  expect(document.querySelector('.semana-resumen__num')).toHaveTextContent('0 de 7')
  expect(screen.getByText('No toca ese día')).toBeVisible()
  expect(screen.getByText('Opcional', { selector: '.status-chip' })).toBeVisible()
  expect(save).not.toHaveBeenCalled()
})
