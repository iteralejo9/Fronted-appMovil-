import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { loadTeam, classifyTeamError } from '../src/team.ts';
import { ApiError, NetworkError, SessionEnded } from '../src/session.ts';

const context = { companyId: 'empresa-a', membershipId: 'miembro-a', owner: true, permissions: ['members.read'] };
const member = { id: 'miembro-a', status: 'ACTIVE', user: { id: 'usuario-a', name: 'Nombre de prueba', status: 'ACTIVE' } };

test('consulta el contexto y el equipo real con datos y propietario del contexto', async () => {
  const paths: string[] = [];
  const result = await loadTeam(async path => { paths.push(path); return path.endsWith('/me/access') ? context : [member]; }, 'empresa-a', () => true);
  assert.deepEqual(paths, ['/companies/empresa-a/me/access', '/companies/empresa-a/members']);
  assert.deepEqual(result, { kind: 'ready', members: [member], membershipId: 'miembro-a', owner: true });
});

test('no consulta miembros sin permiso', async () => {
  let calls = 0;
  const result = await loadTeam(async () => { calls++; return { ...context, permissions: [] }; }, 'empresa-a', () => true);
  assert.deepEqual(result, { kind: 'denied' });
  assert.equal(calls, 1);
});

test('acepta lista vacía y conserva el indicador de propietario falso', async () => {
  const result = await loadTeam(async path => path.endsWith('me/access') ? { ...context, owner: false } : [], 'empresa-a', () => true);
  assert.deepEqual(result, { kind: 'ready', members: [], membershipId: 'miembro-a', owner: false });
});

test('descarta contexto tardío y no solicita miembros tras cambio de empresa', async () => {
  let resolve!: (value: unknown) => void;
  const pending = new Promise<unknown>(r => { resolve = r; });
  let current = true, calls = 0;
  const request = loadTeam(async () => { calls++; return pending; }, 'empresa-a', () => current);
  current = false;
  resolve(context);
  assert.deepEqual(await request, { kind: 'stale' });
  assert.equal(calls, 1);
});

test('descarta miembros tardíos después de cerrar sesión o cambiar empresa', async () => {
  let resolve!: (value: unknown) => void;
  const pending = new Promise<unknown>(r => { resolve = r; });
  let current = true;
  const request = loadTeam(async path => path.endsWith('me/access') ? context : pending, 'empresa-a', () => current);
  await Promise.resolve();
  current = false;
  resolve([member]);
  assert.deepEqual(await request, { kind: 'stale' });
});

test('rechaza datos malformados y contexto de otra empresa', async () => {
  await assert.rejects(loadTeam(async () => ({ ...context, companyId: 'empresa-b' }), 'empresa-a', () => true));
  await assert.rejects(loadTeam(async () => ({ ...context, owner: 'true' }), 'empresa-a', () => true));
  await assert.rejects(loadTeam(async path => path.endsWith('me/access') ? context : [{ ...member, user: null }], 'empresa-a', () => true));
});

test('clasifica rechazos, desconexión y expiración sin tratar 404 como permiso denegado', () => {
  assert.equal(classifyTeamError(new NetworkError()), 'offline');
  assert.equal(classifyTeamError(new SessionEnded()), 'expired');
  assert.equal(classifyTeamError(new ApiError(401, '')), 'expired');
  assert.equal(classifyTeamError(new ApiError(403, '')), 'denied');
  assert.equal(classifyTeamError(new ApiError(404, '')), 'unavailable');
  assert.equal(classifyTeamError(new ApiError(503, '')), 'unavailable');
  assert.equal(classifyTeamError(new Error()), 'error');
});
