import { useEffect, useRef, useState } from 'react'
import { PROPOSAL_DAYS, PROPOSAL_GROUPS, sendProposal, ProposalError, type ProposalPlan, type StandardKey } from '../../api/proposals'
import './ProfessionalProposals.css'

type Meal = { name: string; time: string; weekdays: number[]; portions: Partial<Record<StandardKey, string>> }
const emptyMeal = (): Meal => ({ name: '', time: '', weekdays: [], portions: {} })

function toPlan(meals: Meal[]): ProposalPlan | null {
  const names = new Set<string>()
  const result: ProposalPlan['meals'] = []
  if (!meals.length || meals.length > 12) return null
  for (const meal of meals) {
    const name = meal.name.trim()
    if (!name || name.length > 100 || names.has(name.toLocaleLowerCase('es-UY'))) return null
    names.add(name.toLocaleLowerCase('es-UY'))
    const portions: ProposalPlan['meals'][number]['portions'] = []
    let slots = 0
    for (const group of PROPOSAL_GROUPS) {
      const raw = meal.portions[group.key] ?? ''
      if (raw === '') continue
      const n = Number(raw)
      if (!Number.isFinite(n) || n < 0 || n > 10 || n * 2 !== Math.floor(n * 2)) return null
      portions.push({ standardKey: group.key, portions: n })
      slots += Math.ceil(n)
    }
    if (!portions.length || slots > 12) return null
    result.push({ name, suggestedTime: meal.time ? meal.time + ':00' : null,
      weekdays: meal.weekdays.length ? [...meal.weekdays].sort((a,b) => a-b) : null, portions })
  }
  return { meals: result }
}

export default function ProfessionalProposalComposer({ token, patientId, consentId }: {
  token: string; patientId: number; consentId: number
}) {
  const [open, setOpen] = useState(false)
  const [meals, setMeals] = useState<Meal[]>([emptyMeal()])
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const plan = toPlan(meals)
  const buttonRef = useRef<HTMLButtonElement>(null)
  function clear() {
    pending.current?.abort()
    pending.current = null
    setOpen(false); setMeals([emptyMeal()]); setBusy(false); setError(''); setSent(false)
  }
  useEffect(() => {
    function hide() { clear() }
    function visibility() { if (document.visibilityState === 'hidden') hide() }
    window.addEventListener('pagehide', hide)
    window.addEventListener('blur', hide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      pending.current?.abort()
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('blur', hide)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [token, patientId, consentId])
  function edit(i: number, change: Partial<Meal>) {
    setMeals(list => list.map((meal, j) => i === j ? { ...meal, ...change } : meal))
    setError('')
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!plan || busy || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true); setError('')
    try {
      await sendProposal(token, patientId, consentId, plan, controller.signal)
      if (!controller.signal.aborted) {
        setSent(true); setOpen(false); setMeals([emptyMeal()])
        requestAnimationFrame(() => buttonRef.current?.focus())
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof ProposalError && err.status === 409
          ? 'No se pudo enviar. Puede haber una propuesta pendiente; volvé a intentarlo más adelante.'
          : 'No se pudo confirmar el envío. Revisá el vínculo y volvé a intentar.')
      }
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false) }
    }
  }

  return <section className="proposal-area proposal-composer" aria-label="Propuesta de plan">
    <h3>Proponer plan</h3>
    <p className="proposal-help">El paciente revisa y decide si acepta. No ves ni modificás su plan por enviar una propuesta.</p>
    {sent && <p role="status">Propuesta enviada para revisión. El plan actual no cambió.</p>}
    {!open ? <button ref={buttonRef} type="button" className="proposal-secondary"
      onClick={() => { setOpen(true); setSent(false) }}>Crear propuesta</button> :
      <form onSubmit={submit} className="proposal-form">
        <p className="proposal-help">Definí todas las comidas del nuevo plan. Solo grupos estándar, hasta 12 porciones por comida.</p>
        <fieldset disabled={busy}>
          {meals.map((meal, i) => <fieldset className="proposal-meal" key={i}>
            <legend>Comida {i + 1}</legend>
            <label>Nombre de la comida<input aria-label={'Nombre de la comida ' + (i + 1)}
              value={meal.name} maxLength={100} required onChange={e => edit(i, { name: e.target.value })}/></label>
            <label>Horario (opcional)<input aria-label={'Horario de la comida ' + (i + 1)}
              type="time" value={meal.time} onChange={e => edit(i, { time: e.target.value })}/></label>
            <fieldset className="proposal-days">
              <legend>Días (ninguno seleccionado = todos)</legend>
              <div>{PROPOSAL_DAYS.map((day, d) => <label key={day}>
                <input type="checkbox" checked={meal.weekdays.includes(d+1)}
                  onChange={e => edit(i, { weekdays: e.target.checked ? [...meal.weekdays,d+1] : meal.weekdays.filter(x=>x!==d+1) })}/>
                {day}
              </label>)}</div>
            </fieldset>
            <fieldset className="proposal-portions">
              <legend>Porciones</legend>
              {PROPOSAL_GROUPS.map(group => <label key={group.key}>{group.label}
                <input type="number" min="0" max="10" step="0.5" inputMode="decimal"
                  aria-label={group.label + ' de la comida ' + (i + 1)} placeholder="0"
                  value={meal.portions[group.key] ?? ''} onChange={e => edit(i, { portions: { ...meal.portions, [group.key]: e.target.value } })}/>
              </label>)}
            </fieldset>
            {meals.length > 1 && <button type="button" className="proposal-secondary"
              onClick={() => setMeals(list => list.filter((_, j) => j !== i))}>Quitar comida {i + 1}</button>}
          </fieldset>)}
          <button type="button" className="proposal-secondary" disabled={meals.length >= 12}
            onClick={() => setMeals(list => [...list,emptyMeal()])}>Agregar comida</button>
          {!plan && <p className="proposal-help">Completá nombre y porciones válidas de cada comida.</p>}
          {error && <p className="proposal-error" role="alert">{error}</p>}
          <div className="proposal-actions">
            <button type="button" className="proposal-secondary" onClick={clear}>Cancelar</button>
            <button type="submit" className="proposal-primary" disabled={!plan || busy}>{busy ? 'Enviando…' : 'Enviar propuesta'}</button>
          </div>
        </fieldset>
      </form>}
  </section>
}
