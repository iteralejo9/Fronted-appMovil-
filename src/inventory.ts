import { ApiError, NetworkError, SessionEnded } from './session.ts';

export const categories = { GLASS: 'Vidrio', ALUMINUM: 'Aluminio', ACCESSORY: 'Accesorio', TOOL: 'Herramienta', OTHER: 'Otro' } as const;
export const units = { UNIT: 'Unidad', METER: 'Metro', SQUARE_METER: 'Metro cuadrado', KILOGRAM: 'Kilogramo', LITER: 'Litro' } as const;
export const aluminumChargeModes = { POR_METRO: 'Por metro', BARRA_COMPLETA: 'Barra completa', POR_PIEZA: 'Por pieza' } as const;
export const productColors = { ALUMINUM: ['Negro', 'Madera claro', 'Madera oscuro', 'Natural', 'Blanco'], GLASS: ['Claro', 'Bronce', 'Gris', 'Verde', 'Azul', 'Reflectivo', 'Espejo', 'Esmerilado/Satinado', 'Catedral'] } as const;
/** Las dimensiones del formulario están en cm, con precisión de 1 mm. */
export function cmToMm(input: string, thickness = false): string | null {
  const text = input.trim().replace(',', '.');
  if (!/^\d+(?:\.\d)?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  if (whole.length > 10) return null;
  const scaled = Number(whole) * 10000 + Number(fraction.padEnd(4, '0'));
  if (scaled === 0) return null;
  if (!thickness) return scaled / 1000 <= 2147483647 ? String(scaled / 1000) : null;
  const mmThousandths = scaled;
  if (mmThousandths >= 10000000000) return null;
  return `${Math.floor(mmThousandths / 1000)}.${String(mmThousandths % 1000).padStart(3, '0')}`;
}
export function formatInventoryCm(mm: number | string): string {
  return `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 4 }).format(Number(mm) / 10)} cm`;
}
/** Decimal(10,3) en milímetros, sin redondear. */
export function parseThicknessMm(input: string): string | null {
  const text = input.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,3})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const normalized = whole.replace(/^0+/, '') || '0';
  if (normalized.length > 7 || !/[1-9]/.test(normalized + fraction)) return null;
  return `${normalized}.${fraction.padEnd(3, '0')}`;
}
export function formatThicknessMm(mm: string): string {
  return `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 3 }).format(Number(mm))} mm`;
}
export function matchesDimensions(p: Pick<Product, 'thicknessMm' | 'lengthMm'>, thickness: string, length: string): boolean {
  const t = thickness.trim(), l = length.trim();
  const thicknessValue = t ? parseThicknessMm(t) : null;
  // Los ceros finales no agregan precisión a los centímetros ingresados.
  const normalizedLength = l.replace(',', '.').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  const lengthValue = l && /^\d+(?:[.,]\d+)?$/.test(l) ? cmToMm(normalizedLength) : null;
  return (!t || (thicknessValue !== null && p.thicknessMm !== null && Number(thicknessValue) === Number(p.thicknessMm))) &&
    (!l || (lengthValue !== null && p.lengthMm !== null && Number(lengthValue) === p.lengthMm));
}
export type Category = keyof typeof categories;
export type Unit = keyof typeof units;
export type Product = { id: string; companyId: string; name: string; code: string; category: Category; unit: Unit; salePrice: string; sheetPrice?: string | null; costPrice?: string | null; currency: string; status: 'ACTIVE' | 'INACTIVE'; thicknessMm: string | null; widthMm: number | null; heightMm: number | null; lengthMm: number | null; color: string | null; finish: string | null; profileType: string | null; aluminumChargeMode?: 'POR_METRO' | 'BARRA_COMPLETA' | 'POR_PIEZA' | null; createdAt: string; updatedAt: string };
export type InventoryError = 'offline' | 'expired' | 'denied' | 'unavailable' | 'error';
type Request = (path: string) => Promise<unknown>;
type Result<T> = { kind: 'ready'; value: T } | { kind: 'denied' } | { kind: 'stale' };

export function productValid(value: unknown, companyId: string): value is Product {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  const nullableString = (v: unknown) => v === null || typeof v === 'string';
  const nullableNumber = (v: unknown) => v === null || (typeof v === 'number' && Number.isInteger(v) && v > 0);
  return p.companyId === companyId && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.code === 'string' &&
    typeof p.category === 'string' && Object.hasOwn(categories, p.category) && typeof p.unit === 'string' && Object.hasOwn(units, p.unit) &&
    typeof p.salePrice === 'string' && /^\d+\.\d{4}$/.test(p.salePrice) && (p.costPrice === undefined || p.costPrice === null || (typeof p.costPrice === 'string' && /^\d+\.\d{4}$/.test(p.costPrice))) && typeof p.currency === 'string' && /^[A-Z]{3}$/.test(p.currency) &&
    (p.sheetPrice === undefined || p.sheetPrice === null || (typeof p.sheetPrice === 'string' && /^\d+\.\d{4}$/.test(p.sheetPrice))) && (p.aluminumChargeMode === undefined || p.aluminumChargeMode === null || (typeof p.aluminumChargeMode === 'string' && Object.hasOwn(aluminumChargeModes, p.aluminumChargeMode))) &&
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
  const canReadCost = context.permissions.includes('inventory.cost.read');
  const sanitize = (p: Product): Product => { if (canReadCost) return p; const { costPrice: _cost, ...safe } = p; return safe; };
  return { kind: 'ready', value: (Array.isArray(response) ? response.map(sanitize) : sanitize(response as Product)) as T };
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

export type ProductDraft = { code: string; name: string; category: string; unit: string; salePrice: string; sheetPrice: string; costPrice: string; thicknessMm: string; widthMm: string; heightMm: string; lengthMm: string; aluminumChargeMode: string; color: string; finish: string; profileType: string };
export const emptyDraft = (): ProductDraft => ({ code: '', name: '', category: '', unit: '', salePrice: '', sheetPrice: '', costPrice: '', thicknessMm: '', widthMm: '', heightMm: '', lengthMm: '', aluminumChargeMode: 'POR_METRO', color: '', finish: '', profileType: '' });
export const validPrice = (value: string) => /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/.test(value.trim().replace(',', '.'));
export function positivePrice(value: string): boolean {
  const text = value.trim().replace(',', '.');
  return /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/.test(text) && /[1-9]/.test(text);
}
export function draftFieldError(d: ProductDraft, key: keyof ProductDraft, canReadCost = false): string {
  const v = d[key];
  if (key === 'code') return /^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(v.trim().toUpperCase()) ? '' : 'Indica un código válido.';
  if (key === 'name') return v.trim() && v.trim().length <= 160 ? '' : 'Indica un nombre de hasta 160 caracteres.';
  if (key === 'salePrice') return positivePrice(v) ? '' : 'Indica un precio mayor que cero, con hasta cuatro decimales.';
  if (key === 'sheetPrice') return !v.trim() || validPrice(v) ? '' : 'Indica un precio válido con hasta cuatro decimales.';
  if (key === 'costPrice') return !canReadCost || !v.trim() || positivePrice(v) ? '' : 'Indica un costo mayor que cero, con hasta cuatro decimales.';
  if (key === 'lengthMm' && d.category === 'ALUMINUM' && !v.trim()) return 'Indica el largo de la barra.';
  if (key === 'thicknessMm') return !v || parseThicknessMm(v) ? '' : 'Indica milímetros positivos con hasta tres decimales.';
  if (['widthMm','heightMm','lengthMm'].includes(key)) return !v || cmToMm(v) ? '' : 'Indica centímetros positivos con hasta un decimal.';
  if (['color','finish','profileType'].includes(key)) return !v || (v.trim() && v.trim().length <= 80) ? '' : 'Indica hasta 80 caracteres.';
  return '';
}
/** Local validation supplements, but never replaces, server validation. */
export function validateDraft(d: ProductDraft, canReadCost = false): string[] {
  const errors: string[] = [];
  if (!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(d.code.trim().toUpperCase())) errors.push('Código inválido.');
  if (!d.name.trim() || d.name.trim().length > 160) errors.push('Nombre obligatorio, máximo 160 caracteres.');
  if (!Object.hasOwn(categories, d.category)) errors.push('Selecciona una categoría.');
  if (!Object.hasOwn(units, d.unit)) errors.push('Selecciona una unidad.');
  if (d.category === 'ALUMINUM') {
    if (!d.lengthMm) errors.push('El largo de la barra es obligatorio en centímetros.');
    if (!Object.hasOwn(aluminumChargeModes, d.aluminumChargeMode)) errors.push('Selecciona una forma de cobro del aluminio.');
    else if (d.aluminumChargeMode === 'POR_METRO' && d.unit !== 'METER') errors.push('El cobro por metro requiere la unidad Metro.');
    else if (d.aluminumChargeMode !== 'POR_METRO' && d.unit !== 'UNIT' && d.unit !== 'METER') errors.push('La forma de cobro requiere la unidad Unidad o Metro.');
  }
  if (!positivePrice(d.salePrice)) errors.push('Precio inválido: debe ser mayor que cero, con hasta 4 decimales.');
  if (d.category === 'GLASS' && d.sheetPrice.trim() && !validPrice(d.sheetPrice)) errors.push('Precio de plancha inválido.');
  if (canReadCost && d.costPrice.trim() && !positivePrice(d.costPrice)) errors.push('Costo inválido: debe ser mayor que cero, con hasta 4 decimales.');
  if (d.thicknessMm && !parseThicknessMm(d.thicknessMm)) errors.push('Grosor: usa milímetros positivos con hasta tres decimales.');
  for (const [label, value] of [['Ancho', d.widthMm], ['Alto', d.heightMm], ['Largo', d.lengthMm]]) if (value && !cmToMm(value)) errors.push(`${label}: usa centímetros positivos con hasta un decimal.`);
  for (const [label, value] of [['Color', d.color], ['Acabado', d.finish], ['Tipo de perfil', d.profileType]]) if (value && (!value.trim() || value.trim().length > 80)) errors.push(`${label}: máximo 80 caracteres.`);
  return errors;
}

export function productBody(d: ProductDraft, canReadCost = false): Record<string, string | number> {
  if (validateDraft(d, canReadCost).length) throw new Error('Campos inválidos');
  const body: Record<string, string | number> = { code: d.code.trim().toUpperCase(), name: d.name.trim(), category: d.category, unit: d.unit, salePrice: d.salePrice.trim().replace(',', '.') };
  if (canReadCost && d.costPrice.trim()) body.costPrice = d.costPrice.trim().replace(',', '.');
  if (d.category === 'ALUMINUM') body.aluminumChargeMode = d.aluminumChargeMode;
  if (d.category === 'GLASS' && d.sheetPrice.trim()) body.sheetPrice = d.sheetPrice.trim().replace(',', '.');
  if (d.thicknessMm) body.thicknessMm = parseThicknessMm(d.thicknessMm)!;
  for (const key of ['widthMm', 'heightMm', 'lengthMm'] as const) if (d[key]) body[key] = Number(cmToMm(d[key]));
  for (const key of ['color', 'finish', 'profileType'] as const) if (d[key]) body[key] = d[key].trim();
  return body;
}

export async function canManageProducts(request: Request, companyId: string, current: () => boolean): Promise<{ kind: 'allowed'; canReadCost: boolean } | { kind: 'denied' } | { kind: 'stale' }> {
  const context = await request(`/companies/${encodeURIComponent(companyId)}/me/access`);
  if (!current()) return { kind: 'stale' };
  if (!context || typeof context !== 'object' || !('companyId' in context) || context.companyId !== companyId || !('permissions' in context) || !Array.isArray(context.permissions) || !context.permissions.every(p => typeof p === 'string')) throw new Error('Contexto inválido');
  return context.permissions.includes('inventory.manage') ? { kind: 'allowed', canReadCost: context.permissions.includes('inventory.cost.read') } : { kind: 'denied' };
}

export async function createProduct(request: (path: string, init: RequestInit) => Promise<unknown>, companyId: string, draft: ProductDraft, current: () => boolean, canReadCost = false): Promise<'created' | 'stale'> {
  const body = productBody(draft, canReadCost);
  if (!current()) return 'stale';
  const response = await request(`/companies/${encodeURIComponent(companyId)}/products`, { method: 'POST', body: JSON.stringify(body) });
  if (!current()) return 'stale';
  if (!productValid(response, companyId)) throw new Error('Respuesta de creación inválida');
  return 'created';
}
