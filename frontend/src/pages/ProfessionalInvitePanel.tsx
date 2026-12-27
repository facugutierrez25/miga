import { useEffect, useRef, useState, type FormEvent } from 'react'
import { issueProfessionalInvitation } from '../api/professionals'
import './ProfessionalLinks.css'

export default function ProfessionalInvitePanel({ token }: { token: string }) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (request.current || !email.trim()) return
    const controller = new AbortController()
    request.current = controller
    setStatus('sending')
    try {
      await issueProfessionalInvitation(token, email.trim(), controller.signal)
      if (!controller.signal.aborted) { setEmail(''); setStatus('sent') }
    } catch {
      if (!controller.signal.aborted) setStatus('error')
    } finally { if (request.current === controller) request.current = null }
  }
  return <section className="pro-card pro-invite" aria-label="Invitar paciente">
    <h2>Invitar paciente</h2>
    <p className="pro-muted">La persona decide qué compartir. No tendrás acceso hasta que acepte.</p>
    <form onSubmit={submit} className="professional-invite-form">
      <label htmlFor="invite-email">Email del paciente</label>
      <div>
        <input id="invite-email" type="email" autoComplete="off" value={email} maxLength={254} required
          disabled={status === 'sending'} onChange={e => { setEmail(e.target.value); setStatus('idle') }} />
        <button type="submit" className="pro-primary" disabled={status === 'sending' || !email.trim()}>
          {status === 'sending' ? 'Enviando…' : 'Enviar invitación'}
        </button>
      </div>
    </form>
    {status === 'sent' && <p role="status" className="pro-muted">Solicitud recibida. Si corresponde, la persona recibirá un enlace por correo.</p>}
    {status === 'error' && <p role="alert" className="professional-error">No pudimos confirmar la solicitud. Intentá de nuevo.</p>}
  </section>
}
