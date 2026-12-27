import type { ProfessionalScopes } from '../api/professionals'

export const NO_SCOPES: ProfessionalScopes = {
  currentPlan: false, weekSummary: false, mealRecords: false, proposePlan: false,
}

export const SCOPE_LABELS: { key: keyof ProfessionalScopes; title: string; detail: string }[] = [
  { key: 'currentPlan', title: 'Ver mi plan vigente', detail: 'Comidas, horarios, días y porciones del plan que uso hoy.' },
  { key: 'weekSummary', title: 'Ver mi resumen alimentario', detail: 'Totales diarios de porciones y metas, sin los textos de las comidas.' },
  { key: 'mealRecords', title: 'Leer mis anotaciones de comidas', detail: 'El texto que anoté y los alimentos interpretados o corregidos que quedaron confirmados.' },
  { key: 'proposePlan', title: 'Proponerme un plan', detail: 'Cuando esta función esté disponible, puede preparar una propuesta para que yo la revise. No puede cambiar mi plan sin que yo acepte.' },
]
