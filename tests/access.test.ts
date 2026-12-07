import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { accessFailure, dashboardSections, parseAccess, modules, hasArea, canAdvanceWorkOrder, workOrderOwner } from '../src/access.ts';
import { ApiError, NetworkError, SessionEnded, TimeoutError } from '../src/session.ts';

test('permisos de área y empresa son acumulativos, sin inferir propietario', () => {
  const warehouse = parseAccess({companyId:'A',membershipId:'m',owner:true,permissions:[],areas:[{id:'v',systemKey:'VIDRIO',permissions:['workorders.read','workorders.update']}]},'A');
  assert.equal(modules(warehouse).commands,true);
  assert.equal(modules(warehouse).inventory,false);
  assert.equal(hasArea(warehouse,'workorders.read','ALUMINIO'),false);
  const counter = parseAccess({...warehouse,permissions:['workorders.read','inventory.read','orders.create','orders.read','orders.deliver','payments.create']},'A');
  assert.equal(modules(counter).commands,true);
  assert.equal(modules(counter).delivery,true);
  assert.equal(hasArea(counter,'workorders.read','ALUMINIO'),true);
  assert.equal(hasArea(counter,'workorders.update','ALUMINIO'),false);
});
test('rechaza contexto de otra empresa o permisos malformados', () => {
  assert.throws(()=>parseAccess({companyId:'A',membershipId:'m',permissions:[],areas:[]},'B'));
  assert.throws(()=>parseAccess({companyId:'A',membershipId:'m',permissions:[],areas:[{id:'v',systemKey:'VIDRIO',permissions:null}]},'A'));
});

// Permisos reales que asigna el backend (catalog.ts): ADMIN + propietario, Mostrador y Bodega por área.
const ADMIN = ['areas.read','areas.manage','members.read','members.invite','members.manage','assignments.manage','reports.read'];
const OWNER_OPS = ['inventory.read','inventory.manage','inventory.cost.read','orders.read','orders.create','orders.deliver','payments.create','workorders.read','workorders.update'];
const MOSTRADOR = ['inventory.read','orders.create','orders.deliver','orders.read','payments.create','workorders.read','workorders.counter.update'];
const ctx = (permissions: string[], areas: { systemKey: string; permissions: string[] }[] = []) =>
  parseAccess({ companyId: 'A', membershipId: 'm', owner: false, permissions, areas: areas.map((a, i) => ({ id: 'a' + i, ...a })) }, 'A');
const titles = (a: ReturnType<typeof ctx>) => dashboardSections(a).map(s => `${s.title}: ${s.actions.map(x => (x.primary ? '*' : '') + x.title).join(', ')}`);

test('inicio del dueño: todas las secciones, una sola acción principal', () => {
  assert.deepEqual(titles(ctx([...ADMIN, ...OWNER_OPS])), ['Pedidos: *Nuevo pedido, Mis comandas, Entrega y cobro', 'Inventario: Ver inventario', 'Tu empresa: Ver áreas, Ver equipo']);
});
test('inicio de Mostrador: pedidos e inventario, sin empresa', () => {
  assert.deepEqual(titles(ctx(MOSTRADOR)), ['Pedidos: *Nuevo pedido, Mis comandas, Entrega y cobro', 'Inventario: Ver inventario']);
});
test('inicio de Bodega por área: sólo sus comandas', () => {
  const bodega = ctx([], [{ systemKey: 'VIDRIO', permissions: ['workorders.read', 'workorders.update'] }, { systemKey: 'ALUMINIO', permissions: [] }]);
  assert.deepEqual(titles(bodega), ['Pedidos: *Mis comandas']);
  assert.equal(hasArea(bodega, 'workorders.update', 'VIDRIO'), true);
  assert.equal(hasArea(bodega, 'workorders.update', 'ALUMINIO'), false);
  assert.equal(modules(bodega).newOrder || modules(bodega).delivery || modules(bodega).inventory, false);
});
test('sin rol (o con un área vinculada sin permisos): inicio vacío', () => {
  assert.deepEqual(dashboardSections(ctx([])), []);
  assert.deepEqual(dashboardSections(ctx([], [{ systemKey: 'VIDRIO', permissions: [] }])), []);
});
test('fallos al verificar el acceso: sólo red y desconocidos admiten reintento', () => {
  assert.equal(accessFailure(new ApiError(403, 'x')), 'denied');
  assert.equal(accessFailure(new ApiError(401, 'x')), 'expired');
  assert.equal(accessFailure(new SessionEnded()), 'expired');
  assert.equal(accessFailure(new ApiError(404, 'x')), 'unavailable');
  assert.equal(accessFailure(new ApiError(503, 'x')), 'unavailable');
  assert.equal(accessFailure(new TimeoutError()), 'offline');
  assert.equal(accessFailure(new NetworkError()), 'offline');
  assert.equal(accessFailure(new Error('respuesta rara')), 'error');
});
test('ninguna pantalla deja espacios sueltos entre elementos JSX (en React Native rompen la vista)', () => {
  const files = ['src', 'app', 'app/inventory', 'app/team'].flatMap(d => readdirSync(d).filter(f => f.endsWith('.tsx')).map(f => `${d}/${f}`));
  const offenders = files.flatMap(f => readFileSync(f, 'utf8').split(/\r?\n/).map((line, i) => /(\/>|<\/[A-Za-z.]+>)\}[ \t]+\{/.test(line) ? `${f}:${i + 1}` : '').filter(Boolean));
  assert.deepEqual(offenders, []);
});

test('comandas: Mostrador ve todas pero sólo avanza las de MOSTRADOR; Bodega su área; el dueño todas', () => {
  const base = { companyId: 'A', membershipId: 'm' };
  const mostrador = parseAccess({ ...base, permissions: ['orders.read', 'orders.create', 'orders.deliver', 'payments.create', 'inventory.read', 'workorders.read', 'workorders.counter.update'], areas: [] }, 'A');
  for (const area of ['VIDRIO', 'ALUMINIO', 'MOSTRADOR']) assert.equal(hasArea(mostrador, 'workorders.read', area), true);
  assert.deepEqual(['VIDRIO', 'ALUMINIO', 'MOSTRADOR'].map(area => canAdvanceWorkOrder(mostrador, area)), [false, false, true]);
  assert.equal(modules(mostrador).commands, true);
  const bodega = parseAccess({ ...base, permissions: [], areas: [{ id: 'v', systemKey: 'VIDRIO', permissions: ['workorders.read', 'workorders.update'] }] }, 'A');
  assert.deepEqual(['VIDRIO', 'ALUMINIO', 'MOSTRADOR'].map(area => canAdvanceWorkOrder(bodega, area)), [true, false, false]);
  // El dueño recibe del servidor workorders.update y el permiso implícito de Mostrador.
  const owner = parseAccess({ ...base, permissions: ['workorders.read', 'workorders.update', 'workorders.counter.update'], areas: [] }, 'A');
  assert.deepEqual(['VIDRIO', 'ALUMINIO', 'MOSTRADOR'].map(area => canAdvanceWorkOrder(owner, area)), [true, true, true]);
  // El permiso de Mostrador asignado por área no amplía nada (el servidor sólo lo cuenta para la empresa).
  const odd = parseAccess({ ...base, permissions: [], areas: [{ id: 'v', systemKey: 'VIDRIO', permissions: ['workorders.read', 'workorders.counter.update'] }] }, 'A');
  assert.deepEqual(['VIDRIO', 'MOSTRADOR'].map(area => canAdvanceWorkOrder(odd, area)), [false, false]);
  assert.deepEqual(['VIDRIO', 'ALUMINIO', 'MOSTRADOR'].map(workOrderOwner), ['Bodega de Vidrio', 'Bodega de Aluminio', 'Mostrador']);
});

test('Mis comandas decide el botón con canAdvanceWorkOrder (no con workorders.update) y muestra solo lectura', () => {
  const source = readFileSync(new URL('../src/orders-screen.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /hasArea\([a-z]+,'workorders\.update'/);
  assert.equal(source.match(/canAdvanceWorkOrder\((access|fresh),w\.area\)/g)?.length, 2);
  assert.match(source, /Solo lectura · la avanza/);
});
