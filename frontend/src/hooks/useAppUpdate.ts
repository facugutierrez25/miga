import { useEffect, useState } from 'react'

// El nombre del entrypoint de Vite cambia cuando cambia el bundle publicado.
// Si no reconocemos un HTML válido (dev, error o portal cautivo), no ofrecemos actualizar.
function fingerprint(doc: Document): string | null {
  const src = doc.querySelector('script[type="module"][src]')?.getAttribute('src')
  if (!src || !/^\/assets\/index-[\w-]+\.js$/.test(src)) return null
  const css = Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]'))
    .map(link => link.getAttribute('href') ?? '')
    .filter(href => /^\/assets\/index-[\w-]+\.css$/.test(href)).sort()
  return [src, ...css].join('|')
}

export async function hasNewAppVersion(signal: AbortSignal): Promise<boolean | null> {
  const current = fingerprint(document)
  if (!current) return null
  try {
    const response = await fetch('/app.html', { cache: 'no-store', credentials: 'omit', signal })
    if (!response.ok) return null
    const html = await response.text()
    const latest = fingerprint(new DOMParser().parseFromString(html, 'text/html'))
    return latest ? latest !== current : null
  } catch {
    return null
  }
}

// Solo se consulta estando en Perfil. No interrumpe el registro de comidas.
export function useAppUpdate(): boolean {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let pending: AbortController | null = null
    let active = true
    async function check() {
      if (document.visibilityState !== 'visible' || pending) return
      const controller = new AbortController()
      pending = controller
      const result = await hasNewAppVersion(controller.signal)
      if (active && result !== null) setAvailable(result)
      pending = null
    }
    void check()
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      pending?.abort()
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return available
}
