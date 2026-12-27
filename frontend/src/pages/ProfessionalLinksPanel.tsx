import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ProfessionalUnavailable, readMyProfessionalLinks, revokeProfessionalLink,
  type MyProfessionalPage } from '../api/professionals'
import { SCOPE_LABELS } from './professionalChoices'
import './ProfessionalLinks.css'

type State = { kind: 'loading' } | { kind: 'hidden' } | { kind: 'unavailable' } | { kind: 'ready'; page: MyProfessionalPage }

function dateLabel(day: string) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('es-UY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Montevideo' })
}

export default function ProfessionalLinksPanel({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [cursor, setCursor] = useState(0)
  const [previous, setPrevious] = useState<number[]>([])
  const [revision, setRevision] = useState(0)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [suspended, setSuspended] = useState(document.visibilityState === 'hidden')
  const [message, setMessage] = useState('')
  const read = useRef<AbortController | null>(null)
  const mutation = useRef<AbortController | null>(null)
  const paused = useRef(false)

  const reload = useCallback(() => {
    read.current?.abort()
    paused.current = false
    setConfirm(null)
    setState({ kind: 'loading' })
    setRevision(r => r + 1)
  }, [])
  useEffect(() => {
    if (suspended || paused.current) return
    let disposed = false
    function load() {
      if (disposed || paused.current || read.current || mutation.current) return
      const controller = new AbortController()
      read.current = controller
      readMyProfessionalLinks(token, cursor, controller.signal).then(page => {
        if (disposed || controller.signal.aborted || paused.current) return
        setState({ kind: 'ready', page })
        setConfirm(id => id !== null && page.links.some(link => link.consentId === id) ? id : null)
      }).catch(error => {
        if (disposed || controller.signal.aborted) return
        setConfirm(null)
        // Flag backend apagado o cuenta que no tiene acceso a esta sección:
        // no montar la funcionalidad en Perfil.
        if (error instanceof ProfessionalUnavailable && error.status === 404) {
          paused.current = true; setState({ kind: 'hidden' })
        } else { paused.current = true; setState({ kind: 'unavailable' }) }
      }).finally(() => { if (read.current === controller) read.current = null })
    }
    load()
    const interval = window.setInterval(load, 15000)
    return () => { disposed = true; window.clearInterval(interval); read.current?.abort(); read.current = null }
  }, [token, cursor, revision, suspended])

  useEffect(() => {
    function hide() {
      paused.current = true
      read.current?.abort(); read.current = null
      mutation.current?.abort(); mutation.current = null
      flushSync(() => { setConfirm(null); setState({ kind: 'loading' }); setSuspended(true); setMessage('') })
    }
    function show() {
      if (document.visibilityState === 'hidden') return
      setSuspended(false); reload()
    }
    function visibility() { if (document.visibilityState === 'hidden') hide(); else show() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('blur', hide)
    window.addEventListener('focus', show)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      read.current?.abort(); mutation.current?.abort()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', hide)
      window.removeEventListener('focus', show)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [reload])

  async function revoke(consentId: number) {
    if (mutation.current || confirm !== consentId) return
    paused.current = true
    read.current?.abort(); read.current = null
    const controller = new AbortController()
    mutation.current = controller
    setConfirm(null); setState({ kind: 'loading' }); setMessage('')
    try {
      await revokeProfessionalLink(token, consentId, controller.signal)
      if (!controller.signal.aborted) {
        setMessage('Acceso revocado. Ya no puede consultar la información de este vínculo.')
        setCursor(0); setPrevious([]); reload()
      }
    } catch {
      if (!controller.signal.aborted) {
        setMessage('No pudimos confirmar la revocación. Volvé a consultar.')
        setState({ kind: 'unavailable' })
      }
    } finally { if (mutation.current === controller) mutation.current = null }
  }

  function paginate(next: number, back = false) {
    setPrevious(values => back ? values.slice(0, -1) : [...values, cursor])
    setCursor(next); reload()
  }

  // Si el backend no confirmó capacidad, no mostrar los datos ni una sección
  // cargada desde caché. El flag de compilación además evita montar el componente.
  if (state.kind === 'hidden' || suspended) return null
  return <>
    <h2>Vínculos profesionales</h2>
    <section className="perfil-card professional-links" aria-label="Vínculos profesionales">
      <p>Vos decidís qué información compartís. Podés retirar el acceso cuando quieras.</p>
      {message && <p role="status" className="professional-muted">{message}</p>}
      {state.kind === 'loading' && <p role="status" className="professional-muted">Consultando vínculos…</p>}
      {state.kind === 'unavailable' && <>
        <p className="professional-muted">No pudimos confirmar tus vínculos.</p>
        <button className="professional-secondary" type="button" onClick={reload}>Volver a intentar</button>
      </>}
      {state.kind === 'ready' && <>
        {state.page.links.length === 0 && <p className="professional-muted">No tenés vínculos activos.</p>}
        {state.page.links.map(link => {
          const granted = SCOPE_LABELS.filter(scope => link.choices[scope.key])
          return <article className="professional-link-card" key={link.consentId}>
            <h3>{link.professionalName}</h3>
            <p className="professional-muted">{link.professionalVerified ? 'Profesional verificado' : 'Acceso profesional suspendido'}</p>
            <p>Compartís tu nombre de pila{granted.length ? ' y:' : '.'}</p>
            {granted.length > 0 && <ul>{granted.map(scope => <li key={scope.key}>{scope.title}</li>)}</ul>}
            {(link.choices.weekSummary || link.choices.mealRecords) && <p className="professional-muted">Registros desde el {dateLabel(link.recordsFrom)}.</p>}
            {confirm === link.consentId ? <div className="professional-confirm">
              <p>¿Retirar el acceso de este profesional? Ya no podrá consultar ni proponer con este vínculo.</p>
              <div>
                <button type="button" className="professional-danger" onClick={() => void revoke(link.consentId)}>Sí, revocar</button>
                <button type="button" className="professional-secondary" onClick={() => setConfirm(null)}>Volver</button>
              </div>
            </div> : <button type="button" className="professional-secondary" onClick={() => setConfirm(link.consentId)}>Revocar acceso</button>}
          </article>
        })}
        <div className="professional-pages">
          {previous.length > 0 && <button className="professional-secondary" type="button" onClick={() => paginate(previous.at(-1)!, true)}>Anterior</button>}
          {state.page.nextCursor !== null && <button className="professional-secondary" type="button" onClick={() => paginate(state.page.nextCursor!)}>Siguiente</button>}
        </div>
      </>}
    </section>
  </>
}
