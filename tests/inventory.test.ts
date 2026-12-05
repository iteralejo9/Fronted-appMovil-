import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { classifyInventoryError, clearInventoryFilters, emptyDraft, filterProducts, loadProduct, loadProducts, validateDraft, productBody, canManageProducts, createProduct, type Product } from '../src/inventory.ts';
import { ApiError, NetworkError, SessionEnded } from '../src/session.ts';

// In-memory test fixtures only; no records are written to any database.
const product: Product = { id: 'p', companyId: 'a', code: 'VID-1', name: 'Vidrio', category: 'GLASS', unit: 'UNIT', salePrice: '1.2500', currency: 'USD', status: 'ACTIVE', thicknessMm: '3.000', widthMm: 100, heightMm: null, lengthMm: null, color: null, finish: null, profileType: null, createdAt: '2026-01-01', updatedAt: '2026-01-01' };
const access = { companyId: 'a', permissions: ['inventory.read'] };
test('crear: cuerpo estricto, números dimensionales y sin campos opcionales vacíos', async () => {
  const draft = { ...emptyDraft(), code: ' vid-1 ', name: ' Vidrio ', category: 'GLASS', unit: 'UNIT', salePrice: '1.25', currency: 'usd', widthMm: '100' };
  assert.deepEqual(productBody(draft), { code: 'VID-1', name: 'Vidrio', category: 'GLASS', unit: 'UNIT', salePrice: '1.25', currency: 'USD', widthMm: 100 });
  let calls = 0;
  assert.equal(await createProduct(async (path, init) => { calls++; assert.equal(path, '/companies/a/products'); assert.equal(init.method, 'POST'); assert.deepEqual(JSON.parse(String(init.body)), productBody(draft)); return product; }, 'a', draft, () => true), 'created');
  assert.equal(calls, 1);
  await assert.rejects(createProduct(async () => product, 'a', { ...draft, salePrice: '-1' }, () => true));
  await assert.rejects(createProduct(async () => ({ ...product, companyId: 'b' }), 'a', draft, () => true));
});
test('crear: permiso manage y respuestas tardías se descartan', async () => {
  assert.equal(await canManageProducts(async () => access, 'a', () => true), 'denied');
  assert.equal(await canManageProducts(async () => ({ companyId: 'a', permissions: ['inventory.manage'] }), 'a', () => true), 'allowed');
  await assert.rejects(canManageProducts(async () => ({ companyId: 'b', permissions: ['inventory.manage'] }), 'a', () => true));
  let resolve!: (value: unknown) => void; let current = true;
  const wait = new Promise<unknown>(r => { resolve = r; });
  const draft = { ...emptyDraft(), code: 'A', name: 'A', category: 'GLASS', unit: 'UNIT', salePrice: '0', currency: 'USD' };
  const pending = createProduct(async () => wait, 'a', draft, () => current);
  current = false; resolve(product);
  assert.equal(await pending, 'stale');
  assert.equal(await canManageProducts(async () => access, 'a', () => false), 'stale');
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
  const valid = { ...emptyDraft(), code: ' a-1 ', name: 'Producto', category: 'GLASS', unit: 'UNIT', currency: 'usd', salePrice: '0.1234', thicknessMm: '0.001', widthMm: '2147483647' };
  assert.deepEqual(validateDraft(valid), []);
  for (const patch of [{ code: 'a b' }, { name: ' ' }, { category: 'OTHER_TENANT' }, { unit: 'x' }, { currency: '12A' }, { salePrice: '1e2' }, { salePrice: '1.12345' }, { thicknessMm: '0.000' }, { widthMm: '2147483648' }, { heightMm: '1.5' }, { color: ' '.repeat(3) }]) assert.ok(validateDraft({ ...valid, ...patch }).length > 0);
});
