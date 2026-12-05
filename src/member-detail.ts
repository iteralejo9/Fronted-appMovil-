export type MemberRole = { id: string; name: string; systemKey: string | null };
export type MemberArea = { id: string; name: string; systemKey: string; status: 'ACTIVE' | 'DISABLED'; roles: MemberRole[] };
export type MemberDetail = {
  companyId: string; membershipId: string; status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  user: { id: string; name: string; status: 'ACTIVE' | 'DISABLED' }; globalRoles: MemberRole[]; areas: MemberArea[];
};
type Request = (path: string) => Promise<unknown>;
const isRole = (r: unknown): r is MemberRole => !!r && typeof r === 'object' && 'id' in r && typeof r.id === 'string' &&
  'name' in r && typeof r.name === 'string' && 'systemKey' in r && (r.systemKey === null || typeof r.systemKey === 'string');

export async function loadMemberDetail(request: Request, companyId: string, membershipId: string, isCurrent: () => boolean): Promise<MemberDetail | null> {
  const value = await request(`/companies/${encodeURIComponent(companyId)}/members/${encodeURIComponent(membershipId)}`);
  if (!isCurrent()) return null;
  if (!value || typeof value !== 'object' || !('companyId' in value) || value.companyId !== companyId ||
    !('membershipId' in value) || value.membershipId !== membershipId || !('status' in value) ||
    typeof value.status !== 'string' || !['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED'].includes(value.status) ||
    !('user' in value) || !value.user || typeof value.user !== 'object' || !('id' in value.user) || typeof value.user.id !== 'string' ||
    !('name' in value.user) || typeof value.user.name !== 'string' || !('status' in value.user) ||
    typeof value.user.status !== 'string' || !['ACTIVE', 'DISABLED'].includes(value.user.status) ||
    !('globalRoles' in value) || !Array.isArray(value.globalRoles) || !value.globalRoles.every(isRole) ||
    !('areas' in value) || !Array.isArray(value.areas) || !value.areas.every(area => area && typeof area.id === 'string' &&
      typeof area.name === 'string' && typeof area.systemKey === 'string' && ['ACTIVE', 'DISABLED'].includes(area.status) &&
      Array.isArray(area.roles) && area.roles.every(isRole))) throw new Error('Respuesta de miembro inválida');
  return value as MemberDetail;
}
