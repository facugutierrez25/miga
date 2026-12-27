// Bearer in this tab's memory only, never storage or query. Scrub synchronously
// before auth restoration, external assets or navigation.
let initialToken = ''
export function betaFromHash(hash: string) {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('beta') ?? ''
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : ''
}
export function captureInitialProfessionalBeta() {
  if (typeof window === 'undefined' || window.location.pathname !== '/acceso-profesional') return
  initialToken = betaFromHash(window.location.hash)
  if (window.location.hash || window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname)
}
export function initialProfessionalBetaToken() { return initialToken }
export function clearInitialProfessionalBeta() { initialToken = '' }
