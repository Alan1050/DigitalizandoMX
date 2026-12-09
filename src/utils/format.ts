/**
 * Format a numeric value as Mexican Pesos (MXN).
 */
export function formatMXN(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Format compact numbers for KPI cards.
 */
export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat('es-MX').format(value);
}
