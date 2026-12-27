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
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [fromPdf, setFromPdf] = useState(false)
  const pdfRequest = useRef<AbortController | null>(null)
  useEffect(() => () => pdfRequest.current?.abort(), [])
  const cancelPdf = () => {
    pdfRequest.current?.abort()
    pdfRequest.current = null
    setPdfBusy(false)
  }
  const readPdf = async (file: File) => {
    if (source || busy || pdfRequest.current) return
    const request = new AbortController()
    pdfRequest.current = request
    setPdfBusy(true)
    setPdfError(null)
    setReviewing(false)
    try {
      const text = await extractPdfText(file, request.signal)
      if (pdfRequest.current === request && !request.signal.aborted) {
        setSource(text)
        setFromPdf(true)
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
  useEffect(() => {
    if (reviewing && valid) reviewHeading.current?.focus()
  }, [reviewing, valid])
  const close = () => { cancelPdf(); guard.cancel(onClose) }
  return <BottomSheet title="Importar plan desde PDF o texto" onClose={close}>
    {children}
    <div className="plan-import">
      {guard.notice(onClose)}
      {!(reviewing && valid) && <p>Elegí un PDF con texto seleccionable o copiá las porciones que te indicó tu nutricionista. El PDF y el texto se leen en tu dispositivo. Solo se guardan las comidas y porciones que confirmes.</p>}
      <fieldset disabled={busy}>
        {!(reviewing && valid) && <>
        <label className="plan-import__file">Elegir PDF
          <input type="file" accept=".pdf,application/pdf" disabled={pdfBusy || !!source} onChange={e => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) void readPdf(file)
          }} />
        </label>
        {pdfBusy && <div className="plan-import__reading"><p role="status">Leyendo PDF…</p><button type="button" className="plan-import__edit" onClick={cancelPdf}>Cancelar lectura</button></div>}
        {pdfError && <p role="alert">{pdfError}</p>}
        {source && <p className="plan-import__hint">Para elegir otro PDF, borrá primero el texto del editor.</p>}
        {fromPdf && source && <p role="status">Compará el texto con el PDF. Pueden faltar indicaciones de imágenes o cambiar el orden de las líneas. Completá y corregí antes de revisar. No convertimos cantidades.</p>}
        <details><summary>Ver formato de ejemplo</summary>
          <p>Una comida por encabezado, una porción por línea. La hora después de | es opcional.</p>
          <pre>{'Comida: Desayuno | 08:00\n1 Lácteos\n0,5 Cereales\n\nComida: Almuerzo\n2 Proteínas\n1 Verduras'}</pre>
        </details>
        <label>Texto de tu plan
          <textarea rows={7} value={source} disabled={pdfBusy} onChange={e => { setSource(e.target.value); setReviewing(false); if (!e.target.value) setFromPdf(false) }} placeholder="Comida: Desayuno | 08:00" />
        </label>
        <p className="plan-import__hint">Usá los nombres de tus grupos: {groups.map(g => g.name).join(', ')}. No se convierten gramos ni alimentos a porciones. Hasta {MAX_IMPORT_LENGTH} caracteres.</p>
        </>}
        {reviewing && parsed.errors.length > 0 && <div role="alert"><p>Revisá estas indicaciones en el texto antes de continuar.</p><ul>{parsed.errors.map((message, i) => <li key={i}>{message}</li>)}</ul></div>}
        {reviewing && valid && <section aria-label="Vista previa del plan" className="plan-import__preview">
          <h3 tabIndex={-1} ref={reviewHeading}>Revisá las comidas antes de guardar</h3>
          <p>Se aplicarán todos los días. Los grupos sin indicaciones quedan en cero. Si tu plan varía según el día, editá las comidas manualmente.</p>
          {replacing && <p role="alert">Vas a reemplazar las comidas y horarios de tu plan actual. Tus grupos y equivalencias no se modifican.</p>}
          <ul>{parsed.meals.map((meal, i) => <li key={i}>
            <strong>{meal.name}{meal.time ? ` · ${meal.time}` : ''}</strong>
            <span>{groups.filter(g => (meal.portions[g.id] ?? 0) > 0).map(g => `${formatPortions(meal.portions[g.id])} ${g.name}`).join(' · ')}</span>
          </li>)}</ul>
        </section>}
        {reviewing && valid
          ? <> <button className="btn-confirmar" disabled={busy || conflict} onClick={() => onSave(parsed.meals)}>{busy ? 'Guardando…' : replacing ? 'Confirmar y reemplazar comidas' : 'Confirmar y guardar plan'}</button>
            <button className="plan-import__edit" disabled={busy} onClick={() => setReviewing(false)}>Editar texto</button></>
          : <button className="btn-confirmar" disabled={pdfBusy || !source.trim() || conflict} onClick={() => setReviewing(true)}>Revisar plan</button>}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {conflict && <div role="alert"><p>El plan fue modificado en otro dispositivo. Recargá antes de confirmar.</p><button type="button" disabled={busy} onClick={() => { setReviewing(false); onReload() }}>Recargar plan</button></div>}
    </div>
  </BottomSheet>
}
