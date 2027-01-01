import { Link } from 'react-router-dom'
import StatusChip from '../components/StatusChip'
import { HabitCrumbs } from '../components/TodayHabits'
import Miga from '../components/Miga'
import BottomSheet from '../components/BottomSheet'
import Segmented from '../components/Segmented'
import Skeleton, { LoadingSkeleton } from '../components/Skeleton'
import { mealStatus, mealAspect } from '../lib/mealStatus'
import { displayUnit } from '../lib/displayUnit'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/authTypes'
import Brand from '../components/Brand'
import { useTitle } from '../hooks/useTitle'
import { exportWeek, type HabitDto, type WeekDayDto, type WeekSummaryDto } from '../api/week'
import './WeekPage.css'
import { useWeek } from '../hooks/useWeek'
import { useNow } from '../hooks/useNow'

function fullDate(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString('es-UY', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}
const SPANISH_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

function toISO(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDays(iso: string, delta: number): string {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + delta)
  return toISO(d)
}

function addWeeks(iso: string, delta: number): string {
  return addDays(iso, delta * 7)
}

function mondayOf(iso: string): string {
  const d = new Date(iso + 'T12:00:00')
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  return toISO(d)
}

function formatRange(start: string, end: string): string {
  const s = new Date(start + 'T12:00:00')
  const e = new Date(end + 'T12:00:00')
  const startDay = s.getDate()
  const endDay = e.getDate()
  if (s.getMonth() === e.getMonth()) {
    return `${startDay} al ${endDay} de ${SPANISH_MONTHS[e.getMonth()]}`
  }
  return `${startDay} de ${SPANISH_MONTHS[s.getMonth()]} al ${endDay} de ${SPANISH_MONTHS[e.getMonth()]}`
}

function navigationRange(start: string, end: string, today: string): string {
  const range = formatRange(start, end)
  const startYear = start.slice(0, 4)
  const endYear = end.slice(0, 4)
  if (startYear !== endYear) return `${range} · ${startYear}–${endYear}`
  return startYear === today.slice(0, 4) ? range : `${range} · ${startYear}`
}

function fmtN(n: number): string {
  return n.toLocaleString('es-UY', { useGrouping: false, maximumFractionDigits: 2 })
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

function hasGoal(habit: HabitDto): boolean {
  return habit.habitType !== 'SI_NO' && habit.dailyGoal != null
}

function WeeklyHabitSummary({ week }: { week: WeekSummaryDto }) {
  // Una versión nueva del plan copia el hábito con otro id y el mismo uid: se suman todas sus
  // versiones de la semana y se usa la meta de la más reciente.
  const versions = new Map<string, HabitDto[]>()
  for (const h of week.habits) {
    const key = h.uid ?? String(h.id)
    versions.set(key, [...(versions.get(key) ?? []), h])
  }
  const habits = [...versions.values()]
    .map(vs => ({ latest: vs[vs.length - 1], ids: vs.map(v => v.id) }))
    .filter(({ latest }) => latest.period === 'SEMANA')
    .map(({ latest, ids }) => ({ ...latest, ids }))
  if (habits.length === 0) return null
  return <section className="semana-habitos" aria-label="Metas de la semana">
    <h2 className="semana-habitos__titulo">Metas de la semana</h2>
    <p className="semana-habitos__ayuda">
      {habits.some(h => !h.countsFlexibleMeals) && 'Anotá los hábitos en Hoy. '}
      {habits.some(h => h.countsFlexibleMeals) && 'Las comidas flexibles se cuentan automáticamente.'}
    </p>
    <ul className="semana-habitos__lista">{habits.map(h => {
      const total = round(week.days.reduce((sum, day) => sum + day.habitLogs
        .filter(log => h.ids.includes(log.habitId) && (!day.habitIds || day.habitIds.includes(log.habitId)))
        .reduce((daySum, log) => daySum + Number(log.value), 0), 0))
      const goal = hasGoal(h) ? h.dailyGoal : null
      const done = goal !== null && total >= goal
      const unit = h.unit ? ` ${h.unit}` : ''
      const progress = total === 0
        ? `Sin registros${goal !== null ? ` · Meta: ${fmtN(goal)}${unit}` : ''}`
        : h.habitType === 'SI_NO'
          ? `${fmtN(total)} ${total === 1 ? 'día registrado' : 'días registrados'}`
          : `${fmtN(total)}${goal !== null ? ` de ${fmtN(goal)}` : ''}${unit}`
      const status = goal === null ? 'Sin meta' : done ? 'Meta cumplida' : 'Pendiente'
      return <li key={h.id} className={`semana-habito${done ? ' semana-habito--ok' : ''}`}
        aria-label={`${h.name}: ${progress}, ${status}`}>
        <span className="semana-habito__name">{h.name}</span>
        <span className="semana-habito__estado">{status}</span>
        {h.countsFlexibleMeals && <span className="semana-habito__flexibles" aria-hidden="true">
          {Array.from({ length: Math.min(12, Math.max(Math.ceil(h.dailyGoal ?? 0), Math.ceil(total))) }, (_, index) =>
            <Miga key={index} aspect={index < total ? 'flexible' : 'empty'} />)}
        </span>}
        <span className="semana-habito__val">{progress}</span>
      </li>
    })}</ul>
  </section>
}



function daySummary(day: WeekDayDto, future: boolean): string {
  if (future) return 'todavía no'
  const meals = (day.meals ?? []).filter(meal => meal.planned !== false)
  if (meals.length === 0) return 'sin comidas en el plan'
  const inPlan = meals.filter(m => m.status === 'EN_PLAN').length
  const loggedMeals = meals.filter(m => m.status !== 'SIN_ANOTAR').length
  return `${inPlan} de ${meals.length} ${meals.length === 1 ? 'comida' : 'comidas'} como el plan, ${loggedMeals} ${loggedMeals === 1 ? 'anotada' : 'anotadas'}`
}

function dayHabits(week: WeekSummaryDto, day: WeekDayDto) {
  return week.habits.filter(h => !h.countsFlexibleMeals && (!day.habitIds || day.habitIds.includes(h.id)))
}

function habitValue(day: WeekDayDto, habit: HabitDto) {
  return Number(day.habitLogs.find(log => log.habitId === habit.id)?.value ?? 0)
}

function habitAspect(habit: HabitDto, value: number) {
  return value <= 0 ? 'empty' : !hasGoal(habit) || round(value) >= habit.dailyGoal! ? 'full' : 'half'
}

interface DayDetailProps {
  day: WeekDayDto
  week: WeekSummaryDto
  todayISO: string
  openDay?: (date: string) => void
}

export function DayDetail({ day, week, todayISO, openDay }: DayDetailProps) {
  const d = new Date(day.date + 'T12:00:00')
  const isToday = day.date === todayISO
  const recorded = Number(day.totalRecorded)
  const goal = Number(day.totalGoal)
  const meals = day.meals ?? []

  return (
    <article aria-current={isToday ? 'date' : undefined} className="semana-dia">
      <div className="semana-dia__head">
        <h2 className="semana-dia__titulo" aria-label={fullDate(day.date)}>
          <time dateTime={day.date}>{d.toLocaleDateString('es-UY', { weekday: 'long', day: 'numeric', month: 'long' })}</time>
        </h2>
        {isToday && <span className="semana-dia__hoy">Hoy</span>}
        {goal > 0 && day.date <= todayISO && (
          <span className="semana-dia__porciones">{fmtN(recorded)} de {fmtN(goal)} {displayUnit('porciones', goal)}</span>
        )}
      </div>

      {day.date <= todayISO && meals.length > 0 && (
        <ul className="semana-comidas">
          {meals.map(meal => {
            const status = mealStatus(meal)
            return (
              <li key={meal.mealId} className="semana-comida">
                <span className="semana-comida__nombre">{meal.name}</span>
                <span className={`semana-comida__estado semana-comida__estado--${status.crumb}`}><StatusChip status={meal.status} planned={meal.planned} /></span>
                {meal.noteText && <p className="semana-comida__nota">{meal.noteText}</p>}
              </li>
            )
          })}
        </ul>
      )}

      {day.date <= todayISO && meals.length === 0 && (
        <p className="semana-dia__vacio">Nada para mostrar este día.</p>
      )}
      {day.date > todayISO ? <p className="semana-dia__vacio">Este día todavía no llegó</p> : <>
        {dayHabits(week, day).length > 0 && <section aria-label="Hábitos" className="semana-dia__habitos">
          <h3>Hábitos</h3>
          {dayHabits(week, day).map(habit => <HabitCrumbs key={habit.id} habit={habit} value={habitValue(day, habit)} date={day.date} />)}
        </section>}
        {openDay ? <button type="button" className="semana-dia__abrir" onClick={() => openDay(day.date)}>
          {isToday ? 'Ir a Hoy' : 'Abrir este día'}
        </button> : <Link className="semana-dia__abrir" to={isToday ? '/hoy' : `/hoy?fecha=${day.date}`}>
          {isToday ? 'Ir a Hoy' : 'Abrir este día para anotar o corregir'}
        </Link>}
      </>}
    </article>
  )
}

const SHORT_WEEKDAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S']

// Tarjeta de sellos de la semana: una fila por comida del plan y una columna por día. Cada
// comida es una miga; si el plan de ese día no tiene esa comida, la celda lleva un guion.
export function WeekCard({ week, todayISO, selected, onSelect }: {
  week: WeekSummaryDto
  todayISO: string
  selected: string
  onSelect: (date: string) => void
}) {
  const names = [...new Set(week.days.flatMap(day => (day.meals ?? []).map(meal => meal.name)))]
  const habits = [...new Map(week.days.flatMap(day => dayHabits(week, day)).map(h => [h.uid ?? String(h.id), h])).values()]
  const columns = week.days.length
  const selectedIndex = week.days.findIndex(day => day.date === selected)
  const hasNonApplicableCells = week.days.some(day => {
    const meals = day.meals ?? []
    const applicableHabits = dayHabits(week, day)
    return names.some(name => {
      const meal = meals.find(m => m.name === name)
      return !meal || mealAspect(meal.status, { planned: meal.planned, future: day.date > todayISO, week: true }) === 'dash'
    }) || habits.some(habit => !applicableHabits.some(h => (h.uid ?? String(h.id)) === (habit.uid ?? String(habit.id))))
  })
  return (
    <>
      <section className="semana-tarjeta" aria-label="Tarjeta de la semana">
        <div className="semana-tarjeta__grid" style={{ gridTemplateColumns: `76px repeat(${columns}, minmax(0, 1fr))` }}>
          {selectedIndex >= 0 && <span className="semana-tarjeta__banda" aria-hidden="true"
            style={{ width: `calc((100% - 76px) / ${columns})`, transform: `translateX(calc(76px + ${selectedIndex} * 100%))` }} />}
          <span aria-hidden="true" />
          <div className="semana-tira" role="group" aria-label="Días de la semana">
            {week.days.map(day => {
              const future = day.date > todayISO
              const isToday = day.date === todayISO
              const d = new Date(day.date + 'T12:00:00')
              return (
                <button
                  key={day.date}
                  type="button"
                  className={['semana-tira__dia', isToday ? 'semana-tira__dia--hoy' : '', future ? 'semana-tira__dia--futuro' : ''].filter(Boolean).join(' ')}
                  aria-pressed={day.date === selected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${fullDate(day.date)}${isToday ? ', hoy' : ''}: ${daySummary(day, future)}${dayHabits(week, day).map(habit => {
                    const value = habitValue(day, habit)
                    const aspect = habitAspect(habit, value)
                    return `; ${habit.name}: ${fmtN(value)}${habit.unit ? ` ${habit.unit}` : ''}, ${future ? 'todavía no' : aspect === 'full' ? 'meta cumplida' : aspect === 'half' ? 'hizo algo' : 'nada'}`
                  }).join('')}`}
                  onClick={() => onSelect(day.date)}
                >
                  <span className="semana-tira__letra" aria-hidden="true">{SHORT_WEEKDAYS[d.getDay()]}</span>
                  <span className="semana-tira__num" aria-hidden="true">{d.getDate()}</span>
                </button>
              )
            })}
          </div>
          <span className="semana-tarjeta__sep" aria-hidden="true" />
          {names.map(name => (
            <div key={name} className="semana-tarjeta__fila" aria-hidden="true">
              <span className="semana-tarjeta__comida">{name}</span>
              {week.days.map(day => {
                const meal = (day.meals ?? []).find(m => m.name === name)
                const aspect = meal ? mealAspect(meal.status, { planned: meal.planned, future: day.date > todayISO, week: true }) : 'dash'
                return <button type="button" tabIndex={-1} onClick={() => onSelect(day.date)} key={day.date} className="semana-tarjeta__celda"><Miga aspect={aspect} className={`semana-miga semana-miga--${aspect === 'dash' ? 'no-aplica' : aspect === 'future' ? 'futuro' : aspect}`} /></button>
              })}
            </div>
          ))}
          {habits.length > 0 && <span className="semana-tarjeta__sep" aria-hidden="true" />}
          {habits.map(habit => <div key={habit.id} className="semana-tarjeta__fila semana-tarjeta__habito">
            <span className="semana-tarjeta__comida">{habit.name}</span>
            {week.days.map(day => {
              const version = dayHabits(week, day).find(h => (h.uid ?? String(h.id)) === (habit.uid ?? String(habit.id)))
              const value = version ? habitValue(day, version) : 0
              const aspect = !version ? 'dash' : day.date > todayISO ? 'future' : habitAspect(version, value)
              return <button type="button" key={day.date} tabIndex={-1} aria-hidden="true"
                className="semana-tarjeta__celda" onClick={() => onSelect(day.date)}><Miga aspect={aspect} className="semana-miga" /></button>
            })}
          </div>)}
        </div>
      </section>
      <ul className="semana-leyenda" aria-hidden="true">
        <li><Miga aspect="full" className="semana-miga semana-miga--full" />Como el plan o meta cumplida</li>
        <li><Miga aspect="half" className="semana-miga semana-miga--half" />Faltó o sobró algo</li>
        <li><Miga aspect="flexible" className="semana-miga semana-miga--flexible" />Flexible</li>
        <li><Miga aspect="noted" className="semana-miga semana-miga--noted" />Anotada</li>
        <li><Miga aspect="empty" className="semana-miga semana-miga--empty" />Sin anotar</li>
        <li><Miga aspect="future" className="semana-miga semana-miga--futuro" />Todavía no</li>
        {hasNonApplicableCells && <li><Miga aspect="dash" className="semana-miga semana-miga--no-aplica" />No toca ese día</li>}
      </ul>
    </>
  )
}

// Exportar es solo descargar: el archivo queda en el celular y la persona lo manda a su nutri.
function ExportDialog({ range, week, today, onExcel, onPdf, onClose, fallbackRef }: {
  range: string; week: WeekSummaryDto; today: string; onExcel: () => void; onPdf: () => void; onClose: () => void; fallbackRef: React.RefObject<HTMLElement | null>
}) {
  const [preview, setPreview] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [feedback, setFeedback] = useState('')
  const previewHeading = useRef<HTMLHeadingElement>(null)
  const previewTrigger = useRef<HTMLButtonElement>(null)
  const hasPreviewed = useRef(false)
  useEffect(() => {
    if (preview) { hasPreviewed.current = true; previewHeading.current?.focus() }
    else if (hasPreviewed.current) previewTrigger.current?.focus()
  }, [preview])
  const past = week.days.filter(day => day.date <= today)
  const meals = past.flatMap(day => day.meals ?? []).filter(meal => meal.planned !== false)
  const logged = meals.filter(meal => meal.status !== 'SIN_ANOTAR').length
  const inPlan = meals.filter(meal => meal.status === 'EN_PLAN').length
  const firstYear = week.weekStart.slice(0, 4)
  const lastYear = week.weekEnd.slice(0, 4)
  const years = firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`
  const summary = [
    `Miga · Semana del ${range} (${years})`,
    ...(today < week.weekEnd ? [`Hasta el ${fullDate(today)}.`] : []),
    meals.length ? `Comidas anotadas: ${logged} de ${meals.length}.` : 'Sin comidas previstas en el plan.',
    ...(meals.length ? [`Comidas como el plan: ${inPlan} de ${meals.length}.`] : []),
    ...past.map(day => `${shortDate(day.date)}: ${daySummary(day, false)}.`),
    'El resumen no incluye las notas de las comidas ni los hábitos.',
  ].join('\n')
  const canShare = typeof navigator.share === 'function'
  async function shareSummary() {
    setSharing(true)
    setFeedback('')
    try {
      await navigator.share({ text: summary })
      onClose()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setFeedback('No se pudo abrir el menú. Podés copiar el resumen.')
      }
    } finally { setSharing(false) }
  }
  async function copySummary() {
    setFeedback('')
    try {
      await navigator.clipboard.writeText(summary)
      setFeedback('Resumen copiado. Pegalo donde quieras enviarlo.')
    } catch {
      setFeedback('Seleccioná y copiá el texto del resumen manualmente.')
    }
  }
  return <BottomSheet title="Exportar semana" onClose={onClose} fallbackRef={fallbackRef}>
        {!preview && <>
        <p className="semana-dialog__texto">
          Semana del {range}. Excel y PDF incluyen anotaciones, resultados y hábitos. Vos elegís con quién compartirlos.
        </p>
        <button type="button" className="semana-dialog__principal" onClick={onExcel}>Descargar planilla de Excel</button>
        <button type="button" className="semana-dialog__secundario" onClick={onPdf}>Descargar PDF</button>
        <button type="button" className="semana-dialog__secundario" ref={previewTrigger}
          onClick={() => { setPreview(true); setFeedback('') }}>Compartir resumen breve</button>
        </>}
        {preview && <section className="semana-dialog__resumen" aria-label="Vista previa del resumen">
          <h3 ref={previewHeading} tabIndex={-1}>Vista previa</h3>
          <p className="semana-dialog__nota">Revisá el resumen antes de compartirlo.</p>
          <label htmlFor="semana-resumen-compartir">Resumen para compartir</label>
          <textarea id="semana-resumen-compartir" readOnly value={summary} rows={7} />
          {canShare && <button type="button" className="semana-dialog__principal" disabled={sharing}
            onClick={() => void shareSummary()}>{sharing ? 'Abriendo…' : 'Compartir'}</button>}
          <button type="button" className={canShare ? "semana-dialog__secundario" : "semana-dialog__principal"} disabled={sharing}
            onClick={() => void copySummary()}>Copiar resumen</button>
          <button type="button" className="semana-dialog__secundario" disabled={sharing} onClick={() => { setPreview(false); setFeedback('') }}>Volver a opciones</button>
          {feedback && <p className="semana-dialog__nota" role="status">{feedback}</p>}
        </section>}
  </BottomSheet>
}

export default function WeekPage() {
  useTitle('Semana | Miga')
  const { token, email } = useAuth()
  const [view, setView] = useState<'day' | 'sheet'>('day')
  const [exportErrorWeek, setExportErrorWeek] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const exportPending = useRef(false)
  const today = toISO(useNow())
  const currentMonday = mondayOf(today)
  // Sin una semana histórica seleccionada, seguir la actual incluso si la PWA
  // vuelve al frente después de medianoche. Una exportación abierta fija su período.
  const [historicalMonday, setHistoricalMonday] = useState<string | null>(null)
  const [exportWeekStart, setExportWeekStart] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('exportar') === '1' ? currentMonday : null)
  const refDate = exportWeekStart ?? historicalMonday ?? currentMonday
  const titleRef = useRef<HTMLHeadingElement>(null)
  // La navegación depende de la fecha solicitada, no de la respuesta del servidor:
  // durante una carga o un error no se debe poder avanzar a una semana futura.
  const atCurrentWeek = refDate >= currentMonday
  const { data: week, status, retry } = useWeek(token, email, refDate)
  const loading = status === 'loading'
  const error = status === 'error' ? 'No se pudo cargar la semana.' : null
  const [selection, setSelection] = useState<{ weekStart: string; date: string } | null>(null)

  async function download(format: 'xlsx' | 'pdf') {
    if (!token || !week || exportPending.current) return
    exportPending.current = true
    setExporting(true)
    setExportWeekStart(null)
    setExportErrorWeek(null)
    try { await exportWeek(token, week.weekStart, format) }
    catch { setExportErrorWeek(week.weekStart) }
    finally {
      exportPending.current = false
      setExporting(false)
    }
  }

  const isCurrentWeek = week ? week.weekStart <= today && today <= week.weekEnd : false
  const selectedDate = week
    ? (selection?.weekStart === week.weekStart ? selection.date
      : isCurrentWeek ? today : week.days[0]?.date ?? week.weekStart)
    : null
  const selectedDay = week?.days.find(d => d.date === selectedDate)
  const pastDays = week?.days.filter(d => d.date <= today) ?? []
  const pastMeals = pastDays.flatMap(d => d.meals ?? []).filter(meal => meal.planned !== false)
  const mealsInPlan = pastMeals.filter(m => m.status === 'EN_PLAN').length

  return (
    <div className="semana-page">
      <div className="semana-header">
        <div className="semana-header__top">
          <Brand size={20} />
        </div>
        <div className="semana-header__titulo">
          <h1 className="semana-title" tabIndex={-1} ref={titleRef}>Semana</h1>
          {week && token && (
            <button type="button" className="semana-exportar" aria-disabled={exporting} aria-busy={exporting}
              onClick={() => { if (!exportPending.current) setExportWeekStart(week.weekStart) }}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {exporting ? 'Exportando…' : 'Exportar'}
            </button>
          )}
        </div>
        <div className="semana-nav">
          <button
            className="semana-nav__btn"
            onClick={() => setHistoricalMonday(r => addWeeks(r ?? currentMonday, -1))}
            aria-label="Semana anterior"
          >
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M12 5l-5 5 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <span className="semana-nav__title">
            {navigationRange(week?.weekStart ?? refDate, week?.weekEnd ?? addDays(refDate, 6), today)}
          </span>
          <button
            className="semana-nav__btn"
            onClick={() => setHistoricalMonday(r => {
              if (r === null || r >= currentMonday) return null
              const next = addWeeks(r, 1)
              return next >= currentMonday ? null : next
            })}
            aria-label="Semana siguiente"
            aria-disabled={atCurrentWeek}
          >
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M8 5l5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
        {!atCurrentWeek && <button type="button" className="semana-return-current"
          onClick={() => { setHistoricalMonday(null); titleRef.current?.focus() }}>
          Volver a esta semana
        </button>}
      </div>

      <div className="semana-body">
        {exportErrorWeek && exportErrorWeek === week?.weekStart && <p className="semana-error" role="alert">No se pudo exportar la semana. Probá de nuevo.</p>}
        {loading && <LoadingSkeleton label="Cargando…">
          <Skeleton />
          <div className="loading-skeleton__strip">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} shape="block" />)}</div>
          {Array.from({ length: 7 }, (_, i) => <div key={i} className="loading-skeleton__row"><Skeleton /><Skeleton shape="block" /></div>)}
        </LoadingSkeleton>}

        {error && (
          <div className="semana-estado semana-estado--error">
            <span>{error}</span>
            <button onClick={retry} className="semana-retry">Reintentar</button>
          </div>
        )}

        {week && !loading && (
          <>
            {week.habits.length === 0 && week.days.every(d => !d.hasData) && (
              <p className="semana-vacia">Todavía no hay registros de esta semana. Anotá en Hoy.</p>
            )}

            {pastMeals.length > 0 && (
              <p className="semana-resumen__texto">
                <span className="semana-resumen__num">{mealsInPlan}<small> de {pastMeals.length}</small></span>
                <span>{pastMeals.length === 1 ? 'comida' : 'comidas'} como el plan esta semana</span>
              </p>
            )}
            <Segmented label="Vista de la semana" value={view} onChange={setView}
              options={[{ value: 'day', label: 'Tarjeta' }, { value: 'sheet', label: 'Planilla' }]} />
            {view === 'day' ? (
              <>
                <WeekCard
                  week={week}
                  todayISO={today}
                  selected={selectedDate ?? ''}
                  onSelect={date => setSelection({ weekStart: week.weekStart, date })}
                />
                {selectedDay && (
                  <DayDetail
                    key={selectedDay.date}
                    day={selectedDay}
                    week={week}
                    todayISO={today}
                  />
                )}
              </>
            ) : <WeekSheet week={week} todayISO={today} />}
            <WeeklyHabitSummary week={week} />
          </>
        )}
        {exportWeekStart && week && week.weekStart === exportWeekStart && (
          <ExportDialog key={week.weekStart} range={formatRange(week.weekStart, week.weekEnd)} week={week} today={today} onExcel={() => void download('xlsx')}
            onPdf={() => void download('pdf')} onClose={() => setExportWeekStart(null)} fallbackRef={titleRef} />
        )}

      </div>
    </div>
  )
}

// En la planilla la fecha va corta ("Lun 2") para que entren las comidas; el nombre accesible es la fecha completa.
function shortDate(iso: string): string {
  const d = new Date(iso + 'T12:00:00')
  const day = d.toLocaleDateString('es-UY', { weekday: 'short' }).replace(/\./g, '')
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${d.getDate()}`
}

export function WeekSheet({ week, todayISO }: { week: WeekSummaryDto; todayISO: string }) {
  const meals = [...new Set(week.days.flatMap(day => (day.meals ?? []).map(meal => meal.name)))]
  return <div className="semana-sheet"><table>
    <caption>Comidas de la semana</caption>
    <thead><tr><th scope="col">Fecha</th>{meals.map(name => <th scope="col" key={name}>{name}</th>)}
    </tr></thead>
    <tbody>{week.days.map(day => <tr key={day.date}>
      <th scope="row" aria-current={day.date === todayISO ? 'date' : undefined} aria-label={`${fullDate(day.date)}${day.date === todayISO ? ', hoy' : ''}`}>
        <time dateTime={day.date}>{shortDate(day.date)}</time>
        {day.date === todayISO && <span className="semana-sheet__hoy"> · Hoy</span>}
      </th>
      {meals.map(name => <td className="semana-note" key={name}>{(day.meals ?? []).filter(m => m.name === name).map(m => m.noteText).filter(Boolean).join('\n') || '—'}</td>)}
    </tr>)}</tbody>
  </table></div>
}
