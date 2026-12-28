import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import Brand from '../../components/Brand'
import { useAuth } from '../../auth/authTypes'
import { useTitle } from '../../hooks/useTitle'
import { useAccreditation } from './useAccreditation'
import { PatientAvatar, PlanView, SummaryView, MealRecordsView } from '../ProfessionalPage'
import type { CurrentPlan, MealRecord, PatientLink, SummaryDay } from '../../api/professionals'
import '../ProfessionalPage.css'

// Ejercicios sólo de interfaz, no usuarios, registros ni envíos de producción.
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Montevideo' }).format(new Date())
const previousDay = (date: string, days: number) => {
  const value = new Date(date + 'T12:00:00Z')
  value.setUTCDate(value.getUTCDate() - days)
  return value.toISOString().slice(0, 10)
}
type Tab = 'plan' | 'summary' | 'records'
export function InternalPreviewDashboard() {
  const [example, setExample] = useState(false)
  const [selected, setSelected] = useState(false)
  const [tab, setTab] = useState<Tab>('plan')
  const [practiceInvite, setPracticeInvite] = useState(false)
  const date = today()
  const link: PatientLink = { consentId: 1, patientId: 1, firstName: 'Persona de ejemplo',
    choices: { currentPlan: true, weekSummary: true, mealRecords: true, proposePlan: false }, recordsFrom: previousDay(date, 6) }
  const plan: CurrentPlan = { plan: { createdAt: previousDay(date, 6), mode: 'ESTRUCTURADO', meals: [
    { name: 'Desayuno', suggestedTime: '08:00', weekdays: null, portions: [{ group: 'Cereales', portions: 1 }, { group: 'Frutas', portions: 1 }] },
    { name: 'Almuerzo', suggestedTime: '13:00', weekdays: null, portions: [{ group: 'Proteínas', portions: 2 }, { group: 'Verduras', portions: 2 }] },
  ] } }
  const summary: SummaryDay[] = [6,5,4,3,2,1,0].map((days, i) => ({
    date: previousDay(date, days), hasData: i !== 3, hasPlan: true, totalRecorded: i === 3 ? 0 : i % 2 ? 5 : 6, totalGoal: 6,
  }))
  const records: MealRecord[] = [{ date, meal: 'Desayuno', noteText: 'Tostada y una manzana.',
    items: [{ food: 'Manzana', quantity: 1, unit: 'u', group: 'Frutas', portions: 1, origin: null, ruleType: null, userDefined: false }] }]
  return <section className="pro-page" aria-label="Miga Profesional · acceso interno">
    <header className="pro-heading"><h1>Pacientes</h1><p className="pro-muted">Acceso interno de prueba. No hay acceso a pacientes reales ni se guardan datos.</p></header>
    <div className="pro-workspace-tools">
      <section className="pro-card"><strong>Miga Profesional Beta</strong><p className="pro-muted">Acceso de prueba gratuito, sin acreditación clínica.</p></section>
      <button type="button" className="pro-primary" onClick={() => { setExample(!example); setSelected(false); setTab('plan') }}>
        {example ? 'Quitar ejemplo' : 'Ver ejemplo de la interfaz'}
      </button>
      <details className="pro-invite-disclosure">
        <summary className="pro-invite-toggle"><span aria-hidden="true">+</span> Invitar paciente</summary>
        <section className="pro-card pro-invite"><h2>Invitar paciente</h2>
          <p className="pro-muted">Este botón es una práctica. No se envía ningún correo.</p>
          <button type="button" className="pro-primary" onClick={() => setPracticeInvite(true)}>Simular invitación</button>
          {practiceInvite && <p role="status">Práctica completada. No se creó ninguna invitación.</p>}
        </section>
      </details>
    </div>
    {example && <p className="pro-muted" role="status">Datos de ejemplo, sólo para esta vista.</p>}
    <div className="pro-layout">
      <section className="pro-card pro-patients" aria-label="Pacientes vinculados"><header className="pro-list-header">
        <h2>Tus pacientes</h2><span className="pro-list-count">{example ? '1 ejemplo' : '0'}</span>
      </header>
      {example ? <ul className="pro-patient-list"><li><button type="button" className="pro-patient-button" aria-pressed={selected}
        onClick={() => setSelected(true)}><PatientAvatar link={link} /><span className="pro-patient-info"><strong>Persona de ejemplo</strong><small>3 secciones</small></span><span className="pro-patient-arrow" aria-hidden="true">›</span></button></li></ul>
        : <p className="pro-muted">No hay pacientes vinculados en esta página.</p>}
      </section>
      {example && selected ? <section className="pro-card pro-detail" aria-label="Ficha de ejemplo">
        <header className="pro-detail-header"><PatientAvatar link={link}/><div><h2>Persona de ejemplo</h2><p className="pro-muted">Datos simulados</p></div></header>
        <nav className="pro-tabs" aria-label="Información de ejemplo">
          {([['plan', 'Plan vigente'], ['summary', 'Resumen'], ['records', 'Anotaciones']] as const).map(([value,label]) =>
            <button type="button" key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{label}</button>)}
        </nav>
        {tab === 'plan' ? <PlanView data={plan} /> : tab === 'summary' ? <SummaryView data={summary} /> : <MealRecordsView data={records} />}
      </section> : <section className="pro-card pro-empty-detail" aria-label="Ficha del paciente"><h2>Ficha del paciente</h2><p className="pro-muted">Elegí una persona para consultar lo que comparte.</p></section>}
    </div>
  </section>
}

function AuthorizedPreview({ token }: { token: string }) {
  const { status, unavailable } = useAccreditation(token)
  if (unavailable) return <main className="pro-page"><p role="alert">No pudimos confirmar tu acceso.</p><Link to="/perfil">Volver a Perfil</Link></main>
  if (!status) return <main className="pro-page" role="status">Confirmando acceso…</main>
  if (status.internalPreview !== true) return <Navigate to="/perfil" replace />
  return <main className="pro-shell">
    <header className="pro-topbar"><span className="pro-brand"><Brand size={24}/><span>Profesional</span></span><Link to="/perfil">Volver a Perfil</Link></header>
    <InternalPreviewDashboard/>
  </main>
}

export default function ProfessionalPreviewPage() {
  const { token, restoring } = useAuth()
  useTitle('Acceso interno · Miga Profesional')
  if (!token && restoring) return <main className="pro-page" role="status">Abriendo tu sesión…</main>
  if (!token) return <Navigate to="/login" replace />
  return <AuthorizedPreview key={token} token={token}/>
}
