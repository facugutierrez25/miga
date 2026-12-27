import { useEffect, useRef, useState, type FormEvent } from 'react'
import { sendFeedback, type FeedbackCategory } from '../api/feedback'

export default function FeedbackPanel({ token, onClose }: { token: string; onClose: () => void }) {
  const [category, setCategory] = useState<FeedbackCategory>('BUG')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    formRef.current?.scrollIntoView?.({ block: 'start' })
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || !message.trim() || message.length > 2000) return
    pending.current = true
    setSending(true)
    setError('')
    try {
      await sendFeedback(token, category, message.trim())
      setSent(true)
      setMessage('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar. Intentá de nuevo.')
    } finally {
      pending.current = false
      setSending(false)
    }
  }

  if (sent) return <div className="perfil-feedback">
    <p role="status">Gracias por ayudarnos a mejorar Miga. Recibimos tu comentario.</p>
    <button type="button" className="btn-cerrar-sesion" onClick={onClose}>Cerrar</button>
  </div>

  return <form ref={formRef} className="perfil-feedback" onSubmit={submit} aria-busy={sending}>
    <fieldset disabled={sending}>
      <legend>¿Qué querés contarnos?</legend>
      <label><input type="radio" name="feedback-category" value="BUG" checked={category === 'BUG'} onChange={() => setCategory('BUG')} /> Reportar un problema</label>
      <label><input type="radio" name="feedback-category" value="SUGGESTION" checked={category === 'SUGGESTION'} onChange={() => setCategory('SUGGESTION')} /> Sugerir una mejora</label>
    </fieldset>
    <label htmlFor="feedback-message">Contanos un poco más</label>
    <textarea id="feedback-message" rows={4} maxLength={2000} required disabled={sending}
      placeholder={category === 'BUG' ? '¿Qué estabas haciendo y qué pasó?' : '¿Qué te facilitaría usar Miga?'}
      value={message} onChange={event => setMessage(event.target.value)}
      aria-describedby="feedback-privacy" />
    <p id="feedback-privacy" className="perfil-muted">No incluyas datos personales ni información de salud. Usamos tu comentario para mejorar Miga.</p>
    {error && <p role="alert">{error}</p>}
    <button className="perfil-feedback-submit" type="submit" disabled={sending || !message.trim()}>
      {sending ? 'Enviando…' : 'Enviar comentario'}
    </button>
    <button type="button" className="btn-cerrar-sesion" disabled={sending} onClick={onClose}>Cancelar</button>
  </form>
}
