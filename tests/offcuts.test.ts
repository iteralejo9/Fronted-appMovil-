import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { discardOffcut, listOffcuts, offcutQuery, workOrderOffcuts } from '../src/offcuts.ts';

test('consulta sin ordenar resultados y sin enviar empresa en parámetros', async () => {
  const calls: string[] = [];
  const result = await listOffcuts(async path => { calls.push(path); return { items: [{ id: 'segundo' }, { id: 'primero' }] }; }, 'empresa-A', { material: 'VIDRIO', needWidthMm: 1000, needHeightMm: 500, color: 'Azul claro' });
  assert.deepEqual(result, [{ id: 'segundo' }, { id: 'primero' }]);
  assert.match(calls[0]!, /^\/companies\/empresa-A\/offcuts\?/);
  assert.match(calls[0]!, /needWidthMm=1000/);
  assert.doesNotMatch(calls[0]!, /companyId/);
});

test('no mezcla búsquedas ni acepta medidas incompletas', () => {
  for (const filter of [{ needWidthMm: 1 }, { material: 'VIDRIO' as const, needLengthMm: 1 }, { needLengthMm: 1, needWidthMm: 1, needHeightMm: 1 }, { needLengthMm: 1.5 }]) assert.throws(() => offcutQuery(filter));
});

test('rutas de comanda y descarte conservan empresa y método', async () => {
  const calls: [string, RequestInit | undefined][] = [];
  const request = async (path: string, init?: RequestInit) => { calls.push([path, init]); return {}; };
  await workOrderOffcuts(request, 'A', 'comanda');
  await discardOffcut(request, 'B', 'retal');
  assert.equal(calls[0]![0], '/companies/A/work-orders/comanda/offcuts');
  assert.equal(calls[1]![0], '/companies/B/offcuts/retal/discard');
  assert.deepEqual(calls[1]![1], { method: 'POST', body: '{}' });
});

test('integración simulada: respuesta perdida, reintento idempotente y rechazo entre empresas', async () => {
  const { PendingOperations } = await import('../src/pending-orders.ts');
  const company='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', other='cccccccc-cccc-4ccc-8ccc-cccccccccccc', member='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', work='dddddddd-dddd-4ddd-8ddd-dddddddddddd', requestId='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const values=new Map<string,string>(); const saved=new Map<string,unknown>(); let calls=0;
  const store={get:async(k:string)=>values.get(k)??null,set:async(k:string,v:string)=>{values.set(k,v)},clear:async(k:string)=>{values.delete(k)}};
  const request=async(path:string,init?:RequestInit)=>{if(!path.startsWith(`/companies/${company}/`)) throw Error('denegado'); const body=JSON.parse(String(init?.body)); const result=saved.get(body.requestId)??{offcut:{id:'retal'},replayed:false};saved.set(body.requestId,result);if(++calls===1)throw Error('respuesta perdida');return result};
  const ops=new PendingOperations(store,()=>requestId,request); const path=`/companies/${company}/work-orders/${work}/offcuts`;
  await assert.rejects(ops.submit(company,member,'offcut',path,{productId:work,lengthMm:1600},()=>true));
  assert.equal(await ops.get(other,member,'offcut'),null);
  await ops.submit(company,member,'offcut',path,null,()=>true);
  assert.equal(saved.size,1);assert.equal(await ops.get(company,member,'offcut'),null);
});
