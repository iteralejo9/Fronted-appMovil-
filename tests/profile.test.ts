import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { parseProfile, roleLabel } from '../src/profile.ts';

test('perfil y rol son datos de presentación validados', () => {
  assert.deepEqual(parseProfile({ userId: '1', name: 'Ana', email: 'a@example.test' }), { userId: '1', name: 'Ana', email: 'a@example.test' });
  assert.equal(parseProfile({ userId: '1', name: 'Ana' }), null);
  assert.equal(roleLabel({ roleLabel: 'Bodega – Vidrio' }), 'Bodega – Vidrio');
  assert.equal(roleLabel({ roleLabel: null }), null);
});
