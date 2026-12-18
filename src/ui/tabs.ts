import { has, type Access } from '../access.ts';

/** Barra de pestañas por rol (skill diseno-ui-vidrialum). Las rutas se conectan al rediseñar cada pantalla. */
export type TabKey = 'inicio' | 'pedidos' | 'taller' | 'inventario' | 'clientes' | 'retales' | 'mas';
export type Tab = { key: TabKey; label: string; icon: string };
export type RoleKind = 'DUENO' | 'MOSTRADOR' | 'BODEGA';

const TAB: Record<TabKey, Tab> = {
  inicio: { key: 'inicio', label: 'Inicio', icon: 'home-outline' },
  pedidos: { key: 'pedidos', label: 'Pedidos', icon: 'clipboard-text-outline' },
  taller: { key: 'taller', label: 'Taller', icon: 'hammer-wrench' },
  inventario: { key: 'inventario', label: 'Inventario', icon: 'package-variant-closed' },
  clientes: { key: 'clientes', label: 'Clientes', icon: 'account-group-outline' },
  retales: { key: 'retales', label: 'Retales', icon: 'content-cut' },
  mas: { key: 'mas', label: 'Más', icon: 'dots-horizontal' },
};

const BY_ROLE: Record<RoleKind, TabKey[]> = {
  DUENO: ['inicio', 'pedidos', 'taller', 'inventario', 'mas'],
  MOSTRADOR: ['inicio', 'pedidos', 'clientes', 'mas'],
  BODEGA: ['taller', 'retales', 'mas'],
};

export const tabsForRole = (role: RoleKind): Tab[] => BY_ROLE[role].map(key => TAB[key]);

/**
 * Tipo de barra según los permisos verificados por el servidor (no según el nombre del rol, que la empresa
 * puede cambiar). Quien gestiona el equipo ve la del dueño; quien crea pedidos, la de mostrador; el resto,
 * la de bodega. Sólo decide la navegación: cada pantalla sigue comprobando su permiso.
 */
export function roleKind(a: Access): RoleKind {
  if (has(a, 'members.read')) return 'DUENO';
  if (has(a, 'orders.create')) return 'MOSTRADOR';
  return 'BODEGA';
}

export const tabsForAccess = (a: Access): Tab[] => tabsForRole(roleKind(a));
