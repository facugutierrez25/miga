import DictationButton from '../../components/DictationButton'

// Mismo límite que NoteRequest del backend; se aplica al texto que se envía.
export const MAX_NOTE_LENGTH = 2000

interface Props {
  onCancelEdit: () => void
  meal: { id?: number; name: string }
  textareaId: string
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  text: string
  editDraft: (update: (current: string) => string) => void
  error: string | null
  loadingSuggestions: boolean
  suggestions: string[]
  hasNote: boolean
  hasDraft: boolean
  saving: boolean
  conflict: boolean
  handleSave: (value?: string) => Promise<void>
  deleteRef: React.RefObject<HTMLButtonElement | null>
  onConfirmDelete: () => void
  onCancelDelete: () => void
  confirming: boolean
  confirmRef: React.RefObject<HTMLButtonElement | null>
  handleDelete: () => Promise<void>
}

export function NoteEditor({ onCancelEdit, meal, textareaId, textareaRef, text, editDraft, error, loadingSuggestions,
  suggestions, hasNote, hasDraft, saving, conflict, handleSave, deleteRef, onConfirmDelete, onCancelDelete,
  confirming, confirmRef, handleDelete }: Props) {
  const length = text.trim().length
  const tooLong = length > MAX_NOTE_LENGTH
  const showLength = length >= MAX_NOTE_LENGTH - 200
  const describedBy = [
    error && `nota-error-${meal.id}`,
    showLength && `${textareaId}-length`,
  ].filter(Boolean).join(' ') || undefined

  return <>
    <label className="nota-label" htmlFor={textareaId}>¿Qué comiste?</label>
    <textarea
      id={textareaId}
      ref={textareaRef}
      className="nota-textarea"
      placeholder="Por ejemplo: tarta de zapallitos y ensalada"
      value={text}
      onChange={e => { const value = e.target.value; editDraft(() => value) }}
      rows={2}
      aria-invalid={error || tooLong ? true : undefined}
      aria-describedby={describedBy}
    />
    {showLength && (
      <p id={`${textareaId}-length`} className={tooLong ? 'nota-error' : 'muted sm'}>
        {tooLong && <>La nota admite hasta 2000 caracteres. Acortala para guardar. </>}
        {length} de {MAX_NOTE_LENGTH} caracteres
      </p>
    )}

    {!loadingSuggestions && suggestions.length > 0 && !hasNote && !text.trim() && (
      <section className="nota-sugerencias" aria-labelledby={`sugerencias-${meal.id}`}>
        <h3 id={`sugerencias-${meal.id}`} className="nota-sugerencias__titulo">Lo de siempre</h3>
        <p className="nota-sugerencias__ayuda">Guardá directo o ajustá primero.</p>
        {suggestions.map((s, i) => (
          <div className="nota-sugerencia__fila" key={i}>
          <button
            className="nota-sugerencia"
            type="button"
            aria-label={`Anotar: ${s}`}
            disabled={saving || conflict}
            onClick={() => void handleSave(s)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            <span>{s}</span>
          </button>
          <button type="button" className="nota-sugerencia__ajustar"
            aria-label={`Ajustar: ${s}`} disabled={saving || conflict}
            onClick={() => { editDraft(current => current.trim() ? current : s); textareaRef.current?.focus() }}>
            Ajustar
          </button>
          </div>
        ))}
      </section>
    )}

    <div className="nota-acciones">
      <button
        className="nota-btn-guardar"
        onClick={() => void handleSave()}
        disabled={saving || conflict || !length || tooLong}
      >
        {saving ? 'Guardando…' : hasNote ? 'Guardar cambios' : 'Guardar'}
      </button>
      <DictationButton iconOnly disabled={saving} onTranscript={transcript => {
        editDraft(current => current.trim() ? `${current.trimEnd()} ${transcript}` : transcript)
      }} />
      {!hasNote && hasDraft && <button type="button" className="nota-btn-cancelar" disabled={saving} onClick={onCancelEdit}>Descartar borrador</button>}
      {hasNote && !confirming && <>
        <button type="button" className="nota-btn-cancelar" disabled={saving} onClick={onCancelEdit}>Cancelar</button>
        <button type="button" className="nota-btn-cancelar" ref={deleteRef} disabled={saving || conflict} onClick={onConfirmDelete}>Borrar lo anotado</button>
      </>}

    </div>

    {confirming && (
      <div className="nota-confirmar" role="group" aria-labelledby={`confirmar-${meal.id}`}>
        <p id={`confirmar-${meal.id}`}>
          ¿Borrar todo lo anotado en {meal.name}? Se quita la nota y lo que sumó al día.
        </p>
        <div className="nota-confirmar__acciones">
          <button type="button" ref={confirmRef} className="nota-btn-confirmar" disabled={saving || conflict}
            onClick={() => void handleDelete()}>
            Borrar
          </button>
          <button type="button" className="nota-btn-cancelar"
            onClick={onCancelDelete}>
            Cancelar
          </button>
        </div>
      </div>
    )}

  </>
}
