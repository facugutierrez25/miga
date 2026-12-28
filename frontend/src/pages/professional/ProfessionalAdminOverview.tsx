import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { getAdminOverview, type AdminOverview, type Ratio } from '../../api/adminMetrics'
import './ProfessionalAdminOverview.css'

const count = (n: number | null) => n === null ? '—' : n.toLocaleString('es-UY')
function day(value: string) {
  return new Date(value + 'T12:00:00Z').toLocaleDateString('es-UY', { timeZone: 'America/Montevideo', day: 'numeric', month: 'short' })
}
function Metric({ label, value, caption }: { label: string; value: number | null; caption?: string }) {
  return <div className="admin-metric"><dt>{label}</dt><dd>{count(value)}{caption && <small>{caption}</small>}</dd></div>
}
function Rate({ value, label, denominatorLabel }: { value: Ratio; label: string; denominatorLabel: string }) {
  return <div className="admin-rate">
    <strong>{value.percent === null ? '—' : value.percent.toLocaleString('es-UY', { maximumFractionDigits: 1 }) + '%'}</strong>
    <span>{label}</span>
    <small>{count(value.numerator)} de {count(value.denominator)} {denominatorLabel}{value.percent === null ? ' · porcentaje no disponible (menos de 5).' : ''}</small>
  </div>
}
export function Overview({ data }: { data: AdminOverview }) {
  const a = data.accounts, m = data.memberships, i = data.invitations, c = data.conversion, u = data.usage
  const max = Math.max(1, ...data.registrations.map(w => w.registrations))
  return <div className="admin-overview">
    <p className="admin-subtitle">Datos agregados al {day(data.date)} · Uruguay. Incluye las cuentas de administración y de prueba si existen.</p>
    <section className="accreditation-card">
      <h2>Crecimiento</h2>
      <dl className="admin-grid">
        <Metric label="Cuentas totales" value={a.total} />
        <Metric label="Email verificado" value={a.verified} />
        <Metric label="Altas · 7 días" value={a.new7} caption="Incluye hoy" />
        <Metric label="Altas · 30 días" value={a.new30} caption="Incluye hoy" />
      </dl>
      <h3 className="admin-chart-title">Altas por semana</h3>
      <p className="accreditation-muted">Cuatro períodos completos de 7 días, sin contar hoy.</p>
      <ul className="admin-chart" aria-label="Registros en las últimas cuatro semanas">
        {data.registrations.map(w => <li key={w.from}><span>{day(w.from)}–{day(w.to)}</span>
          <progress value={w.registrations} max={max} aria-label={`${day(w.from)} a ${day(w.to)}: ${w.registrations} altas`} />
          <strong>{count(w.registrations)}</strong></li>)}
      </ul>
    </section>
    <section className="accreditation-card">
      <h2>Comunidad profesional</h2>
      <dl className="admin-grid">
        <Metric label="Nutricionistas activos" value={a.professionals} caption="Acreditación y email verificados" />
        <Metric label="Personas vinculadas" value={a.linkedPeople} caption="Únicas, con vínculo activo" />
      </dl>
      <h3 className="admin-chart-title">Membresías</h3>
      <dl className="admin-list">
        <div><dt>Miga Gratis</dt><dd>{count(m.free)}</dd></div>
        <div><dt>Profesional Beta</dt><dd>{count(m.beta)}</dd></div>
        <div><dt>Profesional Prueba activa</dt><dd>{count(m.trialActive)}</dd></div>
        <div><dt>Prueba finalizada</dt><dd>{count(m.trialEnded)}</dd></div>
        {!!m.unknown && <div><dt>Profesional sin período registrado</dt><dd>{count(m.unknown)}</dd></div>}
        <div><dt>Profesional Premium</dt><dd>{count(m.premium)} · Aún no disponible</dd></div>
      </dl>
      <p className="accreditation-muted">Miga Gratis incluye cuentas sin acreditación profesional activa.</p>
    </section>
    <section className="accreditation-card">
      <h2>Uso de la app</h2>
      <p className="accreditation-muted">Participación voluntaria: {count(u.optedIn)} de {count(u.eligible)} cuentas verificadas elegibles. No incluye administración. Las métricas no representan a quienes no aceptaron compartirlas.</p>
      {u.status === 'DISABLED' ? <div className="admin-note"><strong>Medición de uso desactivada</strong><p>No se están recogiendo marcas de actividad. No se infiere uso o abandono del inicio de sesión ni del registro alimentario.</p></div>
      : u.status === 'NO_HISTORY' ? <div className="admin-note"><strong>Sin historial de actividad</strong><p>Los indicadores se mostrarán al contar con actividad voluntaria observada.</p></div>
      : <>
        <dl className="admin-grid">
          <Metric label="Activas hoy (DAU)" value={u.dau} caption="Día parcial" />
          <Metric label="Activas · 7 días (WAU)" value={u.wau} caption={u.complete7 ? undefined : 'Historial parcial'} />
          <Metric label="Activas · 30 días (MAU)" value={u.mau} caption={u.complete30 ? undefined : 'Historial parcial'} />
          <Metric label="Sin actividad · 14 días" value={u.inactive14} caption={u.inactive14===null ? 'Historial insuficiente' : undefined} />
          <Metric label="Sin actividad · 30 días" value={u.inactive30} caption={u.inactive30===null ? 'Historial insuficiente' : undefined} />
        </dl>
        {u.observedFrom && <p className="accreditation-muted">Primer día observado: {day(u.observedFrom)} (ventana retenida).</p>}
        <p className="accreditation-muted">Inactividad entre {count(u.observed90)} cuentas con alguna actividad observada en los últimos 90 días. No significa abandono del plan nutricional.</p>
        {u.return7 && <Rate value={u.return7} label="Volvieron en los siguientes 7 días" denominatorLabel="cuentas activas en la semana anterior" />}
        {u.returnFrom && u.returnTo && <p className="accreditation-muted">Cohorte base: {day(u.returnFrom)}–{day(u.returnTo)}. Solo semanas completas.</p>}
      </>}
    </section>
    <section className="accreditation-card">
      <h2>Invitaciones</h2>
      <h3>Profesional Beta</h3>
      <dl className="admin-list">
        <div><dt>Disponibles</dt><dd>{count(i.open)}</dd></div>
        <div><dt>Reclamadas, en revisión</dt><dd>{count(i.claimed)}</dd></div>
        <div><dt>Activadas</dt><dd>{count(i.activated)}</dd></div>
        <div><dt>Revocadas</dt><dd>{count(i.revoked)}</dd></div>
        <div><dt>No aprobadas</dt><dd>{count(i.denied)}</dd></div>
        <div><dt>Vencidas</dt><dd>{count(i.expired)}</dd></div>
      </dl>
      <Rate value={c.claimed} label="Enlaces utilizados para solicitar acceso" denominatorLabel="enlaces emitidos con 7 días completos" />
      <p className="accreditation-muted">Cohorte de emisión {day(c.from)}–{day(c.to)}. Reclamar no equivale a aprobar. Solo invitaciones aún retenidas.</p>
      <h3 className="admin-chart-title">Vínculos con profesionales</h3>
      <dl className="admin-list">
        <div><dt>Pendientes</dt><dd>{count(i.clinicalPending)}</dd></div>
        <div><dt>Aceptadas</dt><dd>{count(i.clinicalAccepted)}</dd></div>
        <div><dt>Rechazadas</dt><dd>{count(i.clinicalDeclined)}</dd></div>
        <div><dt>Canceladas</dt><dd>{count(i.clinicalCancelled)}</dd></div>
        <div><dt>Vencidas</dt><dd>{count(i.clinicalExpired)}</dd></div>
      </dl>
      <p className="accreditation-muted">Estados de invitaciones retenidas, no historial acumulado ni personas únicas.</p>
    </section>
  </div>
}
export default function ProfessionalAdminOverview({ token }: { token: string }) {
  const [data, setData] = useState<AdminOverview | null>(null), [error, setError] = useState(false), [revision, setRevision] = useState(0)
  useEffect(() => {
    let active: AbortController | null = null, disposed = false, paused = document.visibilityState === 'hidden'
    function load() {
      if (active || disposed || paused) return
      const controller = new AbortController(); active = controller
      getAdminOverview(token, controller.signal).then(value => {
        if (!disposed && !controller.signal.aborted) { setData(value); setError(false) }
      }).catch(() => { if (!disposed && !controller.signal.aborted) { setData(null); setError(true) } })
        .finally(() => { if (active === controller) active = null })
    }
    function hide() {
      paused = true; active?.abort(); active = null
      flushSync(() => { setData(null); setError(false) })
    }
    function show() { if (document.visibilityState !== 'hidden') { paused = false; load() } }
    function visibility() { if (document.visibilityState === 'hidden') hide(); else show() }
    load(); const timer = window.setInterval(load, 60_000)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('blur', hide); window.addEventListener('focus', show)
    window.addEventListener('pagehide', hide); window.addEventListener('pageshow', show)
    return () => {
      disposed = true; active?.abort(); window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', hide); window.removeEventListener('focus', show)
      window.removeEventListener('pagehide', hide); window.removeEventListener('pageshow', show)
    }
  }, [token, revision])
  if (error) return <section className="accreditation-card"><p role="alert">No pudimos confirmar el acceso a las métricas.</p>
    <button type="button" className="accreditation-secondary" onClick={() => { setError(false); setRevision(n => n+1) }}>Volver a intentar</button></section>
  if (!data) return <p role="status">Consultando métricas…</p>
  return <Overview data={data} />
}
