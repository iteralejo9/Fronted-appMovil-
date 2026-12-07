import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import type { Access } from '../src/access.ts';
import type { WorkOrder } from '../src/orders.ts';
import { AlertsStore, NewWorkOrderTracker, alertContent, alertData, alertScope, badgeText, bodegaAreas, pendingCount, shouldAskPermission, tapTarget } from '../src/work-order-alerts.ts';

const access = (permissions: string[], areas: [string, string[]][]): Access =>
  ({ companyId: 'A', membershipId: 'm', permissions, areas: areas.map(([systemKey, p], i) => ({ id: `a${i}`, systemKey, permissions: p })) });
const READ = ['workorders.read', 'workorders.update'];
const glass = (id: string, extra: Partial<WorkOrder> = {}): WorkOrder => ({ id, orderId: 'o' + id, orderNumber: 12, customerName: 'Carlos Mendoza', createdAt: '2026-12-06T10:00:00Z', area: 'VIDRIO', status: 'PENDIENTE',
  lines: [{ code: 'V', name: 'Vidrio claro', quantity: '2', widthMm: 1200, heightMm: 800, aluminum: null }], ...extra });
const alu = (id: string, cuts: number[][], extra: Partial<WorkOrder> = {}): WorkOrder => ({ ...glass(id), area: 'ALUMINIO',
  lines: cuts.map(c => ({ code: 'A', name: 'Perfil', quantity: '1', widthMm: null, heightMm: null, aluminum: { chargeMode: 'POR_METRO', barLengthMm: 6000, kerfMm: 0, cutsMm: c, barsNeeded: 1, cutTotalMm: 0, offcutOwner: 'NEGOCIO', bars: [] } })), ...extra });

test('sólo Bodega: áreas con permiso de comandas asignado por área; el permiso de empresa no cuenta', () => {
  assert.deepEqual(bodegaAreas(access([], [['VIDRIO', READ]])), ['VIDRIO']);
  assert.deepEqual(bodegaAreas(access([], [['ALUMINIO', READ], ['VIDRIO', READ]])), ['VIDRIO', 'ALUMINIO']);
  // Mostrador o dueño: permiso de empresa, sin rol de área → sin avisos.
  assert.deepEqual(bodegaAreas(access(['workorders.read', 'orders.create'], [])), []);
  // Miembro del área sin permiso de comandas, o área de mostrador: nada.
  assert.deepEqual(bodegaAreas(access([], [['VIDRIO', []], ['MOSTRADOR', READ]])), []);
});

test('primera carga = base sin avisos; después sólo las comandas con id no visto', () => {
  const t = new NewWorkOrderTracker(); const scope = alertScope(1, 'A', ['VIDRIO']);
  assert.deepEqual(t.observe(scope, [glass('1'), glass('2')], ['VIDRIO']), []);
  assert.equal(t.hasBaseline, true);
  assert.deepEqual(t.observe(scope, [glass('1'), glass('2')], ['VIDRIO']), []);
  assert.deepEqual(t.observe(scope, [glass('1'), glass('2'), glass('3')], ['VIDRIO']).map(w => w.id), ['3']);
  // La misma comanda en la consulta siguiente (o en dos consultas seguidas): ya vista, no se repite.
  assert.deepEqual(t.observe(scope, [glass('1'), glass('2'), glass('3')], ['VIDRIO']), []);
  // Un cambio de estado de una comanda vista no es una comanda nueva.
  assert.deepEqual(t.observe(scope, [glass('1', { status: 'EN_PROCESO' }), glass('2'), glass('3')], ['VIDRIO']), []);
  // Base vacía: la primera comanda que llega sí avisa.
  const empty = new NewWorkOrderTracker();
  assert.deepEqual(empty.observe(scope, [], ['VIDRIO']), []);
  assert.deepEqual(empty.observe(scope, [glass('9')], ['VIDRIO']).map(w => w.id), ['9']);
});

test('por área: sólo avisa de las áreas del usuario y nunca de comandas ya listas', () => {
  const t = new NewWorkOrderTracker(); const scope = alertScope(1, 'A', ['ALUMINIO']);
  t.observe(scope, [], ['ALUMINIO']);
  const fresh = t.observe(scope, [glass('g'), alu('a', [[1200]]), alu('l', [[100]], { status: 'LISTO' })], ['ALUMINIO']);
  assert.deepEqual(fresh.map(w => w.id), ['a']);
  // La de vidrio quedó vista: aunque luego cambiaran las áreas dentro del mismo ámbito, no se repite.
  assert.deepEqual(t.observe(scope, [glass('g'), alu('a', [[1200]])], ['ALUMINIO', 'VIDRIO']), []);
});

test('cerrar sesión, cambiar de empresa o de áreas reinicia la base (sin avalancha de avisos)', () => {
  const t = new NewWorkOrderTracker();
  t.observe(alertScope(1, 'A', ['VIDRIO']), [glass('1')], ['VIDRIO']);
  // Otra empresa: lo que ya existe allí es base, no "nuevo".
  assert.deepEqual(t.observe(alertScope(1, 'B', ['VIDRIO']), [glass('b1'), glass('b2')], ['VIDRIO']), []);
  // Nueva sesión (revisión distinta) en la misma empresa: base de nuevo.
  assert.deepEqual(t.observe(alertScope(2, 'B', ['VIDRIO']), [glass('b1'), glass('b2'), glass('b3')], ['VIDRIO']), []);
  // Se le asigna también Aluminio: las comandas existentes de aluminio no disparan avisos.
  assert.deepEqual(t.observe(alertScope(2, 'B', ['VIDRIO', 'ALUMINIO']), [glass('b1'), alu('x', [[1]]), alu('y', [[1]])], ['VIDRIO', 'ALUMINIO']), []);
  assert.equal(alertScope(1, 'A', ['ALUMINIO', 'VIDRIO']), alertScope(1, 'A', ['VIDRIO', 'ALUMINIO']));
  t.reset();
  assert.equal(t.hasBaseline, false);
  assert.deepEqual(t.observe(alertScope(2, 'B', ['VIDRIO']), [glass('b1'), glass('nueva')], ['VIDRIO']), []);
});

test('texto estilo mensajería, sin precios: piezas para vidrio y cortes para aluminio', () => {
  assert.deepEqual(alertContent(glass('1')), { title: '🪟 Nueva comanda · Vidrio', body: 'Pedido #12 · Carlos Mendoza · 2 piezas' });
  assert.equal(alertContent(glass('1', { lines: [{ code: 'V', name: 'x', quantity: '1', widthMm: 1, heightMm: 1, aluminum: null }] })).body, 'Pedido #12 · Carlos Mendoza · 1 pieza');
  assert.equal(alertContent(glass('1', { lines: [0.1, 0.2].map(q => ({ code: 'V', name: 'x', quantity: String(q), widthMm: 1, heightMm: 1, aluminum: null })) })).body.endsWith('0,3 piezas'), true);
  assert.deepEqual(alertContent(alu('a', [[1200, 3200], [500]])), { title: '🔩 Nueva comanda · Aluminio', body: 'Pedido #12 · Carlos Mendoza · 3 cortes' });
  assert.equal(alertContent(alu('a', [[500]])).body, 'Pedido #12 · Carlos Mendoza · 1 corte');
  assert.equal(alertContent(glass('1', { customerName: '  ' })).body, 'Pedido #12 · 2 piezas');
  const all = JSON.stringify([alertContent(glass('1')), alertContent(alu('a', [[1]]))]);
  assert.equal(/\$|USD|total|precio/i.test(all), false);
});

test('insignia: comandas por hacer de mis áreas', () => {
  const items = [glass('1'), glass('2', { status: 'EN_PROCESO' }), glass('3', { status: 'LISTO' }), alu('4', [[1]])];
  assert.equal(pendingCount(items, ['VIDRIO']), 2);
  assert.equal(pendingCount(items, ['VIDRIO', 'ALUMINIO']), 3);
  assert.equal(badgeText(7), '7'); assert.equal(badgeText(150), '99+');
});

test('tocar el aviso: sólo abre comandas de la empresa activa', () => {
  assert.equal(tapTarget(alertData('A', 'w1'), 'A'), 'w1');
  assert.equal(tapTarget(alertData('A', 'w1'), 'B'), null);
  assert.equal(tapTarget(alertData('A', 'w1'), null), null);
  assert.equal(tapTarget({ kind: 'otro', companyId: 'A', workOrderId: 'w1' }, 'A'), null);
  assert.equal(tapTarget(undefined, 'A'), null);
});

test('permiso: se pide con pantalla propia sólo si el sistema no decidió y no se pospuso', () => {
  assert.equal(shouldAskPermission({ status: 'undetermined', canAskAgain: true }, false), true);
  assert.equal(shouldAskPermission({ status: 'undetermined', canAskAgain: true }, true), false);
  assert.equal(shouldAskPermission({ status: 'granted', canAskAgain: true }, false), false);
  assert.equal(shouldAskPermission({ status: 'denied', canAskAgain: false }, false), false);
});

test('almacén de la insignia: avisa sólo cuando cambia y se limpia', () => {
  const store = new AlertsStore(); let calls = 0; const off = store.subscribe(() => calls++);
  store.set({ companyId: 'A', pending: 2 }); store.set({ companyId: 'A', pending: 2 });
  assert.equal(calls, 1); assert.deepEqual(store.getSnapshot(), { companyId: 'A', pending: 2, askPermission: false });
  store.clear(); assert.deepEqual(store.getSnapshot(), { companyId: null, pending: null, askPermission: false });
  off(); store.set({ pending: 5 }); assert.equal(calls, 2);
});

test('los avisos se configuran como pide el propietario (canal, primer plano, sonido)', () => {
  const src = readFileSync(new URL('../src/work-order-alerts-native.tsx', import.meta.url), 'utf8');
  assert.match(src, /setNotificationChannelAsync\(\s*CHANNEL/);
  assert.match(src, /CHANNEL = 'comandas'/);
  assert.match(src, /AndroidImportance\.HIGH/);
  assert.match(src, /shouldShowBanner: true/);
  assert.match(src, /shouldPlaySound: true/);
  assert.match(src, /Activa las notificaciones para enterarte al instante de nuevas comandas/);
});
