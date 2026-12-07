/**
 * Lógica pura de los avisos de comandas nuevas para Bodega (sin React ni módulos nativos, para probarla).
 * La parte nativa (notificaciones, permiso, consulta periódica) vive en `work-order-alerts-native.tsx`.
 */
import type { Access } from './access.ts';
import type { WorkOrder } from './orders.ts';

export type AlertArea = 'VIDRIO' | 'ALUMINIO';
const ALERT_AREAS: readonly AlertArea[] = ['VIDRIO', 'ALUMINIO'];

/**
 * Áreas de taller en las que el usuario es Bodega: tiene el permiso de comandas asignado EN ESA ÁREA.
 * Un permiso de empresa (Mostrador, dueño) no cuenta: esos roles no reciben estos avisos.
 */
export function bodegaAreas(access: Access): AlertArea[] {
  return ALERT_AREAS.filter(key => access.areas.some(a => a.systemKey === key && a.permissions.includes('workorders.read')));
}

/** Ámbito de la base: cambia al cerrar sesión, cambiar de empresa o cambiar las áreas del usuario. */
export const alertScope = (revision: number, companyId: string, areas: readonly AlertArea[]) => `${revision}|${companyId}|${[...areas].sort().join(',')}`;

/**
 * Recuerda las comandas ya vistas. La primera consulta de cada ámbito sólo fija la base (no avisa);
 * después devuelve, una sola vez, cada comanda con id no visto de las áreas indicadas.
 * Es síncrono: dos consultas seguidas con la misma comanda nueva producen un único aviso.
 */
export class NewWorkOrderTracker {
  private scope: string | null = null;
  private seen: Set<string> | null = null;

  observe(scope: string, items: readonly WorkOrder[], areas: readonly AlertArea[]): WorkOrder[] {
    if (scope !== this.scope) { this.scope = scope; this.seen = null; }
    if (!this.seen) { this.seen = new Set(items.map(w => w.id)); return []; }
    const fresh = items.filter(w => !this.seen!.has(w.id));
    for (const w of fresh) this.seen.add(w.id);
    return fresh.filter(w => (areas as readonly string[]).includes(w.area) && w.status !== 'LISTO');
  }

  reset() { this.scope = null; this.seen = null; }
  get hasBaseline() { return this.seen !== null; }
}

/** Comandas por hacer (pendientes y en proceso) en las áreas del usuario: la insignia del inicio. */
export const pendingCount = (items: readonly WorkOrder[], areas: readonly AlertArea[]) =>
  items.filter(w => (areas as readonly string[]).includes(w.area) && w.status !== 'LISTO').length;

/** "99+" a partir de 100, para que la insignia no se deforme. */
export const badgeText = (count: number) => count > 99 ? '99+' : String(count);

const TITLES: Record<AlertArea, string> = { VIDRIO: '🪟 Nueva comanda · Vidrio', ALUMINIO: '🔩 Nueva comanda · Aluminio' };
const pieces = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 3 });

/** Texto del aviso, estilo mensajería y sin precios: "Pedido #12 · Carlos Mendoza · 2 piezas" o "· 3 cortes". */
export function alertContent(w: WorkOrder): { title: string; body: string } {
  const area: AlertArea = w.area === 'ALUMINIO' ? 'ALUMINIO' : 'VIDRIO';
  let amount: string;
  if (area === 'ALUMINIO') {
    const cuts = w.lines.reduce((sum, l) => sum + (l.aluminum?.cutsMm.length ?? 0), 0);
    amount = cuts === 1 ? '1 corte' : `${cuts} cortes`;
  } else {
    // Suma en milésimas para no arrastrar errores de coma flotante ("0.1" + "0.2").
    const thousandths = w.lines.reduce((sum, l) => { const n = Number(l.quantity); return Number.isFinite(n) && n > 0 ? sum + Math.round(n * 1000) : sum; }, 0);
    const total = thousandths / 1000;
    amount = total === 1 ? '1 pieza' : `${pieces.format(total)} piezas`;
  }
  return { title: TITLES[area], body: [`Pedido #${w.orderNumber}`, w.customerName.trim(), amount].filter(Boolean).join(' · ') };
}

export type AlertData = { kind: 'work-order'; companyId: string; workOrderId: string };
export const alertData = (companyId: string, workOrderId: string): AlertData => ({ kind: 'work-order', companyId, workOrderId });

/**
 * Comanda a resaltar al tocar un aviso; null si el aviso no es nuestro o es de otra empresa
 * (por ejemplo, quedó en la barra tras cambiar de empresa).
 */
export function tapTarget(data: unknown, currentCompanyId: string | null | undefined): string | null {
  if (!data || typeof data !== 'object' || !currentCompanyId) return null;
  const d = data as Record<string, unknown>;
  if (d.kind !== 'work-order' || d.companyId !== currentCompanyId || typeof d.workOrderId !== 'string' || !d.workOrderId) return null;
  return d.workOrderId;
}

/** Se pide el permiso sólo si el sistema aún no lo decidió y el usuario no dijo "Ahora no" en esta sesión. */
export const shouldAskPermission = (p: { status: string; canAskAgain: boolean }, dismissed: boolean) =>
  p.status === 'undetermined' && p.canAskAgain && !dismissed;

/** Pequeño almacén observable para la insignia y la solicitud de permiso (compatible con useSyncExternalStore). */
export type AlertsSnapshot = { companyId: string | null; pending: number | null; askPermission: boolean };
export class AlertsStore {
  private snapshot: AlertsSnapshot = { companyId: null, pending: null, askPermission: false };
  private listeners = new Set<() => void>();
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  set(patch: Partial<AlertsSnapshot>) {
    const next = { ...this.snapshot, ...patch };
    if (next.companyId === this.snapshot.companyId && next.pending === this.snapshot.pending && next.askPermission === this.snapshot.askPermission) return;
    this.snapshot = next;
    for (const l of this.listeners) l();
  }
  clear() { this.set({ companyId: null, pending: null, askPermission: false }); }
}
