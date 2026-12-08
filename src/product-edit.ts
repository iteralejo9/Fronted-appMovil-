import { ApiError } from './session.ts';
import { cmToMm, parseThicknessMm, positivePrice, validPrice, type Product } from './inventory.ts';

export type EditDraft = { name: string; salePrice: string; sheetPrice: string; costPrice: string; status: Product['status']; thicknessMm: string; widthMm: string; heightMm: string; lengthMm: string; color: string; finish: string; profileType: string; aluminumChargeMode: string };
const cm = (value: number | string | null) => value === null ? '' : String(Number(value) / 10);
export function editDraft(p: Product): EditDraft {
  return { name: p.name, salePrice: p.salePrice, sheetPrice: p.sheetPrice ?? '', costPrice: p.costPrice ?? '', status: p.status, thicknessMm: p.thicknessMm === null ? '' : String(Number(p.thicknessMm)).replace('.', ','), widthMm: cm(p.widthMm), heightMm: cm(p.heightMm), lengthMm: cm(p.lengthMm), color: p.color ?? '', finish: p.finish ?? '', profileType: p.profileType ?? '', aluminumChargeMode: p.aluminumChargeMode ?? '' };
}
export function editBody(p: Product, draft: EditDraft, costAllowed: boolean): Record<string, string | number | null> {
  const original = editDraft(p), body: Record<string, string | number | null> = {};
  if (p.category === 'GLASS' && draft.sheetPrice !== original.sheetPrice) {
    const v = draft.sheetPrice.trim().replace(',', '.');
    if (v && !validPrice(v)) throw Error('Revisa el precio de plancha.');
    body.sheetPrice = v || null;
  }
  if (draft.name !== original.name) { const v = draft.name.trim(); if (!v || v.length > 160) throw Error('Revisa el nombre.'); body.name = v; }
  for (const key of ['salePrice', 'costPrice'] as const) {
    if (key === 'costPrice' && (!costAllowed || !Object.hasOwn(p, 'costPrice'))) continue;
    if (draft[key] === original[key]) continue;
    const v = draft[key].trim().replace(',', '.');
    if (key === 'costPrice' && !v) { body[key] = null; continue; }
    if (!positivePrice(v)) throw Error('Indica un precio mayor que cero.');
    body[key] = v;
  }
  for (const key of ['thicknessMm', 'widthMm', 'heightMm', 'lengthMm'] as const) {
    if (draft[key] === original[key]) continue;
    if (!draft[key].trim()) { if (key === 'lengthMm' && p.category === 'ALUMINUM') throw Error('El largo de barra es obligatorio.'); body[key] = null; continue; }
    const v = key === 'thicknessMm' ? parseThicknessMm(draft[key]) : cmToMm(draft[key]);
    if (!v) throw Error(key === 'thicknessMm' ? 'Indica milímetros positivos con hasta tres decimales.' : 'Revisa las medidas en centímetros.');
    body[key] = key === 'thicknessMm' ? v : Number(v);
  }
  for (const key of ['color', 'finish', 'profileType'] as const) {
    if (draft[key] === original[key]) continue;
    const v = draft[key].trim(); if (v.length > 80) throw Error('Revisa los atributos.'); body[key] = v || null;
  }
  if (draft.status !== original.status) body.status = draft.status;
  if (p.category === 'ALUMINUM' && draft.aluminumChargeMode !== original.aluminumChargeMode) {
    if (!['POR_METRO', 'BARRA_COMPLETA', 'POR_PIEZA'].includes(draft.aluminumChargeMode)) throw Error('Selecciona la forma de cobro.');
    if (draft.aluminumChargeMode === 'POR_METRO' && p.unit !== 'METER' || draft.aluminumChargeMode !== 'POR_METRO' && !['UNIT', 'METER'].includes(p.unit)) throw Error('La forma de cobro no coincide con la unidad.');
    body.aluminumChargeMode = draft.aluminumChargeMode;
  }
  return body;
}
export function editFieldError(p: Product, draft: EditDraft, key: keyof EditDraft, costAllowed: boolean): string {
  const single = { ...editDraft(p), [key]: draft[key] };
  try { editBody(p, single, costAllowed); return ''; }
  catch (error) { return error instanceof Error ? error.message : 'Revisa este campo.'; }
}

type LockStore = { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; clear(key: string): Promise<void> };
const running = new Set<string>();
/** Persist before dispatch. Unknown outcomes remain locked across screen changes and restarts. */
export async function submitEdit(store: LockStore, key: string, request: () => Promise<unknown>, current: () => boolean): Promise<'done' | 'stale' | 'locked'> {
  if (running.has(key)) return 'locked';
  running.add(key);
  try {
    if (await store.get(key)) return 'locked';
    if (!current()) return 'stale';
    await store.set(key, 'pending');
    if (!current()) { await store.clear(key); return 'stale'; }
    try {
      await request();
      await store.clear(key);
      return current() ? 'done' : 'stale';
    } catch (error) {
      if (error instanceof ApiError && [400, 401, 403, 404].includes(error.status)) await store.clear(key);
      throw error;
    }
  } finally { running.delete(key); }
}
