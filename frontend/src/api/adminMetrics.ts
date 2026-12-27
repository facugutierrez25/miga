// No cache, no identifiers or route/clinical data in DTOs.
const BASE = import.meta.env.VITE_API_URL ?? ''
export type Ratio = { numerator: number; denominator: number; percent: number | null }
export type AdminOverview = {
  date: string
  accounts: { total: number; verified: number; new7: number; new30: number; professionals: number; linkedPeople: number }
  memberships: { free: number; beta: number; trialActive: number; trialEnded: number; unknown: number; premium: number; premiumAvailable: boolean }
  invitations: { open: number; claimed: number; activated: number; revoked: number; denied: number; expired: number; clinicalPending: number; clinicalAccepted: number; clinicalDeclined: number; clinicalCancelled: number; clinicalExpired: number }
  conversion: { from: string; to: string; claimed: Ratio }
  usage: { status: 'DISABLED' | 'NO_HISTORY' | 'AVAILABLE'; eligible: number; optedIn: number; dau: number | null; wau: number | null; mau: number | null; inactive14: number | null; inactive30: number | null; observed90: number | null; return7: Ratio | null; returnFrom: string | null; returnTo: string | null; observedFrom: string | null; complete7: boolean; complete30: boolean }
  registrations: { from: string; to: string; registrations: number }[]
}
export const ACTIVITY_CONSENT_VERSION = 'miga-activity-v1'
export const ACTIVITY_CONSENT_TEXT = 'Si aceptás, Miga guardará únicamente si usaste la app ese día (fecha y cuenta), para entender su uso agregado en una ventana de 90 días. Las marcas vencidas se eliminan periódicamente. No se guardan pantallas, alimentos, notas, ubicación, IP ni dispositivo como parte de esta medición. Es opcional: podés retirarlo y borrar las marcas desde Perfil sin perder funciones.'
export type ActivityPreference = { enabled: boolean; optedIn: boolean; eligible: boolean }
async function request<T>(token: string, path: string, signal: AbortSignal, method = 'GET', body?: unknown): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true })
  const timeout = window.setTimeout(abort, 8000)
  try {
    const response = await fetch(BASE + path, {
      method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store', credentials: 'omit', signal: controller.signal,
    })
    if (!response.ok) throw new Error('Información no disponible')
    return response.status === 204 ? undefined as T : await response.json() as T
  } finally { window.clearTimeout(timeout); signal.removeEventListener('abort', abort) }
}
export const getAdminOverview = (token: string, signal: AbortSignal) => request<AdminOverview>(token, '/api/v1/professional/admin/overview', signal)
export const getActivityPreference = (token: string, signal: AbortSignal) => request<ActivityPreference>(token, '/api/v1/activity-metrics/preference', signal)
export const setActivityPreference = (token: string, optedIn: boolean, signal: AbortSignal) => request<ActivityPreference>(token, '/api/v1/activity-metrics/preference', signal, 'POST', { optedIn, ...(optedIn ? { consentVersion: ACTIVITY_CONSENT_VERSION } : {}) })
export const markActivityDay = (token: string, signal: AbortSignal) => request<void>(token, '/api/v1/activity-metrics/day', signal, 'POST')
