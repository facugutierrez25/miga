import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import DemoEditor from './DemoEditor'
import { defaultDemo } from './demoData'

test('la configuración de una sola comida y anotación usa singular y Ayer', () => {
  const data = defaultDemo()
  const person = data.people[0]
  person.meals = [person.meals[0]]
  person.records = [{ ...person.records[0], mealIndex: 0, dayAgo: 1 }]
  render(<DemoEditor initial={data} busy={false} onSave={vi.fn()} onCancel={vi.fn()} />)
  expect(screen.getByText('Plan alimentario · 1 comida')).toBeInTheDocument()
  expect(screen.getByText('Anotaciones · 1 registro')).toBeInTheDocument()
  expect(screen.getByText(`Ayer · ${person.meals[0].name}`)).toBeInTheDocument()
})
