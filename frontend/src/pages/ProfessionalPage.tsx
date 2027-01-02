import ProfessionalProposalComposer from './professional/ProfessionalProposalComposer'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { flushSync } from 'react-dom'
import Brand from '../components/Brand'
import { useTitle } from '../hooks/useTitle'
import { useAuth } from '../auth/authTypes'
import {
  readPatients, readPatient, readPlan, readSummary, readMealRecords,
  type PatientLink, type PatientPage, type CurrentPlan, type SummaryDay, type MealRecord,
} from '../api/professionals'
import './ProfessionalPage.css'
import ProfessionalInvitePanel from './ProfessionalInvitePanel'
import ProfessionalTrialCard from './professional/ProfessionalTrialCard'

const CHECK_INTERVAL = 15_000
type Tab = 'plan' | 'summary' | 'records'
type State = { kind: 'loading' } | { kind: 'ready'; page: PatientPage } | { kind: 'unavailable' }

function dayInUruguay() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montevideo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts()
  const part = (name: string) => parts.find(p => p.type === name)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function moveDay(day: string, by: number) {
  const date = new Date(day + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + by)
  return date.toISOString().slice(0, 10)
}

function dateLabel(day: string, includeYear = day.slice(0, 4) !== dayInUruguay().slice(0, 4)) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('es-UY', {
    day: 'numeric', month: 'long', timeZone: 'America/Montevideo', ...(includeYear ? { year: 'numeric' } : {}),
  })
}

function periodLabel(days: SummaryDay[]) {
  const dates = days.map(day => day.date).sort()
  const first = dates[0], last = dates[dates.length - 1]
  if (first === last) return dateLabel(first)
  const includeYear = first.slice(0, 4) !== last.slice(0, 4) || first.slice(0, 4) !== dayInUruguay().slice(0, 4)
  return `${dateLabel(first, includeYear)} al ${dateLabel(last, includeYear)}`
}

function amount(value: number) {
  return value.toLocaleString('es-UY', { maximumFractionDigits: 3 })
}

function portions(value: number) {
  return `${amount(value)} ${value === 1 ? 'porción' : 'porciones'}`
}

function dayShort(day: string) {
  const date = new Date(day + 'T12:00:00Z')
  const weekday = date.toLocaleDateString('es-UY', { weekday: 'short', timeZone: 'America/Montevideo' })
  const number = date.toLocaleDateString('es-UY', { day: 'numeric', timeZone: 'America/Montevideo' })
  return `${weekday.replace('.', '').replace(/^./, c => c.toUpperCase())} ${number}`
}

export function PatientAvatar({ link }: { link: PatientLink }) {
  const initial = Array.from(linkName(link))[0]?.toLocaleUpperCase('es-UY') ?? 'P'
  return <span className="pro-avatar" aria-hidden="true">{initial}</span>
}

export function PatientDetailHeader({ link, focusRequest, onBack, verified = false }: {
  link: PatientLink; focusRequest: number; onBack: () => void; verified?: boolean
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [focusRequest])
  return <header className="pro-detail-header">
    <PatientAvatar link={link} />
    <div><h2 ref={heading} tabIndex={-1}>{linkName(link)}</h2><p className="pro-muted">Información compartida</p></div>
    {verified && <span className="pro-active-badge">Vínculo activo</span>}
    <button type="button" className="pro-detail-back" onClick={onBack}>Volver a pacientes</button>
  </header>
}

function emptyState() {
  return <p className="pro-muted">No hay información registrada en este período.</p>
}

function linkName(link: PatientLink) {
  return link.firstName?.trim() || 'Paciente'
}

function tabsFor(link: PatientLink): { tab: Tab; label: string }[] {
  return [
    ...(link.choices.currentPlan ? [{ tab: 'plan' as const, label: 'Plan vigente' }] : []),
    ...(link.choices.weekSummary ? [{ tab: 'summary' as const, label: 'Resumen' }] : []),
    ...(link.choices.mealRecords ? [{ tab: 'records' as const, label: 'Anotaciones' }] : []),
  ]
}

function sharedLabel(link: PatientLink) {
  const tabs = tabsFor(link)
  if (!tabs.length) return 'Solo vínculo'
  if (tabs.length === 1) return tabs[0].label
  return `${tabs.length} secciones`
}

export function PlanView({ data }: { data: CurrentPlan }) {
  const plan = data.plan
  if (!plan) return <p className="pro-muted">Todavía no hay un plan cargado.</p>
  const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
  return <div className="pro-section">
    <div className="pro-section-intro"><h3>Plan alimentario</h3><p className="pro-muted">Vigente desde el {dateLabel(plan.createdAt)}{plan.mode === 'LIBRE' ? ' · Libre' : ''}</p></div>
    {plan.meals.length === 0 ? <p>Sin comidas definidas.</p> : plan.meals.map((meal, index) => {
      const schedule = [meal.suggestedTime?.slice(0, 5), meal.weekdays?.map(d => weekdays[d - 1]).join(', ')].filter(Boolean).join(' · ')
      return <article className="pro-item" key={index}>
        <h3>{meal.name}</h3>
        {schedule && <p className="pro-muted">{schedule}</p>}
        <ul className="pro-portions">
          {meal.portions.map((portion, i) => <li key={i}><span>{portion.group}</span><strong>{portions(portion.portions)}</strong></li>)}
        </ul>
      </article>
    })}
  </div>
}

export function SummaryView({ data }: { data: SummaryDay[] }) {
  if (!data.length) return emptyState()
  // Escala común de porciones, no porcentaje de cumplimiento. No inferimos
  // consumo/cero para días sin registro ni metas para planes sin objetivo.
  const max = Math.max(1, ...data.flatMap(day => [
    day.hasData ? day.totalRecorded : 0,
    day.hasPlan && day.totalGoal !== null ? day.totalGoal : 0,
  ]))
  const registered = data.filter(day => day.hasData).length
  return <div className="pro-section pro-summary-section">
    <div className="pro-summary-overview">
      <div>
        <h3>Registros del período</h3>
        <p className="pro-muted">{periodLabel(data)}</p>
      </div>
      <div className="pro-coverage">
        <span className="pro-coverage-number">{registered}<small>/{data.length}</small></span>
        <span>Días con registro</span>
      </div>
    </div>
    <div className="pro-summary-legend" aria-label="Referencia de las barras">
      <span><i className="pro-legend-recorded" aria-hidden="true" /> Registradas</span>
      <span><i className="pro-legend-goal" aria-hidden="true" /> Meta</span>
    </div>
    <ul className="pro-summary" aria-label="Porciones por día">
      {data.map(day => {
        const goal = day.hasPlan && day.totalGoal !== null ? day.totalGoal : null
        const recordedWidth = Math.max(0, Math.min(100, day.totalRecorded / max * 100))
        const target = goal === null || goal <= 0 ? null : Math.max(.5, Math.min(99.5, goal / max * 100))
        return <li key={day.date} className={!day.hasData ? 'pro-summary-missing' : undefined}>
          <time dateTime={day.date} title={dateLabel(day.date)} className="pro-summary-day">{dayShort(day.date)}</time>
          <div className="pro-summary-bar">
            <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <rect className="pro-bar-track" x="0" y="2" width="100" height="6" rx="2" />
              {day.hasData && recordedWidth > 0 && <rect className="pro-bar-recorded" x="0" y="2" width={recordedWidth} height="6" rx="2" />}
              {target !== null && <>
                <line className="pro-bar-target-outline" x1={target} x2={target} y1="0" y2="10" vectorEffect="non-scaling-stroke" />
                <line className="pro-bar-target" x1={target} x2={target} y1="0" y2="10" vectorEffect="non-scaling-stroke" />
              </>}
            </svg>
          </div>
          <div className="pro-summary-values">
            {day.hasData ? <strong>{amount(day.totalRecorded)} registrada{day.totalRecorded === 1 ? '' : 's'}</strong> : <span className="pro-muted">Sin registro</span>}
            {goal !== null ? <small>Meta {amount(goal)}</small> : <small>{day.hasPlan ? 'Sin meta de porciones' : 'Sin plan ese día'}</small>}
          </div>
        </li>
      })}
    </ul>
    <p className="pro-summary-note">Las barras muestran cantidades, no cumplimiento. Sin registro no significa cero.</p>
  </div>
}

export function MealRecordsView({ data }: { data: MealRecord[] }) {
  if (!data.length) return emptyState()
  const days = new Map<string, MealRecord[]>()
  for (const record of data) {
    const records = days.get(record.date)
    if (records) records.push(record)
    else days.set(record.date, [record])
  }
  return <div className="pro-section">
    <div className="pro-section-intro"><h3>Anotaciones de comidas</h3><p className="pro-muted">Texto original y alimentos confirmados.</p></div>
    {Array.from(days, ([date, records]) => <section className="pro-record-day" key={date} aria-label={dateLabel(date)}>
      <h3><time dateTime={date}>{dateLabel(date)}</time></h3>
      {records.map((record, index) => <article className="pro-item" key={index}>
        <h4>{record.meal}</h4>
        {record.noteText && <div className="pro-note"><span className="pro-note-label">Anotación original</span><p>{record.noteText}</p></div>}
        {record.items.length > 0 ? <ul className="pro-entries">
          {record.items.map((item, i) => <li key={i}>
            <strong>{item.food}</strong>
            <span>{amount(item.quantity)} {item.unit ?? ''}{item.group ? ` · ${item.group}` : ''}{item.portions !== null ? ` · ${portions(item.portions)}` : ''}</span>
            {item.userDefined && <small>Definido por el paciente</small>}
          </li>)}
        </ul> : <p className="pro-muted">No hay alimentos confirmados para esta anotación.</p>}
      </article>)}
    </section>)}
  </div>
}

function PrivateSection({ token, link, tab, from, to, denied }: {
  token: string; link: PatientLink; tab: Tab; from: string; to: string; denied: () => void
}) {
  type SectionData = { tab: 'plan'; value: CurrentPlan } | { tab: 'summary'; value: SummaryDay[] } | { tab: 'records'; value: MealRecord[] }
  const [data, setData] = useState<SectionData | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    async function load(): Promise<SectionData> {
      if (tab === 'plan') return { tab, value: await readPlan(token, link, controller.signal) }
      if (tab === 'summary') return { tab, value: await readSummary(token, link, from, to, controller.signal) }
      return { tab, value: await readMealRecords(token, link, from, to, controller.signal) }
    }
    load().then(value => {
      if (!controller.signal.aborted) setData(value)
    }).catch(() => { if (!controller.signal.aborted) denied() })
    return () => controller.abort()
  }, [token, link, tab, from, to, denied])
  if (data === null) return <p role="status" className="pro-muted">Cargando información…</p>
  if (data.tab === 'plan') return <PlanView data={data.value} />
  if (data.tab === 'summary') return <SummaryView data={data.value} />
  return <MealRecordsView data={data.value} />
}

function PatientDetail({ token, initial, denied, focusRequest, onBack }: { token: string; initial: PatientLink; denied: () => void; focusRequest: number; onBack: () => void }) {
  const [link, setLink] = useState<PatientLink | null>(null)
  const [tab, setTab] = useState<Tab | null>(null)
  const today = dayInUruguay()
  const [from, setFrom] = useState(() => initial.recordsFrom > moveDay(today, -6) ? initial.recordsFrom : moveDay(today, -6))
  const [to, setTo] = useState(today)
  useEffect(() => {
    let controller: AbortController | null = null
    let disposed = false
    function confirm() {
      if (controller) return
      const request = new AbortController()
      controller = request
      readPatient(token, initial, request.signal).then(result => {
        if (!request.signal.aborted && !disposed) {
          if (result.patientId !== initial.patientId || result.consentId !== initial.consentId) {
            denied()
            return
          }
          const requested = tabsFor(result)
          setLink(previous => {
            if (previous && previous.recordsFrom === result.recordsFrom &&
                previous.firstName === result.firstName && JSON.stringify(previous.choices) === JSON.stringify(result.choices)) return previous
            return result
          })
          setTab(previous => requested.some(t => t.tab === previous) ? previous : requested[0]?.tab ?? null)
        }
      }).catch(() => {
        if (!request.signal.aborted && !disposed) denied()
      }).finally(() => { if (controller === request) controller = null })
    }
    confirm()
    const interval = window.setInterval(confirm, CHECK_INTERVAL)
    return () => {
      disposed = true
      window.clearInterval(interval)
      controller?.abort()
    }
  }, [token, initial, denied])

  if (!link) return <p role="status" className="pro-card">Confirmando qué información comparte…</p>
  const tabs = tabsFor(link)
  const validRange = !!from && !!to && from >= link.recordsFrom && to <= today && to >= from && to <= moveDay(from, 6)
  const available = link.recordsFrom <= today
  return <section className="pro-card pro-detail" aria-label="Ficha del paciente">
    <PatientDetailHeader link={link} focusRequest={focusRequest} onBack={onBack} verified />
    {!tabs.length && <p className="pro-muted">Todavía no comparte plan ni registros. El vínculo no da acceso a esa información.</p>}
    {tabs.length > 0 && <nav className="pro-tabs" aria-label="Información compartida">
      {tabs.map(t => <button type="button" key={t.tab} aria-pressed={tab === t.tab} onClick={() => setTab(t.tab)}>{t.label}</button>)}
    </nav>}
    {tab && tab !== 'plan' && (
      available ? <fieldset className="pro-dates">
        <legend>Elegí hasta 7 días</legend>
        <label>Desde<input type="date" min={link.recordsFrom} max={today} value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>Hasta<input type="date" min={from || link.recordsFrom} max={today} value={to} onChange={event => setTo(event.target.value)} /></label>
      </fieldset> : <p className="pro-muted">Los registros se comparten desde el {dateLabel(link.recordsFrom)}.</p>
    )}
    {tab && tab !== 'plan' && available && !validRange && <p role="status" className="pro-muted">Elegí un período de hasta 7 días dentro de lo compartido.</p>}
    {tab && (tab === 'plan' || (available && validRange)) &&
      <PrivateSection key={`${tab}:${from}:${to}`} token={token} link={link} tab={tab} from={from} to={to} denied={denied} />}
    {link.choices.proposePlan && <ProfessionalProposalComposer key={`${token}:${link.consentId}`}
      token={token} patientId={link.patientId} consentId={link.consentId} />}
  </section>
}

/** Vista privada. La lista es también el chequeo de acceso efectivo del backend;
 * no se confía en el claim de rol del token ni se lee otro paciente si falla. */
export function ProfessionalDashboard({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [selected, setSelected] = useState<PatientLink | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  const selectedTrigger = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { if (!selected) selectedTrigger.current = null }, [selected])
  function returnToPatients() {
    setSelected(null)
    if (selectedTrigger.current?.isConnected) selectedTrigger.current.focus()
    selectedTrigger.current = null
  }
  const [cursor, setCursor] = useState(0)
  const [previous, setPrevious] = useState<number[]>([])
  const [revision, setRevision] = useState(0)
  const [suspended, setSuspended] = useState(document.visibilityState === 'hidden')
  const active = useRef<AbortController | null>(null)
  const paused = useRef(false)
  const denied = useCallback(() => {
    paused.current = true
    active.current?.abort()
    selectedTrigger.current = null
    setSelected(null)
    setState({ kind: 'unavailable' })
  }, [])
  const reload = useCallback(() => {
    paused.current = false
    active.current?.abort()
    selectedTrigger.current = null
    setSelected(null)
    setState({ kind: 'loading' })
    setRevision(r => r + 1)
  }, [])
  useEffect(() => {
    if (suspended || paused.current) return
    let controller: AbortController | null = null
    let disposed = false
    function confirmList() {
      if (paused.current || controller || disposed) return
      const request = new AbortController()
      controller = request
      active.current = request
      readPatients(token, cursor, request.signal).then(page => {
        if (request.signal.aborted || disposed || paused.current) return
        setState({ kind: 'ready', page })
        setSelected(current => current && page.patients.some(p => p.consentId === current.consentId &&
          p.patientId === current.patientId) ? current : null)
      }).catch(() => {
        if (!request.signal.aborted && !disposed) denied()
      }).finally(() => {
        if (controller === request) controller = null
        if (active.current === request) active.current = null
      })
    }
    confirmList()
    const interval = window.setInterval(confirmList, CHECK_INTERVAL)
    return () => {
      disposed = true
      window.clearInterval(interval)
      controller?.abort()
      if (active.current === controller) active.current = null
    }
  }, [token, cursor, revision, suspended, denied])
  useEffect(() => {
    function hide() {
      paused.current = true
      active.current?.abort()
      selectedTrigger.current = null
      // Limpiar antes de que Safari congele la página en el historial.
      flushSync(() => {
        setSelected(null)
        setState({ kind: 'loading' })
        setSuspended(true)
      })
    }
    function show() {
      if (document.visibilityState === 'hidden') return
      setSuspended(false)
      reload()
    }
    function visibility() { if (document.visibilityState === 'hidden') hide(); else show() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('blur', hide)
    window.addEventListener('focus', show)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', hide)
      window.removeEventListener('focus', show)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [reload])

  function paginate(next: number, back = false) {
    paused.current = false
    active.current?.abort()
    selectedTrigger.current = null
    setSelected(null)
    setState({ kind: 'loading' })
    setPrevious(values => back ? values.slice(0, -1) : [...values, cursor])
    setCursor(next)
  }

  return <section className="pro-page" aria-label="Miga Profesional">
    <header className="pro-heading"><h1>Pacientes</h1><p className="pro-muted">Consultá solo lo que cada persona decidió compartir.</p></header>
    {suspended ? <p className="pro-card" role="status">Volvé a esta pantalla para consultar los registros.</p>
      : state.kind === 'loading' ? <p role="status" className="pro-card">Confirmando acceso…</p>
      : state.kind === 'unavailable' ? <section className="pro-card"><h2>Información no disponible</h2>
        <p className="pro-muted">No pudimos confirmar el acceso. Si cambió un permiso, los datos ya no se muestran.</p>
        <button className="pro-primary" type="button" onClick={reload}>Volver a intentar</button></section>
      : <>
      <div className="pro-workspace-tools">
        <ProfessionalTrialCard key={token} token={token} />
        <details className="pro-invite-disclosure">
          <summary className="pro-invite-toggle"><span aria-hidden="true">+</span> Invitar paciente</summary>
          <ProfessionalInvitePanel token={token} />
        </details>
      </div>
      <div className="pro-layout">
        <section className="pro-card pro-patients" aria-label="Pacientes vinculados">
          <header className="pro-list-header">
            <h2>Tus pacientes</h2>
            <span className="pro-list-count">{state.page.patients.length}{state.page.nextCursor !== null || previous.length > 0 ? ' en esta página' : ''}</span>
          </header>
          {state.page.patients.length === 0 ? <p className="pro-muted">No hay pacientes vinculados en esta página.</p>
            : <ul className="pro-patient-list">
              {state.page.patients.map((link, index) => <li key={link.consentId}>
                <button type="button" className="pro-patient-button" aria-label={linkName(link)} aria-describedby={`pro-shared-${index}`} aria-pressed={selected?.consentId === link.consentId}
                  onClick={event => { selectedTrigger.current = event.currentTarget; setSelected(link); setFocusRequest(n => n + 1) }}>
                  <PatientAvatar link={link} />
                  <span className="pro-patient-info"><strong>{linkName(link)}</strong><small id={`pro-shared-${index}`}>{sharedLabel(link)}</small></span>
                  <span className="pro-patient-arrow" aria-hidden="true">›</span>
                </button>
              </li>)}
            </ul>}
          <div className="pro-pagination">
            {previous.length > 0 && <button type="button" onClick={() => paginate(previous.at(-1)!, true)}>Anterior</button>}
            {state.page.nextCursor !== null && <button type="button" onClick={() => paginate(state.page.nextCursor!)}>Siguiente</button>}
          </div>
        </section>
        {selected ? <PatientDetail key={selected.consentId} token={token} initial={selected} denied={denied} focusRequest={focusRequest} onBack={returnToPatients} />
          : <section className="pro-card pro-empty-detail" aria-label="Ficha del paciente">
              <h2>Ficha del paciente</h2><p className="pro-muted">Elegí una persona.</p>
            </section>}
      </div></>}
  </section>
}

export default function ProfessionalPage() {
  const { token, restoring, logout } = useAuth()
  useTitle('Pacientes · Miga Profesional')
  // Doble puerta: no montar la vista si la compilación no la habilitó; aun así
  // el backend decide el permiso efectivo y puede responder 404.
  if (import.meta.env.VITE_PROFESSIONALS_ENABLED !== 'true') return <Navigate to="/" replace />
  if (!token && restoring) return <main className="pro-page" role="status">Abriendo tu sesión…</main>
  if (!token) return <Navigate to="/" replace />
  // No reutilizar la navegación del paciente: interfaz profesional aislada.
  return <main className="pro-shell">
    <header className="pro-topbar">
      <span className="pro-brand"><Brand size={24} /><span>Profesional</span></span>
      <button type="button" onClick={logout}>Cerrar sesión</button>
    </header>
    <ProfessionalDashboard key={token} token={token} />
  </main>
}
