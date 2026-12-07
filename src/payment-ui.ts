/** Extrae sólo el saldo confirmado por el servidor; nunca calcula saldos en el móvil. */
export function confirmedBalance(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('order' in value) || !value.order || typeof value.order !== 'object' || !('balance' in value.order)) return null;
  const balance = value.order.balance;
  return typeof balance === 'string' && /^\d+\.\d{2}$/.test(balance) ? balance : null;
}
export function paymentAmount(value: string): string { return value.trim().replace(',', '.'); }
