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
  const link: PatientLink = { consentId: 1, patientId: 1, firstName: 'Sofía Martínez',
    choices: { currentPlan: true, weekSummary: true, mealRecords: true, proposePlan: false }, recordsFrom: previousDay(date, 6) }
  const plan: CurrentPlan = { plan: { createdAt: previousDay(date, 6), mode: 'ESTRUCTURADO', meals: [
    { name: 'Desayuno', suggestedTime: '08:00', weekdays: null, portions: [{ group: 'Cereales', portions: 1 }, { group: 'Frutas', portions: 1 }, { group: 'Lácteos', portions: 1 }] },
    { name: 'Almuerzo', suggestedTime: '13:00', weekdays: null, portions: [{ group: 'Proteínas', portions: 2 }, { group: 'Verduras', portions: 2 }, { group: 'Cereales', portions: 1 }] },
    { name: 'Merienda', suggestedTime: '17:00', weekdays: null, portions: [{ group: 'Frutas', portions: 1 }, { group: 'Lácteos', portions: 1 }] },
    { name: 'Cena', suggestedTime: '20:30', weekdays: null, portions: [{ group: 'Proteínas', portions: 1 }, { group: 'Verduras', portions: 1 }, { group: 'Cereales', portions: 1 }] },
  ] } }
  // Datos inventados exclusivamente para probar la interfaz. Se derivan los totales
  // de los registros para que el resumen y las anotaciones sean coherentes.
  const food = (name: string, quantity: number, unit: string, group: string, portions: number): MealRecord['items'][number] =>
    ({ food: name, quantity, unit, group, portions, origin: null, ruleType: null, userDefined: false })
  const menus: Omit<MealRecord, 'date'>[][] = [
    [
      { meal: 'Desayuno', noteText: 'Tostada, manzana y yogur natural.', items: [food('Pan integral', 1, 'rebanada', 'Cereales', 1), food('Manzana', 1, 'u', 'Frutas', 1), food('Yogur natural', 1, 'vaso', 'Lácteos', 1)] },
      { meal: 'Almuerzo', noteText: 'Pollo con arroz y ensalada de tomate y zanahoria.', items: [food('Pollo', 120, 'g', 'Proteínas', 2), food('Arroz cocido', 0.5, 'taza', 'Cereales', 1), food('Ensalada', 2, 'tazas', 'Verduras', 2)] },
      { meal: 'Merienda', noteText: 'Yogur con banana.', items: [food('Yogur natural', 1, 'vaso', 'Lácteos', 1), food('Banana', 1, 'u', 'Frutas', 1)] },
      { meal: 'Cena', noteText: 'Tortilla con verduras y una tostada.', items: [food('Huevo', 1, 'u', 'Proteínas', 1), food('Verduras cocidas', 1, 'taza', 'Verduras', 1), food('Pan integral', 1, 'rebanada', 'Cereales', 1)] },
    ],
    [
      { meal: 'Desayuno', noteText: 'Avena con leche y pera.', items: [food('Avena', 30, 'g', 'Cereales', 1), food('Leche', 1, 'vaso', 'Lácteos', 1), food('Pera', 1, 'u', 'Frutas', 1)] },
      { meal: 'Almuerzo', noteText: 'Merluza al horno, puré y ensalada.', items: [food('Merluza', 120, 'g', 'Proteínas', 2), food('Puré de papa', 0.5, 'taza', 'Cereales', 1), food('Ensalada', 2, 'tazas', 'Verduras', 2)] },
      { meal: 'Merienda', noteText: 'Mandarina y yogur.', items: [food('Mandarina', 1, 'u', 'Frutas', 1), food('Yogur natural', 1, 'vaso', 'Lácteos', 1)] },
      { meal: 'Cena', noteText: 'Arroz con huevo y zapallitos.', items: [food('Arroz cocido', 0.5, 'taza', 'Cereales', 1), food('Huevo', 1, 'u', 'Proteínas', 1), food('Zapallitos', 1, 'taza', 'Verduras', 1)] },
    ],
  ]
  const days = [6, 5, 4, 3, 2, 1, 0].map(daysAgo => previousDay(date, daysAgo))
  const records: MealRecord[] = []
  const mealCounts = [4, 3, 4, 0, 4, 3, 2]
  days.forEach((day, i) => {
    records.push(...menus[i % menus.length].slice(0, mealCounts[i]).map(record => ({ ...record, date: day })))
  })
  const totalGoal = plan.plan?.meals.reduce((total, meal) => total + meal.portions.reduce((sum, portion) => sum + portion.portions, 0), 0) ?? null
  const summary: SummaryDay[] = days.map(day => {
    const dayRecords = records.filter(record => record.date === day)
    return {
      date: day, hasData: dayRecords.length > 0, hasPlan: true, totalGoal,
      totalRecorded: dayRecords.reduce((sum, record) => sum + record.items.reduce((total, item) => total + (item.portions ?? 0), 0), 0),
    }
  })
  records.sort((a, b) => b.date.localeCompare(a.date))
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
    <div className="pro-layout">
      <section className="pro-card pro-patients" aria-label="Pacientes vinculados"><header className="pro-list-header">
        <h2>Tus pacientes</h2><span className="pro-list-count">{example ? '1' : '0'}</span>
      </header>
      {example ? <ul className="pro-patient-list"><li><button type="button" className="pro-patient-button" aria-pressed={selected}
        onClick={() => setSelected(true)}><PatientAvatar link={link} /><span className="pro-patient-info"><strong>{link.firstName}</strong><small>3 secciones</small></span><span className="pro-patient-arrow" aria-hidden="true">›</span></button></li></ul>
        : <p className="pro-muted">No hay pacientes vinculados en esta página.</p>}
      </section>
      {example && selected ? <section className="pro-card pro-detail" aria-label="Ficha de ejemplo">
        <header className="pro-detail-header"><PatientAvatar link={link}/><div><h2>{link.firstName}</h2><p className="pro-muted">Información compartida</p></div></header>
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
