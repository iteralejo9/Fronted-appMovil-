import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import type { Access } from '../src/access.ts';
import {
  canManageCatalog, canSeeOffcuts, colorSections, filterProducts, loadInventory, matchesQuery, noFilters, otherMissing, parseColors, parsePrice, parseProducts, priceErrors,
  priceInput, priceItems, priceTexts, productDetail, saleUnit, savePrices, sizeText, statusCounts, stockItem, stockText, variantTitle, worstStatus,
} from '../src/catalog.ts';
import { stockItemValid } from '../src/stock.ts';

// Misma forma que responde GET /inventory en claude/variantes.
const stock = (status: string, quantity = '14') => ({ stockUnit: 'PIEZA', quantity, minimum: '10', minimumSource: 'EMPRESA', status, counted: status !== 'SIN_CONTEO', needsReview: false });
const NEGRO = { id: 'c-negro', name: 'Negro', hex: '#1F1F1F' }, NATURAL = { id: 'c-natural', name: 'Natural', hex: '#C9CBCD' };
const v = (id: string, color: unknown, extra: object = {}) => ({ id, productId: 'p', code: `COD-${id}`, color, salePrice: '18.5000', sheetPrice: null, pricing: 'CON_PRECIO', status: 'ACTIVE', stock: stock('OK'), ...extra });
const missing = { salePrice: null, pricing: 'FALTA_PRECIO' };
const p = (id: string, name: string, category: string, variants: unknown[], extra: object = {}) => ({ id, name, category, lineId: null, line: null, type: 'VARIOS', sizeLabel: null, unit: 'UNIT', saleUnitLabel: null,
  aluminumChargeMode: null, lengthMm: null, widthMm: null, heightMm: null, thicknessMm: null, status: 'ACTIVE', variants, ...extra });
const raw = { view: 'product', counts: {}, products: [
  p('jamba', 'Jamba', 'ALUMINUM', [v('j-negro', NEGRO), v('j-natural', NATURAL, { ...missing, stock: stock('AGOTADO', '0') }), v('j-sin', null, { ...missing, stock: stock('SIN_CONTEO', '0') })],
    { line: 'Ventana corrediza 2"', sizeLabel: '1/2" x 1/8"', aluminumChargeMode: 'POR_PIEZA', lengthMm: 6000 }),
  p('espejo', 'Espejo 4 mm', 'GLASS', [v('e-1', { id: 'c-esp', name: 'Espejo', hex: '#BFC3C7' }, { salePrice: '30.0000', sheetPrice: '211.2700', stock: { ...stock('POR_AGOTARSE', '9.7039'), stockUnit: 'PLANCHA' } })],
    { unit: 'SQUARE_METER', thicknessMm: '4.000', widthMm: 3300, heightMm: 2134 }),
  p('sello', 'Sellador', 'ACCESSORY', [v('s-1', null, { status: 'INACTIVE' })], { saleUnitLabel: 'tubo' }),
] };
const rawColors = { view: 'color', counts: {}, colors: [
  { color: NEGRO, lines: [{ lineId: 'l', line: 'Ventana corrediza 2"', items: [{ product: {}, variant: { id: 'j-negro' } }] }] },
  { color: NATURAL, lines: [{ lineId: 'l', line: 'Ventana corrediza 2"', items: [{ product: {}, variant: { id: 'j-natural' } }] }] },
  { color: null, lines: [{ lineId: null, line: null, items: [{ product: {}, variant: { id: 'j-sin' } }, { product: {}, variant: { id: 's-1' } }] }] },
] };
const products = parseProducts(raw).products;
const [jamba, espejo, sello] = products as [typeof products[0], typeof products[0], typeof products[0]];

test('lee la respuesta real y rechaza la que no lo es', () => {
  assert.deepEqual(products.map(x => [x.name, x.variants.length]), [['Jamba', 3], ['Espejo 4 mm', 1], ['Sellador', 1]]);
  assert.equal(parseProducts({ ...raw, truncated: true }).truncated, true);
  for (const bad of [null, {}, { products: [{}] }, { products: [p('x', 'X', 'TOOL', [])] }, { products: [p('x', 'X', 'GLASS', [v('a', null, { salePrice: 'gratis' })])] },
    { products: [p('x', 'X', 'GLASS', [v('a', null, { stock: { ...stock('OK'), status: 'RARO' } })])] }]) assert.throws(() => parseProducts(bad));
  assert.throws(() => parseColors({ colors: [{ color: null, lines: [{ items: [{}] }] }] }));
});

test('Bodega: si el servidor no envía precios ni costo, la app no los inventa', () => {
  const { salePrice: _a, sheetPrice: _b, ...noPrices } = v('a', NEGRO);
  const x = parseProducts({ products: [p('x', 'X', 'ALUMINUM', [noPrices])] }).products[0]!;
  assert.ok(!('salePrice' in x.variants[0]!) && !('costPrice' in x.variants[0]!));
  assert.equal(priceTexts(x, x.variants[0]!), null);
  assert.deepEqual(priceTexts(jamba, jamba.variants[1]!), [], 'con permiso y sin precio: lista vacía, no null');
});

test('sin permiso de existencias, la variante no trae existencia', () => {
  const { stock: _s, ...noStock } = v('a', NEGRO);
  const x = parseProducts({ products: [p('x', 'X', 'ALUMINUM', [noStock])] }).products[0]!;
  assert.equal(x.variants[0]!.stock, undefined);
  assert.equal(stockItem(x, x.variants[0]!), null);
  assert.equal(worstStatus(x.variants), null);
});

test('búsqueda por nombre, línea, medida, código y color, sin tildes ni mayúsculas', () => {
  const negro = jamba.variants[0]!;
  for (const q of ['jamba negro', 'NEGRO', 'corrediza', '1/8"', 'cod-j-negro', '', '  ']) assert.ok(matchesQuery(jamba, negro, q), q);
  assert.ok(!matchesQuery(jamba, negro, 'jamba natural'));
  assert.ok(matchesQuery({ ...jamba, name: 'Ángulo' }, negro, 'angulo'));
});

test('filtros: categoría, estado, falta precio e inactivos', () => {
  const ids = (f: object) => filterProducts(products, { ...noFilters, ...f }).flatMap(x => x.variants.map(y => y.id));
  assert.deepEqual(ids({}), ['j-negro', 'j-natural', 'j-sin', 'e-1'], 'los inactivos no salen');
  assert.deepEqual(ids({ category: 'GLASS' }), ['e-1']);
  assert.deepEqual(ids({ status: 'AGOTADO' }), ['j-natural']);
  assert.deepEqual(ids({ status: 'FALTA_PRECIO' }), ['j-natural', 'j-sin']);
  assert.deepEqual(ids({ status: 'INACTIVOS' }), ['s-1']);
  assert.deepEqual(ids({ query: 'negro', status: 'FALTA_PRECIO' }), []);
  assert.deepEqual(filterProducts([{ ...jamba, active: false }], noFilters), [], 'producto inactivo: ninguna variante');
  assert.deepEqual(statusCounts(products, noFilters), { POR_AGOTARSE: 1, AGOTADO: 1, SIN_CONTEO: 1, FALTA_PRECIO: 2, INACTIVOS: 1 });
  assert.equal(statusCounts(products, { ...noFilters, category: 'GLASS', status: 'AGOTADO' }).POR_AGOTARSE, 1, 'el conteo no depende del estado elegido');
  assert.equal(jamba.variants.length, 3, 'filtrar no cambia los datos');
});

test('por color: orden del servidor y sólo lo filtrado', () => {
  const groups = parseColors(rawColors);
  const all = colorSections(groups, filterProducts(products, noFilters));
  assert.deepEqual(all.map(s => [s.color?.name ?? null, s.count]), [['Negro', 1], ['Natural', 1], [null, 1]]);
  assert.equal(all[0]!.lines[0]!.items[0]!.product.name, 'Jamba');
  assert.deepEqual(colorSections(groups, filterProducts(products, { ...noFilters, status: 'AGOTADO' })).map(s => s.key), ['c-natural']);
});

test('textos: medida, unidad de venta, precio y existencia', () => {
  assert.equal(sizeText(jamba), '1/2" x 1/8"');
  assert.equal(sizeText(espejo), '4 mm');
  assert.equal(productDetail(espejo), 'Vidrio', 'no repite «4 mm» si ya está en el nombre');
  assert.equal(productDetail(jamba, true), 'Aluminio · Ventana corrediza 2" · 1/2" x 1/8"');
  assert.deepEqual([saleUnit(jamba), saleUnit(espejo), saleUnit(sello), saleUnit({ ...jamba, chargeMode: 'BARRA_COMPLETA' })], ['pieza', 'm²', 'tubo', 'barra']);
  assert.deepEqual(priceTexts(espejo, espejo.variants[0]!)!.map(x => x.replace(/[\s\u00a0]/g, '')), ['$30,00/m²', '$211,27/plancha']);
  assert.equal(variantTitle(jamba, jamba.variants[0]!), 'Jamba · Negro');
  assert.equal(variantTitle(espejo, espejo.variants[0]!), 'Espejo 4 mm', 'no repite el color del nombre');
  assert.equal(stockText(jamba.variants[2]!.stock!), 'Sin conteo');
  assert.equal(stockText(espejo.variants[0]!.stock!), '9,7039 planchas');
  assert.equal(worstStatus(jamba.variants), 'AGOTADO');
  assert.ok(stockItemValid(stockItem(jamba, jamba.variants[0]!)));
});

test('precio: coma o punto, mayor que cero; vacío no borra el precio guardado', () => {
  assert.deepEqual(['18,50', '18.5', ' 007 ', '0', '0,00', '-1', 'abc', '1,23456', '1.234,50'].map(parsePrice), ['18.50', '18.5', '7', null, null, null, null, null, null]);
  assert.deepEqual(['18.5000', '12.0000', '3.1250', null].map(priceInput), ['18,50', '12,00', '3,125', '']);
  assert.ok(priceErrors(jamba, { sale: '', sheet: '5' }).form, 'el precio de plancha sólo cuenta en vidrio');
  assert.equal(priceErrors(espejo, { sale: '', sheet: '200' }).form, '');
  assert.ok(priceErrors(espejo, { sale: '30', sheet: 'x' }).sheet);
  assert.deepEqual(priceItems(espejo, espejo.variants[0]!, { sale: '', sheet: '200' }), [{ variantId: 'e-1', sheetPrice: '200' }]);
  assert.deepEqual(priceItems(jamba, jamba.variants[0]!, { sale: '19', sheet: '5' }), [{ variantId: 'j-negro', salePrice: '19' }]);
});

test('mismo precio para otros colores: sólo los activos sin precio, nunca pisa uno puesto', () => {
  const natural = jamba.variants[1]!;
  const others = otherMissing(jamba, natural);
  assert.deepEqual(others.map(x => x.id), ['j-sin']);
  assert.deepEqual(priceItems(jamba, natural, { sale: '20', sheet: '' }, others).map(x => x.variantId), ['j-natural', 'j-sin']);
  assert.deepEqual(otherMissing({ ...jamba, active: false }, natural), []);
});

test('rutas: las dos vistas de la empresa activa y precios en lote con requestId', async () => {
  const calls: [string, RequestInit?][] = [];
  const inv = await loadInventory(async path => { calls.push([path]); return path.includes('view=color') ? rawColors : raw; }, 'a/b', true);
  assert.deepEqual(calls.map(c => c[0]).sort(), ['/companies/a%2Fb/inventory?view=color&includeInactive=true', '/companies/a%2Fb/inventory?view=product&includeInactive=true']);
  assert.equal(inv.products.length, 3);
  const items = [{ variantId: 'j-negro', salePrice: '19' }];
  let sent: [string, RequestInit?] | null = null;
  assert.equal(await savePrices(async (path, init) => { sent = [path, init]; return { updated: 1 }; }, 'a', 'req-1', items), 1);
  assert.equal(sent![0], '/companies/a/catalog/prices');
  assert.equal(sent![1]!.method, 'PATCH');
  assert.deepEqual(JSON.parse(String(sent![1]!.body)), { requestId: 'req-1', items });
  await assert.rejects(savePrices(async () => ({ updated: 0 }), 'a', 'req-1', items));
});

test('permisos: gestionar el catálogo es de la empresa, no de un área; retales también por área', () => {
  const a = (permissions: string[], area: string[] = []): Access => ({ companyId: 'a', membershipId: 'm', permissions, areas: [{ id: 'x', systemKey: 'VIDRIO', permissions: area }] });
  assert.ok(canManageCatalog(a(['inventory.manage'])));
  assert.ok(!canManageCatalog(a(['inventory.read'], ['inventory.manage'])));
  assert.ok(canSeeOffcuts(a([], ['offcuts.read'])) && canSeeOffcuts(a(['offcuts.read'])) && !canSeeOffcuts(a(['inventory.read'])));
});

test('pantalla: acciones por permiso, todo lo pulsable accesible y retales con pantalla propia', () => {
  const screen = readFileSync('src/ui/inventory-screen.tsx', 'utf8'), sheet = readFileSync('src/ui/variant-sheet.tsx', 'utf8');
  assert.match(screen, /\{manage && <Fab/);
  assert.match(sheet, /\{canStock && s && <PrimaryButton/);
  assert.match(sheet, /\{canCatalog && <SecondaryButton/);
  assert.match(sheet, /variant\.costPrice != null &&/);
  for (const source of [screen, sheet]) for (const x of source.match(/<Pressable\b[\s\S]*?style=/g) ?? []) { assert.match(x, /accessibilityRole=/); assert.match(x, /accessibilityLabel=/); }
  assert.match(readFileSync('app/inventory/index.tsx', 'utf8'), /ui\/inventory-screen/);
  assert.match(readFileSync('src/retales-screen.tsx', 'utf8'), /<OffcutsList /);
});
