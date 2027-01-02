import { useEffect, useRef, useState, type ReactNode } from 'react'
import BottomSheet from '../../components/BottomSheet'
import { formatPortions } from '../../components/crumbSlots'
import type { PlanFoodGroupDto } from '../../api/plans'
import type { MealDraft } from './MealSheet'
import { MAX_IMPORT_LENGTH, parsePlanImport } from './parsePlanImport'
import { extractPdfText } from './extractPdfText'
import { useDraftGuard } from './useDraftGuard'
import './PlanImportSheet.css'

export default function PlanImportSheet({ groups, replacing, busy, error, conflict, onReload, onClose, onSave, onDirtyChange, children }: {
  groups: PlanFoodGroupDto[]
  replacing: boolean
  busy: boolean
  error: string | null
  conflict: boolean
  onReload: () => void
  onClose: () => void
  onSave: (meals: MealDraft[]) => void
  onDirtyChange: (dirty: boolean) => void
  children?: ReactNode
}) {
  const [source, setSource] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pendingPdfText, setPendingPdfText] = useState<string | null>(null)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [fromPdf, setFromPdf] = useState(false)
  const pdfRequest = useRef<AbortController | null>(null)
  useEffect(() => () => pdfRequest.current?.abort(), [])
  const cancelPdf = () => {
    pdfRequest.current?.abort()
    pdfRequest.current = null
    setPdfBusy(false)
  }
  const applyPdfText = (text: string) => {
    setSource(text)
    setFromPdf(true)
    setShowErrors(false)
    setReviewing(false)
  }
  const readPdf = async (file: File) => {
    if (busy || pdfRequest.current || pendingPdfText !== null) return
    const request = new AbortController()
    pdfRequest.current = request
    setPdfBusy(true)
    setPdfError(null)
    try {
      const text = await extractPdfText(file, request.signal)
      if (pdfRequest.current === request && !request.signal.aborted) {
        if (source) setPendingPdfText(text)
        else applyPdfText(text)
      }
    } catch (error) {
      if (pdfRequest.current === request && !request.signal.aborted) {
        setPdfError(error instanceof Error ? error.message : 'No pude leer el PDF.')
      }
    } finally {
      if (pdfRequest.current === request) {
        pdfRequest.current = null
        setPdfBusy(false)
      }
    }
  }
  const guard = useDraftGuard(source, onDirtyChange, busy)
  const parsed = parsePlanImport(source, groups)
  const valid = parsed.meals.length > 0 && !parsed.errors.length
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  const errorsHeading = useRef<HTMLHeadingElement>(null)
  const replaceHeading = useRef<HTMLHeadingElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const returnToEditor = useRef(false)
  useEffect(() => {
    if (reviewing && valid) reviewHeading.current?.focus()
  }, [reviewing, valid])
  useEffect(() => {
    if (showErrors) errorsHeading.current?.focus()
  }, [showErrors])
  useEffect(() => {
    if (!reviewing && !pdfBusy && pendingPdfText === null && returnToEditor.current) {
      returnToEditor.current = false
      editor.current?.focus()
    }
  }, [reviewing, pdfBusy, pendingPdfText])
  useEffect(() => {
    if (pendingPdfText !== null) replaceHeading.current?.focus()
  }, [pendingPdfText])
  const finishReplacement = (replace: boolean) => {
    if (replace && pendingPdfText !== null) applyPdfText(pendingPdfText)
    returnToEditor.current = true
    setPendingPdfText(null)
  }
  const review = () => {
    if (valid) {
      setShowErrors(false)
      setReviewing(true)
    } else if (showErrors) {
      errorsHeading.current?.focus()
    } else {
      setShowErrors(true)
    }
  }
  const selectLine = (line: number) => {
    const input = editor.current
    if (!input) return
    const lines = input.value.split('\n')
    const start = lines.slice(0, line - 1).reduce((offset, text) => offset + text.length + 1, 0)
    input.focus()
    input.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0))
  }
  const close = () => { cancelPdf(); setPendingPdfText(null); guard.cancel(onClose) }
  return <BottomSheet title="Importar plan desde PDF o texto" onClose={close}>
    {children}
    <div className="plan-import">
      {guard.notice(onClose)}
      {!(reviewing && valid) && <p>Elegí un PDF con texto seleccionable o pegá tu plan. Se lee en tu dispositivo. Solo se guardan las comidas y porciones que confirmes.</p>}
      <fieldset disabled={busy}>
        {!(reviewing && valid) && <>
        <label className="plan-import__file">Elegir PDF
          <input type="file" accept=".pdf,application/pdf" disabled={pdfBusy || pendingPdfText !== null} onChange={e => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) void readPdf(file)
          }} />
        </label>
        {pdfBusy && <div className="plan-import__reading"><p role="status">Leyendo PDF…</p><button type="button" className="plan-import__edit" onClick={cancelPdf}>Cancelar lectura</button></div>}
        {pdfError && <p role="alert">{pdfError}</p>}
        {pendingPdfText !== null && <section className="plan-import__replace" aria-label="Reemplazar texto del plan">
          <h3 tabIndex={-1} ref={replaceHeading}>¿Reemplazar el texto actual?</h3>
          <p>Tu plan no cambia hasta que lo confirmes.</p>
          <button type="button" className="plan-import__edit" onClick={() => finishReplacement(true)}>Reemplazar texto</button>
          <button type="button" className="plan-import__edit" onClick={() => finishReplacement(false)}>Conservar mi texto</button>
        </section>}
        {fromPdf && source && <p role="status">Compará con el PDF: pueden faltar indicaciones de imágenes o cambiar de orden. Corregí el texto antes de revisar.</p>}
        <details><summary>Ver formato de ejemplo</summary>
          <p>Una comida por encabezado, una porción por línea. La hora después de | es opcional.</p>
          <pre>{'Comida: Desayuno | 08:00\n1 Lácteos\n0,5 Cereales\n\nComida: Almuerzo\n2 Proteínas\n1 Verduras'}</pre>
        </details>
        <label>Texto de tu plan
          <textarea ref={editor} rows={7} value={source} disabled={pdfBusy || pendingPdfText !== null} onChange={e => { setSource(e.target.value); setReviewing(false); if (!e.target.value) setFromPdf(false) }} placeholder="Comida: Desayuno | 08:00" />
        </label>
        <p className="plan-import__hint">Usá los nombres de tus grupos: {groups.map(g => g.name).join(', ')}. No se convierten gramos ni alimentos a porciones. Hasta {MAX_IMPORT_LENGTH} caracteres.</p>
        </>}
        {showErrors && !pdfBusy && pendingPdfText === null && parsed.errors.length > 0 && <section className="plan-import__errors" aria-label="Errores del texto">
          <h3 ref={errorsHeading} tabIndex={-1}>Corregí estas líneas antes de continuar.</h3>
          <ul>{parsed.errors.map((message, i) => {
            const line = /^Línea (\d+):/.exec(message)
            return <li key={i}>{line
              ? <button type="button" onClick={() => selectLine(Number(line[1]))}>{message}</button>
              : message}</li>
          })}</ul>
        </section>}
        {reviewing && valid && <section aria-label="Vista previa del plan" className="plan-import__preview">
          <h3 tabIndex={-1} ref={reviewHeading}>Revisá las comidas antes de guardar</h3>
          <p>Las comidas se aplican todos los días. Los grupos sin indicaciones quedan en cero. Si varían por día, editalas manualmente.</p>
          {replacing && <p role="alert">Vas a reemplazar las comidas y horarios de tu plan actual. Tus grupos y equivalencias no se modifican.</p>}
          <ul>{parsed.meals.map((meal, i) => <li key={i}>
            <strong>{meal.name}{meal.time ? ` · ${meal.time}` : ''}</strong>
            <span>{groups.filter(g => (meal.portions[g.id] ?? 0) > 0).map(g => `${formatPortions(meal.portions[g.id])} ${g.name}`).join(' · ')}</span>
          </li>)}</ul>
        </section>}
        {reviewing && valid
          ? <> <button className="btn-confirmar" disabled={busy || conflict} onClick={() => onSave(parsed.meals)}>{busy ? 'Guardando…' : replacing ? 'Confirmar y reemplazar comidas' : 'Confirmar y guardar plan'}</button>
            <button className="plan-import__edit" disabled={busy} onClick={() => { returnToEditor.current = true; setReviewing(false) }}>Editar texto</button></>
          : <button className="btn-confirmar" disabled={pdfBusy || pendingPdfText !== null || !source.trim() || conflict} onClick={review}>Revisar plan</button>}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {conflict && <div role="alert"><p>El plan fue modificado en otro dispositivo. Recargá antes de confirmar.</p><button type="button" disabled={busy} onClick={() => { setReviewing(false); onReload() }}>Recargar plan</button></div>}
    </div>
  </BottomSheet>
}
