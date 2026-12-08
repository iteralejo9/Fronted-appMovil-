import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { Access } from '../src/access.ts';
import { StockAlertCursor, canManageStock, canReadStock, formatStock, lowStock, managesAnyStock, parseAlerts, parseQuantity, parseStockList, reasonError, stockAlertContent, stockTapTarget, type StockItem } from '../src/stock.ts';

const access = (permissions: string[], areas: [string, string[]][]): Access =>
  ({ companyId: 'A', membershipId: 'm', permissions, areas: areas.map(([systemKey, p], i) => ({ id: `a${i}`, systemKey, permissions: p })) });
const item = (over: Partial<StockItem> = {}): StockItem => ({ productId: 'p', code: 'C', name: 'Vidrio bronce 4 mm', category: 'GLASS', area: 'VIDRIO', stockUnit: 'PLANCHA', quantity: '4', minimum: '10', minimumSource: 'EMPRESA', status: 'POR_AGOTARSE', needsReview: false, counted: true, ...over });

test('permisos: dueño gestiona todo, Bodega sólo su área, Mostrador sólo lee', () => {
  const owner = access(['stock.read', 'stock.manage'], []);
  const bodega = access([], [['VIDRIO', ['stock.read', 'stock.manage']]]);
  const mostrador = access(['stock.read'], []);
  assert.ok(canManageStock(owner, 'MOSTRADOR') && canManageStock(owner, 'ALUMINIO'));
  assert.ok(canManageStock(bodega, 'VIDRIO') && !canManageStock(bodega, 'ALUMINIO'));
  assert.ok(canReadStock(mostrador) && !canManageStock(mostrador, 'MOSTRADOR') && !managesAnyStock(mostrador));
  assert.ok(canReadStock(bodega) && managesAnyStock(bodega));
  assert.ok(!canReadStock(access(['orders.read'], [])));
});

test('formato con unidad y plural', () => {
  assert.equal(formatStock('4', 'PLANCHA'), '4 planchas');
  assert.equal(formatStock('1', 'PIEZA'), '1 pieza');
  assert.equal(formatStock('0.5', 'PIEZA'), '0,5 piezas');
  assert.equal(formatStock('150', 'METRO'), '150 m');
  assert.equal(formatStock('3.858', 'PLANCHA'), '3,858 planchas');
});

test('aviso local con el texto pedido', () => {
  assert.equal(stockAlertContent({ name: 'Vidrio bronce 4 mm', status: 'POR_AGOTARSE', quantity: '4', minimum: '10', stockUnit: 'PLANCHA' }).title, '⚠️ Se está acabando: Vidrio bronce 4 mm · quedan 4 planchas');
  assert.match(stockAlertContent({ name: 'Riel', status: 'AGOTADO', quantity: '0', minimum: '10', stockUnit: 'PIEZA' }).title, /Se acabó: Riel/);
});

test('lista: valida la forma y nunca cuenta los productos sin conteo', () => {
  const items = parseStockList({ items: [item(), item({ productId: 'q', status: 'SIN_CONTEO', counted: false, quantity: '0' }), item({ productId: 'r', status: 'OK', quantity: '30' })] });
  assert.deepEqual(lowStock(items).map(i => i.productId), ['p']);
  assert.throws(() => parseStockList({ items: [{ ...item(), status: 'RARO' }] }));
  assert.throws(() => parseStockList([]));
  // Campos nuevos que agregue el servidor no rompen la validación.
  assert.equal(parseStockList({ items: [{ ...item(), extra: 1 }] }).length, 1);
});

test('cantidades y motivo', () => {
  assert.equal(parseQuantity('0,5', false), '0.5');
  assert.equal(parseQuantity('12', false), '12');
  assert.equal(parseQuantity('0', false), null);
  assert.equal(parseQuantity('0', true), '0');
  assert.equal(parseQuantity('-1', true), null);
  assert.equal(parseQuantity('1.23456', true), null);
  assert.ok(reasonError('  ') && reasonError('ab') && !reasonError('Conteo semanal'));
});

test('cursor de avisos: la primera vez sólo fija la base; luego, una vez cada aviso nuevo', () => {
  const c = new StockAlertCursor();
  const a = (number: number, current = 'POR_AGOTARSE') => ({ number, productId: 'p', name: 'X', area: 'VIDRIO' as const, stockUnit: 'PLANCHA', status: 'POR_AGOTARSE', quantity: '4', minimum: '10', current: { quantity: '4', minimum: '10', status: current } });
  assert.deepEqual(c.observe('m1', { lastNumber: 3, items: [a(2), a(3)] }), []);
  assert.equal(c.after('m1'), 3);
  assert.deepEqual(c.observe('m1', { lastNumber: 5, items: [a(4), a(5, 'OK')] }).map(x => x.number), [4]);
  assert.deepEqual(c.observe('m1', { lastNumber: 5, items: [a(4)] }), []);
  assert.deepEqual(c.observe('m2', { lastNumber: 5, items: [a(5)] }), [], 'otra membresía empieza su propia base');
  assert.equal(parseAlerts({ lastNumber: null, items: [] }).lastNumber, null);
  assert.throws(() => parseAlerts({ items: [{ number: 'x' }] }));
});

test('tocar un aviso de existencias abre el producto sólo en la misma empresa', () => {
  assert.equal(stockTapTarget({ kind: 'stock', companyId: 'A', productId: 'p' }, 'A'), 'p');
  assert.equal(stockTapTarget({ kind: 'stock', companyId: 'B', productId: 'p' }, 'A'), null);
  assert.equal(stockTapTarget({ kind: 'work-order', companyId: 'A', workOrderId: 'w' }, 'A'), null);
});
