import { useId, useRef, useState } from 'react'
import { answerFlexible, type EntryItemDto, type PatchItemResultDto } from '../../api/records'

interface Props {
  items: EntryItemDto[]
  token: string
  date: string
  onSaved: (result: PatchItemResultDto) => void
}

export function FlexibleQuestions({ items, token, date, onSaved }: Props) {
  const id = useId()
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const questions = items.filter((item, index) => item.ruleType === 'PREGUNTAR' && item.ruleSource === 'CATALOGO'
    && items.findIndex(other => other.food === item.food && other.ruleType === 'PREGUNTAR' && other.ruleSource === 'CATALOGO') === index)

  async function handleAnswer(item: EntryItemDto, flexible: boolean) {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setError(null)
    try {
      onSaved(await answerFlexible(token, date, item.id, flexible))
    } catch {
      setError('No se pudo guardar la respuesta. Intentá de nuevo.')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  return <>
    {questions.map(item => <div key={item.id} className="nota-pregunta pregunta" role="group"
      aria-labelledby={`${id}-${item.id}`} aria-describedby={`${id}-${item.id}-help`}>
      <span className="nota-pregunta__texto" id={`${id}-${item.id}`}>¿Tu plan cuenta «{item.food}» como comida flexible?</span>
      <span className="muted sm" id={`${id}-${item.id}-help`}>Si elegís Sí, suma sus grupos y cuenta como flexible.</span>
      <div className="nota-pregunta__acciones">
        <button disabled={saving} className="nota-pregunta__si" aria-label={`Sí, ${item.food} cuenta como comida flexible`} onClick={() => handleAnswer(item, true)}>Sí</button>
        <button disabled={saving} className="nota-pregunta__no" aria-label={`No, ${item.food} no cuenta como comida flexible`} onClick={() => handleAnswer(item, false)}>No</button>
      </div>
    </div>)}
    {error && <p className="nota-error" role="alert">{error}</p>}
  </>
}
