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
test('rev 5 conserva valores del servidor y rechaza campos nuevos inválidos',()=>{
 const submitted=[{productId:'alu',cutsMm:[2000]},{productId:'glass',quantity:'1',glassSale:'MEDIA_PLANCHA' as const}];
 const value={currency:'USD',total:'75.38',lines:[{position:0,productId:'alu',areaM2:null,lineTotal:'12.00',glass:null,aluminum:{chargeMode:'POR_PIEZA',barsNeeded:1,offcutOwner:'CLIENTE',fullPieces:0,halfPieces:1,bars:[{cutsMm:[2000],usedMm:2000,offcutMm:4000,piece:'MEDIA_PIEZA',paidLengthMm:3000,customerOffcutMm:1000}]}},{position:1,productId:'glass',areaM2:'3.5211',lineTotal:'63.38',aluminum:null,glass:{saleMode:'MEDIA_PLANCHA'}}]};
 assert.deepEqual(parsePreview(value,submitted),value);
 assert.throws(()=>parsePreview({...value,lines:[{...value.lines[0],glass:{saleMode:'INVALIDO'}},value.lines[1]]},submitted));
});
test('dimensiones de plancha se preservan y se validan sin romper respuestas históricas',()=>{
 const submitted=[{productId:'glass',quantity:'1',glassSale:'MEDIA_PLANCHA' as const}];
 const line={position:0,productId:'glass',widthMm:3300,heightMm:2134,areaM2:'3.5211',lineTotal:'63.38',aluminum:null,glass:{saleMode:'MEDIA_PLANCHA'}};
 const value={currency:'USD',total:'63.38',lines:[line]};
 assert.equal(parsePreview(value,submitted).lines[0].widthMm,3300);assert.equal(parsePreview(value,submitted).lines[0].heightMm,2134);
 for(const widthMm of [0,-1,1.5,'3300']) assert.throws(()=>parsePreview({...value,lines:[{...line,widthMm}]},submitted));
 assert.doesNotThrow(()=>parsePreview(result,lines));
});
test('por pieza exige campos del cliente en cada barra sin sustituir el retal total',()=>{
 const submitted=[{productId:'alu',cutsMm:[6000,2000]}];
 const bar={cutsMm:[2000],usedMm:2000,offcutMm:4000,piece:'MEDIA_PIEZA',paidLengthMm:3000,customerOffcutMm:1000};
 const a={chargeMode:'POR_PIEZA',barsNeeded:2,offcutOwner:'CLIENTE',bars:[{...bar,piece:'PIEZA',paidLengthMm:6000,customerOffcutMm:4000},bar]};
 const value={currency:'USD',total:'36.00',lines:[{position:0,productId:'alu',areaM2:null,lineTotal:'36.00',aluminum:a}]};
 assert.equal(parsePreview(value,submitted).lines[0].aluminum!.bars[1].customerOffcutMm,1000);
 for(const key of ['piece','paidLengthMm','customerOffcutMm']) {const broken={...bar};delete broken[key as keyof typeof broken];assert.throws(()=>parsePreview({...value,lines:[{...value.lines[0],aluminum:{...a,bars:[a.bars[0],broken]}}]},submitted));}
 for(const paidLengthMm of [0,-1,1.5]) assert.throws(()=>parsePreview({...value,lines:[{...value.lines[0],aluminum:{...a,bars:[a.bars[0],{...bar,paidLengthMm}]}}]},submitted));
 assert.doesNotThrow(()=>parsePreview({...value,lines:[{...value.lines[0],aluminum:{...a,chargeMode:'POR_METRO',barsNeeded:1,bars:[{cutsMm:[2000],offcutMm:4000}]}}]},submitted));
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
