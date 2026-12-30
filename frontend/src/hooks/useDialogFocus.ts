import { useEffect, useRef } from 'react'

const FOCUSABLE = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]'

function isVisible(element: HTMLElement) {
  for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor)
    if (ancestor.hidden || ancestor.inert || style.display === 'none' || style.visibility === 'hidden') return false
    if (ancestor instanceof HTMLDetailsElement && !ancestor.open && ancestor !== element) {
      // En un details cerrado, solamente el primer summary y su contenido son visibles.
      const summary = [...ancestor.children].find(child => child.tagName === 'SUMMARY')
      if (!summary?.contains(element)) return false
    }
  }
  return true
}

function tabStops(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(element => {
    if (element.matches(':disabled') || !isVisible(element)) return false
    // summary es un control nativo aun cuando algunos entornos no exponen su tabIndex.
    if (element.tagName === 'SUMMARY') {
      const details = element.parentElement
      if (details?.tagName !== 'DETAILS' || [...details.children].find(child => child.tagName === 'SUMMARY') !== element) return false
      if (!element.hasAttribute('tabindex')) return true
    }
    return element.tabIndex >= 0
  })
}

// Ciclo de foco de un diálogo modal: al abrir enfoca el primer control, Tab y Shift+Tab
// quedan dentro del diálogo, Escape lo cierra y al cerrar el foco vuelve al disparador.
export function useDialogFocus<T extends HTMLElement>(onClose: () => void, active = true, fallbackRef?: React.RefObject<HTMLElement | null>) {
  const dialogRef = useRef<T>(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!active) return
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    const fallback = fallbackRef?.current
    if (dialog) tabStops(dialog)[0]?.focus()

    function onKeyDown(e: KeyboardEvent) {
      if (!dialog) return
      const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].filter(isVisible)
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== dialog) return
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const items = tabStops(dialog)
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      // Con el foco en el título (tabIndex -1) o fuera de los controles, el ciclo sigue dentro del diálogo.
      if (!items.includes(document.activeElement as HTMLElement)) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      // El disparador puede desaparecer tras resolver un elemento del listado.
      if (trigger?.isConnected && trigger !== document.body && !trigger.matches(':disabled') && isVisible(trigger)) {
        trigger.focus()
      } else if (fallback?.isConnected && isVisible(fallback)) {
        fallback.focus()
      }
    }
  }, [active, fallbackRef])

  return dialogRef
}
