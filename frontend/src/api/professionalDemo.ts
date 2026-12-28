// Exclusivo de la cuenta interna o administración efectiva. No acepta identificadores reales.
const BASE = import.meta.env.VITE_API_URL ?? ''
export const DEMO_GROUPS = ['Proteínas', 'Cereales', 'Frutas', 'Lácteos', 'Grasas', 'Verduras'] as const
export type DemoGroup = typeof DEMO_GROUPS[number]
export type DemoPortion = { group: DemoGroup; portions: number }
export type DemoMeal = { name: string; time: string; portions: DemoPortion[] }
export type DemoItem = { food: string; quantity: number; unit: string; group: DemoGroup; portions: number }
export type DemoRecord = { dayAgo: number; mealIndex: number; note: string; items: DemoItem[] }
export type DemoPerson = { name: string; meals: DemoMeal[]; records: DemoRecord[] }
export type DemoMetrics = { accounts: number; verified: number; professionals: number; linked: number; weekly: number[] }
export type DemoData = { people: DemoPerson[]; metrics: DemoMetrics }
export type DemoDocument = { revision: number; data: DemoData | null }
export class DemoError extends Error { readonly status: number; constructor(status: number) { super('Demo no disponible'); this.status = status } }
async function request(token: string, signal: AbortSignal, body?: { revision: number; data: DemoData }): Promise<DemoDocument> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true })
  const timeout = window.setTimeout(abort, 8000)
  try {
    const response = await fetch(BASE + '/api/v1/professional/demo', {
      method: body ? 'PUT' : 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      credentials: 'omit', cache: 'no-store', signal: controller.signal,
    })
    if (!response.ok) throw new DemoError(response.status)
    return await response.json() as DemoDocument
  } finally { window.clearTimeout(timeout); signal.removeEventListener('abort', abort) }
}
export const readDemo = (token: string, signal: AbortSignal) => request(token, signal)
export const saveDemo = (token: string, revision: number, data: DemoData, signal: AbortSignal) => request(token, signal, { revision, data })
