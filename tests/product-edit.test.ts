import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { editBody, editDraft, editFieldError, submitEdit } from '../src/product-edit.ts';
import { ApiError } from '../src/session.ts';
import type { Product } from '../src/inventory.ts';

const product: Product = { id: 'p', companyId: 'a', name: 'Cristal', code: 'A', category: 'GLASS', unit: 'UNIT', status: 'ACTIVE', salePrice: '10.0000', currency: 'USD', thicknessMm: '4.000', widthMm: 1200, heightMm: null, lengthMm: null, color: 'Claro', finish: null, profileType: null, createdAt: '', updatedAt: '' };
test('editar espesor conserva precisión histórica y no altera campos ajenos', () => {
  for (const value of ['4.000', '6.000', '6.380', '0.001']) {
    const p = { ...product, thicknessMm: value }; const d = editDraft(p);
    assert.deepEqual(editBody(p, d, false), {});
    d.name = 'Otro'; assert.deepEqual(editBody(p, d, false), { name: 'Otro' });
  }
  const d = editDraft(product); assert.equal(d.thicknessMm, '4');
  d.thicknessMm = '6,38'; assert.deepEqual(editBody(product, d, false), { thicknessMm: '6.380' });
  d.thicknessMm = '6.1234'; assert.ok(editFieldError(product, d, 'thicknessMm', false));
  d.thicknessMm = ''; assert.deepEqual(editBody(product, d, false), { thicknessMm: null });
});
test('cero histórico intacto permite editar otros campos, no permite nuevos ceros', () => {
  const p = { ...product, salePrice: '0.0000', costPrice: '0.0000' }; const d = editDraft(p);
  d.name = '123'; assert.deepEqual(editBody(p, d, true), { name: '123' });
  d.salePrice = '0'; assert.ok(editFieldError(p,d,'salePrice',true)); assert.throws(() => editBody(p,d,true));
  d.salePrice = '1,25'; d.costPrice = '0,0001'; assert.deepEqual(editBody(p,d,true), {name:'123',salePrice:'1.25',costPrice:'0.0001'});
});
test('PATCH incluye solo cambios, convierte centímetros y no envía costo ausente', () => {
  const d = editDraft(product); d.widthMm = '120,5'; d.color = ''; d.costPrice = '20';
  assert.deepEqual(editBody(product, d, true), { widthMm: 1205, color: null });
  d.widthMm = '1,55'; assert.throws(() => editBody(product, d, true));
});
test('costo y forma de cobro respetan permisos y unidad', () => {
  const p = { ...product, category: 'ALUMINUM' as const, costPrice: '1.0000', aluminumChargeMode: 'BARRA_COMPLETA' as const, lengthMm: 1000 };
  const d = editDraft(p); d.costPrice = ''; d.aluminumChargeMode = 'POR_METRO';
  assert.throws(() => editBody(p, d, true)); d.aluminumChargeMode = 'BARRA_COMPLETA';
  assert.deepEqual(editBody(p, d, false), {}); assert.deepEqual(editBody(p, d, true), { costPrice: null });
});
test('resultado incierto persiste y bloquea otro envío', async () => {
  const data = new Map<string, string>(); const store = { get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: string) => { data.set(k, v); }, clear: async (k: string) => { data.delete(k); } };
  let count = 0; const request = async () => { count++; throw Error('conexión'); };
  await assert.rejects(submitEdit(store, 'a.m.p', request, () => true));
  assert.equal(await submitEdit(store, 'a.m.p', request, () => true), 'locked'); assert.equal(count, 1);
  await assert.rejects(submitEdit(store, 'b.m.p', async () => { throw new ApiError(400, ''); }, () => true));
  assert.equal(data.has('b.m.p'), false);
});
test('envíos simultáneos se bloquean y una navegación evita el despacho tardío', async () => {
  let release!: () => void; const gate = new Promise<void>(r => { release = r; }); let calls = 0, current = true;
  const store = { get: async () => { await gate; return null; }, set: async () => {}, clear: async () => {} };
  const first = submitEdit(store, 'race', async () => { calls++; }, () => current);
  assert.equal(await submitEdit(store, 'race', async () => { calls++; }, () => true), 'locked');
  current = false; release(); assert.equal(await first, 'stale'); assert.equal(calls, 0);
});
