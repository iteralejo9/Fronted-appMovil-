import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { loadMemberDetail } from '../src/member-detail.ts';
import { classifyTeamError } from '../src/team.ts';
import { ApiError, NetworkError, SessionEnded } from '../src/session.ts';

const fixture = { companyId: 'empresa-a', membershipId: 'miembro-a', status: 'ACTIVE', user: { id: 'usuario', name: 'Ejemplo', status: 'ACTIVE' },
  globalRoles: [{ id: 'rol', name: 'Operador', systemKey: null }],
  areas: [{ id: 'area', name: 'Vidrio', systemKey: 'VIDRIO', status: 'ACTIVE', roles: [{ id: 'rol', name: 'Operador', systemKey: null }] }] };

test('consulta detalle y conserva roles y áreas reales', async () => {
  let path = '';
  const result = await loadMemberDetail(async p => { path = p; return fixture; }, 'empresa-a', 'miembro-a', () => true);
  assert.equal(path, '/companies/empresa-a/members/miembro-a');
  assert.deepEqual(result, fixture);
});
test('acepta ausencia de asignaciones y áreas sin roles', async () => {
  const empty = { ...fixture, globalRoles: [], areas: [{ ...fixture.areas[0], roles: [] }] };
  assert.deepEqual(await loadMemberDetail(async () => empty, 'empresa-a', 'miembro-a', () => true), empty);
});
test('rechaza detalle de otra empresa o miembro y contratos malformados', async () => {
  for (const bad of [{ ...fixture, companyId: 'empresa-b' }, { ...fixture, membershipId: 'miembro-b' }, { ...fixture, areas: [{ ...fixture.areas[0], roles: [{}] }] }]) {
    await assert.rejects(loadMemberDetail(async () => bad, 'empresa-a', 'miembro-a', () => true));
  }
});
test('descarta respuesta tardía al cambiar empresa o cerrar sesión', async () => {
  let resolve!: (value: unknown) => void;
  const pending = new Promise<unknown>(r => { resolve = r; });
  let current = true;
  const result = loadMemberDetail(async () => pending, 'empresa-a', 'miembro-a', () => current);
  current = false; resolve(fixture);
  assert.equal(await result, null);
});
test('errores de permisos, conexión y sesión se representan sin divulgar datos', () => {
  assert.equal(classifyTeamError(new ApiError(403, '')), 'denied');
  assert.equal(classifyTeamError(new ApiError(404, '')), 'unavailable');
  assert.equal(classifyTeamError(new NetworkError()), 'offline');
  assert.equal(classifyTeamError(new SessionEnded()), 'expired');
});
