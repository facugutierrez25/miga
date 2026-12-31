import InlineDelete from './InlineDelete'
import { useEditorFocus } from './useEditorFocus'
import { useState } from 'react'
import {
  createFood,
  adjustFromCatalog,
  updateFood,
  deleteFood,
  type FoodRule,
  type FoodInput,
} from '../../api/planRules'
import type { EditorProps } from './GroupsEditor'
import FoodRuleForm from './FoodRuleForm'
import CatalogSearch from './CatalogSearch'
import CatalogAdjustButton from './CatalogAdjustButton'
import { readableRule } from '../readableRule'

// Igual que la búsqueda del catálogo: espacios exteriores, mayúsculas y tildes no importan.
function normalizeSearch(value: string) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export default function FoodRulesEditor(props: EditorProps) {
  const { token, plan, mutate, onDirtyChange, dirty = false } = props
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<FoodRule | 'new' | null>(null)
  const { rememberTrigger, restoreFocus } = useEditorFocus()
  // Un borrador activo sólo se cierra al guardar o confirmar su descarte.
  function openEditor(value: FoodRule | 'new') {
    if (dirty) return
    rememberTrigger()
    setEditing(value)
  }
  function closeEditor() {
    setEditing(null)
    restoreFocus()
  }
  async function save(input: FoodInput) {
    if (!editing) return false
    const body = { ...input, planVersion: plan.planVersion }
    const next = await mutate(() =>
      editing === 'new' ? createFood(token, body) : updateFood(token, editing.uid, body)
    )
    if (next) closeEditor()
    return !!next
  }
  async function confirmDelete(uid: string) {
    if (await mutate(() => deleteFood(token, uid, plan.planVersion))) {
      closeEditor()
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-add-rule]')?.focus())
    }
  }

  const normalizedQuery = normalizeSearch(query)
  const matchingFoods = plan.alimentos.filter(rule =>
    (editing !== 'new' && editing?.uid === rule.uid) ||
    [rule.alimento, ...rule.sinonimos].some(name => normalizeSearch(name).includes(normalizedQuery))
  )

  return (
    <section aria-label="Alimentos" onKeyDown={e => { if (e.key === 'Escape' && !dirty) closeEditor() }}>
      <h2>Tus alimentos</h2>
      <label>
        Buscar alimentos
        <input type="search" placeholder="Huevo, milanesa, yogur…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <button type="button" data-add-rule disabled={dirty} onClick={() => openEditor('new')}>
        Agregar alimento
      </button>
      {editing === 'new' && (
        <FoodRuleForm
          onDirtyChange={onDirtyChange}
          groups={plan.grupos}
          rule={editing === 'new' ? undefined : editing}
          onCancel={closeEditor}
          onSave={save}
        />
      )}
      <h3>En tu plan</h3>
      {plan.alimentos.length === 0 && <p>Todavía no tenés alimentos. Agregá uno o ajustá uno del catálogo.</p>}
      {plan.alimentos.length > 0 && matchingFoods.length === 0 && (
        <p className="rules-secondary" role="status">No encontré alimentos de tu plan con esa búsqueda.</p>
      )}
      {matchingFoods.map((rule) => (
          <article className="rules-card" key={rule.uid}>
            <button type="button" className="rules-item" aria-label={`Editar ${rule.alimento}`} disabled={dirty} onClick={() => openEditor(rule)}><strong>{rule.alimento}</strong>
            <span className="rules-secondary">{readableRule(rule.textoRegla)}</span><span className="rules-secondary">{rule.alcance === 'USUARIO' ? 'Tuyo' : rule.alcance === 'GLOBAL' ? 'Catálogo' : 'De tu plan'}</span></button>
            {editing !== 'new' && editing?.uid === rule.uid && rule.alcance === 'USUARIO' && (
              <FoodRuleForm
          onDirtyChange={onDirtyChange}
                groups={plan.grupos}
                rule={editing}
                onCancel={closeEditor}
                deleteAction={<InlineDelete name={rule.alimento} onDelete={() => confirmDelete(rule.uid)} />}
                onSave={save}
              />
            )}
            {editing !== 'new' && editing?.uid === rule.uid && rule.alcance !== 'USUARIO' &&
              <CatalogAdjustButton name={rule.alimento} ruleText={rule.textoRegla} disabled={props.disabled}
                onClose={closeEditor} onConfirm={async () => {
                  const next = await mutate(() => adjustFromCatalog(token, rule.uid, plan.planVersion))
                  const adjusted = next?.alimentos.find(food => food.overridesRuleUid === rule.uid)
                  if (adjusted) setEditing(adjusted)
                  return !!next
                }} />}
          </article>
        ))}
      <CatalogSearch {...props} disabled={props.disabled || dirty} query={query} onAdjusted={openEditor} />
    </section>
  )
}
