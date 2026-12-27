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
