import type { PlanFoodGroupDto } from '../../api/plans'
import { MAX_CARD_PORTIONS } from '../../components/crumbSlots'
import type { MealDraft } from './MealSheet'

export const MAX_IMPORT_LENGTH = 5000

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')
}

// Deliberadamente no interpreta alimentos, pesos ni equivalencias.
export function parsePlanImport(text: string, groups: PlanFoodGroupDto[]): { meals: MealDraft[]; errors: string[] } {
  const meals: MealDraft[] = []
  const errors: string[] = []
  if (!text.trim()) return { meals, errors }
  if (text.length > MAX_IMPORT_LENGTH) return { meals, errors: ['El texto es demasiado largo.'] }
  let meal: MealDraft | undefined
  const seenNames = new Set<string>()
  let seenGroups = new Set<number>()
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    const fail = (message: string) => errors.push(`Línea ${i + 1}: ${message}`)
    const heading = /^comida\s*:\s*(.*)$/i.exec(line)
    if (heading) {
      meal = undefined
      const parts = heading[1].split('|').map(value => value.trim())
      const [name, time = ''] = parts
      if (!name || name.length > 100 || parts.length > 2 || (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) {
        fail('Usá un nombre de hasta 100 caracteres y una hora válida (opcional).')
        return
      }
      if (seenNames.has(normalize(name))) { fail('El nombre de la comida está repetido.'); return }
      seenNames.add(normalize(name))
      meal = { name, time, portions: {}, weekdays: [1, 2, 3, 4, 5, 6, 7] }
      meals.push(meal)
      seenGroups = new Set()
      return
    }
    if (!meal) { fail('Agregá primero el encabezado «Comida: nombre».'); return }
    const match = /^(\d+(?:[.,]\d)?|½|1\/2)\s+(.+)$/.exec(line)
    if (!match) { fail('Usá una cantidad y un grupo de tu plan.'); return }
    const n = match[1] === '½' || match[1] === '1/2' ? 0.5 : Number(match[1].replace(',', '.'))
    const groupName = normalize(match[2])
    const matching = groups.filter(g => [g.name, g.abbreviation].some(value => normalize(value) === groupName))
    if (matching.length !== 1) { fail('No pude identificar un único grupo de tu plan.'); return }
    const group = matching[0]
    if (n < 0 || n > 10 || !Number.isFinite(n)) { fail('Usá una cantidad entre 0 y 10.'); return }
    if (seenGroups.has(group.id)) { fail('El grupo ya aparece en esta comida.'); return }
    const slots = Object.values(meal.portions).reduce((sum, number) => sum + Math.ceil(number), 0)
    if (slots + Math.ceil(n) > MAX_CARD_PORTIONS) { fail(`Supera el máximo de ${MAX_CARD_PORTIONS} migas por comida.`); return }
    seenGroups.add(group.id)
    meal.portions[group.id] = n
  })
  if (!meals.length) errors.push('Agregá al menos una comida.')
  for (const m of meals) {
    if (!Object.values(m.portions).some(n => n > 0)) errors.push('Cada comida necesita porciones explícitas mayores que cero.')
  }
  return { meals, errors }
}
