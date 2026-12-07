/** Extrae sólo el saldo confirmado por el servidor; nunca calcula saldos en el móvil. */
export function confirmedBalance(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('order' in value) || !value.order || typeof value.order !== 'object' || !('balance' in value.order)) return null;
  const balance = value.order.balance;
  return typeof balance === 'string' && /^\d+\.\d{2}$/.test(balance) ? balance : null;
}
export function paymentAmount(value: string): string { return value.trim().replace(',', '.'); }
export function validPaymentAmount(value: string): boolean {
  const amount = paymentAmount(value);
  return /^\d+(?:\.\d{1,2})?$/.test(amount) && /[1-9]/.test(amount);
}
/** Fecha civil local, sin convertir a UTC ni desplazar el día. */
export function localPaymentDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
