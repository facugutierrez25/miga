import { useEffect, useRef, useState, type ReactNode } from 'react'
import BottomSheet from '../../components/BottomSheet'
import { formatPortions } from '../../components/crumbSlots'
import type { PlanFoodGroupDto } from '../../api/plans'
import type { MealDraft } from './MealSheet'
import { MAX_IMPORT_LENGTH, parsePlanImport } from './parsePlanImport'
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
  const guard = useDraftGuard(source, onDirtyChange, busy)
  const parsed = parsePlanImport(source, groups)
  const valid = parsed.meals.length > 0 && !parsed.errors.length
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (reviewing && valid) reviewHeading.current?.focus()
  }, [reviewing, valid])
  const close = () => guard.cancel(onClose)
  return <BottomSheet title="Importar plan desde texto" onClose={close}>
    {children}
    <div className="plan-import">
      {guard.notice(onClose)}
      {!(reviewing && valid) && <p>Copiá las porciones que te indicó tu nutricionista. El texto no se envía. Solo se guardan las comidas y porciones que confirmes.</p>}
      <fieldset disabled={busy}>
        {!(reviewing && valid) && <>
        <details><summary>Ver formato de ejemplo</summary>
          <p>Una comida por encabezado, una porción por línea. La hora después de | es opcional.</p>
          <pre>{'Comida: Desayuno | 08:00\n1 Lácteos\n0,5 Cereales\n\nComida: Almuerzo\n2 Proteínas\n1 Verduras'}</pre>
        </details>
        <label>Texto de tu plan
          <textarea rows={7} value={source} onChange={e => { setSource(e.target.value); setReviewing(false) }} placeholder="Comida: Desayuno | 08:00" />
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
          : <button className="btn-confirmar" disabled={!source.trim() || conflict} onClick={() => setReviewing(true)}>Revisar plan</button>}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {conflict && <div role="alert"><p>El plan fue modificado en otro dispositivo. Recargá antes de confirmar.</p><button type="button" disabled={busy} onClick={() => { setReviewing(false); onReload() }}>Recargar plan</button></div>}
    </div>
  </BottomSheet>
}
