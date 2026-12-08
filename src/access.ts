import { ApiError, NetworkError, SessionEnded } from './session.ts';

export type Access = { companyId: string; membershipId: string; permissions: string[]; areas: { id: string; systemKey: string; permissions: string[] }[] };
export function parseAccess(value: unknown, companyId: string): Access {
  if (!value || typeof value !== 'object') throw Error('No se pudo verificar el acceso.');
  const v = value as Record<string, unknown>;
  const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every(p => typeof p === 'string');
  if (v.companyId !== companyId || typeof v.membershipId !== 'string' || !v.membershipId || !strings(v.permissions) || !Array.isArray(v.areas) || !v.areas.every((a: any) => a && typeof a.id === 'string' && typeof a.systemKey === 'string' && strings(a.permissions))) throw Error('No se pudo verificar el acceso.');
  return v as Access;
}
export const has = (a: Access, permission: string) => a.permissions.includes(permission);
export const hasArea = (a: Access, permission: string, area: string) => has(a, permission) || a.areas.some(x => x.systemKey === area && x.permissions.includes(permission));
/**
 * ¿Puede avanzar (Empezar → Listo) una comanda de esta área? Igual que el servidor: workorders.update en la
 * empresa o en el área; Mostrador (workorders.counter.update) sólo las de MOSTRADOR. El servidor responde 403 si no.
 */
export const canAdvanceWorkOrder = (a: Access, area: string) => hasArea(a, 'workorders.update', area) || (area === 'MOSTRADOR' && has(a, 'workorders.counter.update'));
/** Quién avanza la comanda que este usuario sólo puede ver. */
export const workOrderOwner = (area: string) => area === 'VIDRIO' ? 'Bodega de Vidrio' : area === 'ALUMINIO' ? 'Bodega de Aluminio' : 'Mostrador';
export const modules = (a: Access) => ({
  newOrder: has(a, 'orders.create') && has(a, 'inventory.read'),
  commands: has(a, 'workorders.read') || a.areas.some(x => ['VIDRIO','ALUMINIO','MOSTRADOR'].includes(x.systemKey) && x.permissions.includes('workorders.read')),
  delivery: ['orders.read','orders.deliver','payments.create'].every(p => has(a,p)),
  inventory: has(a, 'inventory.read') || has(a, 'offcuts.read') || a.areas.some(x => ['VIDRIO','ALUMINIO'].includes(x.systemKey) && x.permissions.includes('offcuts.read')), areas: has(a, 'areas.read'), team: has(a, 'members.read'),
});

export type Route = '/new-order' | '/commands' | '/delivery' | '/inventory' | '/areas' | '/team';
export type Section = { title: string; description?: string; actions: { title: string; route: Route; primary: boolean }[] };
/**
 * Secciones del inicio según el acceso verificado. Sólo lo que el rol puede usar; una sola acción
 * principal en toda la pantalla (la primera disponible), el resto secundarias.
 */
export function dashboardSections(a: Access): Section[] {
  const m = modules(a);
  const sections: Section[] = [
    { title: 'Pedidos', actions: [
      ...(m.newOrder ? [{ title: 'Nuevo pedido', route: '/new-order' as const }] : []),
      ...(m.commands ? [{ title: 'Mis comandas', route: '/commands' as const }] : []),
      ...(m.delivery ? [{ title: 'Entrega y cobro', route: '/delivery' as const }] : []),
    ].map(x => ({ ...x, primary: false })) },
    { title: 'Inventario', description: 'Consulta el catálogo de productos.', actions: m.inventory ? [{ title: 'Ver inventario', route: '/inventory' as const, primary: false }] : [] },
    { title: 'Tu empresa', actions: [
      ...(m.areas ? [{ title: 'Ver áreas', route: '/areas' as const }] : []),
      ...(m.team ? [{ title: 'Ver equipo', route: '/team' as const }] : []),
    ].map(x => ({ ...x, primary: false })) },
  ].filter(x => x.actions.length > 0);
  if (sections.length) sections[0]!.actions[0]!.primary = true;
  return sections;
}

export type AccessFailure = 'denied' | 'expired' | 'unavailable' | 'offline' | 'error';
/** Clasifica un fallo al verificar el acceso; sólo 'offline' y 'error' admiten reintento. */
export function accessFailure(error: unknown): AccessFailure {
  if (error instanceof SessionEnded || (error instanceof ApiError && error.status === 401)) return 'expired';
  if (error instanceof ApiError && error.status === 403) return 'denied';
  if (error instanceof ApiError && (error.status === 404 || error.status === 503)) return 'unavailable';
  if (error instanceof NetworkError) return 'offline';
  return 'error';
}
export const accessFailureMessage: Record<AccessFailure, string> = {
  denied: 'No tienes acceso a esta sección.',
  expired: 'Tu sesión terminó. Vuelve a entrar.',
  unavailable: 'Ya no tienes acceso a esta empresa.',
  offline: 'No hay conexión. Intenta de nuevo.',
  error: 'No se pudo verificar el acceso. Intenta de nuevo.',
};
