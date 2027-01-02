import { useRef, useState } from 'react'
import { PatientAvatar, PatientDetailHeader, PlanView, SummaryView, MealRecordsView } from '../ProfessionalPage'
import type { PatientLink } from '../../api/professionals'
import type { DemoData } from '../../api/professionalDemo'
import { defaultDemo, demoDay, demoToday, demoPersonView } from './demoData'
import '../ProfessionalPage.css'

type Tab = 'plan' | 'summary' | 'records'
export default function InternalPreviewDashboard({ data = defaultDemo() }: { data?: DemoData }) {
  const [example, setExample] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  const selectedTrigger = useRef<HTMLButtonElement | null>(null)
  function returnToPatients() {
    setSelected(null)
    if (selectedTrigger.current?.isConnected) selectedTrigger.current.focus()
    selectedTrigger.current = null
  }
  const [tab, setTab] = useState<Tab>('plan')
  const [practiceInvite, setPracticeInvite] = useState(false)
  const date = demoToday()
  const links: PatientLink[] = data.people.map((person,i) => ({ consentId: i+1, patientId: i+1, firstName: person.name,
    choices: { currentPlan: true, weekSummary: true, mealRecords: true, proposePlan: false }, recordsFrom: demoDay(date, 6) }))
  const link = selected===null ? null : links[selected]
  const view = selected===null || !data.people[selected] ? null : demoPersonView(data.people[selected],date)
  return <section className="pro-page" aria-label="Miga Profesional · acceso interno">
    <header className="pro-heading"><h1>Pacientes</h1><p className="pro-muted">Acceso interno de prueba. Los cambios de la demo no afectan a pacientes reales.</p></header>
    <div className="pro-workspace-tools">
      <section className="pro-card"><strong>Miga Profesional Beta</strong><p className="pro-muted">Acceso de prueba gratuito, sin acreditación clínica.</p></section>
      <button type="button" className="pro-primary" onClick={() => { setExample(!example); setSelected(null); selectedTrigger.current = null; setTab('plan') }}>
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
        <h2>Tus pacientes</h2><span className="pro-list-count">{example ? links.length : '0'}</span>
      </header>
      {example ? <ul className="pro-patient-list">{links.map((person,i)=><li key={person.patientId}><button type="button" className="pro-patient-button" aria-pressed={selected===i}
        onClick={event => {selectedTrigger.current = event.currentTarget; setSelected(i); setTab('plan'); setFocusRequest(n => n + 1)}}><PatientAvatar link={person} /><span className="pro-patient-info"><strong>{person.firstName}</strong><small>3 secciones</small></span><span className="pro-patient-arrow" aria-hidden="true">›</span></button></li>)}</ul>
        : <p className="pro-muted">No hay pacientes vinculados en esta página.</p>}
      </section>
      {example && link && view ? <section className="pro-card pro-detail" aria-label="Ficha de ejemplo">
        <PatientDetailHeader link={link} focusRequest={focusRequest} onBack={returnToPatients} />
        <nav className="pro-tabs" aria-label="Información de ejemplo">
          {([['plan', 'Plan vigente'], ['summary', 'Resumen'], ['records', 'Anotaciones']] as const).map(([value,label]) =>
            <button type="button" key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{label}</button>)}
        </nav>
        {tab === 'plan' ? <PlanView data={view.plan} /> : tab === 'summary' ? <SummaryView data={view.summary} /> : <MealRecordsView data={view.records} />}
      </section> : <section className="pro-card pro-empty-detail" aria-label="Ficha del paciente"><h2>Ficha del paciente</h2><p className="pro-muted">Elegí una persona.</p></section>}
    </div>
  </section>
}

