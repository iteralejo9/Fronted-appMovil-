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
export const modules = (a: Access) => ({
  newOrder: has(a, 'orders.create') && has(a, 'inventory.read'),
  commands: has(a, 'workorders.read') || a.areas.some(x => ['VIDRIO','ALUMINIO','MOSTRADOR'].includes(x.systemKey) && x.permissions.includes('workorders.read')),
  delivery: ['orders.read','orders.deliver','payments.create'].every(p => has(a,p)),
  inventory: has(a, 'inventory.read'), areas: has(a, 'areas.read'), team: has(a, 'members.read'),
});
