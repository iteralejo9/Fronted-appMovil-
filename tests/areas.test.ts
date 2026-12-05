import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { loadAreas, classifyAreasError } from '../src/areas.ts';
import { ApiError, NetworkError, SessionEnded } from '../src/session.ts';

test('consulta contexto y áreas reales de la empresa autorizada', async () => {
  const paths: string[] = [];
  const result = await loadAreas(async path => {
    paths.push(path);
    return path.endsWith('/me/access') ? { companyId: 'empresa-a', permissions: ['areas.read'] } : [{ id: 'area', name: 'Área propia', systemKey: 'VIDRIO', status: 'ACTIVE' }];
  }, 'empresa-a', () => true);
  assert.deepEqual(paths, ['/companies/empresa-a/me/access', '/companies/empresa-a/areas']);
  assert.deepEqual(result, { kind: 'ready', areas: [{ id: 'area', name: 'Área propia', systemKey: 'VIDRIO', status: 'ACTIVE' }] });
});

test('sin areas.read no consulta áreas', async () => {
  let calls = 0;
  const result = await loadAreas(async () => { calls++; return { companyId: 'a', permissions: [] }; }, 'a', () => true);
  assert.deepEqual(result, { kind: 'denied' });
  assert.equal(calls, 1);
});

test('áreas vacías y desactivadas conservan datos del servidor', async () => {
  for (const areas of [[], [{ id: 'i', name: 'Taller', systemKey: 'ALUMINIO', status: 'DISABLED' }]]) {
    const result = await loadAreas(async path => path.endsWith('me/access') ? { companyId: 'a', permissions: ['areas.read'] } : areas, 'a', () => true);
    assert.deepEqual(result, { kind: 'ready', areas });
  }
});

test('ignora respuesta tardía al cambiar empresa o cerrar sesión', async () => {
  let resolve!: (value: unknown) => void;
  const pending = new Promise<unknown>(r => { resolve = r; });
  let current = true, calls = 0;
  const request = loadAreas(async () => { calls++; return pending; }, 'a', () => current);
  current = false;
  resolve({ companyId: 'a', permissions: ['areas.read'] });
  assert.deepEqual(await request, { kind: 'stale' });
  assert.equal(calls, 1);
});

test('ignora lista de áreas tardía', async () => {
  let resolve!: (value: unknown) => void;
  const pending = new Promise<unknown>(r => { resolve = r; });
  let current = true;
  const request = loadAreas(async path => path.endsWith('me/access') ? { companyId: 'a', permissions: ['areas.read'] } : pending, 'a', () => current);
  await Promise.resolve();
  current = false;
  resolve([{ id: 'i', name: 'Anterior', systemKey: 'VIDRIO', status: 'ACTIVE' }]);
  assert.deepEqual(await request, { kind: 'stale' });
});

test('rechaza contexto de otra empresa y respuesta malformada', async () => {
  await assert.rejects(loadAreas(async () => ({ companyId: 'b', permissions: ['areas.read'] }), 'a', () => true));
  await assert.rejects(loadAreas(async path => path.endsWith('me/access') ? { companyId: 'a', permissions: ['areas.read'] } : [{}], 'a', () => true));
});

test('clasifica errores sin confundir módulo no disponible con permiso denegado', () => {
  assert.equal(classifyAreasError(new NetworkError()), 'offline');
  assert.equal(classifyAreasError(new SessionEnded()), 'expired');
  assert.equal(classifyAreasError(new ApiError(401, '')), 'expired');
  assert.equal(classifyAreasError(new ApiError(403, '')), 'denied');
  assert.equal(classifyAreasError(new ApiError(404, '')), 'unavailable');
  assert.equal(classifyAreasError(new ApiError(503, '')), 'unavailable');
  assert.equal(classifyAreasError(new Error()), 'error');
});
