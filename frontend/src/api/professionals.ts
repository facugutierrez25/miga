// Las respuestas profesionales contienen datos sensibles: no pasan por el caché
// GET general de apiRequest. Nunca se guardan en storage ni service worker.
const BASE = import.meta.env.VITE_API_URL ?? ''
const PATH = '/api/v1/professional/patients'

export interface ProfessionalScopes {
  proposePlan: boolean
  weekSummary: boolean
  currentPlan: boolean
  mealRecords: boolean
}

export interface PatientLink {
  consentId: number
  patientId: number
  firstName: string | null
  choices: ProfessionalScopes
  recordsFrom: string
}

export interface PatientPage {
  patients: PatientLink[]
  nextCursor: number | null
}

export interface CurrentPlan {
  plan: {
    createdAt: string
    mode: string
    meals: {
      name: string
      suggestedTime: string | null
      weekdays: number[] | null
      portions: { group: string; portions: number }[]
    }[]
  } | null
}

export interface SummaryDay {
  date: string
  hasData: boolean
  hasPlan: boolean
  totalRecorded: number
  totalGoal: number | null
}

export interface MealRecord {
  date: string
  meal: string
  noteText: string | null
  items: {
    food: string
    quantity: number
    unit: string | null
    group: string | null
    portions: number | null
    origin: string | null
    ruleType: string | null
    userDefined: boolean
  }[]
}

export class ProfessionalUnavailable extends Error {
  readonly status: number
  constructor(status: number) {
    super('No pudimos confirmar el acceso a esta información.')
    this.name = 'ProfessionalUnavailable'
    this.status = status
  }
}

async function read<T>(path: string, token: string, signal: AbortSignal): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  // No dejar datos visibles indefinidamente si una revalidación queda colgada.
  const timeout = window.setTimeout(abort, 8000)
  try {
    const response = await fetch(BASE + path, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    })
    // No revelar mensajes internos ni incluir paths/identidad en errores.
    if (!response.ok) throw new ProfessionalUnavailable(response.status)
    return await response.json() as T
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

function patientPath(link: PatientLink) {
  return `${PATH}/${link.patientId}/consents/${link.consentId}`
}

export function readPatients(token: string, after: number, signal: AbortSignal) {
  return read<PatientPage>(`${PATH}?after=${after}&limit=20`, token, signal)
}

export function readPatient(token: string, link: PatientLink, signal: AbortSignal) {
  return read<PatientLink>(patientPath(link), token, signal)
}

export function readPlan(token: string, link: PatientLink, signal: AbortSignal) {
  return read<CurrentPlan>(patientPath(link) + '/plan', token, signal)
}

function dateQuery(from: string, to: string) {
  return '?' + new URLSearchParams({ from, to }).toString()
}

export function readSummary(token: string, link: PatientLink, from: string, to: string, signal: AbortSignal) {
  return read<SummaryDay[]>(patientPath(link) + '/summary' + dateQuery(from, to), token, signal)
}

export function readMealRecords(token: string, link: PatientLink, from: string, to: string, signal: AbortSignal) {
  return read<MealRecord[]>(patientPath(link) + '/meal-records' + dateQuery(from, to), token, signal)
}
