/**
 * Inventario con variantes (docs/CONTRATO_PRODUCTOS.md rev. 3, R3.3–R3.5). Sin React Native: lo prueba
 * tests/catalog.test.ts. Aquí van la lectura de las respuestas, los filtros, los textos y el envío de precios.
 * Los precios y el costo sólo existen si el servidor los envió (Bodega no los recibe): nunca se suponen.
 */
import { has, type Access } from './access.ts';
import { formatCm, formatMoney } from './orders.ts';
import { formatStock, unitLabel, type StockArea, type StockItem, type StockStatus } from './stock.ts';

export type Category = 'ALUMINUM' | 'GLASS' | 'ACCESSORY';
export type CatalogColor = { id: string; name: string; hex: string | null };
export type VariantStock = Pick<StockItem, 'stockUnit' | 'quantity' | 'minimum' | 'minimumSource' | 'status' | 'counted' | 'needsReview'>;
export type Variant = {
  id: string; code: string; color: CatalogColor | null; active: boolean; missingPrice: boolean;
  /** undefined = el servidor no lo envía a este usuario; null = sin precio. */
  salePrice?: string | null; sheetPrice?: string | null; costPrice?: string | null; stock?: VariantStock;
};
export type CatalogProduct = {
  id: string; name: string; category: Category; line: string | null; sizeLabel: string | null; unit: string; saleUnitLabel: string | null;
  chargeMode: string | null; lengthMm: number | null; widthMm: number | null; heightMm: number | null; thicknessMm: string | null;
  active: boolean; variants: Variant[];
};
export type ColorGroup = { color: CatalogColor | null; lines: { line: string | null; variantIds: string[] }[] };
export type Inventory = { products: CatalogProduct[]; colors: ColorGroup[]; truncated: boolean };

type Request = (path: string, init?: RequestInit) => Promise<unknown>;

export const categoryLabels: Record<Category, string> = { ALUMINUM: 'Aluminio', GLASS: 'Vidrio', ACCESSORY: 'Accesorios' };
const AREA: Record<Category, StockArea> = { ALUMINUM: 'ALUMINIO', GLASS: 'VIDRIO', ACCESSORY: 'MOSTRADOR' };
export const categoryArea = (c: Category) => AREA[c];

// ---------- Lectura de respuestas ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null);
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const DECIMAL = /^-?\d+(?:\.\d+)?$/;
const STATUSES: readonly unknown[] = ['OK', 'POR_AGOTARSE', 'AGOTADO', 'SIN_CONTEO'];
function fail(): never { throw Error('No se pudo leer el inventario.'); }

function color(v: unknown): CatalogColor | null {
  if (v === null || v === undefined) return null;
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.name !== 'string') fail();
  return { id: v.id, name: v.name, hex: typeof v.hex === 'string' && /^#[0-9a-f]{6}$/i.test(v.hex) ? v.hex : null };
}
/** Precio: sólo si la propiedad existe. Un valor raro no se muestra como «sin precio»: es un error. */
function price(v: Record<string, unknown>, key: 'salePrice' | 'sheetPrice' | 'costPrice') {
  if (!(key in v)) return {};
  const value = v[key];
  if (value !== null && !(typeof value === 'string' && DECIMAL.test(value))) fail();
  return { [key]: value as string | null };
}
function stock(v: unknown): VariantStock {
  if (!isObj(v) || typeof v.stockUnit !== 'string' || typeof v.quantity !== 'string' || !DECIMAL.test(v.quantity) ||
    typeof v.minimum !== 'string' || !DECIMAL.test(v.minimum) || !STATUSES.includes(v.status)) fail();
  return { stockUnit: v.stockUnit, quantity: v.quantity, minimum: v.minimum, minimumSource: v.minimumSource === 'PRODUCTO' ? 'PRODUCTO' : 'EMPRESA',
    status: v.status as StockStatus, counted: v.counted === true, needsReview: v.needsReview === true };
}
function variant(v: unknown): Variant {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.code !== 'string') fail();
  return { id: v.id, code: v.code, color: color(v.color), active: v.status !== 'INACTIVE', missingPrice: v.pricing === 'FALTA_PRECIO',
    ...price(v, 'salePrice'), ...price(v, 'sheetPrice'), ...price(v, 'costPrice'), ...('stock' in v ? { stock: stock(v.stock) } : {}) };
}
export function parseProducts(v: unknown): { products: CatalogProduct[]; truncated: boolean } {
  if (!isObj(v) || !Array.isArray(v.products)) fail();
  return { truncated: v.truncated === true, products: v.products.map((p: unknown) => {
    if (!isObj(p) || typeof p.id !== 'string' || typeof p.name !== 'string' || !Object.hasOwn(AREA, String(p.category)) || !Array.isArray(p.variants)) fail();
    return { id: p.id, name: p.name, category: p.category as Category, line: strOrNull(p.line), sizeLabel: strOrNull(p.sizeLabel), unit: String(p.unit ?? ''),
      saleUnitLabel: strOrNull(p.saleUnitLabel), chargeMode: strOrNull(p.aluminumChargeMode), lengthMm: int(p.lengthMm), widthMm: int(p.widthMm),
      heightMm: int(p.heightMm), thicknessMm: strOrNull(p.thicknessMm), active: p.status !== 'INACTIVE', variants: p.variants.map(variant) };
  }) };
}
/** De la vista por color sólo se usa el orden (color → línea → pieza); los datos salen de la vista por producto. */
export function parseColors(v: unknown): ColorGroup[] {
  if (!isObj(v) || !Array.isArray(v.colors)) fail();
  return v.colors.map((g: unknown) => {
    if (!isObj(g) || !Array.isArray(g.lines)) fail();
    return { color: color(g.color), lines: g.lines.map((l: unknown) => {
      if (!isObj(l) || !Array.isArray(l.items)) fail();
      return { line: strOrNull(l.line), variantIds: l.items.map((i: unknown) => (isObj(i) && isObj(i.variant) && typeof i.variant.id === 'string' ? i.variant.id : fail())) };
    }) };
  });
}

const base = (companyId: string) => `/companies/${encodeURIComponent(companyId)}`;
export async function loadInventory(request: Request, companyId: string, includeInactive = false): Promise<Inventory> {
  const extra = includeInactive ? '&includeInactive=true' : '';
  const [byProduct, byColor] = await Promise.all([
    request(`${base(companyId)}/inventory?view=product${extra}`), request(`${base(companyId)}/inventory?view=color${extra}`),
  ]);
  return { ...parseProducts(byProduct), colors: parseColors(byColor) };
}

// ---------- Permisos (el servidor decide igual) ----------

export const canManageCatalog = (a: Access) => has(a, 'inventory.manage');
export const canSeeOffcuts = (a: Access) => has(a, 'offcuts.read') || a.areas.some(x => x.permissions.includes('offcuts.read'));

// ---------- Filtros ----------

/** Un solo filtro de estado a la vez; «inactivos» sólo lo ofrece la pantalla a quien gestiona el catálogo. */
export type StatusFilter = 'POR_AGOTARSE' | 'AGOTADO' | 'SIN_CONTEO' | 'FALTA_PRECIO' | 'INACTIVOS';
export type Filters = { query: string; category: Category | null; status: StatusFilter | null };
export const noFilters: Filters = { query: '', category: null, status: null };

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();
const isActive = (p: CatalogProduct, v: Variant) => p.active && v.active;

/** Todas las palabras buscadas deben aparecer («jamba negro»), sin distinguir mayúsculas ni tildes. */
export function matchesQuery(p: CatalogProduct, v: Variant, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = normalize([p.name, p.line, p.sizeLabel, sizeText(p), v.code, v.color?.name].filter(Boolean).join(' '));
  return words.every(w => text.includes(w));
}
function matchesStatus(p: CatalogProduct, v: Variant, status: StatusFilter | null): boolean {
  if (status === 'INACTIVOS') return !isActive(p, v);
  if (!isActive(p, v)) return false;
  if (status === null) return true;
  return status === 'FALTA_PRECIO' ? v.missingPrice : v.stock?.status === status;
}
/** Productos con sólo las variantes que cumplen; los que se quedan sin variantes no salen. */
export function filterProducts(products: readonly CatalogProduct[], f: Filters): CatalogProduct[] {
  return products.filter(p => !f.category || p.category === f.category)
    .map(p => ({ ...p, variants: p.variants.filter(v => matchesStatus(p, v, f.status) && matchesQuery(p, v, f.query)) }))
    .filter(p => p.variants.length > 0);
}
/** Conteo por filtro de estado, dentro de la categoría y la búsqueda actuales. */
export function statusCounts(products: readonly CatalogProduct[], f: Filters): Record<StatusFilter, number> {
  const count = (status: StatusFilter) => filterProducts(products, { ...f, status }).reduce((n, p) => n + p.variants.length, 0);
  return { POR_AGOTARSE: count('POR_AGOTARSE'), AGOTADO: count('AGOTADO'), SIN_CONTEO: count('SIN_CONTEO'), FALTA_PRECIO: count('FALTA_PRECIO'), INACTIVOS: count('INACTIVOS') };
}

export type Item = { product: CatalogProduct; variant: Variant };
export type ColorSection = { key: string; color: CatalogColor | null; lines: { line: string | null; items: Item[] }[]; count: number };
/** Vista por color con los productos ya filtrados, en el orden que da el servidor. */
export function colorSections(groups: readonly ColorGroup[], filtered: readonly CatalogProduct[]): ColorSection[] {
  const byId = new Map(filtered.flatMap(product => product.variants.map(variant => [variant.id, { product, variant }] as const)));
  return groups.map(g => {
    const lines = g.lines.map(l => ({ line: l.line, items: l.variantIds.flatMap(id => byId.get(id) ?? []) })).filter(l => l.items.length);
    return { key: g.color?.id ?? 'none', color: g.color, lines, count: lines.reduce((n, l) => n + l.items.length, 0) };
  }).filter(s => s.count > 0);
}

// ---------- Textos ----------

export const colorName = (c: CatalogColor | null) => c?.name ?? 'Sin color';
const decimals = (value: string) => value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;

/** Medida corta para la fila: la del local («1/2" x 1/8"»), el espesor o el largo de la pieza. */
export function sizeText(p: CatalogProduct): string | null {
  if (p.sizeLabel) return p.sizeLabel;
  if (p.thicknessMm) return `${decimals(p.thicknessMm).replace('.', ',')} mm`;
  return p.category === 'ALUMINUM' && p.lengthMm ? formatCm(p.lengthMm) : null;
}
/** Detalle bajo el nombre, sin repetir la medida si ya está en el nombre («Espejo 4 mm»). */
export function productDetail(p: CatalogProduct, withLine = false): string {
  const size = sizeText(p);
  return [categoryLabels[p.category], withLine ? p.line : null, size && !normalize(p.name).includes(normalize(size)) ? size : null].filter(Boolean).join(' · ');
}
export const variantTitle = (p: CatalogProduct, v: Variant) => v.color && !normalize(p.name).includes(normalize(v.color.name)) ? `${p.name} · ${v.color.name}` : p.name;

/** Unidad en la que se cobra `salePrice`. */
export function saleUnit(p: CatalogProduct): string {
  if (p.saleUnitLabel) return p.saleUnitLabel;
  if (p.unit === 'METER') return 'metro';
  if (p.unit === 'SQUARE_METER') return 'm²';
  if (p.unit === 'KILOGRAM') return 'kg';
  if (p.unit === 'LITER') return 'litro';
  return p.chargeMode === 'POR_PIEZA' ? 'pieza' : p.chargeMode === 'BARRA_COMPLETA' ? 'barra' : 'unidad';
}
/** «$18,50 / pieza» y, en vidrio, «$211,27 / plancha». null si el servidor no envía precios a este usuario. */
export function priceTexts(p: CatalogProduct, v: Variant): string[] | null {
  if (v.salePrice === undefined && v.sheetPrice === undefined) return null;
  return [v.salePrice != null ? `${formatMoney(v.salePrice)} / ${saleUnit(p)}` : null, v.sheetPrice != null ? `${formatMoney(v.sheetPrice)} / plancha` : null].filter(x => x !== null);
}
export const stockText = (s: VariantStock) => (s.counted ? formatStock(s.quantity, s.stockUnit) : 'Sin conteo');
/** Existencia como la usan las rutas de movimientos. */
export const stockItem = (p: CatalogProduct, v: Variant): StockItem | null => v.stock
  ? { productId: v.id, code: v.code, name: variantTitle(p, v), category: p.category, area: categoryArea(p.category), ...v.stock } : null;
export const stockUnitWord = (s: VariantStock) => unitLabel(s.stockUnit, '2');

/** Lo más urgente de un producto con varios colores: es el chip que se ve con la tarjeta cerrada. */
const SEVERITY: StockStatus[] = ['AGOTADO', 'POR_AGOTARSE', 'SIN_CONTEO', 'OK'];
export function worstStatus(variants: readonly Variant[]): StockStatus | null {
  return SEVERITY.find(s => variants.some(v => v.stock?.status === s)) ?? null;
}

// ---------- Precios ----------

/** Precio escrito («18,50»): texto decimal con punto, o null si no vale. Mayor que cero, hasta 4 decimales. */
export function parsePrice(input: string): string | null {
  const text = input.trim().replace(',', '.');
  if (!/^\d{1,10}(?:\.\d{1,4})?$/.test(text) || !/[1-9]/.test(text)) return null;
  return text.replace(/^0+(?=\d)/, '');
}
/** Precio guardado → texto del campo: «18.5000» → «18,50». */
export function priceInput(value: string | null | undefined): string {
  if (!value) return '';
  const [whole, fraction = ''] = decimals(value).split('.');
  return `${whole},${fraction.padEnd(2, '0')}`;
}
export type PriceForm = { sale: string; sheet: string };
export type PriceItem = { variantId: string; salePrice?: string; sheetPrice?: string };
export const canHaveSheetPrice = (p: CatalogProduct) => p.category === 'GLASS';

/** Un campo vacío no cambia nada: borrar un precio dejaría el producto sin poder venderse. */
export function priceErrors(p: CatalogProduct, form: PriceForm): { sale: string; sheet: string; form: string } {
  const bad = 'Escribe un precio mayor que cero.';
  const sale = form.sale.trim() && parsePrice(form.sale) === null ? bad : '';
  const sheet = canHaveSheetPrice(p) && form.sheet.trim() && parsePrice(form.sheet) === null ? bad : '';
  const empty = !form.sale.trim() && !(canHaveSheetPrice(p) && form.sheet.trim());
  return { sale, sheet, form: empty ? 'Escribe el precio.' : '' };
}
/** Otros colores activos del producto a los que también les falta el precio. */
export const otherMissing = (p: CatalogProduct, v: Variant) => p.active ? p.variants.filter(x => x.id !== v.id && x.active && x.missingPrice) : [];

/** Lo que se envía a PATCH /catalog/prices. `others`: variantes sin precio que reciben el mismo. */
export function priceItems(p: CatalogProduct, v: Variant, form: PriceForm, others: readonly Variant[] = []): PriceItem[] {
  const sale = parsePrice(form.sale), sheet = canHaveSheetPrice(p) ? parsePrice(form.sheet) : null;
  const prices = { ...(sale ? { salePrice: sale } : {}), ...(sheet ? { sheetPrice: sheet } : {}) };
  return Object.keys(prices).length ? [v, ...others].map(x => ({ variantId: x.id, ...prices })) : [];
}
/** Todo o nada en el servidor; repetir con el mismo requestId no vuelve a aplicar. */
export async function savePrices(request: Request, companyId: string, requestId: string, items: PriceItem[]): Promise<number> {
  const r = await request(`${base(companyId)}/catalog/prices`, { method: 'PATCH', body: JSON.stringify({ requestId, items }) });
  if (!isObj(r) || r.updated !== items.length) throw Error('No se pudo confirmar el precio.');
  return items.length;
}
