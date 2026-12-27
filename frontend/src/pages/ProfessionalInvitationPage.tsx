import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { getMe, login, resendVerification } from '../api/users'
import { useAuth } from '../auth/authTypes'
import Brand from '../components/Brand'
import { useTitle } from '../hooks/useTitle'
import { acceptProfessionalInvitation, declineProfessionalInvitation, previewProfessionalInvitation,
  type InvitationPreview, type ProfessionalScopes } from '../api/professionals'
import { NO_SCOPES, SCOPE_LABELS } from './professionalChoices'
import { clearInitialProfessionalInvitation, initialProfessionalInvitationHash } from './professionalInvitationMemory'
import './RegisterPage.css'
import './ProfessionalLinks.css'

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/
function tokenFromHash(hash: string) {
  const value = new URLSearchParams(hash.slice(1)).get('token') ?? ''
  return TOKEN_RE.test(value) ? value : ''
}
function dateLabel(day: string) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('es-UY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Montevideo' })
}

function InvitationLogin() {
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unverified, setUnverified] = useState(false)
  const [resent, setResent] = useState(false)
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setUnverified(false); setResent(false)
    try {
      const session = await login(email.trim(), password)
      const profile = await getMe(session)
      if (active.current) auth.login(session, profile.firstName)
    } catch (e) {
      if (!active.current) return
      if (e instanceof Error && e.message === 'EMAIL_NOT_VERIFIED') setUnverified(true)
      else setError('No pudimos iniciar sesión. Revisá los datos.')
    } finally { if (active.current) { setPassword(''); setBusy(false) } }
  }
  async function resend() {
    if (busy) return
    setBusy(true)
    try { await resendVerification(email.trim()); if (active.current) setResent(true) }
    catch { if (active.current) setError('No se pudo reenviar el enlace. Intentá de nuevo.') }
    finally { if (active.current) setBusy(false) }
  }
  return <>
    <p>Iniciá sesión con el mismo email al que llegó esta invitación.</p>
    <form onSubmit={submit}>
      <div className="register-field"><label htmlFor="invite-login-email">Email</label>
        <input id="invite-login-email" type="email" autoComplete="email" required value={email}
          onChange={e => setEmail(e.target.value)} disabled={busy} /></div>
      <div className="register-field"><label htmlFor="invite-login-password">Contraseña</label>
        <input id="invite-login-password" type="password" autoComplete="current-password" required value={password}
          onChange={e => setPassword(e.target.value)} disabled={busy} /></div>
      {error && <p className="register-error" role="alert">{error}</p>}
      <button className="register-submit" type="submit" disabled={busy}>{busy ? 'Ingresando…' : 'Iniciar sesión'}</button>
    </form>
    {unverified && <div>
      <p role="alert">Verificá tu email para revisar la invitación. Después volvé a iniciar sesión aquí o abrí el correo de invitación otra vez.</p>
      <button type="button" className="professional-secondary" onClick={resend} disabled={busy || resent}>
        {resent ? 'Enlace reenviado' : 'Reenviar verificación'}
      </button>
    </div>}
    <p className="register-footer">¿No tenés cuenta? <Link to="/register">Registrate</Link> y volvé a abrir el correo de invitación.</p>
    <p className="register-footer"><Link to="/recuperar-contrasena">Recuperá tu contraseña</Link> y abrí el enlace original nuevamente.</p>
  </>
}

function ReviewInvitation({ session, invitation, finish, changeAccount }: {
  session: string; invitation: string; finish: (result: 'accepted' | 'declined') => void; changeAccount: () => void
}) {
  const [preview, setPreview] = useState<InvitationPreview | null>(null)
  const [choices, setChoices] = useState<ProfessionalScopes>({ ...NO_SCOPES })
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable' | 'accepting' | 'declining'>('loading')
  const request = useRef<AbortController | null>(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    previewProfessionalInvitation(session, invitation, controller.signal).then(result => {
      if (!controller.signal.aborted) { setPreview(result); setState('ready') }
    }).catch(() => {
      if (!controller.signal.aborted) { setPreview(null); setState('unavailable') }
    }).finally(() => { if (request.current === controller) request.current = null })
    return () => { controller.abort(); if (request.current === controller) request.current = null }
  }, [session, invitation, revision])
  useEffect(() => {
    function hide() {
      request.current?.abort()
      request.current = null
      flushSync(() => { setPreview(null); setChoices({ ...NO_SCOPES }); setState('loading') })
    }
    function show() {
      if (document.visibilityState !== 'hidden') setRevision(r => r + 1)
    }
    function visibility() { if (document.visibilityState === 'hidden') hide(); else show() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      request.current?.abort()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [])

  async function decide(result: 'accepted' | 'declined') {
    if (!preview || request.current || state !== 'ready') return
    const controller = new AbortController(); request.current = controller
    setState(result === 'accepted' ? 'accepting' : 'declining')
    try {
      if (result === 'accepted') await acceptProfessionalInvitation(session, invitation, preview.consentVersion, choices, controller.signal)
      else await declineProfessionalInvitation(session, invitation, controller.signal)
      if (!controller.signal.aborted) finish(result)
    } catch {
      if (!controller.signal.aborted) { setPreview(null); setChoices({ ...NO_SCOPES }); setState('unavailable') }
    } finally { if (request.current === controller) request.current = null }
  }

  if (state === 'unavailable') return <>
    <p role="alert">La invitación no está disponible para esta cuenta. Puede haber vencido, haberse usado o pertenecer a otro email. Si ya elegiste permisos, revisá Perfil para confirmar el vínculo.</p>
    <button type="button" className="professional-secondary" onClick={changeAccount}>Ingresar con otra cuenta</button>
    <p className="register-footer"><Link to="/perfil">Ir a Perfil</Link></p>
  </>
  if (!preview) return <p role="status">Confirmando la invitación…</p>
  const busy = state !== 'ready'
  return <>
    <section className="professional-identity" aria-label="Identidad verificada">
      <p className="professional-muted">Te invita un profesional verificado</p>
      <strong>{preview.professionalName}</strong>
      <span>{preview.professionalEmail}</span>
    </section>
    <p>El vínculo permite que este profesional te acompañe entre consultas. Si aceptás, podrá ver tu nombre de pila. Elegí qué información adicional querés compartir:</p>
    <fieldset className="professional-scopes" disabled={busy}>
      <legend>Permisos opcionales</legend>
      {SCOPE_LABELS.map(scope => <label key={scope.key}>
        <input type="checkbox" checked={choices[scope.key]} onChange={e => setChoices(c => ({ ...c, [scope.key]: e.target.checked }))} />
        <span><strong>{scope.title}</strong><small>{scope.detail}</small></span>
      </label>)}
    </fieldset>
    <p className="professional-muted">El resumen y las anotaciones se comparten desde el día siguiente a aceptar (si aceptás hoy, desde el {dateLabel(preview.recordsFrom)}). No se comparte historial anterior. El plan vigente solo se comparte si lo elegís. Podés retirar el acceso desde Perfil en cualquier momento. Eso detiene el acceso futuro en Miga, pero no borra lo que el profesional ya haya consultado o guardado fuera de Miga.</p>
    <p className="professional-muted">Aceptar es voluntario y autoriza solo el vínculo y los permisos que marcaste. Si rechazás la invitación, podés seguir usando Miga.</p>
    <button type="button" className="register-submit" disabled={busy} onClick={() => void decide('accepted')}>
      {state === 'accepting' ? 'Aceptando…' : 'Aceptar invitación'}
    </button>
    <button type="button" className="professional-secondary professional-decline" disabled={busy} onClick={() => void decide('declined')}>
      {state === 'declining' ? 'Rechazando…' : 'Rechazar invitación'}
    </button>
    <p className="register-footer"><button type="button" className="professional-link" onClick={changeAccount} disabled={busy}>Ingresar con otra cuenta</button></p>
  </>
}

export default function ProfessionalInvitationPage() {
  const location = useLocation()
  useTitle('Invitación profesional · Miga')
  // El layout effect se ejecuta antes de las peticiones de los componentes hijos.
  // El fragmento nunca viaja al servidor y se elimina del historial al capturarlo.
  useLayoutEffect(() => {
    if (window.location.hash || window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname)
    clearInitialProfessionalInvitation()
  }, [location.key])
  if (import.meta.env.VITE_PROFESSIONALS_ENABLED !== 'true') return <Navigate to="/" replace />
  return <InvitationSession key={location.key} initialToken={tokenFromHash(location.hash || initialProfessionalInvitationHash())} />
}

function InvitationSession({ initialToken }: { initialToken: string }) {
  const auth = useAuth()
  const [invitation, setInvitation] = useState(initialToken)
  const [result, setResult] = useState<'accepted' | 'declined' | null>(null)
  useEffect(() => {
    // No dejar el bearer en una página congelada por el historial del navegador.
    const clear = () => flushSync(() => setInvitation(''))
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [])
  function finish(next: 'accepted' | 'declined') { setInvitation(''); setResult(next) }
  return <main className="register-page professional-invitation"><div className="register-card">
    <div className="register-brand"><Brand size={30} /></div>
    <h1 className="register-title">Invitación profesional</h1>
    {result ? <>
      <p role="status">{result === 'accepted' ? 'Vínculo aceptado. Podés ver los permisos y retirarlos desde Perfil.' : 'Invitación rechazada. No se compartió información.'}</p>
      <Link className="professional-secondary professional-profile-link" to="/perfil">Ir a Perfil</Link>
    </> : !invitation ? <p role="alert">El enlace no es válido o ya no está en esta pantalla. Volvé a abrir el correo de invitación.</p>
      : auth.restoring && !auth.token ? <p role="status">Abriendo tu sesión…</p>
      : auth.token ? <ReviewInvitation key={auth.token + invitation} session={auth.token} invitation={invitation}
          finish={finish} changeAccount={auth.logout} />
      : <InvitationLogin />}
  </div></main>
}
