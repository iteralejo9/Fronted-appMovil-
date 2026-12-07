import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { ApiError, Session } from '../src/session.ts';
import { orderPreview, parsePreview, previewError, schedulePreview, type Preview } from '../src/order-preview.ts';

const lines = [{ productId: 'glass', quantity: '2', widthMm: 1200, heightMm: 800 }, { productId: 'alu', cutsMm: [1200, 3200] }];
const result: Preview = { currency: 'USD', total: '62.67', lines: [{ position: 0, productId: 'glass', areaM2: '1.9200', lineTotal: '48.00', aluminum: null }, { position: 1, productId: 'alu', areaM2: null, lineTotal: '14.67', aluminum: { barsNeeded: 1, offcutOwner: 'NEGOCIO', bars: [{ cutsMm: [3200, 1200], offcutMm: 1597 }] } }] };

test('envía sólo líneas a la empresa activa y conserva resultados del servidor', async () => {
  let called = false;
  const preview = await orderPreview(async (path, init) => { called = true; assert.equal(path, '/companies/empresa%20A/orders/preview'); assert.equal(init.method, 'POST'); assert.deepEqual(JSON.parse(String(init.body)), { lines }); return result; }, 'empresa A', lines);
  assert.equal(called, true); assert.deepEqual(preview, result);
});
test('rechaza datos ajenos, posiciones duplicadas y estructura incorrecta', () => {
  assert.throws(() => parsePreview({ ...result, lines: [{ ...result.lines[0], productId: 'otro' }, result.lines[1]] }, lines));
  assert.throws(() => parsePreview({ ...result, lines: [result.lines[0], result.lines[0]] }, lines));
  assert.throws(() => parsePreview({ ...result, total: 'x' }, lines));
});
test('errores de campo y red son cortos, sin filtrar milímetros ni detalles técnicos', () => {
  assert.deepEqual(previewError(new ApiError(400, 'El corte de 7000 mm supera la barra de 6000 mm')), { kind: 'field', message: 'Ese corte es más largo que la barra.' });
  assert.equal(previewError(new ApiError(400, 'campo interno')).message, 'Revisa las medidas, cortes y cantidad.');
  assert.equal(previewError(new Error('red')).message, 'No se pudo calcular');
  assert.match(previewError(new ApiError(429, '')).message, /Espera/);
});
test('la sesión conserva el 400 de vista previa sin cambiar errores de otras rutas', async () => {
  let token = 'refresh';
  const store = { get: async () => token, set: async (value: string) => { token = value; }, clear: async () => { token = ''; } };
  const fetcher = async (input: string | URL | Request) => String(input).endsWith('/auth/refresh')
    ? new Response(JSON.stringify({ accessToken: 'access', refreshToken: 'refresh' }))
    : new Response(JSON.stringify({ message: 'El corte de 7000 mm supera la barra de 6000 mm' }), { status: 400 });
  const session = new Session('https://test', store, fetcher as typeof fetch);
  await session.restore();
  await assert.rejects(session.request('/companies/a/orders/preview', { method: 'POST', body: '{}' }), (error: unknown) => error instanceof ApiError && previewError(error).message === 'Ese corte es más largo que la barra.');
  await assert.rejects(session.request('/companies/a/orders', { method: 'POST', body: '{}' }), (error: unknown) => error instanceof ApiError && error.message === 'No se pudo completar la solicitud.');
});
test('cancelar la espera evita la solicitud y descarta respuestas tardías', async () => {
  let invoked = 0, displayed = 0;
  const cancel = schedulePreview(async () => { invoked++; return result; }, () => displayed++, () => displayed++, 20);
  cancel();
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(invoked, 0);
  let resolve!: (value: Preview) => void;
  const promise = new Promise<Preview>(r => { resolve = r; });
  const cancelOld = schedulePreview(() => { invoked++; return promise; }, () => displayed++, () => displayed++, 0);
  await new Promise(r => setTimeout(r, 10));
  cancelOld(); resolve(result);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(invoked, 1); assert.equal(displayed, 0);
});
test('limita las solicitudes locales antes de agotar la cuota del servidor', async () => {
  let count = 0;
  const now = Date.now() + 120_000;
  const request = async () => { count++; return result; };
  for (let i = 0; i < 110; i++) await orderPreview(request, 'empresa', lines, now);
  await assert.rejects(() => orderPreview(request, 'empresa', lines, now), (error: unknown) => error instanceof ApiError && error.status === 429);
  assert.equal(count, 110);
});
