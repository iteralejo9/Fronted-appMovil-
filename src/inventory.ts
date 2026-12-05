import { ApiError, NetworkError, SessionEnded } from './session.ts';

export const categories = { GLASS: 'Vidrio', ALUMINUM: 'Aluminio', ACCESSORY: 'Accesorio', OTHER: 'Otro' } as const;
export const units = { UNIT: 'Unidad', METER: 'Metro', SQUARE_METER: 'Metro cuadrado', KILOGRAM: 'Kilogramo', LITER: 'Litro' } as const;
export type Category = keyof typeof categories;
export type Unit = keyof typeof units;
export type Product = { id: string; companyId: string; name: string; code: string; category: Category; unit: Unit; salePrice: string; currency: string; status: 'ACTIVE' | 'INACTIVE'; thicknessMm: string | null; widthMm: number | null; heightMm: number | null; lengthMm: number | null; color: string | null; finish: string | null; profileType: string | null; createdAt: string; updatedAt: string };
export type InventoryError = 'offline' | 'expired' | 'denied' | 'unavailable' | 'error';
type Request = (path: string) => Promise<unknown>;
type Result<T> = { kind: 'ready'; value: T } | { kind: 'denied' } | { kind: 'stale' };

function productValid(value: unknown, companyId: string): value is Product {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  const nullableString = (v: unknown) => v === null || typeof v === 'string';
  const nullableNumber = (v: unknown) => v === null || (typeof v === 'number' && Number.isInteger(v) && v > 0);
  return p.companyId === companyId && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.code === 'string' &&
    typeof p.category === 'string' && Object.hasOwn(categories, p.category) && typeof p.unit === 'string' && Object.hasOwn(units, p.unit) &&
    typeof p.salePrice === 'string' && /^\d+\.\d{4}$/.test(p.salePrice) && typeof p.currency === 'string' && /^[A-Z]{3}$/.test(p.currency) &&
    (p.status === 'ACTIVE' || p.status === 'INACTIVE') && (p.thicknessMm === null || (typeof p.thicknessMm === 'string' && /^\d+\.\d{3}$/.test(p.thicknessMm))) &&
    nullableNumber(p.widthMm) && nullableNumber(p.heightMm) && nullableNumber(p.lengthMm) && nullableString(p.color) && nullableString(p.finish) && nullableString(p.profileType) &&
    typeof p.createdAt === 'string' && typeof p.updatedAt === 'string';
}

async function load<T>(request: Request, companyId: string, current: () => boolean, productId?: string): Promise<Result<T>> {
  const prefix = `/companies/${encodeURIComponent(companyId)}`;
  const context = await request(`${prefix}/me/access`);
  if (!current()) return { kind: 'stale' };
  if (!context || typeof context !== 'object' || !('companyId' in context) || context.companyId !== companyId || !('permissions' in context) || !Array.isArray(context.permissions) || !context.permissions.every(p => typeof p === 'string')) throw new Error('Contexto inválido');
  if (!context.permissions.includes('inventory.read')) return { kind: 'denied' };
  const response = await request(`${prefix}/products${productId === undefined ? '' : `/${encodeURIComponent(productId)}`}`);
  if (!current()) return { kind: 'stale' };
  if (productId === undefined ? !Array.isArray(response) || !response.every(p => productValid(p, companyId)) : !productValid(response, companyId) || response.id !== productId) throw new Error('Producto inválido');
  return { kind: 'ready', value: response as T };
}
export const loadProducts = (request: Request, companyId: string, current: () => boolean) => load<Product[]>(request, companyId, current);
export const loadProduct = (request: Request, companyId: string, productId: string, current: () => boolean) => load<Product>(request, companyId, current, productId);
export function classifyInventoryError(error: unknown): InventoryError {
  if (error instanceof SessionEnded || (error instanceof ApiError && error.status === 401)) return 'expired';
  if (error instanceof NetworkError) return 'offline';
  if (error instanceof ApiError && error.status === 403) return 'denied';
  if (error instanceof ApiError && (error.status === 404 || error.status === 503)) return 'unavailable';
  return 'error';
}
export function filterProducts(products: Product[], query: string, category: Category | 'ALL'): Product[] {
  const q = query.trim().toLocaleLowerCase();
  return products.filter(p => (category === 'ALL' || p.category === category) && (p.name.toLocaleLowerCase().includes(q) || p.code.toLocaleLowerCase().includes(q)));
}
export const clearInventoryFilters = () => ({ query: '', category: 'ALL' as const });

export type ProductDraft = { code: string; name: string; category: string; unit: string; salePrice: string; currency: string; thicknessMm: string; widthMm: string; heightMm: string; lengthMm: string; color: string; finish: string; profileType: string };
export const emptyDraft = (): ProductDraft => ({ code: '', name: '', category: '', unit: '', salePrice: '', currency: '', thicknessMm: '', widthMm: '', heightMm: '', lengthMm: '', color: '', finish: '', profileType: '' });
/** Local validation supplements, but never replaces, server validation. */
export function validateDraft(d: ProductDraft): string[] {
  const errors: string[] = [];
  if (!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(d.code.trim().toUpperCase())) errors.push('Código inválido.');
  if (!d.name.trim() || d.name.trim().length > 160) errors.push('Nombre obligatorio, máximo 160 caracteres.');
  if (!Object.hasOwn(categories, d.category)) errors.push('Selecciona una categoría.');
  if (!Object.hasOwn(units, d.unit)) errors.push('Selecciona una unidad.');
  if (!/^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,4})?$/.test(d.salePrice)) errors.push('Precio inválido: hasta 14 enteros y 4 decimales.');
  if (!/^[A-Z]{3}$/.test(d.currency.trim().toUpperCase())) errors.push('Moneda: tres letras.');
  if (d.thicknessMm && (!/^(?:0|[1-9][0-9]{0,6})(?:\.[0-9]{1,3})?$/.test(d.thicknessMm) || !/[1-9]/.test(d.thicknessMm))) errors.push('Grosor inválido.');
  for (const [label, value] of [['Ancho', d.widthMm], ['Alto', d.heightMm], ['Largo', d.lengthMm]]) if (value && (!/^[0-9]+$/.test(value) || Number(value) < 1 || Number(value) > 2147483647)) errors.push(`${label} debe ser un entero positivo en milímetros.`);
  for (const [label, value] of [['Color', d.color], ['Acabado', d.finish], ['Tipo de perfil', d.profileType]]) if (value && (!value.trim() || value.trim().length > 80)) errors.push(`${label}: máximo 80 caracteres.`);
  return errors;
}

export function productBody(d: ProductDraft): Record<string, string | number> {
  if (validateDraft(d).length) throw new Error('Campos inválidos');
  const body: Record<string, string | number> = { code: d.code.trim().toUpperCase(), name: d.name.trim(), category: d.category, unit: d.unit, salePrice: d.salePrice, currency: d.currency.trim().toUpperCase() };
  if (d.thicknessMm) body.thicknessMm = d.thicknessMm;
  for (const key of ['widthMm', 'heightMm', 'lengthMm'] as const) if (d[key]) body[key] = Number(d[key]);
  for (const key of ['color', 'finish', 'profileType'] as const) if (d[key]) body[key] = d[key].trim();
  return body;
}

export async function canManageProducts(request: Request, companyId: string, current: () => boolean): Promise<'allowed' | 'denied' | 'stale'> {
  const context = await request(`/companies/${encodeURIComponent(companyId)}/me/access`);
  if (!current()) return 'stale';
  if (!context || typeof context !== 'object' || !('companyId' in context) || context.companyId !== companyId || !('permissions' in context) || !Array.isArray(context.permissions) || !context.permissions.every(p => typeof p === 'string')) throw new Error('Contexto inválido');
  return context.permissions.includes('inventory.manage') ? 'allowed' : 'denied';
}

export async function createProduct(request: (path: string, init: RequestInit) => Promise<unknown>, companyId: string, draft: ProductDraft, current: () => boolean): Promise<'created' | 'stale'> {
  const body = productBody(draft);
  if (!current()) return 'stale';
  const response = await request(`/companies/${encodeURIComponent(companyId)}/products`, { method: 'POST', body: JSON.stringify(body) });
  if (!current()) return 'stale';
  if (!productValid(response, companyId)) throw new Error('Respuesta de creación inválida');
  return 'created';
}
