import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../auth/authTypes'
import Brand from '../../components/Brand'
import { useTitle } from '../../hooks/useTitle'
import { listAccreditations, reviewAccreditation, submitAccreditation, type AccreditationReview,
  type AccreditationPage, type Decision, type OwnAccreditation, type Reason } from '../../api/professionalAccreditation'
import { useAccreditation } from './useAccreditation'
import './ProfessionalAccreditationPage.css'

const MSP_URL = 'https://www.gub.uy/ministerio-salud-publica/tramites-y-servicios/servicios/consulta-profesionales-habilitados'
const LABELS = { NONE: 'Sin solicitud', PENDING: 'En revisión', APPROVED: 'Acreditada', DENIED: 'No aprobada', SUSPENDED: 'Acceso suspendido', ADMIN: 'Administración' } as const
const REASONS: { value: Reason; label: string }[] = [
  { value: 'MSP_NOT_CONFIRMED', label: 'El registro o título no se pudo comprobar' },
  { value: 'IDENTITY_NOT_CONFIRMED', label: 'No se confirmó la titularidad de la cuenta' },
  { value: 'ACCOUNT_CONFLICT', label: 'Hay un conflicto de cuenta o vínculo previo' },
]
function RequestForm({ token, status, done }: { token: string; status: OwnAccreditation; done: (s: OwnAccreditation) => void }) {
  const [name, setName] = useState(status.legalName ?? '')
  const [number, setNumber] = useState(status.registrationNumber ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (request.current || !name.trim() || !number.trim()) return
    const controller = new AbortController(); request.current = controller
    setBusy(true); setError(false)
    try {
      const next = await submitAccreditation(token, name.trim(), number.trim(), controller.signal)
      if (!controller.signal.aborted) done(next)
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  return <form className="accreditation-form" onSubmit={submit}>
    <label htmlFor="accreditation-name">Nombre y apellido como figuran en el MSP</label>
    <input id="accreditation-name" value={name} maxLength={160} autoComplete="off" required disabled={busy} onChange={e => setName(e.target.value)} />
    <label htmlFor="accreditation-number">Número de registro profesional (MSP)</label>
    <input id="accreditation-number" value={number} maxLength={32} autoComplete="off" required disabled={busy} onChange={e => setNumber(e.target.value)} />
    <p className="accreditation-muted">No adjuntes cédula, certificados ni datos de pacientes. Revisaremos manualmente tu habilitación y la titularidad de tu cuenta.</p>
    {error && <p role="alert" className="accreditation-error">No pudimos recibir la solicitud. Revisá los datos. Si fue rechazada recientemente, esperá 24 horas antes de volver a enviarla.</p>}
    <button type="submit" className="accreditation-primary" disabled={busy}>{busy ? 'Enviando…' : 'Solicitar acceso'}</button>
  </form>
}
function OwnRequest({ token, status, done }: { token: string; status: OwnAccreditation; done: (s: OwnAccreditation) => void }) {
  return <section className="accreditation-card">
    <h2>{status.status === 'NONE' ? 'Solicitá acceso profesional' : LABELS[status.status]}</h2>
    {status.status === 'NONE' || status.status === 'DENIED' ? <>
      <p>{status.status === 'DENIED' ? 'Revisá tus datos y, después de 24 horas de la decisión, podés volver a solicitar acceso.' : 'Miga Profesional es para licenciados en Nutrición habilitados en Uruguay. La aprobación no es automática.'}</p>
      <RequestForm key={status.revision ?? 'new'} token={token} status={status} done={done} />
    </> : <>
      {status.legalName && <p><strong>{status.legalName}</strong><br /><span className="accreditation-muted">Registro MSP: {status.registrationNumber}</span></p>}
      {status.status === 'PENDING' && <p>Tu solicitud está en revisión. Volvé más adelante para consultar su estado. Mientras tanto, tu cuenta no tiene acceso profesional.</p>}
      {status.status === 'APPROVED' && <><p>Tu cuenta está acreditada. Cada paciente decide qué información comparte con vos.</p>
        <Link to="/profesional" className="accreditation-primary">Ir a tus pacientes</Link></>}
      {status.status === 'SUSPENDED' && <p>El acceso profesional está suspendido. No podés consultar datos compartidos ni enviar invitaciones. Tu cuenta y datos personales se conservan.</p>}
    </>}
  </section>
}
function ReviewCard({ item, busy, decide, selected, select }: { item: AccreditationReview; busy: boolean; decide: (d: Decision) => void; selected: boolean; select: () => void }) {
  const [msp, setMsp] = useState(false)
  const [holder, setHolder] = useState(false)
  const [reason, setReason] = useState<Reason | ''>('')
  const [confirmSuspend, setConfirmSuspend] = useState(false)
  const base = { subjectId: item.subjectId, revision: item.revision }
  return <article className="accreditation-review">
    <div className="accreditation-review-title"><h3>{item.legalName}</h3><span className="accreditation-chip">{LABELS[item.status]}</span></div>
    <p className="accreditation-muted">{item.email}<br />Registro MSP: <strong>{item.registrationNumber}</strong></p>
    {(item.status === 'PENDING' || item.status === 'APPROVED') &&
      <button className="accreditation-secondary" type="button" disabled={busy} aria-expanded={selected}
        aria-controls={`accreditation-review-${item.subjectId}`}
        onClick={() => { setMsp(false); setHolder(false); setReason(''); setConfirmSuspend(false); select() }}>
        {selected ? 'Cerrar revisión' : `Revisar ${item.legalName}`}
      </button>}
    <div id={`accreditation-review-${item.subjectId}`} hidden={!selected}>
    {selected && item.status === 'PENDING' && <>
      <fieldset disabled={busy} className="accreditation-checks">
        <legend>Antes de aprobar</legend>
        <label><input type="checkbox" checked={msp} onChange={e => setMsp(e.target.checked)} /> <span>Comprobé en el registro público del MSP el nombre, número y habilitación como Licenciado/a en Nutrición.</span></label>
        <label><input type="checkbox" checked={holder} onChange={e => setHolder(e.target.checked)} /> <span>Confirmé por una vía independiente que esta cuenta pertenece a esa persona. No guardé documentación de identidad.</span></label>
      </fieldset>
      <button className="accreditation-primary" type="button" disabled={busy || !msp || !holder}
        onClick={() => decide({ ...base, action: 'APPROVE', mspChecked: true, holderChecked: true })}>Aprobar acreditación</button>
      <details className="accreditation-disclosure">
        <summary>No aprobar solicitud</summary>
        <label>Motivo<select value={reason} disabled={busy} onChange={e => setReason(e.target.value as Reason | '')}>
          <option value="">Elegí un motivo</option>{REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select></label>
        <button type="button" className="accreditation-secondary" disabled={busy || !reason}
          onClick={() => { if (reason) decide({ ...base, action: 'DENY', reason, mspChecked: false, holderChecked: false }) }}>Confirmar no aprobación</button>
      </details>
    </>}
    {selected && item.status === 'APPROVED' && <div>
      {!confirmSuspend ? <button type="button" className="accreditation-secondary" disabled={busy} onClick={() => setConfirmSuspend(true)}>Suspender acceso</button>
        : <div className="accreditation-confirm"><p>Se suspende el acceso profesional y se cancelan las invitaciones pendientes. No se borran datos del paciente. No se puede reactivar desde este panel.</p>
          <button type="button" className="accreditation-danger" disabled={busy} onClick={() => decide({ ...base, action: 'SUSPEND', reason: 'ACCESS_REVIEW', mspChecked: false, holderChecked: false })}>Confirmar suspensión</button>
          <button type="button" className="accreditation-secondary" disabled={busy} onClick={() => setConfirmSuspend(false)}>Cancelar</button></div>}
    </div>}
    </div>
  </article>
}
function AdminReview({ token }: { token: string }) {
  const [page, setPage] = useState<AccreditationPage | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [cursor, setCursor] = useState(0)
  const [previous, setPrevious] = useState<number[]>([])
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController(); request.current = controller
    listAccreditations(token, cursor, controller.signal).then(result => {
      if (!controller.signal.aborted) setPage(result)
    }).catch(() => {
      if (!controller.signal.aborted) { setPage(null); setError(true) }
    }).finally(() => { if (request.current === controller) request.current = null })
    return () => { controller.abort(); request.current?.abort(); request.current = null }
  }, [token, cursor, revision])
  async function decide(decision: Decision) {
    if (request.current || busy) return
    const controller = new AbortController(); request.current = controller
    setBusy(true); setError(false)
    try {
      await reviewAccreditation(token, decision, controller.signal)
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) {
        setPage(null); setSelected(null); setBusy(false); setRevision(v => v + 1)
      }
      if (request.current === controller) request.current = null
    }
  }
  function changePage(next: number, back = false) {
    setPage(null); setSelected(null); setError(false); setPrevious(p => back ? p.slice(0, -1) : [...p, cursor]); setCursor(next)
  }
  return <section className="accreditation-card">
    <h2>Revisá solicitudes</h2>
    <p>Solo se muestran datos para acreditar profesionales. No hay acceso a fichas ni registros de pacientes.</p>
    <a href={MSP_URL} target="_blank" rel="noopener noreferrer" className="accreditation-secondary" aria-label="Abrir consulta oficial del MSP (otra pestaña)">Abrir consulta oficial del MSP</a>
    <p className="accreditation-muted">El número de registro es público y no acredita por sí solo la titularidad. Si ya tiene un vínculo como paciente, debe revocarlo antes de aprobar su acceso.</p>
    {error && <p className="accreditation-error" role="alert">No pudimos confirmar la operación. Revisá el estado actualizado antes de actuar otra vez.</p>}
    {!page && !error && <p role="status">Consultando solicitudes…</p>}
    {!page && error && <button className="accreditation-secondary" type="button" onClick={() => { setError(false); setRevision(v => v + 1) }}>Volver a intentar</button>}
    {page && <>
      {page.requests.length === 0 && <p>No hay solicitudes en esta página.</p>}
      {page.requests.map(item => <ReviewCard key={`${item.subjectId}:${item.revision}:${revision}`} item={item} busy={busy} decide={decide} selected={selected === item.subjectId} select={() => setSelected(current => current === item.subjectId ? null : item.subjectId)} />)}
      <div className="accreditation-actions">
        {!!previous.length && <button type="button" disabled={busy} className="accreditation-secondary" onClick={() => changePage(previous.at(-1)!, true)}>Anterior</button>}
        {page.nextCursor !== null && <button type="button" disabled={busy} className="accreditation-secondary" onClick={() => changePage(page.nextCursor!)}>Siguiente</button>}
      </div>
    </>}
  </section>
}
export function AccreditationWorkspace({ token }: { token: string }) {
  const { status, unavailable, setStatus } = useAccreditation(token)
  return <div className="accreditation-body">
    <h1>{status?.status === 'ADMIN' ? 'Acreditación profesional' : 'Miga Profesional'}</h1>
    {unavailable ? <section className="accreditation-card"><p role="alert">El acceso no está disponible para esta cuenta.</p><Link to="/perfil" className="accreditation-secondary">Volver a Perfil</Link></section>
      : !status ? <p role="status">Confirmando acceso…</p>
      : status.status === 'ADMIN' ? <AdminReview token={token} />
      : <OwnRequest token={token} status={status} done={setStatus} />}
  </div>
}
export default function ProfessionalAccreditationPage() {
  const { token, restoring, logout } = useAuth()
  useTitle('Acceso profesional · Miga')
  if (import.meta.env.VITE_PROFESSIONALS_ENABLED !== 'true' || import.meta.env.VITE_PROFESSIONAL_ACCREDITATION_ENABLED !== 'true') return <Navigate to="/" replace />
  if (!token && restoring) return <main role="status">Abriendo tu sesión…</main>
  if (!token) return <Navigate to="/login" replace />
  return <main className="accreditation-shell">
    <header className="accreditation-header"><Brand size={24} /><span className="accreditation-actions"><Link to="/perfil" className="accreditation-secondary">Perfil</Link><button className="accreditation-secondary" onClick={logout}>Cerrar sesión</button></span></header>
    <AccreditationWorkspace key={token} token={token} />
  </main>
}
