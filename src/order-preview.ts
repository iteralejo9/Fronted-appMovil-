import { ApiError } from './session.ts';
import type { Line } from './orders.ts';

export type PreviewLine = { position: number; productId: string; areaM2: string | null; lineTotal: string; aluminum: null | { barsNeeded: number; offcutOwner: 'CLIENTE' | 'NEGOCIO'; bars: { cutsMm: number[]; offcutMm: number }[] } };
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
    if (line.aluminum !== null && (!line.aluminum || !Number.isInteger(line.aluminum.barsNeeded) || line.aluminum.barsNeeded < 1 || !['CLIENTE', 'NEGOCIO'].includes(line.aluminum.offcutOwner) || !Array.isArray(line.aluminum.bars) || line.aluminum.bars.length !== line.aluminum.barsNeeded || line.aluminum.bars.some(b => !b || !dimension(b.offcutMm) || !Array.isArray(b.cutsMm) || !b.cutsMm.every(dimension)))) throw Error('Respuesta inválida');
  }
  return p;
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
