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

test('la demo muestra décimas con coma y el mismo texto de comidas sin porciones', () => {
  const person: DemoPerson = {
    name: 'Sofía Ejemplo',
    meals: [
      { name: 'Desayuno', time: '08:00', portions: [{ group: 'Verduras', portions: 0.1 }, { group: 'Frutas', portions: 0 }] },
      { name: 'Cena', time: '20:00', portions: [{ group: 'Verduras', portions: 0.2 }] },
      { name: 'Extra', time: '22:00', portions: [{ group: 'Verduras', portions: 0 }] },
    ],
    records: [],
  }
  const save = vi.fn()
  render(<MemoryRouter><DemoPersonView person={person} busy={false} configure={vi.fn()} save={save} /></MemoryRouter>)
  const desayuno = screen.getByRole('region', { name: 'Desayuno' })
  expect(within(desayuno).getByText('0,1 Verduras')).toBeVisible()
  expect(within(desayuno).queryByText('0 Frutas')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Extra, 22:00: opcional' }))
  expect(screen.getByText('Para lo que comas fuera de las comidas de tu plan.')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Mi plan' }))
  expect(screen.getByRole('button', { name: /Desayuno/ })).toHaveTextContent('0,1 Verduras')
  expect(screen.getByRole('button', { name: /Extra/ })).toHaveTextContent('Sin porciones')
  fireEvent.click(screen.getByRole('button', { name: 'Tu día completo' }))
  expect(document.querySelector('.plan-totals strong')?.textContent).toBe('0,3')
  expect(save).not.toHaveBeenCalled()
})

test('la demo muestra la fecha histórica y permite volver a Hoy sin perder borradores por día', () => {
  const person: DemoPerson = {
    name: 'Sofía Ejemplo',
    meals: [{ name: 'Desayuno', time: '08:00', portions: [{ group: 'Verduras', portions: 1 }] }],
    records: [],
  }
  const save = vi.fn()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-01T14:00:00'))
  try {
    render(<MemoryRouter><DemoPersonView person={person} busy={false} configure={vi.fn()} save={save} /></MemoryRouter>)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'borrador de hoy' } })
    fireEvent.click(screen.getByRole('button', { name: 'Día anterior' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('jueves, 31 de diciembre de 2026')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'borrador de ayer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Volver a hoy' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hola, Sofía')
    expect(screen.getByRole('textbox')).toHaveValue('borrador de hoy')
    expect(screen.queryByRole('button', { name: 'Volver a hoy' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Día anterior' }))
    expect(screen.getByRole('textbox')).toHaveValue('borrador de ayer')
    expect(save).not.toHaveBeenCalled()
  } finally { vi.useRealTimers() }
})
