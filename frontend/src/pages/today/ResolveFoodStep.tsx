import { validGroupPortions } from '../../lib/groupPortions'
import { GroupPortionsEditor } from '../../components/GroupPortionsEditor'
import { useId, useRef, useState } from 'react'
import {
  resolveItem,
  type EntryItemDto,
  type ResolveItemRequest,
  type ResolveItemResultDto,
} from '../../api/records'
import { readableRule } from '../readableRule'
import { useCatalogSearch } from '../../lib/useCatalogSearch'

export default function ResolveFoodStep({ item, token, date, groups, onBack, onResolved, onSaving }: {
  item: EntryItemDto; token: string; date: string
  groups: Record<number, { name: string }>
  onBack: () => void
  onResolved: (result: ResolveItemResultDto, message: string, remembered: boolean) => void
  onSaving: (saving: boolean) => void
}) {
  const [query, setQuery] = useState(item.food)
  const { results, error: searchError, loading, debouncing, empty, retry } = useCatalogSearch(token, query)
  const [remember, setRemember] = useState(true)
  const rememberHintId = useId()
  const [editingGroups, setEditingGroups] = useState(false)
  const [rows, setRows] = useState([{ foodGroupId: Object.keys(groups)[0] || '', portions: '1' }])
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const [error, setError] = useState(false)
  async function save(request: Omit<ResolveItemRequest, 'remember'>, summary: string) {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    onSaving(true)
    setError(false)
    try {
      const result = await resolveItem(token, date, item.id, { ...request, remember })
      onResolved(result, `«${item.originalText || item.food}»: ${summary}.${remember ? ' Se usará en próximas comidas.' : ' Solo esta comida.'}`, remember)
    } catch { setError(true) }
    finally { pending.current = false; setSaving(false); onSaving(false) }
  }
  const validGroups = validGroupPortions(rows, groups)
  return <div className="resolve-food" aria-busy={saving}>
    <fieldset disabled={saving}>
      <label>Buscar algo parecido<input value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="resolve-scope">
        <label className="resolve-remember"><input type="checkbox" checked={remember} aria-describedby={rememberHintId}
          onChange={event => setRemember(event.target.checked)} />Usar siempre</label>
        <p id={rememberHintId} className="muted sm" aria-live="polite">
          {remember ? 'Se guarda en Tus alimentos.' : 'Solo esta comida.'}
        </p>
      </div>
      {query.trim().length < 2 && <p>Escribí al menos 2 caracteres para buscar en el catálogo.</p>}
      {query.trim().length >= 2 && (loading || debouncing) && <p role="status">Buscando…</p>}
      {searchError && <div>
        <p role="alert">{searchError}</p>
        <button type="button" onClick={retry}>Volver a buscar</button>
      </div>}
      {empty && <p>No encontré nada parecido.</p>}
      {results.map(result => <article key={result.uid}>
        <strong>{result.alimento}</strong><p>{readableRule(result.textoRegla)}</p>
        {result.alcance && <p>{result.alcance === 'USUARIO' ? 'Tus alimentos' : result.alcance === 'PLAN' ? 'De tu plan' : 'Catálogo'}</p>}
        <button type="button" className="resolve-primary" aria-label={`Es esto: ${result.alimento}`} onClick={() => void save({ kind: 'SAME_AS', ruleUid: result.uid }, `cuenta como ${result.alimento}`)}>Es esto</button>
      </article>)}
      <p>¿No está? Elegí cómo cuenta</p>
      <button type="button" onClick={() => setEditingGroups(true)}>Elegir grupos y porciones</button>
      {editingGroups && <div className="resolve-groups">
        <GroupPortionsEditor groups={groups} rows={rows} onChange={setRows} variant="resolve" labels={{
          group: index => `Grupo ${index + 1}`, portions: index => `Porciones ${index + 1}`,
          remove: 'Quitar', removeGroup: index => `Quitar grupo ${index + 1}`,
          add: '+ Agregar grupo',
        }} />
        <button type="button" className="resolve-primary" disabled={!validGroups} onClick={() => void save({ kind: 'GROUPS', groups: rows.map(row => ({ foodGroupId: Number(row.foodGroupId), portions: Number(row.portions) })) }, 'grupos y porciones corregidos')}>Guardar</button>
      </div>}
      <button type="button" onClick={() => void save({ kind: 'FLEXIBLE' }, 'comida flexible')}>Comida flexible</button>
      <button type="button" onClick={() => void save({ kind: 'NOT_COUNTED' }, 'no suma porciones')}>No cuenta</button>
      <button type="button" className="nota-link" onClick={onBack}>Dejar sin reconocer</button>
    </fieldset>
    {error && <p role="alert">No se pudo guardar. Probá de nuevo.</p>}
  </div>
}
