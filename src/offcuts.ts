/** Contrato de retales: la búsqueda y su orden pertenecen al servidor. */
export type Material = 'VIDRIO' | 'ALUMINIO';
export type OffcutFilters = { material?: Material; status?: 'DISPONIBLE' | 'DESCARTADO'; productId?: string; color?: string; thicknessMm?: string; needLengthMm?: number; needWidthMm?: number; needHeightMm?: number };
type Request = (path: string, init?: RequestInit) => Promise<unknown>;
const root = (company: string) => `/companies/${encodeURIComponent(company)}`;

/** Rechaza combinaciones incompatibles antes de llamar al servidor. */
export function offcutQuery(filters: OffcutFilters): string {
  const { material, needLengthMm: length, needWidthMm: width, needHeightMm: height } = filters;
  const valid = (n: number | undefined) => n === undefined || (Number.isSafeInteger(n) && n > 0);
  if (!valid(length) || !valid(width) || !valid(height) || (width === undefined) !== (height === undefined) || (length !== undefined && width !== undefined) || (length !== undefined && material === 'VIDRIO') || (width !== undefined && material === 'ALUMINIO')) throw Error('Revisa las medidas indicadas.');
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== '') params.set(key, String(value));
  const query = params.toString();
  return query ? `?${query}` : '';
}

export async function listOffcuts(request: Request, company: string, filters: OffcutFilters): Promise<unknown[]> {
  const value = await request(`${root(company)}/offcuts${offcutQuery(filters)}`);
  if (!value || typeof value !== 'object' || !Array.isArray((value as { items?: unknown }).items)) throw Error('No se pudo consultar los retales.');
  return (value as { items: unknown[] }).items;
}

export async function workOrderOffcuts(request: Request, company: string, workOrder: string): Promise<unknown> {
  return request(`${root(company)}/work-orders/${encodeURIComponent(workOrder)}/offcuts`);
}

export async function discardOffcut(request: Request, company: string, offcut: string): Promise<unknown> {
  return request(`${root(company)}/offcuts/${encodeURIComponent(offcut)}/discard`, { method: 'POST', body: '{}' });
}

/** La confirmación conserva el contexto original y vuelve a verificar la membresía antes del POST. */
export async function discardWithContext(request: Request, company: string, membership: string, material: Material, offcut: string, current: () => boolean): Promise<boolean> {
  if (!current()) return false;
  const { parseAccess, hasArea } = await import('./access.ts');
  const access = parseAccess(await request(`${root(company)}/me/access`), company);
  if (!current() || access.membershipId !== membership || !hasArea(access, 'offcuts.manage', material)) return false;
  await discardOffcut(request, company, offcut);
  return true;
}

/** Un pendiente sólo se recupera desde la comanda que lo originó. */
export function pendingForWorkOrder(path: string, company: string, workOrder: string): boolean {
  return path === `${root(company)}/work-orders/${encodeURIComponent(workOrder)}/offcuts`;
}

/** No existe correlación estable entre registros y sugerencias o retales de vidrio. */
export function hasAmbiguousRegistered(registered: unknown[]): boolean {
  return registered.length > 0;
}
