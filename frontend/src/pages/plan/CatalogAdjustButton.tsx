import { useRef, useState } from 'react'
import { readableRule } from '../readableRule'

/** Revisar la regla no cambia el plan. Sólo la confirmación explícita la incorpora. */
export default function CatalogAdjustButton({ name, ruleText, disabled, onConfirm, onClose }: {
  name: string
  ruleText: string
  disabled?: boolean
  onConfirm: (trigger: HTMLButtonElement) => Promise<boolean>
  onClose?: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const trigger = useRef<HTMLButtonElement>(null)

  function cancel() {
    if (inFlight.current) return
    setConfirm(false)
    requestAnimationFrame(() => trigger.current?.focus())
  }

  async function add(trigger: HTMLButtonElement) {
    if (disabled || inFlight.current) return
    inFlight.current = true
    setSaving(true)
    try {
      if (await onConfirm(trigger)) setConfirm(false)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return <div className="rules-adjust" onKeyDown={event => {
    if (confirm && event.key === 'Escape') { event.stopPropagation(); cancel() }
  }}>
    {!confirm ? <div className="rules-row">
      <button ref={trigger} type="button" autoFocus={!!onClose} disabled={disabled} onClick={() => setConfirm(true)}>Ajustar para mi plan</button>
      {onClose && <button type="button" onClick={onClose}>Cancelar</button>}
    </div> : <div className="rules-adjust__confirm" role="group" aria-label={`Confirmar incorporación de ${name}`}>
      <p><strong>¿Agregar {name} a tu plan?</strong></p>
      <p className="rules-secondary">{readableRule(ruleText)}</p>
      <p>Se copiará esta equivalencia a tus alimentos. Después podrás editarla. Si cancelás ahora, no se guarda nada.</p>
      <div className="rules-row">
        <button className="rules-confirm" type="button" disabled={disabled || saving} onClick={event => void add(event.currentTarget)}>{saving ? 'Agregando…' : 'Agregar y editar'}</button>
        <button type="button" autoFocus disabled={saving} onClick={cancel}>Cancelar</button>
      </div>
    </div>}
  </div>
}
