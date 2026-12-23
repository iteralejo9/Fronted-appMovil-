import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import {
  applyMarks, applyMarksToGroups, barDrawings, canMarkPieces, cm, collapsedSummary, cutLabel, leftoverNotes, lineFor, listMaterials, listWorkshop,
  liveWaiting, markKey, matchesSearch, materialName, nextPieceKey, otherAreasText, parseMaterials, parseWorkOrderList, pieceText, progressText,
  readyConfirmation, saleLabel, segmentCounts, segmentStatuses, setPiece, toLegacyWorkOrder, urgencyTone, waitLabel, workshopAreas,
  type Aluminum, type WorkshopLine, type WorkshopWorkOrder,
} from '../src/workshop.ts';
import { contrastRatio, cutColors, orderTagColors, palettes, sizes, type Scheme } from '../src/ui/theme.ts';
import type { Access } from '../src/access.ts';

const LINE = '4bf9ddbe-2f2c-48d8-9ca1-a4e8075d142a';
const piece = (i: number, mm: number | null, bar: number | null, done = false, size: [number, number] | null = null) => ({
  pieceKey: `${LINE}:${i}`, label: 'x', lengthMm: mm, widthMm: size?.[0] ?? null, heightMm: size?.[1] ?? null, bar, done, doneAt: null, doneBy: null,
});
// Forma real de GET /workshop/work-orders (rama claude/variantes), con datos de demostración.
const apiAluminum = {
  serverTime: '2026-12-19T01:19:14.383Z',
  workOrders: [{
    id: 'wo-alu', orderId: 'o1', orderNumber: 20, customerName: 'Cesar1', notes: null, area: 'ALUMINIO', status: 'PENDIENTE',
    createdAt: '2026-12-08T20:32:54.768Z', startedAt: null, readyAt: null, waitingSeconds: 881179, urgency: 'URGENTE',
    progress: { done: 0, total: 1 }, otherAreas: [{ area: 'VIDRIO', status: 'LISTO' }],
    lines: [{
      id: LINE, variantId: 'v-marco', code: 'DEMO-ALU-MAR-BLA',
      product: { id: 'p', name: 'Marco blanco', line: null, type: 'MARCO', sizeLabel: null }, color: { name: 'Blanco', hex: '#FFFFFF' },
      quantity: '0.5', widthMm: null, heightMm: null,
      aluminum: { chargeMode: 'POR_PIEZA', barLengthMm: 6000, kerfMm: 0, cutsMm: [1500], barsNeeded: 1, cutTotalMm: 1500, offcutOwner: 'CLIENTE', fullPieces: 0, halfPieces: 1,
        bars: [{ piece: 'MEDIA_PIEZA', cutsMm: [1500], usedMm: 1500, offcutMm: 4500, paidLengthMm: 3000, customerOffcutMm: 1500 }] },
      glass: null, pieces: [piece(0, 1500, 1)],
    }],
  }, { id: 'wo-most', area: 'MOSTRADOR', orderNumber: 21, lines: [] }],
};

function aluLine(aluminum: Partial<Aluminum>, pieces = [piece(0, 1200, 1), piece(1, 1200, 1), piece(2, 600, 1)]): WorkshopLine {
  return { id: LINE, variantId: 'v', code: 'c', product: { name: 'Perfil vertical', line: 'Corrediza', sizeLabel: null }, color: { name: 'Negro', hex: '#1F1F1F' },
    quantity: '1', widthMm: null, heightMm: null, glass: null, pieces,
    aluminum: { chargeMode: 'POR_METRO', barLengthMm: 6000, kerfMm: 0, cutsMm: [1200, 1200, 600], barsNeeded: 1, cutTotalMm: 3000, offcutOwner: 'NEGOCIO',
      bars: [{ cutsMm: [1200, 1200, 600], usedMm: 3000, offcutMm: 3000 }], ...aluminum } };
}
function order(lines: WorkshopLine[], extra: Partial<WorkshopWorkOrder> = {}): WorkshopWorkOrder {
  return { id: 'w1', orderId: 'o', orderNumber: 17, customerName: 'Juan Pérez', notes: null, area: 'ALUMINIO', status: 'EN_PROCESO', createdAt: '', startedAt: null,
    readyAt: null, waitingSeconds: 240, urgency: 'NORMAL', progress: null, otherAreas: [], lines, ...extra };
}
const access = (permissions: string[], areas: [string, string[]][]): Access =>
  ({ companyId: 'c', membershipId: 'm', permissions, areas: areas.map(([k, p], i) => ({ id: `a${i}`, systemKey: k, permissions: p })) });

test('lee la lista del taller tal como la envía el servidor e ignora las comandas de mostrador', () => {
  const { workOrders, serverTime } = parseWorkOrderList(apiAluminum);
  assert.equal(serverTime, '2026-12-19T01:19:14.383Z');
  assert.equal(workOrders.length, 1);
  const w = workOrders[0]!;
  assert.equal(w.orderNumber, 20);
  assert.equal(w.urgency, 'URGENTE');
  assert.equal(w.lines[0]!.aluminum?.bars[0]?.customerOffcutMm, 1500);
  assert.equal(materialName(w.lines[0]!), 'Marco blanco · Blanco');
  assert.throws(() => parseWorkOrderList({ nada: true }));
  assert.throws(() => parseWorkOrderList({ workOrders: [{ id: 'x', area: 'VIDRIO' }] }), 'sin número de pedido no se acepta');
});

test('pieza y media pieza: texto a la derecha y qué pasa con lo que sobra', () => {
  const l = parseWorkOrderList(apiAluminum).workOrders[0]!.lines[0]!;
  assert.equal(saleLabel(l), 'Media pieza');
  assert.deepEqual(leftoverNotes(l), ['Sobra 150 cm · se lo lleva el cliente', 'La otra mitad, 300 cm, queda como retal del negocio']);
  const full = aluLine({ chargeMode: 'POR_PIEZA', offcutOwner: 'CLIENTE', fullPieces: 1, halfPieces: 0, bars: [{ cutsMm: [1200, 1200, 600], usedMm: 3200, offcutMm: 2800, piece: 'PIEZA', paidLengthMm: 6000, customerOffcutMm: 2800 }] });
  assert.equal(saleLabel(full), 'Pieza');
  assert.deepEqual(leftoverNotes(full), ['Sobra 280 cm · se lo lleva el cliente']);
  assert.equal(saleLabel(aluLine({ chargeMode: 'POR_PIEZA', fullPieces: 2, halfPieces: 1 })), '2 piezas + 1 media');
  assert.equal(saleLabel(aluLine({ chargeMode: 'BARRA_COMPLETA', barsNeeded: 2 })), '2 barras');
  assert.equal(saleLabel(aluLine({})), 'Por metro');
});

test('sobrante por metro queda como retal; barra completa se la lleva el cliente; sin sobrante no queda retal', () => {
  assert.deepEqual(leftoverNotes(aluLine({})), ['Sobra 300 cm · queda como retal del negocio']);
  assert.deepEqual(leftoverNotes(aluLine({ chargeMode: 'BARRA_COMPLETA', offcutOwner: 'CLIENTE' })), ['Sobra 300 cm · se lo lleva el cliente']);
  assert.deepEqual(leftoverNotes(aluLine({ bars: [{ cutsMm: [3000, 3000], usedMm: 6000, offcutMm: 0 }] })), ['No queda retal']);
  const two = aluLine({ bars: [{ cutsMm: [5000], usedMm: 5000, offcutMm: 1000 }, { cutsMm: [6000], usedMm: 6000, offcutMm: 0 }] });
  assert.deepEqual(leftoverNotes(two), ['Barra 1: Sobra 100 cm · queda como retal del negocio', 'Barra 2: No queda retal']);
});

test('barra dibujada en proporción: cortes numerados como en la lista, sierra entre cortes y sobrante al final', () => {
  const [d] = barDrawings(aluLine({ kerfMm: 3, bars: [{ cutsMm: [1200, 1200, 600], usedMm: 3006, offcutMm: 2994 }] }, [piece(0, 1200, 1, true), piece(1, 1200, 1), piece(2, 600, 1)]));
  assert.equal(d!.lengthMm, 6000);
  assert.deepEqual(d!.segments, [
    { kind: 'cut', number: 1, lengthMm: 1200, done: true }, { kind: 'kerf', lengthMm: 3 },
    { kind: 'cut', number: 2, lengthMm: 1200, done: false }, { kind: 'kerf', lengthMm: 3 },
    { kind: 'cut', number: 3, lengthMm: 600, done: false }, { kind: 'leftover', lengthMm: 2994 },
  ]);
  const total = d!.segments.reduce((n, s) => n + s.lengthMm, 0);
  assert.equal(total, 6000, 'los segmentos suman el largo de la barra');
  // Dos barras: cada corte va a su barra, con su número de la lista.
  const two = barDrawings(aluLine({ bars: [{ cutsMm: [4000], usedMm: 4000, offcutMm: 2000 }, { cutsMm: [3000], usedMm: 3000, offcutMm: 3000 }] }, [piece(0, 3000, 2), piece(1, 4000, 1)]));
  assert.deepEqual(two.map(b => b.segments.filter(s => s.kind === 'cut').map(s => s.kind === 'cut' && s.number)), [[2], [1]]);
  assert.deepEqual(barDrawings({ ...aluLine({}), aluminum: null }), []);
});

test('etiqueta dentro del corte según el ancho: «1 · 120», sólo el número o nada', () => {
  assert.equal(cutLabel({ number: 1, lengthMm: 1200 }, 80), '1 · 120');
  assert.equal(cutLabel({ number: 3, lengthMm: 605 }, 30), '3');
  assert.equal(cutLabel({ number: 3, lengthMm: 600 }, 10), '');
  assert.equal(cm(2134), '213,4');
  assert.equal(cm(1200), '120');
});

test('nombres de piezas: cortes de aluminio y piezas o planchas de vidrio, en cm', () => {
  const l = aluLine({});
  assert.equal(pieceText(l, l.pieces[0]!, 1), 'Corte 1 · 120 cm');
  const glass = (saleMode: 'CORTE_A_MEDIDA' | 'PLANCHA_COMPLETA' | 'MEDIA_PLANCHA', w: number, h: number): WorkshopLine =>
    ({ ...aluLine({}), aluminum: null, glass: { saleMode }, widthMm: w, heightMm: h, pieces: [piece(0, null, null, false, [w, h])] });
  assert.equal(pieceText(glass('CORTE_A_MEDIDA', 1200, 800), glass('CORTE_A_MEDIDA', 1200, 800).pieces[0]!, 1), 'Pieza 1 · 120 × 80 cm');
  assert.equal(pieceText(glass('PLANCHA_COMPLETA', 3300, 2134), glass('PLANCHA_COMPLETA', 3300, 2134).pieces[0]!, 1), 'Plancha 1 · 330 × 213,4 cm');
  assert.equal(saleLabel(glass('MEDIA_PLANCHA', 3300, 2134)), 'Media plancha');
  assert.equal(saleLabel({ ...glass('PLANCHA_COMPLETA', 3300, 2134), quantity: '2' }), '2 planchas');
  assert.equal(saleLabel(glass('CORTE_A_MEDIDA', 1200, 800)), 'A medida');
});

test('reloj: texto de espera, tono según la urgencia del servidor y avance local entre consultas', () => {
  assert.equal(waitLabel(30), 'Ahora');
  assert.equal(waitLabel(240), '4 min');
  assert.equal(waitLabel(3900), '1 h 05 min');
  assert.equal(waitLabel(26 * 3600), '1 d 2 h');
  assert.equal(urgencyTone('NORMAL'), 'neutral');
  assert.equal(urgencyTone(null), 'neutral');
  assert.equal(urgencyTone('ATENCION'), 'warning');
  assert.equal(urgencyTone('URGENTE'), 'danger');
  assert.equal(liveWaiting({ waitingSeconds: 100, status: 'EN_PROCESO' }, 1_000, 11_000), 110);
  assert.equal(liveWaiting({ waitingSeconds: 100, status: 'LISTO' }, 1_000, 11_000), 100, 'una lista no sigue contando');
});

test('pie de la tarjeta, fila corta, siguiente pieza y confirmación al marcar listo', () => {
  const w = order([aluLine({}, [piece(0, 1200, 1, true), piece(1, 1200, 1), piece(2, 600, 1)])]);
  assert.equal(progressText(w), '1 de 3 cortes');
  assert.equal(nextPieceKey(w), `${LINE}:1`);
  assert.equal(readyConfirmation(w), 'Quedan 2 cortes sin marcar. ¿Marcar listo igual?');
  const none = order([aluLine({}, [piece(0, 1200, 1), piece(1, 600, 1)])]);
  assert.equal(collapsedSummary(none, 240), '2 cortes · 4 min');
  assert.equal(collapsedSummary(w, 240), '1 de 3 cortes · 4 min');
  const glass = order([{ ...aluLine({}), aluminum: null, glass: { saleMode: 'CORTE_A_MEDIDA' }, pieces: [piece(0, null, null, true, [1200, 800]), piece(1, null, null, false, [1200, 800])] }], { area: 'VIDRIO' });
  assert.equal(readyConfirmation(glass), 'Queda 1 pieza sin marcar. ¿Marcar listo igual?');
  const all = order([aluLine({}, [piece(0, 1200, 1, true)])]);
  assert.equal(readyConfirmation(all), null);
  assert.equal(nextPieceKey(all), null);
});

test('marcar una pieza se ve al instante: la comanda pendiente pasa a En proceso y el sondeo no la deshace', () => {
  const w = order([aluLine({}, [piece(0, 1200, 1), piece(1, 600, 1)])], { status: 'PENDIENTE' });
  assert.deepEqual(segmentCounts([w]), { pendientes: 1, proceso: 0 });
  const marks = new Map([[markKey('w1', `${LINE}:0`), true]]);
  const [after] = applyMarks([w], marks);
  assert.equal(after!.status, 'EN_PROCESO');
  assert.equal(after!.lines[0]!.pieces[0]!.done, true);
  assert.deepEqual(segmentCounts([after!]), { pendientes: 0, proceso: 1 });
  assert.equal(applyMarks([w], new Map())[0], w, 'sin marcas, mismos datos');
  const groups = parseMaterials({ groups: [{ variantId: 'v', product: { name: 'Jamba' }, color: { name: 'Negro', hex: '#1F1F1F' }, totals: { pieces: 2, done: 0, orders: 1 },
    orders: [{ workOrderId: 'w1', orderNumber: 17, customerName: 'Juan', status: 'PENDIENTE', waitingSeconds: 10, urgency: 'NORMAL', pieces: [piece(0, 1200, 1), piece(1, 600, 1)] }] }] }).groups;
  const [g] = applyMarksToGroups(groups, marks);
  assert.equal(g!.totals.done, 1);
  assert.equal(g!.orders[0]!.pieces[0]!.done, true);
});

test('áreas del taller según los permisos verificados; quien sólo ve no marca', () => {
  const bodega = access([], [['VIDRIO', ['workorders.read', 'workorders.update']], ['ALUMINIO', ['workorders.read', 'workorders.update']]]);
  assert.deepEqual(workshopAreas(bodega), ['ALUMINIO', 'VIDRIO']);
  const vidrio = access([], [['VIDRIO', ['workorders.read', 'workorders.update']], ['ALUMINIO', []]]);
  assert.deepEqual(workshopAreas(vidrio), ['VIDRIO']);
  assert.equal(canMarkPieces(vidrio, 'ALUMINIO'), false);
  const dueno = access(['workorders.read', 'workorders.update'], []);
  assert.deepEqual(workshopAreas(dueno), ['ALUMINIO', 'VIDRIO']);
  const mostrador = access(['workorders.read', 'workorders.counter.update'], []);
  assert.deepEqual(workshopAreas(mostrador), ['ALUMINIO', 'VIDRIO']);
  assert.equal(canMarkPieces(mostrador, 'VIDRIO'), false);
  assert.deepEqual(workshopAreas(access([], [['MOSTRADOR', ['workorders.read']]])), []);
});

test('búsqueda por número o cliente sin tildes; estado de las otras áreas', () => {
  const w = order([], { orderNumber: 128, customerName: 'Ferretería Sol', otherAreas: [{ area: 'VIDRIO', status: 'LISTO' }, { area: 'MOSTRADOR', status: 'PENDIENTE' }] });
  assert.ok(matchesSearch(w, '#128'));
  assert.ok(matchesSearch(w, 'ferreteria'));
  assert.ok(matchesSearch(w, ''));
  assert.ok(!matchesSearch(w, 'Juan'));
  assert.equal(otherAreasText(w), 'Vidrio listo · Accesorios por preparar');
});

test('rutas del taller: área y estados en la consulta; la pieza se fija con PUT { done }', async () => {
  const calls: { path: string; init?: RequestInit }[] = [];
  const request = async (path: string, init?: RequestInit) => { calls.push({ path, init }); return path.includes('materials') ? { groups: [] } : path.includes('pieces') ? {} : { workOrders: [] }; };
  await listWorkshop(request, 'c 1', 'ALUMINIO', segmentStatuses('pendientes'));
  await listMaterials(request, 'c 1', 'VIDRIO', ['EN_PROCESO']);
  await setPiece(request, 'c 1', 'w1', `${LINE}:0`, true);
  assert.equal(calls[0]!.path, '/companies/c%201/workshop/work-orders?area=ALUMINIO&status=PENDIENTE');
  assert.equal(calls[1]!.path, '/companies/c%201/workshop/materials?area=VIDRIO&status=EN_PROCESO');
  assert.equal(calls[2]!.path, `/companies/c%201/workshop/work-orders/w1/pieces/${encodeURIComponent(`${LINE}:0`)}`);
  assert.equal(calls[2]!.init?.method, 'PUT');
  assert.equal(calls[2]!.init?.body, JSON.stringify({ done: true }));
});

test('vista por material: barra de cada pedido sacada de su comanda; hoja de retales con la forma de siempre', () => {
  const w = parseWorkOrderList(apiAluminum).workOrders[0]!;
  assert.equal(lineFor([w], 'wo-alu', 'v-marco')?.id, LINE);
  assert.equal(lineFor([w], 'wo-alu', 'otra'), null);
  const legacy = toLegacyWorkOrder(w);
  assert.equal(legacy.status, 'LISTO');
  assert.equal(legacy.lines[0]!.aluminum?.barLengthMm, 6000);
  assert.equal(legacy.lines[0]!.name, 'Marco blanco · Blanco');
});

test('colores nuevos del taller con contraste ≥ 4,5:1 en claro y oscuro', () => {
  for (const s of ['light', 'dark'] as Scheme[]) {
    const tag = orderTagColors(s);
    assert.ok(contrastRatio(tag.fg, tag.bg) >= 4.5, `etiqueta de pedido ${s}`);
    for (const done of [true, false]) {
      const c = cutColors(s, done);
      assert.ok(contrastRatio(c.fg, c.bg) >= 4.5, `corte ${done ? 'hecho' : 'pendiente'} ${s}`);
    }
    // «Cortado» y «Tocar al cortar» sobre el fondo de la fila.
    assert.ok(contrastRatio(palettes[s].primaryText, palettes[s].primarySoft) >= 4.5);
    assert.ok(contrastRatio(palettes[s].textMuted, palettes[s].surface) >= 4.5);
  }
});

const screen = readFileSync(new URL('../src/ui/taller-screen.tsx', import.meta.url), 'utf8');
const logic = readFileSync(new URL('../src/workshop.ts', import.meta.url), 'utf8');

test('pantalla de bodega sin precios, costos ni saldos', () => {
  // Sin campos ni formatos de dinero (los comentarios pueden decir «sin precios»; «total» es el número de piezas).
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const src of [screen, logic]) assert.doesNotMatch(code(src), /\b(salePrice|sheetPrice|costPrice|unitPrice|price|cost|balance|paid|amount|currency|lineTotal|saldo|precio|formatMoney)\b|Intl\.NumberFormat/i);
});

test('zonas táctiles: piezas, filas, ⋯ y botones con 44 px o más', () => {
  assert.equal(sizes.minTouch, 44);
  assert.match(screen, /function PieceRow[\s\S]*?minHeight: sizes\.minTouch/);
  assert.match(screen, /function CollapsedRow[\s\S]*?minHeight: sizes\.listRow/);
  assert.match(screen, /<IconButton icon="dots-horizontal" label=/);
  assert.match(screen, /accessibilityRole="checkbox" accessibilityState=\{\{ checked: done \}\}/);
  assert.match(screen, /minHeight: sizes\.minTouch, paddingHorizontal: space\.md, borderWidth: 1/, 'campo de búsqueda de 44');
  const pressables = screen.match(/<Pressable\b[^>]*/g) ?? [];
  assert.ok(pressables.length >= 3);
  for (const p of pressables) { assert.match(p, /accessibilityRole=/); assert.match(p, /accessibilityLabel=/); }
});

test('estados de la pantalla, sondeo cada 5 s, confirmación y cambio de área', () => {
  assert.match(screen, /setTimeout\(load, 5000\)/);
  assert.match(screen, /No hay comandas pendientes\./);
  assert.match(screen, /<Skeleton label="Cargando comandas…"/);
  assert.match(readFileSync('src/ui/states.tsx', 'utf8'), /function Skeleton[\s\S]*?accessibilityLabel=\{label\}/);
  assert.match(screen, /<ErrorCard failure=\{failure\} onRetry=/);
  assert.match(readFileSync('src/ui/states.tsx', 'utf8'), /title="Reintentar"/);
  assert.match(screen, /<ConfirmSheet[^>]*title="Marcar listo"/);
  assert.match(screen, /Bodega · \$\{areaName\(area\)\}/);
  assert.match(screen, /label: `Cambiar a \$\{areaName\(otherArea\)\}`/);
  assert.match(screen, /router\.replace\(id \? \{ pathname: '\/commands'/, 'sin el taller en el servidor, vuelve a la pantalla anterior');
});

test('ruta /taller: pestaña de bodega y dueño, avisos y entrada de bodega', () => {
  assert.ok(existsSync(new URL('../app/taller.tsx', import.meta.url)));
  assert.match(readFileSync(new URL('../src/work-order-alerts-native.tsx', import.meta.url), 'utf8'), /pathname: '\/taller', params: \{ comanda: id \}/);
  assert.match(readFileSync(new URL('../src/ui/shell.tsx', import.meta.url), 'utf8'), /role === 'BODEGA' && pathname === '\/dashboard'\) router\.replace\('\/taller'\)/);
});
