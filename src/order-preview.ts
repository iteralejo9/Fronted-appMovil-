import { ApiError } from './session.ts';
import type { Glass, Line } from './orders.ts';

export type PreviewLine = { position: number; productId: string; widthMm?: number | null; heightMm?: number | null; areaM2: string | null; unitPrice?: string; lineTotal: string; glass?: Glass | null; aluminum: null | { chargeMode?: 'BARRA_COMPLETA' | 'POR_METRO' | 'POR_PIEZA'; fullPieces?: number; halfPieces?: number; barsNeeded: number; offcutOwner: 'CLIENTE' | 'NEGOCIO'; bars: { cutsMm: number[]; offcutMm: number; usedMm?: number; piece?: 'PIEZA' | 'MEDIA_PIEZA'; paidLengthMm?: number; customerOffcutMm?: number }[] } };
export type Preview = { currency: string; total: string; lines: PreviewLine[] };
type Request = (path: string, init: RequestInit) => Promise<unknown>;
const money = (v: unknown): v is string => typeof v === 'string' && /^\d+\.\d{2}$/.test(v);
const dimension = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export function parsePreview(value: unknown, submitted: Line[]): Preview {
  if (!value || typeof value !== 'object') throw Error('Respuesta inválida');
  const p = value as Preview;
  if (typeof p.currency !== 'string' || !/^[A-Z]{3}$/.test(p.currency) || !money(p.total) || !Array.isArray(p.lines) || p.lines.length !== submitted.length) throw Error('Respuesta inválida');
  const seen = new Set<number>();
  for (const line of p.lines) {
    if (!line || !Number.isInteger(line.position) || line.position < 0 || line.position >= submitted.length || seen.has(line.position) || submitted[line.position].productId !== line.productId || !money(line.lineTotal) || !(line.areaM2 === null || typeof line.areaM2 === 'string' && /^\d+\.\d{4}$/.test(line.areaM2))) throw Error('Respuesta inválida');
    seen.add(line.position);
    if (line.unitPrice !== undefined && (typeof line.unitPrice !== 'string' || !/^\d+\.\d{4}$/.test(line.unitPrice))) throw Error('Respuesta inválida');
    if ([line.widthMm, line.heightMm].some(v => v !== undefined && v !== null && (!dimension(v) || v === 0))) throw Error('Respuesta inválida');
    if (line.aluminum !== null && (!line.aluminum || !Number.isInteger(line.aluminum.barsNeeded) || line.aluminum.barsNeeded < 1 || !['CLIENTE', 'NEGOCIO'].includes(line.aluminum.offcutOwner) || !Array.isArray(line.aluminum.bars) || line.aluminum.bars.length !== line.aluminum.barsNeeded || line.aluminum.bars.some(b => !b || !dimension(b.offcutMm) || !Array.isArray(b.cutsMm) || !b.cutsMm.every(dimension)))) throw Error('Respuesta inválida');
    if (line.glass !== undefined && line.glass !== null && (!line.glass || !['CORTE_A_MEDIDA','PLANCHA_COMPLETA','MEDIA_PLANCHA'].includes(line.glass.saleMode))) throw Error('Respuesta inválida');
    if (line.aluminum) {
      const a = line.aluminum;
      if ((a.chargeMode !== undefined && !['BARRA_COMPLETA','POR_METRO','POR_PIEZA'].includes(a.chargeMode)) || (a.fullPieces !== undefined && !dimension(a.fullPieces)) || (a.halfPieces !== undefined && !dimension(a.halfPieces)) || a.bars.some(b => (b.piece !== undefined && !['PIEZA','MEDIA_PIEZA'].includes(b.piece)) || (b.paidLengthMm !== undefined && !dimension(b.paidLengthMm)) || (b.customerOffcutMm !== undefined && !dimension(b.customerOffcutMm)))) throw Error('Respuesta inválida');
      if (a.chargeMode === 'POR_PIEZA' && a.bars.some(b => !['PIEZA','MEDIA_PIEZA'].includes(b.piece ?? '') || !dimension(b.paidLengthMm) || b.paidLengthMm === 0 || !dimension(b.customerOffcutMm))) throw Error('Respuesta inválida');
    }
  }
  return p;
}

/** Sólo dimensiones confirmadas por la vista previa; nunca deducir media plancha. */
export function previewSheetSize(line?: PreviewLine): { widthMm: number; heightMm: number } | null {
  return line && typeof line.widthMm === 'number' && line.widthMm > 0 && typeof line.heightMm === 'number' && line.heightMm > 0 ? { widthMm: line.widthMm, heightMm: line.heightMm } : null;
}

/** No interpretar el retal físico como sobrante pagado si faltan datos de pieza. */
export function barDisplay(chargeMode: string | undefined, bar: { offcutMm: number; piece?: string; paidLengthMm?: number; customerOffcutMm?: number }) {
  const isPiece = chargeMode === 'POR_PIEZA' || !!bar.piece;
  const complete = !isPiece || (!!bar.piece && bar.paidLengthMm !== undefined && bar.customerOffcutMm !== undefined);
  return { isPiece, complete, remainder: isPiece ? bar.customerOffcutMm : bar.offcutMm };
}

// Límite conservador compartido por todas las vistas previas de esta instancia de la app.
let sent: number[] = [];
let cooldownUntil = 0;
export async function orderPreview(request: Request, company: string, lines: Line[], now = Date.now()): Promise<Preview> {
  sent = sent.filter(t => now - t < 60_000);
  if (now < cooldownUntil || sent.length >= 110) throw new ApiError(429, 'Espera un momento para calcular.');
  sent.push(now);
  try {
    const value = await request(`/companies/${encodeURIComponent(company)}/orders/preview`, { method: 'POST', body: JSON.stringify({ lines }) });
    return parsePreview(value, lines);
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) cooldownUntil = Date.now() + 60_000;
    throw error;
  }
}
export function previewError(error: unknown): { kind: 'field' | 'error'; message: string } {
  if (error instanceof ApiError && error.status === 400) {
    if (/^El corte de \d+ mm supera la barra de \d+ mm$/.test(error.message)) return { kind: 'field', message: 'Ese corte es más largo que la barra.' };
    return { kind: 'field', message: 'Revisa las medidas, cortes y cantidad.' };
  }
  if (error instanceof ApiError && error.status === 429) return { kind: 'error', message: 'Espera un momento para calcular.' };
  return { kind: 'error', message: 'No se pudo calcular' };
}

/** Cancela la espera y descarta tanto éxitos como errores de una petición anterior. */
export function schedulePreview(run: () => Promise<Preview>, success: (value: Preview) => void, failure: (error: unknown) => void, delay = 500): () => void {
  let active = true;
  const timer = setTimeout(() => { void run().then(value => { if (active) success(value); }, error => { if (active) failure(error); }); }, delay);
  return () => { active = false; clearTimeout(timer); };
}
