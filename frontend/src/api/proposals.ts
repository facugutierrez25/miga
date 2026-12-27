// Peticiones privadas separadas de la caché general, sin datos en URL o almacenamiento.
import { invalidateRequestCache } from './client'

const ROOT = (import.meta.env.VITE_API_URL ?? '') + '/api/v1/professional'
export const PROPOSAL_GROUPS = [
  { key: 'proteinas', label: 'Proteínas' },
  { key: 'cereales_tuberculos', label: 'Cereales' },
  { key: 'frutas', label: 'Frutas' },
  { key: 'lacteos', label: 'Lácteos' },
  { key: 'aceites_grasas', label: 'Grasas' },
  { key: 'verduras', label: 'Verduras' },
] as const
export const PROPOSAL_DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
export type StandardKey = typeof PROPOSAL_GROUPS[number]['key']
export type ProposalPlan = { meals: {
  name: string
  suggestedTime: string | null
  weekdays: number[] | null
  portions: { standardKey: StandardKey; portions: number }[]
}[] }
export type ProposalSummary = { id: number; professionalName: string; createdAt: string; expiresAt: string }
export type ProposalDetail = ProposalSummary & {
  plan: ProposalPlan
  canAccept: boolean
  blockedReason: 'PLAN_CHANGED' | 'GROUPS_INCOMPATIBLE' | 'RECORDED_TODAY' | null
}
export class ProposalError extends Error {
  readonly status: number
  constructor(status: number) { super('No se pudo completar la operación.'); this.status = status }
}

async function request<T>(token: string, path: string, signal: AbortSignal, method = 'GET', body?: unknown): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) controller.abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timer = window.setTimeout(abort, 8000)
  try {
    const response = await fetch(ROOT + path, {
      method, signal: controller.signal, cache: 'no-store', credentials: 'omit',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    if (!response.ok) throw new ProposalError(response.status)
    if (response.status === 202 || response.status === 204) return undefined as T
    return await response.json() as T
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

export function sendProposal(token: string, patientId: number, consentId: number, plan: ProposalPlan, signal: AbortSignal) {
  return request<void>(token, '/patients/' + patientId + '/consents/' + consentId + '/proposals', signal, 'POST', plan)
}
export function listProposals(token: string, after: number, signal: AbortSignal) {
  return request<{ proposals: ProposalSummary[]; nextCursor: number | null }>(
    token, '/proposals?after=' + after + '&limit=20', signal)
}
export function previewProposal(token: string, id: number, signal: AbortSignal) {
  return request<ProposalDetail>(token, '/proposals/' + id, signal)
}
export async function acceptProposal(token: string, id: number, signal: AbortSignal) {
  // La aceptación confirmada puede modificar el recurso normal. Invalidar aun
  // ante una conexión cortada: el servidor puede haber terminado la transacción.
  invalidateRequestCache()
  try {
    await request<void>(token, '/proposals/' + id + '/accept', signal, 'POST', { confirmed: true })
  } finally {
    invalidateRequestCache()
  }
}
export function rejectProposal(token: string, id: number, signal: AbortSignal) {
  return request<void>(token, '/proposals/' + id + '/reject', signal, 'POST')
}
