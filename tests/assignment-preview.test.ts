import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { loadAssignmentPreview } from '../src/assignment-preview.ts';
import { ApiError } from '../src/session.ts';

const areas = [
  { id: 'area-a', name: 'Vidrio', systemKey: 'VIDRIO', status: 'ACTIVE' },
  { id: 'area-b', name: 'Aluminio', systemKey: 'ALUMINIO', status: 'ACTIVE' },
  { id: 'area-c', name: 'Caja', systemKey: 'CAJA', status: 'DISABLED' },
];
const context = { companyId: 'empresa-a', permissions: ['areas.read'] };

test('refleja múltiples asignaciones reales sin modificar datos', async () => {
  const paths: string[] = [];
  const result = await loadAssignmentPreview(async path => { paths.push(path); return path.endsWith('/me/access') ? context : areas; }, 'empresa-a', ['area-a', 'area-c'], () => true);
  assert.deepEqual(paths, ['/companies/empresa-a/me/access', '/companies/empresa-a/areas']);
  assert.deepEqual(result, { kind: 'ready', areas: areas.map((area, index) => ({ ...area, assigned: index !== 1 })) });
  assert.equal('assigned' in areas[0]!, false);
});
test('sin permiso no consulta catálogo', async () => {
  let calls = 0;
  const result = await loadAssignmentPreview(async () => { calls++; return { ...context, permissions: [] }; }, 'empresa-a', [], () => true);
  assert.deepEqual(result, { kind: 'denied' });
  assert.equal(calls, 1);
});
test('sin áreas presenta una lista vacía', async () => {
  assert.deepEqual(await loadAssignmentPreview(async path => path.endsWith('/me/access') ? context : [], 'empresa-a', [], () => true), { kind: 'ready', areas: [] });
});
test('descarta catálogo tardío al cambiar empresa o cerrar sesión', async () => {
  let resolve!: (v: unknown) => void;
  const pending = new Promise<unknown>(r => { resolve = r; });
  let current = true;
  const request = loadAssignmentPreview(async path => path.endsWith('/me/access') ? context : pending, 'empresa-a', ['area-a'], () => current);
  await Promise.resolve();
  current = false;
  resolve(areas);
  assert.deepEqual(await request, { kind: 'stale' });
});
test('propaga el rechazo del servidor sin generar selección', async () => {
  await assert.rejects(loadAssignmentPreview(async path => { if (path.endsWith('/me/access')) return context; throw new ApiError(403, ''); }, 'empresa-a', [], () => true), (e: unknown) => e instanceof ApiError && e.status === 403);
});
