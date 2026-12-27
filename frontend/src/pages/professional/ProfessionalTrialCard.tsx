import { useEffect, useState } from 'react'
import './ProfessionalTrialCard.css'

type Trial = {
  state: 'BETA_INDEFINITE' | 'TRIAL_ACTIVE' | 'TRIAL_ENDED'
  startedAt: string
  endsAt: string | null
}

const BASE = import.meta.env.VITE_API_URL ?? ''
const PATH = '/api/v1/professional/trial'

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('es-UY', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Montevideo',
  }).format(new Date(value))
}

function isTrial(value: unknown): value is Trial {
  if (!value || typeof value !== 'object') return false
  const { state, startedAt, endsAt } = value as Partial<Trial>
  if (typeof startedAt !== 'string' || !Number.isFinite(Date.parse(startedAt))) return false
  if (state === 'BETA_INDEFINITE') return endsAt === null
  return (state === 'TRIAL_ACTIVE' || state === 'TRIAL_ENDED') &&
    typeof endsAt === 'string' && Number.isFinite(Date.parse(endsAt)) && Date.parse(endsAt) > Date.parse(startedAt)
}

/** Estado de la cuenta propia; sin pagos ni datos de pacientes. Se desmonta con
 * el dashboard cuando no se puede confirmar el acceso o se oculta la pantalla. */
export default function ProfessionalTrialCard({ token }: { token: string }) {
  const [trial, setTrial] = useState<Trial | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    let disposed = false
    let current: AbortController | null = null
    function load() {
      if (disposed || current) return
      const controller = new AbortController()
      current = controller
      const timeout = window.setTimeout(() => controller.abort(), 8000)
      fetch(BASE + PATH, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        cache: 'no-store', credentials: 'omit', signal: controller.signal,
      }).then(async response => {
        if (!response.ok) throw new Error('Estado no disponible')
        const result: unknown = await response.json()
        if (!isTrial(result)) throw new Error('Estado no disponible')
        if (!disposed && !controller.signal.aborted) {
          setTrial(result)
          setUnavailable(false)
        }
      }).catch(() => {
        if (!disposed) {
          setTrial(null)
          setUnavailable(true)
        }
      }).finally(() => {
        window.clearTimeout(timeout)
        if (current === controller) current = null
      })
    }
    load()
    const interval = window.setInterval(load, 15000)
    return () => {
      disposed = true
      current?.abort()
      window.clearInterval(interval)
    }
  }, [token])

  if (!trial) return <section className="pro-trial pro-trial-status" aria-label="Estado de tu cuenta">
    <p role="status" className="pro-muted">{unavailable ? 'No pudimos consultar el estado de tu cuenta.' : 'Consultando el estado de tu cuenta…'}</p>
  </section>
  return <details className="pro-trial pro-trial-disclosure" aria-label="Estado de tu cuenta">
    <summary>
      <span className="pro-trial-badge">{trial.state === 'BETA_INDEFINITE' ? 'Beta gratuita' :
        trial.state === 'TRIAL_ACTIVE' ? 'Prueba activa' : 'Prueba finalizada'}</span>
      <span className="pro-trial-label">Tu cuenta</span>
      <span className="pro-trial-chevron" aria-hidden="true">⌄</span>
    </summary>
    <div className="pro-trial-copy">
      <h2>{trial.state === 'BETA_INDEFINITE' ? 'Miga Profesional Beta' : 'Miga Profesional · Prueba'}</h2>
      {trial.state === 'BETA_INDEFINITE'
        ? <p className="pro-muted">Estás en la beta gratuita, sin fecha de vencimiento.</p>
        : trial.state === 'TRIAL_ACTIVE' && trial.endsAt
          ? <p className="pro-muted">Tenés una prueba gratuita hasta el <strong>{dateLabel(trial.endsAt)}</strong>.</p>
          : <p className="pro-muted">Tu período de prueba finalizó. No se realizó ningún cobro automático.</p>}
    </div>
  </details>
}
