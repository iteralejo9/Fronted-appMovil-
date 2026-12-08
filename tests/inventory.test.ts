import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { classifyInventoryError, clearInventoryFilters, emptyDraft, filterProducts, loadProduct, loadProducts, validateDraft, productBody, canManageProducts, createProduct, cmToMm, formatInventoryCm, formatThicknessMm, parseThicknessMm, matchesDimensions, productColors, type Product } from '../src/inventory.ts';
import { ApiError, NetworkError, SessionEnded } from '../src/session.ts';

// In-memory test fixtures only; no records are written to any database.
const product: Product = { id: 'p', companyId: 'a', code: 'VID-1', name: 'Vidrio', category: 'GLASS', unit: 'UNIT', salePrice: '1.2500', currency: 'USD', status: 'ACTIVE', thicknessMm: '3.000', widthMm: 100, heightMm: null, lengthMm: null, color: null, finish: null, profileType: null, createdAt: '2026-01-01', updatedAt: '2026-01-01' };
const access = { companyId: 'a', permissions: ['inventory.read'] };
test('precios con coma o punto se envían como decimal de contrato', () => {
  const d = { ...emptyDraft(), code: 'A', name: '1', category: 'GLASS', unit: 'UNIT', salePrice: '12,50', costPrice: '1,25', widthMm: '12,5' };
  assert.deepEqual(validateDraft(d, true), []);
  assert.equal(productBody(d, true).salePrice, '12.50'); assert.equal(productBody(d, true).costPrice, '1.25'); assert.equal(productBody(d, true).widthMm, 125);
  assert.ok(validateDraft({ ...d, salePrice: '1,2.3' }).length);
  for (const value of ['0', '0,0000', '-1', '1,2.3']) {
    assert.ok(validateDraft({ ...d, salePrice: value }, true).length);
    assert.ok(validateDraft({ ...d, costPrice: value }, true).length);
  }
  assert.deepEqual(validateDraft({ ...d, salePrice:'0,0001', costPrice:'0.0001' }, true), []);
});
test('aluminio requiere largo y unidad compatible con la forma de cobro', () => {
  const draft = { ...emptyDraft(), code: 'AL', name: 'Perfil', category: 'ALUMINUM', unit: 'METER', salePrice: '10' };
  assert.equal(draft.aluminumChargeMode, 'POR_METRO');
  assert.ok(validateDraft(draft).length);
  for (const lengthMm of ['0', '1.55', '2147483648']) assert.ok(validateDraft({ ...draft, lengthMm }).length);
  const valid = { ...draft, lengthMm: '600' };
  assert.deepEqual(validateDraft(valid), []);
  assert.equal(productBody(valid).aluminumChargeMode, 'POR_METRO');
  assert.equal(productBody(valid).lengthMm, 6000);
  assert.ok(validateDraft({ ...valid, unit: 'UNIT' }).length);
  assert.ok(validateDraft({ ...valid, aluminumChargeMode: 'INVALIDO' }).length);
  for (const unit of ['UNIT', 'METER']) assert.deepEqual(validateDraft({ ...valid, unit, aluminumChargeMode: 'BARRA_COMPLETA' }), []);
  assert.ok(validateDraft({ ...valid, unit: 'LITER', aluminumChargeMode: 'BARRA_COMPLETA' }).length);
  assert.equal(productBody({ ...valid, unit: 'UNIT', aluminumChargeMode: 'BARRA_COMPLETA' }).aluminumChargeMode, 'BARRA_COMPLETA');
  for (const category of ['GLASS', 'ACCESSORY', 'TOOL', 'OTHER']) {
    const body = productBody({ ...valid, category, unit: 'UNIT' });
    assert.equal('aluminumChargeMode' in body, false);
    assert.equal(body.lengthMm, 6000); // El contrato de producto permite largo opcional en otras categorías.
  }
});
test('crear: cuerpo estricto, números dimensionales y sin campos opcionales vacíos', async () => {
  const draft = { ...emptyDraft(), code: ' vid-1 ', name: ' Vidrio ', category: 'GLASS', unit: 'UNIT', salePrice: '1.25', widthMm: '10' };
  assert.deepEqual(productBody(draft), { code: 'VID-1', name: 'Vidrio', category: 'GLASS', unit: 'UNIT', salePrice: '1.25', widthMm: 100 });
  let calls = 0;
  assert.equal(await createProduct(async (path, init) => { calls++; assert.equal(path, '/companies/a/products'); assert.equal(init.method, 'POST'); assert.deepEqual(JSON.parse(String(init.body)), productBody(draft)); return product; }, 'a', draft, () => true), 'created');
  assert.equal(calls, 1);
  await assert.rejects(createProduct(async () => product, 'a', { ...draft, salePrice: '-1' }, () => true));
  await assert.rejects(createProduct(async () => ({ ...product, companyId: 'b' }), 'a', draft, () => true));
});
test('crear: permiso manage y respuestas tardías se descartan', async () => {
  assert.deepEqual(await canManageProducts(async () => access, 'a', () => true), { kind: 'denied' });
  assert.deepEqual(await canManageProducts(async () => ({ companyId: 'a', permissions: ['inventory.manage'] }), 'a', () => true), { kind: 'allowed', canReadCost: false });
  await assert.rejects(canManageProducts(async () => ({ companyId: 'b', permissions: ['inventory.manage'] }), 'a', () => true));
  let resolve!: (value: unknown) => void; let current = true;
  const wait = new Promise<unknown>(r => { resolve = r; });
  const draft = { ...emptyDraft(), code: 'A', name: 'A', category: 'GLASS', unit: 'UNIT', salePrice: '1' };
  const pending = createProduct(async () => wait, 'a', draft, () => current);
  current = false; resolve(product);
  assert.equal(await pending, 'stale');
  assert.deepEqual(await canManageProducts(async () => access, 'a', () => false), { kind: 'stale' });
});
test('lista y detalle consultan contexto y rutas GET con empresa y producto', async () => {
  const paths: string[] = [];
  const request = async (path: string) => { paths.push(path); return path.endsWith('me/access') ? access : path.endsWith('/products') ? [product] : product; };
  assert.deepEqual(await loadProducts(request, 'a', () => true), { kind: 'ready', value: [product] });
  assert.deepEqual(await loadProduct(request, 'a', 'p', () => true), { kind: 'ready', value: product });
  assert.deepEqual(paths, ['/companies/a/me/access', '/companies/a/products', '/companies/a/me/access', '/companies/a/products/p']);
});
test('sin inventory.read no consulta lista ni detalle, aunque tenga manage', async () => {
  let calls = 0;
  const request = async () => { calls++; return { companyId: 'a', permissions: ['inventory.manage'] }; };
  assert.deepEqual(await loadProducts(request, 'a', () => true), { kind: 'denied' });
  assert.deepEqual(await loadProduct(request, 'a', 'p', () => true), { kind: 'denied' });
  assert.equal(calls, 2);
});
test('rechaza respuestas cruzadas o inválidas, y acepta lista vacía', async () => {
  await assert.rejects(loadProducts(async () => ({ ...access, companyId: 'b' }), 'a', () => true));
  await assert.rejects(loadProducts(async path => path.endsWith('me/access') ? access : [{ ...product, companyId: 'b' }], 'a', () => true));
  await assert.rejects(loadProduct(async path => path.endsWith('me/access') ? access : { ...product, id: 'otro' }, 'a', 'p', () => true));
  assert.deepEqual(await loadProducts(async path => path.endsWith('me/access') ? access : [], 'a', () => true), { kind: 'ready', value: [] });
});
test('descarta respuestas tardías tanto de contexto como de lista y detalle', async () => {
  for (const stage of ['context', 'list', 'detail']) {
    let resolve!: (v: unknown) => void;
    const pending = new Promise<unknown>(r => { resolve = r; });
    let current = true, calls = 0;
    const request = async (path: string) => { calls++; return stage === 'context' || !path.endsWith('me/access') ? pending : access; };
    const result = stage === 'detail' ? loadProduct(request, 'a', 'p', () => current) : loadProducts(request, 'a', () => current);
    if (stage !== 'context') await Promise.resolve();
    current = false;
    resolve(stage === 'context' ? access : stage === 'list' ? [product] : product);
    assert.deepEqual(await result, { kind: 'stale' });
    assert.equal(calls, stage === 'context' ? 1 : 2);
  }
});
test('filtra por nombre, código y categoría sin alterar lista original', () => {
  assert.deepEqual(filterProducts([product], 'vid-1', 'GLASS'), [product]);
  assert.deepEqual(filterProducts([product], 'VIDRIO', 'ALL'), [product]);
  assert.deepEqual(filterProducts([product], '', 'ALUMINUM'), []);
});
test('limpiar filtros restablece búsqueda y categoría y muestra los productos', () => {
  assert.deepEqual(filterProducts([product], 'inexistente', 'ALUMINUM'), []);
  const filters = clearInventoryFilters();
  assert.deepEqual(filters, { query: '', category: 'ALL' });
  assert.deepEqual(filterProducts([product], filters.query, filters.category), [product]);
});
test('errores distinguen permiso, disponibilidad, sesión y red', () => {
  assert.equal(classifyInventoryError(new NetworkError()), 'offline');
  assert.equal(classifyInventoryError(new SessionEnded()), 'expired');
  assert.equal(classifyInventoryError(new ApiError(401, '')), 'expired');
  assert.equal(classifyInventoryError(new ApiError(403, '')), 'denied');
  assert.equal(classifyInventoryError(new ApiError(404, '')), 'unavailable');
  assert.equal(classifyInventoryError(new ApiError(503, '')), 'unavailable');
  assert.equal(classifyInventoryError(new ApiError(500, '')), 'error');
});
test('validador de vista previa refleja límites y formatos del contrato', () => {
  const valid = { ...emptyDraft(), code: ' a-1 ', name: 'Producto', category: 'GLASS', unit: 'UNIT', salePrice: '0.1234', thicknessMm: '0.1', widthMm: '214748364.7' };
  assert.deepEqual(validateDraft(valid), []);
  for (const patch of [{ code: 'a b' }, { name: ' ' }, { category: 'OTHER_TENANT' }, { unit: 'x' }, { salePrice: ' ' }, { salePrice: '1e2' }, { salePrice: '1.12345' }, { thicknessMm: '0.000' }, { widthMm: '214748364.8' }, { heightMm: '1.55' }, { color: ' '.repeat(3) }]) assert.ok(validateDraft({ ...valid, ...patch }).length > 0);
});

test('centímetros y grosor conservan precisión del contrato', () => {
  assert.equal(cmToMm('120,5'), '1205'); assert.equal(cmToMm('120.5'), '1205');
  for (const value of ['', '0', '1,23', '-1', '1e3', '214748364,8']) assert.equal(cmToMm(value), null);
  assert.equal(cmToMm('0,0001', true), null);
  assert.equal(cmToMm('0,00001', true), null);
  assert.equal(formatInventoryCm('3.125'), '0,3125 cm');
  assert.equal(formatInventoryCm(1205), '120,5 cm');
  assert.ok(productColors.GLASS.includes('Esmerilado/Satinado'));
  assert.ok(productColors.ALUMINUM.includes('Madera claro'));
  const draft = { ...emptyDraft(), code: 'V', name: 'Vidrio', category: 'GLASS', unit: 'UNIT', salePrice: '1', widthMm: '120,5', thicknessMm: '3', color: 'Otro color' };
  assert.equal(productBody(draft).widthMm, 1205); assert.equal(productBody(draft).thicknessMm, '3.000'); assert.equal(productBody(draft).color, 'Otro color');
});

test('espesor en milímetros: precisión, creación y filtros separados', () => {
  const base = { ...emptyDraft(), code: 'V', name: 'Vidrio', category: 'GLASS', unit: 'UNIT', salePrice: '1', widthMm: '120,5' };
  for (const [input, expected] of [['4', '4.000'], ['6', '6.000'], ['6,38', '6.380'], ['6.38', '6.380'], ['0,001', '0.001'], ['9999999,999', '9999999.999']]) {
    assert.equal(parseThicknessMm(input), expected);
    assert.equal(productBody({ ...base, thicknessMm: input }).thicknessMm, expected);
  }
  for (const input of ['0', '0,000', '6,1234', '-1', '1e2', '10000000', '6,3.2']) assert.equal(parseThicknessMm(input), null);
  assert.equal(formatThicknessMm('6.380'), '6,38 mm');
  const p = { ...product, thicknessMm: '6.380', lengthMm: 1205 };
  assert.equal(matchesDimensions(p, '6.38', '120,5'), true);
  assert.equal(matchesDimensions(p, '6,380', '120.500'), true);
  assert.equal(matchesDimensions(p, '6.380', '120,500'), true);
  assert.equal(matchesDimensions(p, '120,5', ''), false);
  assert.equal(matchesDimensions(p, '', '6,38'), false);
  assert.equal(matchesDimensions({ ...p, thicknessMm: '16.000', lengthMm: 160 }, '6', ''), false);
  assert.equal(matchesDimensions({ ...p, thicknessMm: '16.000', lengthMm: 160 }, '', '6'), false);
  for (const input of ['6,3800', '6,3.8', '0', '-1']) assert.equal(matchesDimensions(p, input, ''), false);
  for (const input of ['120,51', '120,5.0', '0', '-1']) assert.equal(matchesDimensions(p, '', input), false);
  assert.equal(matchesDimensions(p, '', ''), true);
  assert.equal(matchesDimensions({ ...p, thicknessMm: null, lengthMm: null }, '6', ''), false);
  assert.equal(matchesDimensions({ ...p, thicknessMm: null, lengthMm: null }, '', '120'), false);
});

test('TOOL y costo opcional: payload nunca envía moneda ni costo sin permiso', async () => {
  const draft = { ...emptyDraft(), code: 'T', name: 'Herramienta', category: 'TOOL', unit: 'UNIT', salePrice: '2', costPrice: '1.25' };
  assert.deepEqual(productBody(draft), { code: 'T', name: 'Herramienta', category: 'TOOL', unit: 'UNIT', salePrice: '2' });
  assert.deepEqual(productBody(draft, true), { ...productBody(draft), costPrice: '1.25' });
  assert.ok(validateDraft({ ...draft, costPrice: '-1' }, true).length);
  assert.deepEqual(await canManageProducts(async () => ({ companyId: 'a', permissions: ['inventory.manage', 'inventory.cost.read'] }), 'a', () => true), { kind: 'allowed', canReadCost: true });
  await assert.rejects(canManageProducts(async () => ({ companyId: 'b', permissions: ['inventory.manage', 'inventory.cost.read'] }), 'a', () => true));
});

test('costos se suprimen en lista y detalle sin permiso para la empresa activa', async () => {
  const withCost = { ...product, category: 'TOOL', costPrice: '1.0000' };
  for (const permitted of [false, true]) {
    const request = async (path: string) => path.endsWith('me/access') ? { companyId: 'a', permissions: permitted ? ['inventory.read', 'inventory.cost.read'] : ['inventory.read'] } : path.endsWith('/products') ? [withCost] : withCost;
    const list = await loadProducts(request, 'a', () => true);
    const detail = await loadProduct(request, 'a', 'p', () => true);
    assert.equal(list.kind, 'ready'); assert.equal(detail.kind, 'ready');
    if (list.kind === 'ready' && detail.kind === 'ready') { assert.equal('costPrice' in list.value[0], permitted); assert.equal('costPrice' in detail.value, permitted); }
  }
  const absent = await loadProduct(async path => path.endsWith('me/access') ? { companyId: 'a', permissions: ['inventory.read', 'inventory.cost.read'] } : product, 'a', 'p', () => true);
  assert.equal(absent.kind, 'ready');
});


