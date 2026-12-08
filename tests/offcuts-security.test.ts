import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { discardWithContext, hasAmbiguousRegistered, pendingForWorkOrder } from '../src/offcuts.ts';

const access = (companyId: string, membershipId: string, manage = true) => ({ companyId, membershipId, permissions: manage ? ['offcuts.manage'] : [], areas: [] });

test('confirmación antigua no hace ninguna solicitud al cambiar contexto', async () => {
  let revision = 1, calls = 0;
  const captured = revision;
  const current = () => revision === captured;
  revision = 2;
  const sent = await discardWithContext(async () => { calls++; return {}; }, 'A', 'miembro-A', 'VIDRIO', 'retal', current);
  assert.equal(sent, false);
  assert.equal(calls, 0);
  const list = readFileSync(new URL('../src/offcuts-list-screen.tsx', import.meta.url), 'utf8');
  assert.ok(list.indexOf('revision=currentContextRevision(),membership=access.membershipId') < list.indexOf("Alert.alert('Descartar retal'"));
  assert.match(list, /discardLock\.current\|\|!current\(\)/);
});

test('no descarta si cambia el contexto durante verificación o cambia membresía', async () => {
  let revision = 1, calls = 0;
  const captured = revision;
  const sent = await discardWithContext(async () => { calls++; revision++; return access('A', 'miembro-A'); }, 'A', 'miembro-A', 'VIDRIO', 'retal', () => revision === captured);
  assert.equal(sent, false);
  assert.equal(calls, 1);
  calls = 0;
  const changedMember = await discardWithContext(async () => { calls++; return access('A', 'miembro-B'); }, 'A', 'miembro-A', 'VIDRIO', 'retal', () => true);
  assert.equal(changedMember, false);
  assert.equal(calls, 1);
  const changedCompany = await discardWithContext(async () => access('B', 'miembro-A'), 'A', 'miembro-A', 'VIDRIO', 'retal', () => true).catch(() => false);
  assert.equal(changedCompany, false);
});

test('verifica permiso actualizado y envía descarte sólo bajo contexto original', async () => {
  const paths: string[] = [];
  const request = async (path: string, init?: RequestInit) => { paths.push(path); return init ? {} : access('A', 'miembro-A'); };
  assert.equal(await discardWithContext(request, 'A', 'miembro-A', 'VIDRIO', 'retal', () => true), true);
  assert.deepEqual(paths, ['/companies/A/me/access', '/companies/A/offcuts/retal/discard']);
  let calls = 0;
  assert.equal(await discardWithContext(async () => { calls++; return access('A', 'miembro-A', false); }, 'A', 'miembro-A', 'VIDRIO', 'retal', () => true), false);
  assert.equal(calls, 1);
});

test('pendiente sólo se recupera en la comanda original y registrados bloquean ambos materiales', () => {
  const path = '/companies/A/work-orders/primera/offcuts';
  assert.equal(pendingForWorkOrder(path, 'A', 'primera'), true);
  assert.equal(pendingForWorkOrder(path, 'A', 'segunda'), false);
  assert.equal(pendingForWorkOrder(path, 'B', 'primera'), false);
  assert.equal(hasAmbiguousRegistered([]), false);
  assert.equal(hasAmbiguousRegistered([{}]), true);
  const sheet = readFileSync(new URL('../src/offcut-sheet.tsx', import.meta.url), 'utf8');
  assert.match(sheet, /recover&&\(!pending\|\|!pendingForWorkOrder/);
  assert.match(sheet, /pendingHere&&<ActionButton/);
  assert.match(sheet, /hasAmbiguousRegistered\(data.registered\)/);
});
