import { ApiError, NetworkError, SessionEnded } from './session.ts';

export type TeamMember = {
  id: string;
  status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  user: { id: string; name: string; status: 'ACTIVE' | 'DISABLED' };
};
export type TeamError = 'offline' | 'expired' | 'denied' | 'unavailable' | 'error';
export type TeamResult =
  | { kind: 'ready'; members: TeamMember[]; membershipId: string; owner: boolean }
  | { kind: 'denied' }
  | { kind: 'stale' };
type Request = (path: string) => Promise<unknown>;

export async function loadTeam(request: Request, companyId: string, isCurrent: () => boolean): Promise<TeamResult> {
  const prefix = `/companies/${encodeURIComponent(companyId)}`;
  const context = await request(`${prefix}/me/access`);
  if (!isCurrent()) return { kind: 'stale' };
  if (!context || typeof context !== 'object' || !('companyId' in context) || context.companyId !== companyId ||
    !('membershipId' in context) || typeof context.membershipId !== 'string' || !context.membershipId ||
    !('owner' in context) || typeof context.owner !== 'boolean' || !('permissions' in context) ||
    !Array.isArray(context.permissions) || !context.permissions.every(p => typeof p === 'string')) {
    throw new Error('Respuesta de acceso inválida');
  }
  if (!context.permissions.includes('members.read')) return { kind: 'denied' };
  const result = await request(`${prefix}/members`);
  if (!isCurrent()) return { kind: 'stale' };
  if (!Array.isArray(result) || !result.every(member => member && typeof member.id === 'string' &&
    ['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED'].includes(member.status) && member.user &&
    typeof member.user.id === 'string' && typeof member.user.name === 'string' &&
    ['ACTIVE', 'DISABLED'].includes(member.user.status))) {
    throw new Error('Respuesta de equipo inválida');
  }
  return { kind: 'ready', members: result as TeamMember[], membershipId: context.membershipId, owner: context.owner };
}

export function classifyTeamError(error: unknown): TeamError {
  if (error instanceof SessionEnded || (error instanceof ApiError && error.status === 401)) return 'expired';
  if (error instanceof NetworkError) return 'offline';
  if (error instanceof ApiError && error.status === 403) return 'denied';
  if (error instanceof ApiError && (error.status === 404 || error.status === 503)) return 'unavailable';
  return 'error';
}
