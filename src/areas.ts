import { ApiError, NetworkError, SessionEnded } from './session.ts';

export type Area = { id: string; name: string; systemKey: string; status: 'ACTIVE' | 'DISABLED' };
export type AreasResult = { kind: 'ready'; areas: Area[] } | { kind: 'denied' } | { kind: 'stale' };
export type AreasError = 'offline' | 'expired' | 'denied' | 'unavailable' | 'error';
type Request = (path: string) => Promise<unknown>;

export async function loadAreas(request: Request, companyId: string, isCurrent: () => boolean): Promise<AreasResult> {
  const prefix = `/companies/${encodeURIComponent(companyId)}`;
  const context = await request(`${prefix}/me/access`);
  if (!isCurrent()) return { kind: 'stale' };
  if (!context || typeof context !== 'object' || !('companyId' in context) || context.companyId !== companyId ||
      !('permissions' in context) || !Array.isArray(context.permissions) || !context.permissions.every(p => typeof p === 'string')) {
    throw new Error('Respuesta de acceso inválida');
  }
  if (!context.permissions.includes('areas.read')) return { kind: 'denied' };
  const result = await request(`${prefix}/areas`);
  if (!isCurrent()) return { kind: 'stale' };
  if (!Array.isArray(result) || !result.every(area => area && typeof area.id === 'string' && typeof area.name === 'string' &&
    typeof area.systemKey === 'string' && (area.status === 'ACTIVE' || area.status === 'DISABLED'))) {
    throw new Error('Respuesta de áreas inválida');
  }
  return { kind: 'ready', areas: result as Area[] };
}

export function classifyAreasError(error: unknown): AreasError {
  if (error instanceof SessionEnded || (error instanceof ApiError && error.status === 401)) return 'expired';
  if (error instanceof NetworkError) return 'offline';
  if (error instanceof ApiError && error.status === 403) return 'denied';
  if (error instanceof ApiError && (error.status === 404 || error.status === 503)) return 'unavailable';
  return 'error';
}
