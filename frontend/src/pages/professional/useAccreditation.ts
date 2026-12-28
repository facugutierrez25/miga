import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { getAccreditation, type OwnAccreditation } from '../../api/professionalAccreditation'

export function useAccreditation(token: string) {
  const [status, setStatus] = useState<OwnAccreditation | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    let current: AbortController | null = null
    let disposed = false
    let paused = document.visibilityState === 'hidden'
    function load() {
      if (disposed || paused || current) return
      const request = new AbortController(); current = request
      getAccreditation(token, request.signal).then(next => {
        if (!request.signal.aborted && !disposed) {
          setStatus(prev => {
            // Una consulta iniciada antes del POST no debe reemplazar la revisión nueva.
            if (prev?.revision && (next.revision ?? 0) < prev.revision && next.status !== 'ADMIN') return prev
            return prev?.status === next.status && prev.revision === next.revision && prev.membership === next.membership &&
              prev.admissionEnabled === next.admissionEnabled && prev.internalPreview === next.internalPreview ? prev : next
          })
          setUnavailable(false)
        }
      }).catch(() => {
        if (!request.signal.aborted && !disposed) { setStatus(null); setUnavailable(true) }
      }).finally(() => { if (current === request) current = null })
    }
    function hide() {
      paused = true
      current?.abort(); current = null
      // Desmontar formularios, listas y datos antes de congelar la página en historial.
      flushSync(() => { setStatus(null); setUnavailable(false) })
    }
    function show() {
      if (document.visibilityState === 'hidden') return
      paused = false; load()
    }
    function visibility() { if (document.visibilityState === 'hidden') hide(); else show() }
    load()
    const interval = window.setInterval(load, 15000)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('blur', hide)
    window.addEventListener('focus', show)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      disposed = true; current?.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', hide)
      window.removeEventListener('focus', show)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [token])
  return { status, unavailable, setStatus }
}
