// Sólo acreditación; jamás consulta datos de pacientes. No usa el cache de apiRequest.
const BASE = import.meta.env.VITE_API_URL ?? ''
const PATH = '/api/v1/professional/accreditation'
export type AccreditationStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'DENIED' | 'SUSPENDED' | 'ADMIN'
export type OwnAccreditation = { status: AccreditationStatus; legalName: string | null; registrationNumber: string | null; revision: number | null }
export type AccreditationReview = {
  subjectId: number; legalName: string; registrationNumber: string; email: string
  status: Exclude<AccreditationStatus, 'NONE' | 'ADMIN'>; revision: number; submittedAt: string; reviewedAt: string | null
}
export type AccreditationPage = { requests: AccreditationReview[]; nextCursor: number | null }
export type Reason = 'MSP_NOT_CONFIRMED' | 'IDENTITY_NOT_CONFIRMED' | 'ACCOUNT_CONFLICT' | 'ACCESS_REVIEW'
export type Decision = { subjectId: number; revision: number; action: 'APPROVE' | 'DENY' | 'SUSPEND'; reason?: Reason; mspChecked: boolean; holderChecked: boolean }
async function read<T>(session: string, endpoint: string, signal: AbortSignal, body?: unknown): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = window.setTimeout(abort, 8000)
  try {
    const response = await fetch(BASE + PATH + endpoint, {
      method: body === undefined ? 'GET' : 'POST',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: { Authorization: `Bearer ${session}`, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      credentials: 'omit', cache: 'no-store', signal: controller.signal,
    })
    if (!response.ok) throw new Error('Solicitud no disponible')
    return response.status === 204 ? undefined as T : await response.json() as T
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}
export const getAccreditation = (session: string, signal: AbortSignal) => read<OwnAccreditation>(session, '', signal)
export const submitAccreditation = (session: string, legalName: string, registrationNumber: string, signal: AbortSignal) =>
  read<OwnAccreditation>(session, '', signal, { legalName, registrationNumber })
export const listAccreditations = (session: string, after: number, signal: AbortSignal) =>
  read<AccreditationPage>(session, '/admin/list', signal, { after })
export const reviewAccreditation = (session: string, decision: Decision, signal: AbortSignal) =>
  read<void>(session, '/admin/review', signal, decision)
