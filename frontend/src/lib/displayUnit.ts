export function displayUnit(unit: string | null, quantity: number | null): string {
  const normalized = unit?.trim().toLowerCase() ?? ''
  if (['p.', 'porcion', 'porción', 'porciones'].includes(normalized)) {
    return quantity === 1 ? 'porción' : 'porciones'
  }
  if (['u', 'unidad', 'unidades'].includes(normalized)) {
    return quantity === 1 ? 'unidad' : 'unidades'
  }
  return unit ?? ''
}
