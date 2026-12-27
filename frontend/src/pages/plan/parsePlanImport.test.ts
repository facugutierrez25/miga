import { describe, expect, test } from 'vitest'
import { parsePlanImport } from './parsePlanImport'
const groups = [
  { id: 3, name: 'Proteínas', abbreviation: 'PRO', displayOrder: 1, color: null },
  { id: 6, name: 'Vegetales verdes', abbreviation: 'VEG', displayOrder: 2, color: null },
]
describe('importador explícito de porciones', () => {
  test('acepta CRLF, decimales, fracciones, nombre o abreviatura y horario', () => {
    const parsed = parsePlanImport('Comida: Almuerzo | 12:30\r\n2 proteinas\r\n½ Vegetales verdes\n\nComida: Cena\n1,5 PRO\n1/2 VEG', groups)
    expect(parsed.errors).toEqual([])
    expect(parsed.meals).toEqual([
      { name: 'Almuerzo', time: '12:30', portions: { 3: 2, 6: 0.5 }, weekdays: [1, 2, 3, 4, 5, 6, 7] },
      { name: 'Cena', time: '', portions: { 3: 1.5, 6: 0.5 }, weekdays: [1, 2, 3, 4, 5, 6, 7] },
    ])
  })
  test.each(['200 g pollo', '0.55 PRO', '11 PRO', '-1 PRO', '2 PRO\n3 proteínas', '10 PRO\n2,5 VEG', '2 Frutas', 'Comida: Cena\n1 PRO', 'Comida: Cena | 99:99\n1 PRO'])('indica ambigüedades y no habilita confirmación: %s', (invalid) => {
    const { errors } = parsePlanImport('Comida: Cena\n1 PRO\n' + invalid, groups)
    expect(errors.length).toBeGreaterThan(0)
  })
  test('no acepta un grupo ambiguo aunque el nombre coincida', () => {
    const result = parsePlanImport('Comida: Cena\n2 PRO', [...groups, { ...groups[0], id: 7 }])
    expect(result.errors).not.toEqual([])
  })
  test('sin porciones positivas, nombre vacío, texto demasiado largo', () => {
    for (const source of ['Comida: Cena\n0 PRO', 'Comida: \n1 PRO', 'x'.repeat(5001), '2 PRO']) {
      expect(parsePlanImport(source, groups).errors).not.toHaveLength(0)
    }
  })
})
