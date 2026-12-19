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

/**
 * Cada pestaña abre su pantalla. Taller ya está rediseñada; Inicio, Pedidos e Inventario siguen siendo las
 * actuales. Retales abre Inventario, donde viven los retales; Clientes y Más son pantallas nuevas.
 */
export const TAB_ROUTES: Record<TabKey, string> = {
  inicio: '/dashboard', pedidos: '/delivery', taller: '/taller', inventario: '/inventory',
  clientes: '/clientes', retales: '/inventory', mas: '/mas',
};
const ROOTS = new Set(Object.values(TAB_ROUTES));

/** ¿Esta ruta es raíz de una pestaña? Ahí se ve la barra y el encabezado no lleva "Volver". */
export const isTabRoot = (path: string) => ROOTS.has(normalize(path));

/** Pestaña activa para la ruta, entre las del rol; undefined si la ruta no es raíz de ninguna. */
export function tabForPath(path: string, tabs: Tab[]): TabKey | undefined {
  const p = normalize(path);
  return tabs.find(t => TAB_ROUTES[t.key] === p)?.key;
}

function normalize(path: string): string {
  const p = path.split(/[?#]/)[0]!.replace(/\/index$/, '').replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

/**
 * Pantallas ya hechas con src/ui (siguen el modo claro/oscuro). Las demás tienen colores fijos de src/design.ts:
 * su fondo se deja claro para que no queden franjas oscuras. Añadir aquí cada pantalla al rediseñarla.
 */
const REDESIGNED = new Set(['/mas', '/ajustes', '/clientes', '/dev-componentes', '/taller']);
export const isRedesignedRoute = (path: string) => REDESIGNED.has(normalize(path));

/** Nombre de ruta de expo-router ("inventory/index", "team/[membershipId]") → ruta raíz equivalente. */
export const routePath = (routeName: string) => normalize('/' + routeName);

const TITLES: Record<string, string> = {
  login: 'Entrar', register: 'Crear cuenta', companies: 'Tus empresas', 'create-company': 'Nueva empresa',
  'join-company': 'Unirme a una empresa', dashboard: 'Inicio', delivery: 'Pedidos', commands: 'Comandas', taller: 'Taller',
  inventory: 'Inventario', 'inventory/index': 'Inventario', 'inventory/new': 'Nuevo producto', 'inventory/[productId]': 'Producto',
  'new-order': 'Nuevo pedido', 'stock-low': 'Por agotarse', team: 'Equipo', 'team/[membershipId]': 'Integrante',
  areas: 'Áreas', clientes: 'Clientes', mas: 'Más', ajustes: 'Ajustes', 'dev-componentes': 'Componentes',
};
/** Título del encabezado compacto para cada ruta (sin nombres técnicos). */
export const screenTitle = (routeName: string) => TITLES[routeName] ?? 'VidriAlumControl';
