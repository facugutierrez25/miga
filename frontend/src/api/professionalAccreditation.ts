// Sólo acreditación; jamás consulta datos de pacientes. No usa el cache de apiRequest.
const BASE = import.meta.env.VITE_API_URL ?? ''
const PATH = '/api/v1/professional/accreditation'
export type AccreditationStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'DENIED' | 'SUSPENDED' | 'CANCELLED' | 'ADMIN'
export type Membership = 'FREE' | 'PRO_BETA' | 'PRO_TRIAL' | 'PRO_PREMIUM'
export type OwnAccreditation = { status: AccreditationStatus; legalName: string | null; registrationNumber: string | null; revision: number | null; membership?: Membership; admissionEnabled?: boolean; internalPreview?: boolean }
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
export const submitAccreditation = (session: string, legalName: string, registrationNumber: string, invitationToken: string, signal: AbortSignal) =>
  read<OwnAccreditation>(session, '', signal, { legalName, registrationNumber, invitationToken })
export const listAccreditations = (session: string, after: number, signal: AbortSignal) =>
  read<AccreditationPage>(session, '/admin/list', signal, { after })
export const reviewAccreditation = (session: string, decision: Decision, signal: AbortSignal) =>
  read<void>(session, '/admin/review', signal, decision)

export type BetaInvitation = { id: number; status: 'OPEN' | 'CLAIMED' | 'ACTIVATED' | 'REVOKED' | 'DENIED' | 'EXPIRED'; createdAt: string; expiresAt: string }
export type BetaPage = { invitations: BetaInvitation[]; nextCursor: number | null; admissionEnabled: boolean }
export const issueBetaInvitation = (session: string, email: string, signal: AbortSignal) =>
  read<{ id: number; token: string; expiresAt: string }>(session, '/admin/beta/issue', signal, { email })
export const listBetaInvitations = (session: string, after: number, signal: AbortSignal) =>
  read<BetaPage>(session, '/admin/beta/list', signal, { after })
export const revokeBetaInvitation = (session: string, id: number, signal: AbortSignal) =>
  read<void>(session, '/admin/beta/revoke', signal, { id })

export const cancelAccreditation = (session:string,signal:AbortSignal) => read<OwnAccreditation>(session,'/cancel',signal,{})
