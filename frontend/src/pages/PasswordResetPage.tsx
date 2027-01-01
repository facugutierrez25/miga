import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { requestPasswordReset, resetPassword } from '../api/users'
import Brand from '../components/Brand'
import { useTitle } from '../hooks/useTitle'
import './RegisterPage.css'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PWD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{10,}$/

export function RequestPasswordResetPage() {
  useTitle('Recuperar contraseña | Miga')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (pending.current || done) return
    if (!EMAIL_RE.test(email.trim())) { setError('Ingresá un email válido.'); return }
    pending.current = true
    setError(''); setBusy(true)
    try { await requestPasswordReset(email.trim()); setDone(true) }
    catch (err) { setError(err instanceof Error ? err.message : 'No pudimos enviar la solicitud. Intentá de nuevo.') }
    finally { pending.current = false; setBusy(false) }
  }
  return <main className="register-page"><div className="register-card">
    <div className="register-brand"><Brand size={30} /></div>
    <h1 className="register-title">Recuperar contraseña</h1>
    {done ? <div role="status">Si el email pertenece a una cuenta verificada, te llegará un enlace. Revisá también el correo no deseado.</div> :
      <form onSubmit={submit} noValidate aria-busy={busy}>
        <p>Ingresá el email con el que creaste tu cuenta.</p>
        <div className="register-field"><label htmlFor="reset-email">Email</label>
          <input id="reset-email" type="email" autoComplete="email" required maxLength={320}
            value={email} disabled={busy} onChange={e => { if (!pending.current) { setEmail(e.target.value); setError('') } }} />
        </div>
        {error && <p role="alert" className="register-error">{error}</p>}
        <button type="submit" className="register-submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar enlace'}</button>
      </form>}
    {done && <p className="register-footer"><button type="button" onClick={() => setDone(false)}>Volver a solicitar</button></p>}
    <p className="register-footer"><Link to="/login">Volver a iniciar sesión</Link></p>
  </div></main>
}

export function ResetPasswordPage() {
  useTitle('Restablecer contraseña | Miga')
  const location = useLocation()
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '')
  useEffect(() => {
    // A fragment never goes to the server. Remove it from the current history entry after capturing in memory.
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  }, [])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const validToken = /^[A-Za-z0-9_-]{43}$/.test(token)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!validToken || pending.current || done) return
    if (!PWD_RE.test(password) || new TextEncoder().encode(password).length > 72) {
      setError('Usá al menos 10 caracteres, con mayúscula, minúscula, número y símbolo, sin superar 72 bytes.'); return
    }
    if (password !== confirm) { setError('Las contraseñas no coinciden.'); return }
    pending.current = true
    setError(''); setBusy(true)
    try { await resetPassword(token, password); setPassword(''); setConfirm(''); setDone(true) }
    catch (err) { setError(err instanceof Error ? err.message : 'No pudimos cambiar la contraseña. Intentá de nuevo.') }
    finally { pending.current = false; setBusy(false) }
  }
  return <main className="register-page"><div className="register-card">
    <div className="register-brand"><Brand size={30} /></div>
    <h1 className="register-title">Restablecer contraseña</h1>
    {done ? <p role="status">Contraseña cambiada. Volvé a iniciar sesión con tu nueva contraseña.</p> :
      !validToken ? <p role="alert">El enlace venció o no es válido.</p> :
      <form onSubmit={submit} noValidate aria-busy={busy}>
        <div className="register-field"><label htmlFor="new-password">Contraseña nueva</label>
          <input id="new-password" type="password" autoComplete="new-password" required maxLength={72}
            aria-describedby="reset-password-hint" value={password} disabled={busy} onChange={e => { if (!pending.current) { setPassword(e.target.value); setError('') } }} />
          <p id="reset-password-hint" className="register-hint">Mínimo 10 caracteres, mayúscula, minúscula, número y símbolo.</p>
        </div>
        <div className="register-field"><label htmlFor="confirm-password">Repetí la contraseña</label>
          <input id="confirm-password" type="password" autoComplete="new-password" required maxLength={72}
            value={confirm} disabled={busy} onChange={e => { if (!pending.current) { setConfirm(e.target.value); setError('') } }} />
        </div>
        {error && <p role="alert" className="register-error">{error}</p>}
        <button type="submit" className="register-submit" disabled={busy}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</button>
      </form>}
    {!done && <p className="register-footer"><Link to="/recuperar-contrasena">Pedir otro enlace</Link></p>}
    <p className="register-footer"><Link to="/login">Volver a iniciar sesión</Link></p>
  </div></main>
}
