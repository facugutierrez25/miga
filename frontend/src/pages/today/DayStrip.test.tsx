import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { DayStrip } from './DayStrip'
import { readFileSync } from 'node:fs'

const dayStripCss = readFileSync('src/pages/today/DayStrip.css', 'utf8')
const crumbsCss = readFileSync('src/components/Crumbs.css', 'utf8')

test('el resumen conserva una fila por grupo y deja leer los nombres completos', () => {
  const style = document.createElement('style')
  style.textContent = `${crumbsCss}\n${dayStripCss}`
  document.head.appendChild(style)
  try {
    render(<DayStrip meals={[]} records={[]} selectedId={undefined} nextId={undefined}
      onSelect={vi.fn()} total={8} done={4} rows={[
        { id: 1, name: 'Cereales y tubérculos', color: '#ad7447', done: 3, total: 6 },
        { id: 2, name: 'Frutas', color: '#6d8d43', done: 1, total: 2 },
      ]} />)
    fireEvent.click(screen.getByRole('button', { name: /Tu día por grupo/ }))
    const summary = document.getElementById('hoy-grupos')!
    const list = summary.querySelector('.migas')!
    expect(getComputedStyle(list).display).toBe('grid')
    const rows = within(summary).getAllByRole('img')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveAccessibleName('Cereales y tubérculos: 3 de 6 porciones')
    expect(getComputedStyle(rows[0].querySelector('.migas__name')!).whiteSpace).toBe('normal')
    expect(within(rows[0]).getByText('3 de 6')).toBeVisible()
  } finally {
    style.remove()
  }
})

test('desplaza únicamente la tira para dejar visible la comida seleccionada', () => {
  const meals = Array.from({ length: 9 }, (_, i) => ({
    id: i + 1, name: `Comida ${i + 1}`, displayOrder: i, portions: [{ foodGroupId: 1, portions: 1 }],
  }))
  const props = { meals, records: [], nextId: 9, onSelect: vi.fn(), total: 0, done: 0, rows: [] }
  const { rerender } = render(<DayStrip {...props} selectedId={1} />)
  const strip = screen.getByRole('group', { name: 'Comidas del día' })
  const buttons = within(strip).getAllByRole('button')
  Object.defineProperty(strip, 'clientWidth', { value: 264 })
  buttons.forEach((button, i) => {
    Object.defineProperty(button, 'offsetLeft', { value: i * 44 })
    Object.defineProperty(button, 'offsetWidth', { value: 44 })
  })
  rerender(<DayStrip {...props} selectedId={9} />)
  expect(strip.scrollLeft).toBe(132)
  expect(buttons[8]).toHaveAttribute('aria-pressed', 'true')
  expect(buttons[8]).toHaveAccessibleDescription('Próxima comida')
  expect(strip.querySelector('.banda')).toHaveStyle({ transform: 'translateX(800%)' })
  expect(strip.querySelector('.banda')?.getAttribute('style')).toContain('max(var(--meal-slot-min),')
  rerender(<DayStrip {...props} selectedId={1} />)
  expect(strip.scrollLeft).toBe(0)
  expect(buttons[0]).not.toHaveAccessibleDescription()
  rerender(<DayStrip {...props} selectedId={undefined} nextId={undefined} />)
  expect(strip.querySelector('.banda')).toBeNull()
  expect(strip.querySelector('[data-sigue]')).toBeNull()
})


test.each([[1, 'porción'], [2, 'porciones'], [1.5, 'porciones']] as const)('el pie muestra la concordancia para meta %s', (total, word) => {
  render(<DayStrip meals={[]} records={[]} selectedId={undefined} nextId={undefined}
    onSelect={vi.fn()} total={total} done={0} rows={[]} />)
  expect(screen.getByRole('button', { name: /Tu día por grupo/ })).toHaveTextContent(`0 de ${String(total).replace('.', ',')} ${word}`)
})
