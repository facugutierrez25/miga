import type { DemoData, DemoGroup, DemoItem, DemoMeal, DemoPerson, DemoRecord } from '../../api/professionalDemo'
import type { CurrentPlan, MealRecord, SummaryDay } from '../../api/professionals'
import type { AdminOverview } from '../../api/adminMetrics'

export const demoToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Montevideo' }).format(new Date())
export function demoDay(date: string, days: number) {
  const value = new Date(date + 'T12:00:00Z')
  value.setUTCDate(value.getUTCDate() - days)
  return value.toISOString().slice(0, 10)
}

// Fixture ficticio para capturas; sin cuentas ni registros clínicos.
export function defaultDemo(): DemoData {
  const meals: DemoMeal[] = [
    { name: 'Desayuno', time: '08:00', portions: [{ group: 'Cereales', portions: 1 }, { group: 'Frutas', portions: 1 }, { group: 'Lácteos', portions: 1 }] },
    { name: 'Almuerzo', time: '13:00', portions: [{ group: 'Proteínas', portions: 2 }, { group: 'Verduras', portions: 2 }, { group: 'Cereales', portions: 1 }] },
    { name: 'Merienda', time: '17:00', portions: [{ group: 'Frutas', portions: 1 }, { group: 'Lácteos', portions: 1 }] },
    { name: 'Cena', time: '20:30', portions: [{ group: 'Proteínas', portions: 1 }, { group: 'Verduras', portions: 1 }, { group: 'Cereales', portions: 1 }] },
  ]
  // Datos inventados exclusivamente para probar la interfaz. Se derivan los totales
  // de los registros para que el resumen y las anotaciones sean coherentes.
  const food = (name: string, quantity: number, unit: string, group: DemoGroup, portions: number): DemoItem =>
    ({ food: name, quantity, unit, group, portions })
  const menus: { meal: string; noteText: string; items: DemoItem[] }[][] = [
    [
      { meal: 'Desayuno', noteText: 'Tostada, manzana y yogur natural.', items: [food('Pan integral', 1, 'rebanada', 'Cereales', 1), food('Manzana', 1, 'u', 'Frutas', 1), food('Yogur natural', 1, 'vaso', 'Lácteos', 1)] },
      { meal: 'Almuerzo', noteText: 'Pollo con arroz y ensalada de tomate y zanahoria.', items: [food('Pollo', 120, 'g', 'Proteínas', 2), food('Arroz cocido', 0.5, 'taza', 'Cereales', 1), food('Ensalada', 2, 'tazas', 'Verduras', 2)] },
      { meal: 'Merienda', noteText: 'Yogur con banana.', items: [food('Yogur natural', 1, 'vaso', 'Lácteos', 1), food('Banana', 1, 'u', 'Frutas', 1)] },
      { meal: 'Cena', noteText: 'Tortilla con verduras y una tostada.', items: [food('Huevo', 1, 'u', 'Proteínas', 1), food('Verduras cocidas', 1, 'taza', 'Verduras', 1), food('Pan integral', 1, 'rebanada', 'Cereales', 1)] },
    ],
    [
      { meal: 'Desayuno', noteText: 'Avena con leche y pera.', items: [food('Avena', 30, 'g', 'Cereales', 1), food('Leche', 1, 'vaso', 'Lácteos', 1), food('Pera', 1, 'u', 'Frutas', 1)] },
      { meal: 'Almuerzo', noteText: 'Merluza al horno, puré y ensalada.', items: [food('Merluza', 120, 'g', 'Proteínas', 2), food('Puré de papa', 0.5, 'taza', 'Cereales', 1), food('Ensalada', 2, 'tazas', 'Verduras', 2)] },
      { meal: 'Merienda', noteText: 'Mandarina y yogur.', items: [food('Mandarina', 1, 'u', 'Frutas', 1), food('Yogur natural', 1, 'vaso', 'Lácteos', 1)] },
      { meal: 'Cena', noteText: 'Arroz con huevo y zapallitos.', items: [food('Arroz cocido', 0.5, 'taza', 'Cereales', 1), food('Huevo', 1, 'u', 'Proteínas', 1), food('Zapallitos', 1, 'taza', 'Verduras', 1)] },
    ],
  ]
  const records: DemoRecord[] = []
  const mealCounts = [4, 3, 4, 0, 4, 3, 2]
  mealCounts.forEach((count, i) => {
    records.push(...menus[i % menus.length].slice(0, count).map((record, mealIndex) => ({
      dayAgo: 6-i, mealIndex, note: record.noteText, items: record.items,
    })))
  })
  return { people: [{ name: 'Sofía Martínez', meals, records }],
    metrics: { accounts: 240, verified: 210, professionals: 12, linked: 68, weekly: [17, 24, 31, 41] } }
}
export function demoPersonView(person: DemoPerson, date = demoToday()) {
  const plan: CurrentPlan = { plan: { createdAt: demoDay(date, 6), mode: 'ESTRUCTURADO',
    meals: person.meals.map(m => ({ name: m.name, suggestedTime: m.time, weekdays: null, portions: m.portions })) } }
  const records: MealRecord[] = person.records.map(r => ({
    date: demoDay(date,r.dayAgo), meal: person.meals[r.mealIndex].name, noteText: r.note,
    items: r.items.map(i => ({ ...i, origin: null, ruleType: null, userDefined: false })),
  })).sort((a,b) => b.date.localeCompare(a.date))
  const totalGoal = person.meals.reduce((total, meal) => total + meal.portions.reduce((sum, p) => sum + p.portions, 0), 0)
  const summary: SummaryDay[] = [6,5,4,3,2,1,0].map(daysAgo => {
    const day = demoDay(date, daysAgo)
    const dayRecords = records.filter(record => record.date === day)
    return { date: day, hasData: dayRecords.length > 0, hasPlan: true, totalGoal,
      totalRecorded: Math.round(10 * dayRecords.reduce((sum,r) => sum+r.items.reduce((s,i)=>s+(i.portions??0),0),0))/10 }
  })
  return { plan, records, summary }
}

export function demoAdminView(data: DemoData, date = demoToday()): AdminOverview {
  const { accounts, verified, professionals, linked, weekly } = data.metrics
  return {
    date, accounts: { total: accounts, verified, professionals, linkedPeople: linked, new7: weekly[3], new30: weekly.reduce((a,b)=>a+b,0) },
    memberships: { free: accounts-professionals, beta: professionals, trialActive:0, trialEnded:0, unknown:0, premium:0, premiumAvailable:false },
    invitations:{open:0,claimed:0,activated:0,revoked:0,denied:0,expired:0,clinicalPending:0,clinicalAccepted:0,clinicalDeclined:0,clinicalCancelled:0,clinicalExpired:0},
    conversion:{from:demoDay(date,30),to:demoDay(date,8),claimed:{numerator:0,denominator:0,percent:null}},
    usage:{status:'DISABLED',eligible:verified,optedIn:0,dau:null,wau:null,mau:null,inactive14:null,inactive30:null,observed90:null,return7:null,returnFrom:null,returnTo:null,observedFrom:null,complete7:false,complete30:false},
    registrations:weekly.map((registrations,i)=>({from:demoDay(date,28-i*7),to:demoDay(date,22-i*7),registrations})),
  }
}
