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

/** Sobrante calculado por el servidor: aluminio (largo) o la otra mitad de una media plancha de vidrio. */
export type OffcutSuggestion = { productId: string; code: string; name: string; lengthMm?: number; widthMm?: number; heightMm?: number; note?: string };
const positive = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0;
/**
 * Cola de sobrantes ya calculados para la hoja: en aluminio `suggestions`; en vidrio `glassSuggestions`
 * (media plancha). Los que no traen medidas válidas se ignoran.
 */
export function suggestionQueue(data: { area: string; suggestions?: unknown; glassSuggestions?: unknown }): OffcutSuggestion[] {
  const list = data.area === 'ALUMINIO' ? data.suggestions : data.glassSuggestions;
  if (!Array.isArray(list)) return [];
  return list.filter((s: any) => s && typeof s.productId === 'string' && typeof s.name === 'string' &&
    (data.area === 'ALUMINIO' ? positive(s.lengthMm) : positive(s.widthMm) && positive(s.heightMm)));
}
/** ¿La comanda de vidrio tiene cortes a medida? Sólo entonces se pregunta «¿Sobró algo aprovechable?». */
export function hasCustomGlassCuts(lines: { glass?: { saleMode: string } | null }[]): boolean {
  return lines.some(l => !l.glass || l.glass.saleMode === 'CORTE_A_MEDIDA');
}
/** Milímetros a texto en cm para un campo editable: 1600 → "160", 2134 → "213.4". */
export const mmToCmText = (mm: number) => String(mm / 10);

/** Sobrantes de vidrio por debajo del mínimo (50 × 50 cm por defecto): se desechan, no se proponen. */
export function discardedGlass(data: { glassDiscarded?: unknown }): { name: string; widthMm: number; heightMm: number }[] {
  return Array.isArray(data.glassDiscarded) ? data.glassDiscarded.filter((d: any) => d && typeof d.name === 'string' && positive(d.widthMm) && positive(d.heightMm)) : [];
}
/**
 * ¿Hay que preguntar «¿Sobró algo aprovechable?»? Sólo si el servidor no pudo calcular algún corte
 * (sin medidas de plancha o no cabe en una). Con un servidor anterior (sin el campo), si hay cortes a medida.
 */
export function needsManualGlass(data: { glassUncalculated?: unknown }, lines: { glass?: { saleMode: string } | null }[]): boolean {
  return typeof data.glassUncalculated === 'number' ? data.glassUncalculated > 0 : hasCustomGlassCuts(lines);
}
