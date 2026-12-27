import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { listProposals, previewProposal, acceptProposal, rejectProposal, ProposalError,
  PROPOSAL_GROUPS, PROPOSAL_DAYS, type ProposalSummary, type ProposalDetail } from '../../api/proposals'
import '../professional/ProfessionalProposals.css'

const POLL = 15000
const reasons = {
  PLAN_CHANGED: 'Tu plan cambió desde que se envió la propuesta. Pedile al nutricionista una nueva propuesta.',
  GROUPS_INCOMPATIBLE: 'Hay grupos que no coinciden con tu plan. Pedile al nutricionista una nueva propuesta.',
  RECORDED_TODAY: 'Ya registraste comidas hoy. Para conservar esos registros, podés aceptar otro día, antes de registrar.',
}
function date(iso: string) {
  return new Date(iso).toLocaleDateString('es-UY', { day: 'numeric', month: 'short', timeZone: 'America/Montevideo' })
}

export default function PatientProposals({ token, onAccepted, onRecheck, onBusyChange }: {
  token: string; onAccepted: () => void; onRecheck: () => void; onBusyChange: (busy: boolean) => void
}) {
  const [rows, setRows] = useState<ProposalSummary[]>([])
  const [after, setAfter] = useState(0)
  const [next, setNext] = useState<number | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [detail, setDetail] = useState<ProposalDetail | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(document.visibilityState !== 'hidden')
  const [message, setMessage] = useState('')
  const [revision, setRevision] = useState(0)
  const mutation = useRef<AbortController | null>(null)
  const read = useRef<AbortController | null>(null)
  const hidden = useRef(!visible)
  // Una aceptación interrumpida puede terminar en el servidor aunque el fetch
  // se cancele. No declarar éxito ni reenviar: consultar el plan real primero.
  const needsPlanRecheck = useRef(false)
  const refreshAfterUncertain = useCallback(() => {
    if (!needsPlanRecheck.current || hidden.current || mutation.current) return false
    needsPlanRecheck.current = false
    onRecheck()
    return true
  }, [onRecheck])

  useEffect(() => {
    function hide() {
      hidden.current = true
      read.current?.abort(); mutation.current?.abort()
      flushSync(() => {
        setVisible(false); setRows([]); setSelected(null); setDetail(null)
        setConfirmed(false); setMessage(''); setBusy(false); setAfter(0)
      })
      // Mantener bloqueada la edición del plan si se interrumpió una aceptación.
      // Al volver se espera el cierre del request y se recarga el plan real.
      if (!needsPlanRecheck.current) onBusyChange(false)
    }
    function show() {
      if (document.visibilityState === 'hidden') return
      hidden.current = false
      if (refreshAfterUncertain()) onBusyChange(false)
      else if (needsPlanRecheck.current) setBusy(true)
      setVisible(true); setRevision(n => n+1)
    }
    const visibility = () => document.visibilityState === 'hidden' ? hide() : show()
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide); window.addEventListener('blur', hide)
    window.addEventListener('pageshow', show); window.addEventListener('focus', show)
    return () => {
      hidden.current = true
      read.current?.abort(); mutation.current?.abort()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide); window.removeEventListener('blur', hide)
      window.removeEventListener('pageshow', show); window.removeEventListener('focus', show)
    }
  }, [token, onBusyChange, refreshAfterUncertain])

  useEffect(() => {
    if (!visible || busy) return
    hidden.current = false
    let disposed = false
    let controller: AbortController | null = null
    async function load() {
      if (controller || disposed || hidden.current) return
      const c = new AbortController()
      controller = c; read.current = c
      try {
        const page = await listProposals(token, after, c.signal)
        if (disposed || c.signal.aborted || hidden.current) return
        setRows(page.proposals); setNext(page.nextCursor)
        if (selected !== null) {
          if (!page.proposals.some(item => item.id === selected)) {
            setSelected(null); setDetail(null); setConfirmed(false)
            return
          }
          const value = await previewProposal(token, selected, c.signal)
          if (!disposed && !c.signal.aborted && !hidden.current && value.id === selected) {
            setDetail(value)
            if (!value.canAccept) setConfirmed(false)
          }
        }
      } catch (err) {
        if (!disposed && !c.signal.aborted && !hidden.current) {
          // No dejar contenido visible si la autorización ya no puede confirmarse.
          setRows([]); setSelected(null); setDetail(null); setConfirmed(false)
          if (!(err instanceof ProposalError && err.status === 404)) setMessage('No pudimos consultar las propuestas. Intentá más tarde.')
        }
      } finally {
        if (controller === c) controller = null
        if (read.current === c) read.current = null
      }
    }
    void load()
    const timer = window.setInterval(load, POLL)
    return () => { disposed = true; controller?.abort(); window.clearInterval(timer) }
  }, [token, visible, busy, after, selected, revision])

  function open(id: number) {
    read.current?.abort()
    setSelected(id); setDetail(null); setConfirmed(false); setMessage('')
  }
  async function decide(accept: boolean) {
    if (!detail || busy || mutation.current || (accept && (!confirmed || !detail.canAccept))) return
    const id = detail.id
    read.current?.abort()
    const c = new AbortController()
    mutation.current = c
    if (accept) needsPlanRecheck.current = true
    setBusy(true); setMessage(''); onBusyChange(true)
    try {
      if (accept) await acceptProposal(token,id,c.signal)
      else await rejectProposal(token,id,c.signal)
      if (!c.signal.aborted && !hidden.current) {
        if (accept) needsPlanRecheck.current = false
        setRows(items => items.filter(item => item.id !== id))
        setSelected(null); setDetail(null); setConfirmed(false)
        setMessage(accept ? 'Plan aceptado.' : 'Propuesta rechazada. Tu plan no cambió.')
        setRevision(n => n+1)
        if (accept) onAccepted()
      }
    } catch {
      if (!c.signal.aborted && !hidden.current) {
        setSelected(null); setDetail(null); setConfirmed(false)
        setMessage('No pudimos completar la operación. Volvé a consultar la propuesta y tu plan.')
        setRevision(n => n+1)
      }
    } finally {
      if (mutation.current === c) {
        mutation.current = null
        // Si sigue oculta, conservar la marca hasta focus/pageshow. Si ya volvió,
        // el finally de acceptProposal invalidó la caché y ahora sí podemos recargar.
        refreshAfterUncertain()
        setBusy(false)
        if (!needsPlanRecheck.current) onBusyChange(false)
      }
    }
  }
  if (!visible || (!rows.length && !message && selected === null && after === 0 && next === null)) return null
  return <section className="proposal-area proposal-inbox" aria-labelledby="professional-proposals-title">
    <h2 id="professional-proposals-title">Propuestas de tu nutricionista</h2>
    {message && <p role="status">{message}</p>}
    {selected === null ? <>
      {rows.map(row => <button key={row.id} type="button" className="proposal-row" onClick={() => open(row.id)}>
        <strong>{row.professionalName}</strong><span>Vence el {date(row.expiresAt)} · Revisar ›</span>
      </button>)}
      <div className="proposal-actions">
        {after > 0 && <button type="button" className="proposal-secondary" onClick={() => setAfter(0)}>Primera página</button>}
        {next !== null && <button type="button" className="proposal-secondary" onClick={() => setAfter(next)}>Ver más</button>}
      </div>
    </> : !detail ? <p role="status">Consultando propuesta…</p> : <>
      <p className="proposal-help">Enviada por {detail.professionalName} · Vence el {date(detail.expiresAt)}</p>
      <p>Si aceptás, estas comidas y porciones reemplazan las de tu plan vigente. Conservás tus grupos, hábitos, reglas y el historial.</p>
      <div className="proposal-preview">
        {detail.plan.meals.map((meal, i) => <article key={i}>
          <h3>{meal.name}</h3>
          {(meal.suggestedTime || meal.weekdays?.length) && <p className="proposal-help">
            {[meal.suggestedTime?.slice(0,5), meal.weekdays?.length===7 ? 'Todos los días' :
              meal.weekdays?.map(d => PROPOSAL_DAYS[d-1]).join(', ')].filter(Boolean).join(' · ')}
          </p>}
          <ul>{meal.portions.map(part => <li key={part.standardKey}>
            <span>{PROPOSAL_GROUPS.find(g=>g.key===part.standardKey)?.label ?? 'Grupo'}</span>
            <strong>{String(part.portions).replace('.', ',')} {part.portions===1?'porción':'porciones'}</strong>
          </li>)}</ul>
        </article>)}
      </div>
      {!detail.canAccept && <p role="status" className="proposal-help">{detail.blockedReason ? reasons[detail.blockedReason] :
        'Esta propuesta no se puede aplicar ahora.'}</p>}
      {detail.canAccept && <label className="proposal-confirm">
        <input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>
        Revisé la propuesta y quiero reemplazar las comidas de mi plan actual.
      </label>}
      <div className="proposal-actions">
        <button type="button" className="proposal-secondary" disabled={busy} onClick={() => { setSelected(null); setDetail(null);setConfirmed(false) }}>Volver</button>
        <button type="button" className="proposal-secondary" disabled={busy} onClick={() => decide(false)}>Rechazar propuesta</button>
        <button type="button" className="proposal-primary" disabled={busy || !detail.canAccept || !confirmed}
          onClick={() => decide(true)}>{busy ? 'Confirmando…' : 'Aceptar propuesta'}</button>
      </div>
    </>}
  </section>
}
