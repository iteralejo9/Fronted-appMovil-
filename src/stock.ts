/**
 * Existencias (docs/CONTRATO_EXISTENCIAS.md rev. 2): lógica pura, sin React ni módulos nativos, para probarla.
 * Nunca hay precios ni costos en estas respuestas.
 */
import type { Access } from './access.ts';

export type StockStatus = 'OK' | 'POR_AGOTARSE' | 'AGOTADO' | 'SIN_CONTEO';
export type StockArea = 'VIDRIO' | 'ALUMINIO' | 'MOSTRADOR';
export type StockItem = {
  productId: string; code: string; name: string; category: string; area: StockArea; stockUnit: string;
  quantity: string; minimum: string; minimumSource: string; status: StockStatus; needsReview: boolean; counted: boolean;
};
export type StockAlert = { number: number; productId: string; name: string; area: StockArea; stockUnit: string; status: string; quantity: string; minimum: string; current?: { quantity: string; minimum: string; status: string } };

const STATUSES: readonly string[] = ['OK', 'POR_AGOTARSE', 'AGOTADO', 'SIN_CONTEO'];
const AREAS: readonly string[] = ['VIDRIO', 'ALUMINIO', 'MOSTRADOR'];
const DECIMAL = /^-?\d+(?:\.\d{1,4})?$/;

export function stockItemValid(value: unknown): value is StockItem {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return typeof s.productId === 'string' && typeof s.code === 'string' && typeof s.name === 'string' && typeof s.category === 'string' &&
    typeof s.area === 'string' && AREAS.includes(s.area) && typeof s.stockUnit === 'string' &&
    typeof s.quantity === 'string' && DECIMAL.test(s.quantity) && typeof s.minimum === 'string' && DECIMAL.test(s.minimum) &&
    typeof s.status === 'string' && STATUSES.includes(s.status) && typeof s.needsReview === 'boolean' && typeof s.counted === 'boolean';
}
/** `{ items: [StockItem] }` de /stock y /stock/low; lanza si la forma no es la esperada. */
export function parseStockList(value: unknown): StockItem[] {
  const items = value && typeof value === 'object' ? (value as Record<string, unknown>).items : undefined;
  if (!Array.isArray(items) || !items.every(stockItemValid)) throw new Error('Existencias inválidas');
  return items;
}
/** Un producto sin conteo nunca cuenta como «Por agotarse» (decisión del propietario). */
export const lowStock = (items: readonly StockItem[]) => items.filter(i => i.counted && (i.status === 'POR_AGOTARSE' || i.status === 'AGOTADO'));

/** stock.read en la empresa o en alguna área. */
export const canReadStock = (a: Access) => a.permissions.includes('stock.read') || a.areas.some(x => x.permissions.includes('stock.read'));
/** stock.manage en la empresa (dueño) o en el área del producto (Bodega). Mostrador no. El servidor decide igual. */
export const canManageStock = (a: Access, area: string) => a.permissions.includes('stock.manage') || a.areas.some(x => x.systemKey === area && x.permissions.includes('stock.manage'));
export const managesAnyStock = (a: Access) => a.permissions.includes('stock.manage') || a.areas.some(x => x.permissions.includes('stock.manage'));

const number = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 4 });
const UNITS: Record<string, [string, string]> = {
  PLANCHA: ['plancha', 'planchas'], PIEZA: ['pieza', 'piezas'], UNIDAD: ['unidad', 'unidades'],
  METRO: ['m', 'm'], METRO_CUADRADO: ['m²', 'm²'], KILOGRAMO: ['kg', 'kg'], LITRO: ['l', 'l'],
};
export const unitLabel = (stockUnit: string, quantity: string) => { const [one, many] = UNITS[stockUnit] ?? ['unidad', 'unidades']; return Number(quantity) === 1 ? one : many; };
/** «3,858 planchas», «1 pieza», «150 m». */
export const formatStock = (quantity: string, stockUnit: string) => `${number.format(Number(quantity))} ${unitLabel(stockUnit, quantity)}`;

export const statusLabels: Record<StockStatus, string> = { OK: 'OK', POR_AGOTARSE: 'Por agotarse', AGOTADO: 'Agotado', SIN_CONTEO: 'Sin conteo' };

/** Cantidad escrita por el usuario («0,5», «12»): texto decimal con punto, o null. */
export function parseQuantity(input: string, allowZero: boolean): string | null {
  const text = input.trim().replace(',', '.');
  if (!/^\d{1,10}(?:\.\d{1,4})?$/.test(text)) return null;
  if (!allowZero && !/[1-9]/.test(text)) return null;
  return text.replace(/^0+(?=\d)/, '');
}
export const reasonError = (reason: string) => reason.trim().length < 3 ? 'Escribe el motivo del ajuste (al menos 3 letras).' : reason.trim().length > 300 ? 'El motivo admite hasta 300 caracteres.' : '';
export const noteError = (note: string) => note.trim().length > 300 ? 'La nota admite hasta 300 caracteres.' : '';

/** Texto del aviso local: «⚠️ Se está acabando: Vidrio bronce 4 mm · quedan 4 planchas». */
export function stockAlertContent(a: Pick<StockAlert, 'name' | 'status' | 'quantity' | 'minimum' | 'stockUnit'>): { title: string; body: string } {
  const out = a.status === 'AGOTADO' || Number(a.quantity) <= 0;
  return {
    title: out ? `⛔ Se acabó: ${a.name}` : `⚠️ Se está acabando: ${a.name} · quedan ${formatStock(a.quantity, a.stockUnit)}`,
    body: out ? `Quedan ${formatStock(a.quantity, a.stockUnit)} · mínimo ${formatStock(a.minimum, a.stockUnit)}` : `Mínimo: ${formatStock(a.minimum, a.stockUnit)}`,
  };
}
export function parseAlerts(value: unknown): { lastNumber: number | null; items: StockAlert[] } {
  if (!value || typeof value !== 'object') throw new Error('Avisos inválidos');
  const v = value as Record<string, unknown>;
  const ok = (a: any) => a && Number.isInteger(a.number) && typeof a.productId === 'string' && typeof a.name === 'string' && typeof a.quantity === 'string' && typeof a.minimum === 'string' && typeof a.stockUnit === 'string' && typeof a.status === 'string';
  if (!Array.isArray(v.items) || !v.items.every(ok) || !(v.lastNumber === null || v.lastNumber === undefined || Number.isInteger(v.lastNumber))) throw new Error('Avisos inválidos');
  return { lastNumber: (v.lastNumber as number | null | undefined) ?? null, items: v.items as StockAlert[] };
}

/**
 * Cursor de avisos por membresía (usuario y empresa). La primera consulta sólo fija la base, sin notificar
 * lo antiguo; después devuelve una sola vez cada aviso nuevo. Lo ya repuesto (current OK) no se notifica.
 */
export class StockAlertCursor {
  private cursors = new Map<string, number>();
  after(key: string): number | undefined { return this.cursors.get(key); }
  observe(key: string, result: { lastNumber: number | null; items: StockAlert[] }): StockAlert[] {
    const previous = this.cursors.get(key);
    const last = Math.max(previous ?? 0, result.lastNumber ?? 0, ...result.items.map(i => i.number));
    this.cursors.set(key, last);
    if (previous === undefined) return [];
    return result.items.filter(i => i.number > previous && i.current?.status !== 'OK');
  }
}

export type StockTapData = { kind: 'stock'; companyId: string; productId: string };
export const stockAlertData = (companyId: string, productId: string): StockTapData => ({ kind: 'stock', companyId, productId });
export function stockTapTarget(data: unknown, companyId: string | null | undefined): string | null {
  if (!data || typeof data !== 'object' || !companyId) return null;
  const d = data as Record<string, unknown>;
  return d.kind === 'stock' && d.companyId === companyId && typeof d.productId === 'string' && d.productId ? d.productId : null;
}
