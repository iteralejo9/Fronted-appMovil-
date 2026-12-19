/**
 * Taller (docs/CONTRATO_TALLER.md, rutas /workshop de la rama claude/variantes del backend). Sin React Native:
 * lo prueba tests/workshop.test.ts. Aquí van la lectura de las respuestas, los textos y las cuentas de la pantalla
 * (nunca precios: el taller no los recibe).
 */
import { hasArea, type Access } from './access.ts';
import type { WorkOrder as LegacyWorkOrder } from './orders.ts';

export type WorkshopArea = 'VIDRIO' | 'ALUMINIO';
export type WorkshopStatus = 'PENDIENTE' | 'EN_PROCESO' | 'LISTO';
export type Urgency = 'NORMAL' | 'ATENCION' | 'URGENTE' | null;
export type Segment = 'pendientes' | 'proceso' | 'listas';

export type Piece = {
  pieceKey: string; label: string; lengthMm: number | null; widthMm: number | null; heightMm: number | null; bar: number | null;
  done: boolean; doneAt: string | null; doneBy: string | null;
};
export type Bar = { cutsMm: number[]; usedMm: number; offcutMm: number; piece?: 'PIEZA' | 'MEDIA_PIEZA'; paidLengthMm?: number; customerOffcutMm?: number };
export type Aluminum = {
  chargeMode: 'BARRA_COMPLETA' | 'POR_METRO' | 'POR_PIEZA'; barLengthMm: number; kerfMm: number; cutsMm: number[]; barsNeeded: number;
  cutTotalMm: number; offcutOwner: 'CLIENTE' | 'NEGOCIO' | null; fullPieces?: number; halfPieces?: number; bars: Bar[];
};
export type GlassSaleMode = 'CORTE_A_MEDIDA' | 'PLANCHA_COMPLETA' | 'MEDIA_PLANCHA';
export type WorkshopLine = {
  id: string; variantId: string; code: string;
  product: { name: string; line: string | null; sizeLabel: string | null };
  color: { name: string; hex: string | null } | null;
  quantity: string; widthMm: number | null; heightMm: number | null;
  aluminum: Aluminum | null; glass: { saleMode: GlassSaleMode } | null; pieces: Piece[];
};
export type WorkshopWorkOrder = {
  id: string; orderId: string; orderNumber: number; customerName: string; notes: string | null; area: WorkshopArea; status: WorkshopStatus;
  createdAt: string; startedAt: string | null; readyAt: string | null; waitingSeconds: number; urgency: Urgency;
  progress: { done: number; total: number } | null; otherAreas: { area: string; status: WorkshopStatus }[]; lines: WorkshopLine[];
};
export type MaterialGroup = {
  variantId: string; product: { name: string; line: string | null; sizeLabel: string | null };
  color: { name: string; hex: string | null } | null;
  totals: { pieces: number; done: number; orders: number };
  orders: { workOrderId: string; orderNumber: number; customerName: string; status: WorkshopStatus; waitingSeconds: number; urgency: Urgency; pieces: Piece[] }[];
};

type Request = (path: string, init?: RequestInit) => Promise<unknown>;
const STATUSES: Record<Segment, WorkshopStatus[]> = { pendientes: ['PENDIENTE'], proceso: ['EN_PROCESO'], listas: ['LISTO'] };
export const segmentStatuses = (s: Segment) => STATUSES[s];

// ---------- Lectura de respuestas (sólo los campos que usa la pantalla) ----------

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object';
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const status = (v: unknown): WorkshopStatus => (v === 'EN_PROCESO' || v === 'LISTO' ? v : 'PENDIENTE');
const urgency = (v: unknown): Urgency => (v === 'NORMAL' || v === 'ATENCION' || v === 'URGENTE' ? v : null);
const fail = () => { throw Error('No se pudieron leer las comandas.'); };

function piece(v: unknown): Piece {
  if (!isObj(v) || typeof v.pieceKey !== 'string') fail();
  const p = v as Record<string, unknown>;
  return { pieceKey: p.pieceKey as string, label: str(p.label), lengthMm: int(p.lengthMm), widthMm: int(p.widthMm), heightMm: int(p.heightMm),
    bar: int(p.bar), done: p.done === true, doneAt: strOrNull(p.doneAt), doneBy: strOrNull(p.doneBy) };
}
function bar(v: any): Bar {
  return { cutsMm: Array.isArray(v?.cutsMm) ? v.cutsMm.filter((n: unknown) => int(n) !== null) : [], usedMm: int(v?.usedMm) ?? 0, offcutMm: int(v?.offcutMm) ?? 0,
    ...(v?.piece === 'PIEZA' || v?.piece === 'MEDIA_PIEZA' ? { piece: v.piece } : {}),
    ...(int(v?.paidLengthMm) !== null ? { paidLengthMm: v.paidLengthMm } : {}), ...(int(v?.customerOffcutMm) !== null ? { customerOffcutMm: v.customerOffcutMm } : {}) };
}
function aluminum(v: any): Aluminum | null {
  if (!isObj(v) || int(v.barLengthMm) === null) return null;
  const mode = v.chargeMode === 'POR_METRO' || v.chargeMode === 'POR_PIEZA' ? v.chargeMode : 'BARRA_COMPLETA';
  return { chargeMode: mode, barLengthMm: v.barLengthMm, kerfMm: int(v.kerfMm) ?? 0, cutsMm: Array.isArray(v.cutsMm) ? v.cutsMm : [],
    barsNeeded: int(v.barsNeeded) ?? 0, cutTotalMm: int(v.cutTotalMm) ?? 0, offcutOwner: v.offcutOwner === 'CLIENTE' || v.offcutOwner === 'NEGOCIO' ? v.offcutOwner : null,
    ...(int(v.fullPieces) !== null ? { fullPieces: v.fullPieces } : {}), ...(int(v.halfPieces) !== null ? { halfPieces: v.halfPieces } : {}),
    bars: Array.isArray(v.bars) ? v.bars.map(bar) : [] };
}
const product = (v: any) => ({ name: str(v?.name), line: strOrNull(v?.line), sizeLabel: strOrNull(v?.sizeLabel) });
const color = (v: any) => (isObj(v) && typeof v.name === 'string' ? { name: v.name, hex: typeof v.hex === 'string' && /^#[0-9a-f]{6}$/i.test(v.hex) ? v.hex : null } : null);

function line(v: any): WorkshopLine {
  if (!isObj(v) || typeof v.id !== 'string') fail();
  const sale = v.glass?.saleMode;
  return { id: v.id, variantId: str(v.variantId), code: str(v.code), product: product(v.product), color: color(v.color), quantity: str(v.quantity),
    widthMm: int(v.widthMm), heightMm: int(v.heightMm), aluminum: aluminum(v.aluminum),
    glass: isObj(v.glass) ? { saleMode: sale === 'PLANCHA_COMPLETA' || sale === 'MEDIA_PLANCHA' ? sale : 'CORTE_A_MEDIDA' } : null,
    pieces: Array.isArray(v.pieces) ? v.pieces.map(piece) : [] };
}
export function parseWorkOrder(v: any): WorkshopWorkOrder {
  if (!isObj(v) || typeof v.id !== 'string' || int(v.orderNumber) === null || (v.area !== 'VIDRIO' && v.area !== 'ALUMINIO')) fail();
  const progress = isObj(v.progress) && int(v.progress.done) !== null && int(v.progress.total) !== null ? { done: v.progress.done, total: v.progress.total } : null;
  return { id: v.id, orderId: str(v.orderId), orderNumber: v.orderNumber, customerName: str(v.customerName), notes: strOrNull(v.notes), area: v.area,
    status: status(v.status), createdAt: str(v.createdAt), startedAt: strOrNull(v.startedAt), readyAt: strOrNull(v.readyAt),
    waitingSeconds: Math.max(0, int(v.waitingSeconds) ?? 0), urgency: urgency(v.urgency), progress,
    otherAreas: Array.isArray(v.otherAreas) ? v.otherAreas.filter(isObj).map((o: any) => ({ area: str(o.area), status: status(o.status) })) : [],
    lines: Array.isArray(v.lines) ? v.lines.map(line) : [] };
}
export function parseWorkOrderList(v: unknown): { serverTime: string; workOrders: WorkshopWorkOrder[] } {
  if (!isObj(v) || !Array.isArray(v.workOrders)) fail();
  const data = v as Record<string, any>;
  // Comandas de MOSTRADOR no son del taller (no tienen piezas): se ignoran si llegaran.
  return { serverTime: str(data.serverTime), workOrders: data.workOrders.filter((w: any) => w?.area === 'VIDRIO' || w?.area === 'ALUMINIO').map(parseWorkOrder) };
}
export function parseMaterials(v: unknown): { serverTime: string; groups: MaterialGroup[] } {
  if (!isObj(v) || !Array.isArray(v.groups)) fail();
  const data = v as Record<string, any>;
  return { serverTime: str(data.serverTime), groups: data.groups.filter(isObj).map((g: any) => ({
    variantId: str(g.variantId), product: product(g.product), color: color(g.color),
    totals: { pieces: int(g.totals?.pieces) ?? 0, done: int(g.totals?.done) ?? 0, orders: int(g.totals?.orders) ?? 0 },
    orders: Array.isArray(g.orders) ? g.orders.filter(isObj).map((o: any) => ({ workOrderId: str(o.workOrderId), orderNumber: int(o.orderNumber) ?? 0,
      customerName: str(o.customerName), status: status(o.status), waitingSeconds: Math.max(0, int(o.waitingSeconds) ?? 0), urgency: urgency(o.urgency),
      pieces: Array.isArray(o.pieces) ? o.pieces.map(piece) : [] })) : [],
  })) };
}

// ---------- Rutas ----------

const base = (company: string) => `/companies/${encodeURIComponent(company)}`;
export async function listWorkshop(request: Request, company: string, area: WorkshopArea, statuses: WorkshopStatus[]) {
  return parseWorkOrderList(await request(`${base(company)}/workshop/work-orders?area=${area}&status=${statuses.join(',')}`));
}
export async function listMaterials(request: Request, company: string, area: WorkshopArea, statuses: WorkshopStatus[]) {
  return parseMaterials(await request(`${base(company)}/workshop/materials?area=${area}&status=${statuses.join(',')}`));
}
/** Fija la pieza (no alterna): repetirla no cambia nada en el servidor. */
export async function setPiece(request: Request, company: string, workOrderId: string, pieceKey: string, done: boolean) {
  await request(`${base(company)}/workshop/work-orders/${encodeURIComponent(workOrderId)}/pieces/${encodeURIComponent(pieceKey)}`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done }) });
}
export type HistoryItem = { label: string; done: boolean; by: string; at: string };
export async function pieceHistory(request: Request, company: string, workOrderId: string): Promise<HistoryItem[]> {
  const v = await request(`${base(company)}/workshop/work-orders/${encodeURIComponent(workOrderId)}/pieces/history`);
  return Array.isArray(v) ? v.filter(isObj).map((h: any) => ({ label: str(h.label), done: h.done === true, by: str(h.by), at: str(h.at) })) : [];
}

// ---------- Áreas del usuario ----------

/** Áreas de taller que el usuario puede ver (permiso del área o de la empresa); las que puede cambiar, primero. */
export function workshopAreas(a: Access): WorkshopArea[] {
  const all: WorkshopArea[] = ['ALUMINIO', 'VIDRIO'];
  const visible = all.filter(x => hasArea(a, 'workorders.read', x));
  return [...visible.filter(x => hasArea(a, 'workorders.update', x)), ...visible.filter(x => !hasArea(a, 'workorders.update', x))];
}
export const canMarkPieces = (a: Access, area: WorkshopArea) => hasArea(a, 'workorders.update', area);
export const areaName = (area: WorkshopArea) => (area === 'VIDRIO' ? 'Vidrio' : 'Aluminio');

// ---------- Textos ----------

/** 1500 → «150»; 2134 → «213,4» (cm, coma decimal). */
export const cm = (mm: number) => (Math.round(mm) / 10).toString().replace('.', ',');

/** Espera: «Ahora», «4 min», «1 h 05 min», «2 d 3 h». */
export function waitLabel(seconds: number): string {
  const min = Math.floor(Math.max(0, seconds) / 60);
  if (min < 1) return 'Ahora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
/** Espera al momento de dibujar: la del servidor más lo que pasó desde que llegó (no usa la hora del teléfono como inicio). */
export const liveWaiting = (w: { waitingSeconds: number; status: WorkshopStatus }, fetchedAt: number, now: number) =>
  w.status === 'LISTO' ? w.waitingSeconds : w.waitingSeconds + Math.max(0, Math.floor((now - fetchedAt) / 1000));

/** Tono del reloj: gris normal, ámbar desde el aviso, rojo desde urgente (umbrales del taller, los aplica el servidor). */
export const urgencyTone = (u: Urgency): 'neutral' | 'warning' | 'danger' => (u === 'URGENTE' ? 'danger' : u === 'ATENCION' ? 'warning' : 'neutral');
export const urgencyWord = (u: Urgency) => (u === 'URGENTE' ? 'urgente' : u === 'ATENCION' ? 'atención' : null);

export const materialName = (l: { product: { name: string }; color: { name: string } | null }) => (l.color ? `${l.product.name} · ${l.color.name}` : l.product.name);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Lo que se lleva el cliente, a la derecha del material: «Media pieza», «Pieza», «Plancha», «A medida»… */
export function saleLabel(l: WorkshopLine): string {
  const a = l.aluminum;
  if (a) {
    if (a.chargeMode === 'POR_PIEZA') {
      const full = a.fullPieces ?? 0, half = a.halfPieces ?? 0;
      if (full === 0 && half === 1) return 'Media pieza';
      if (full === 1 && half === 0) return 'Pieza';
      if (half === 0) return plural(full, 'pieza', 'piezas');
      if (full === 0) return plural(half, 'media pieza', 'medias piezas');
      return `${plural(full, 'pieza', 'piezas')} + ${plural(half, 'media', 'medias')}`;
    }
    if (a.chargeMode === 'BARRA_COMPLETA') return a.barsNeeded === 1 ? 'Barra completa' : plural(a.barsNeeded, 'barra', 'barras');
    return 'Por metro';
  }
  if (l.glass) {
    const n = Number(l.quantity);
    const many = Number.isInteger(n) && n > 1 ? n : 0;
    if (l.glass.saleMode === 'PLANCHA_COMPLETA') return many ? `${many} planchas` : 'Plancha';
    if (l.glass.saleMode === 'MEDIA_PLANCHA') return many ? `${many} medias planchas` : 'Media plancha';
    return 'A medida';
  }
  return '';
}

/** Nombre de la pieza en la lista: «Corte 1 · 120 cm», «Pieza 2 · 120 × 80 cm», «Plancha 1 · 330 × 213,4 cm». */
export function pieceText(l: WorkshopLine, p: Piece, n: number): string {
  if (l.aluminum || p.lengthMm !== null) return p.lengthMm !== null ? `Corte ${n} · ${cm(p.lengthMm)} cm` : `Corte ${n}`;
  const word = l.glass?.saleMode === 'PLANCHA_COMPLETA' ? 'Plancha' : l.glass?.saleMode === 'MEDIA_PLANCHA' ? 'Media plancha' : 'Pieza';
  const w = p.widthMm ?? l.widthMm, h = p.heightMm ?? l.heightMm;
  return w !== null && h !== null ? `${word} ${n} · ${cm(w)} × ${cm(h)} cm` : `${word} ${n}`;
}
export const pieceWord = (area: WorkshopArea, n: number) => (area === 'ALUMINIO' ? (n === 1 ? 'corte' : 'cortes') : (n === 1 ? 'pieza' : 'piezas'));

/** Avance del pie de la tarjeta: «1 de 3 cortes». */
export function progressText(w: WorkshopWorkOrder): string {
  const p = progressOf(w);
  return p.total ? `${p.done} de ${p.total} ${pieceWord(w.area, p.total)}` : 'Sin piezas que marcar';
}
export function progressOf(w: WorkshopWorkOrder) {
  const pieces = w.lines.flatMap(l => l.pieces);
  return { done: pieces.filter(p => p.done).length, total: pieces.length };
}
/** Fila corta de una comanda cerrada: «2 cortes · 4 min». */
export function collapsedSummary(w: WorkshopWorkOrder, waitingSeconds: number): string {
  const { done, total } = progressOf(w);
  const pieces = total ? (done ? `${done} de ${total} ${pieceWord(w.area, total)}` : plural(total, pieceWord(w.area, 1), pieceWord(w.area, 2))) : null;
  return [pieces, waitLabel(waitingSeconds)].filter(Boolean).join(' · ');
}
/** Confirmación al marcar listo con piezas sin marcar; null si no hace falta. */
export function readyConfirmation(w: WorkshopWorkOrder): string | null {
  const { done, total } = progressOf(w);
  const left = total - done;
  if (left <= 0) return null;
  const word = pieceWord(w.area, left);
  return `${left === 1 ? 'Queda' : 'Quedan'} ${left} ${word} sin marcar. ¿Marcar listo igual?`;
}
/** Primera pieza sin marcar de la comanda (la que dice «Tocar al cortar»). */
export function nextPieceKey(w: WorkshopWorkOrder): string | null {
  for (const l of w.lines) for (const p of l.pieces) if (!p.done) return p.pieceKey;
  return null;
}

// ---------- Barra de aluminio ----------

export type BarSegment = { kind: 'cut'; number: number | null; lengthMm: number; done: boolean } | { kind: 'kerf'; lengthMm: number } | { kind: 'leftover'; lengthMm: number };
/**
 * Dibujo de cada barra del plan de cortes (proporciones reales): cortes numerados como en la lista, la hoja de sierra
 * entre cortes y lo que sobra al final. Los números salen de las piezas (pieza n = corte n de la línea, en la barra `bar`).
 */
export function barDrawings(l: WorkshopLine): { lengthMm: number; segments: BarSegment[] }[] {
  const a = l.aluminum;
  if (!a || a.barLengthMm <= 0) return [];
  return a.bars.map((b, i) => {
    const mine = l.pieces.map((p, index) => ({ p, number: index + 1 })).filter(x => x.p.bar === i + 1);
    const segments: BarSegment[] = [];
    b.cutsMm.forEach((mm, k) => {
      if (k > 0 && a.kerfMm > 0) segments.push({ kind: 'kerf', lengthMm: a.kerfMm });
      const at = mine.findIndex(x => x.p.lengthMm === mm);
      const match = at >= 0 ? mine.splice(at, 1)[0]! : null;
      segments.push({ kind: 'cut', number: match?.number ?? null, lengthMm: mm, done: match?.p.done ?? false });
    });
    const rest = a.barLengthMm - b.usedMm;
    if (rest > 0) segments.push({ kind: 'leftover', lengthMm: rest });
    return { lengthMm: a.barLengthMm, segments };
  });
}
/** Etiqueta dentro del corte según el ancho disponible: «1 · 120», «1» o nada. */
export function cutLabel(seg: { number: number | null; lengthMm: number }, widthPx: number): string {
  if (widthPx >= 56) return seg.number !== null ? `${seg.number} · ${cm(seg.lengthMm)}` : cm(seg.lengthMm);
  if (widthPx >= 18 && seg.number !== null) return String(seg.number);
  return '';
}

/** Qué pasa con lo que sobra de cada barra, como lo calculó el servidor (dueño del sobrante y pieza o media pieza). */
export function leftoverNotes(l: WorkshopLine): string[] {
  const a = l.aluminum;
  if (!a) return [];
  const many = a.bars.length > 1;
  return a.bars.flatMap((b, i) => {
    const prefix = many ? `Barra ${i + 1}: ` : '';
    const notes: string[] = [];
    if (a.chargeMode === 'POR_PIEZA') {
      const customer = b.customerOffcutMm ?? 0;
      const business = b.piece === 'MEDIA_PIEZA' && b.paidLengthMm !== undefined ? a.barLengthMm - b.paidLengthMm : 0;
      if (customer > 0) notes.push(`Sobra ${cm(customer)} cm · se lo lleva el cliente`);
      if (business > 0) notes.push(`La otra mitad, ${cm(business)} cm, queda como retal del negocio`);
    } else if (b.offcutMm > 0) {
      notes.push(a.offcutOwner === 'NEGOCIO' ? `Sobra ${cm(b.offcutMm)} cm · queda como retal del negocio` : `Sobra ${cm(b.offcutMm)} cm · se lo lleva el cliente`);
    }
    return (notes.length ? notes : ['No queda retal']).map(n => prefix + n);
  });
}

// ---------- Estado local ----------

/** Cuántas comandas hay en cada vista (las listas se cuentan aparte, al abrirlas). */
export function segmentCounts(items: WorkshopWorkOrder[]) {
  return { pendientes: items.filter(w => w.status === 'PENDIENTE').length, proceso: items.filter(w => w.status === 'EN_PROCESO').length };
}
/** Aplica las marcas que aún se están enviando sobre lo que llegó del servidor (así el sondeo no las deshace). */
export function applyMarks(items: WorkshopWorkOrder[], marks: ReadonlyMap<string, boolean>): WorkshopWorkOrder[] {
  if (!marks.size) return items;
  return items.map(w => {
    const touched = w.lines.some(l => l.pieces.some(p => marks.has(`${w.id}/${p.pieceKey}`)));
    if (!touched) return w;
    const lines = w.lines.map(l => ({ ...l, pieces: l.pieces.map(p => { const m = marks.get(`${w.id}/${p.pieceKey}`); return m === undefined ? p : { ...p, done: m }; }) }));
    const next = { ...w, lines };
    // Marcar la primera pieza pasa la comanda a En proceso (lo hace el servidor; aquí sólo se adelanta en pantalla).
    return w.status === 'PENDIENTE' && lines.some(l => l.pieces.some(p => p.done)) ? { ...next, status: 'EN_PROCESO' as const } : next;
  });
}
export const markKey = (workOrderId: string, pieceKey: string) => `${workOrderId}/${pieceKey}`;
/** Lo mismo para la vista por material. */
export function applyMarksToGroups(groups: MaterialGroup[], marks: ReadonlyMap<string, boolean>): MaterialGroup[] {
  if (!marks.size) return groups;
  return groups.map(g => {
    const orders = g.orders.map(o => ({ ...o, pieces: o.pieces.map(p => { const m = marks.get(markKey(o.workOrderId, p.pieceKey)); return m === undefined ? p : { ...p, done: m }; }) }));
    return { ...g, orders, totals: { ...g.totals, done: orders.reduce((n, o) => n + o.pieces.filter(p => p.done).length, 0) } };
  });
}
/** Línea de una comanda para una variante (para dibujar la barra en la vista por material). */
export function lineFor(items: WorkshopWorkOrder[], workOrderId: string, variantId: string): WorkshopLine | null {
  return items.find(w => w.id === workOrderId)?.lines.find(l => l.variantId === variantId) ?? null;
}

/** Búsqueda por número de pedido o cliente, sin tildes ni mayúsculas. */
export function matchesSearch(w: { orderNumber: number; customerName: string }, query: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const q = norm(query).replace(/^#/, '');
  return !q || String(w.orderNumber).includes(q) || norm(w.customerName).includes(q);
}

/** Estado de las otras áreas del pedido, para la tarjeta: «Vidrio listo». */
export function otherAreasText(w: WorkshopWorkOrder): string | null {
  const labels: Record<string, Record<WorkshopStatus, string>> = {
    VIDRIO: { PENDIENTE: 'Vidrio en espera', EN_PROCESO: 'Vidrio en corte', LISTO: 'Vidrio listo' },
    ALUMINIO: { PENDIENTE: 'Aluminio en espera', EN_PROCESO: 'Aluminio en corte', LISTO: 'Aluminio listo' },
    MOSTRADOR: { PENDIENTE: 'Accesorios por preparar', EN_PROCESO: 'Preparando accesorios', LISTO: 'Accesorios listos' },
  };
  const parts = w.otherAreas.map(o => labels[o.area]?.[o.status]).filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** La hoja de retales actual (offcut-sheet) espera la comanda con la forma de GET /work-orders. */
export function toLegacyWorkOrder(w: WorkshopWorkOrder): LegacyWorkOrder {
  return { id: w.id, orderId: w.orderId, orderNumber: w.orderNumber, customerName: w.customerName, createdAt: w.createdAt, area: w.area, status: 'LISTO',
    lines: w.lines.map(l => ({ code: l.code, name: materialName(l), quantity: l.quantity, widthMm: l.widthMm, heightMm: l.heightMm,
      aluminum: l.aluminum ? { ...l.aluminum, offcutOwner: l.aluminum.offcutOwner ?? 'CLIENTE' } : null, glass: l.glass })) };
}
