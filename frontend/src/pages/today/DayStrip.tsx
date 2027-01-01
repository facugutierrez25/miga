import './DayStrip.css'
import { useLayoutEffect, useRef, useState } from 'react'
import type { MealDto } from '../../api/plans'
import type { MealDayDto } from '../../api/records'
import type { CrumbRow } from '../../components/crumbSlots'
import Miga from '../../components/Miga'
import Crumbs from '../../components/Crumbs'
import { mealAspect, mealStatus } from '../../lib/mealStatus'
import { fmt } from './helpers'
import { displayUnit } from '../../lib/displayUnit'

interface Props {
  meals: MealDto[]
  records: MealDayDto[]
  selectedId: number | undefined
  nextId: number | undefined
  onSelect: (id: number | undefined) => void
  total: number
  done: number
  rows: CrumbRow[]
}

export function DayStrip({ meals, records, selectedId, nextId, onSelect, total, done, rows }: Props) {
  const [expanded, setExpanded] = useState(false)
  const index = selectedId === undefined ? -1 : meals.findIndex(meal => meal.id === selectedId)
  const gridRef = useRef<HTMLDivElement>(null)
  // Desplazar solo la tira: scrollIntoView también puede mover la página o el editor.
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid || index < 0) return
    const reveal = () => {
      const selected = grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      if (!selected || !grid.clientWidth) return
      const left = selected.offsetLeft
      const right = left + selected.offsetWidth
      if (left < grid.scrollLeft) grid.scrollLeft = left
      else if (right > grid.scrollLeft + grid.clientWidth) grid.scrollLeft = right - grid.clientWidth
    }
    reveal()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(reveal)
    observer.observe(grid)
    return () => observer.disconnect()
  }, [index, meals.length])
  return <section className="tira" aria-label="Tu día">
    <div className="tira__grid" ref={gridRef} role="group" aria-label="Comidas del día">
      {index >= 0 && <span className="banda" aria-hidden="true" style={{ width: `max(var(--meal-slot-min), ${100 / meals.length}%)`, transform: `translateX(${index * 100}%)` }} />}
      {meals.map((meal, index) => {
        const record = records.find(record => record.mealId === meal.id)
        const status = mealStatus(record)
        const planned = meal.portions.some(p => p.portions > 0)
        const aspect = mealAspect(record?.status, { planned })
        const label = aspect === 'plus' ? 'Opcional' : status.label
        const time = meal.suggestedTime?.slice(0, 5)
        const isNext = planned && nextId !== undefined && meal.id === nextId
        return <button type="button" key={meal.id ?? index} className="tira__dia"
          data-sigue={isNext || undefined} aria-pressed={selectedId !== undefined && meal.id === selectedId}
          aria-description={isNext ? "Próxima comida" : undefined}
          aria-label={`${meal.name}${time ? `, ${time}` : ''}: ${label.toLocaleLowerCase('es')}`}
          onClick={() => onSelect(meal.id)}>
          <Miga aspect={aspect} />
          <span className="tira__nom">{meal.name}</span><span className="tira__hora">{time}</span><span className="tira__sigue" aria-hidden="true" />
        </button>
      })}
    </div>
    <button type="button" className="tira__pie" aria-expanded={expanded} aria-controls="hoy-grupos" onClick={() => setExpanded(!expanded)}>
      Tu día por grupo<span>{fmt(done)} de {fmt(total)} {displayUnit('porciones', total)}</span>
    </button>
    {expanded && <div id="hoy-grupos" className="grupos"><Crumbs rows={rows} /></div>}
  </section>
}
