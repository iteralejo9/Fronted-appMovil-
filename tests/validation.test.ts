import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { normalizeEmail, validEmail, validName, validEcuadorPhone, passwordChecks, passwordStrength } from '../src/validation.ts';

test('correo normalizado y sin espacios internos', () => {
  assert.equal(normalizeEmail('  A@Ejemplo.COM '), 'a@ejemplo.com');
  assert.equal(validEmail('  A@Ejemplo.COM '), true);
  assert.equal(validEmail('a b@ejemplo.com'), false);
  assert.equal(validEmail('a@b@ejemplo.com'), false);
  assert.equal(validEmail('a@@ejemplo.com'), false);
  assert.equal(validEmail('@ejemplo.com'), false);
  assert.equal(normalizeEmail(' A B@Ejemplo.com '), 'a b@ejemplo.com');
});
test('contraseña de registro cumple todos los requisitos', () => {
  assert.ok(passwordChecks('Ejemplo1!').every(Boolean));
  assert.ok(passwordChecks('ejemplo1').every(Boolean));
  assert.ok(passwordChecks('EJEMPLO1').every(Boolean));
  assert.ok(!passwordChecks('abcdefgh').every(Boolean));
  assert.ok(!passwordChecks('a1xxxxx').every(Boolean));
  assert.ok(passwordChecks('a1xxxxxx').every(Boolean));
  assert.ok(passwordChecks('a1'+'x'.repeat(126)).every(Boolean));
  assert.ok(!passwordChecks('a1'+'x'.repeat(127)).every(Boolean));
  assert.equal(passwordStrength('abc'), 'Débil'); assert.equal(passwordStrength('ejemplo1'), 'Media'); assert.equal(passwordStrength('ejemplo12345!'), 'Fuerte');
});
test('nombres y teléfono opcional ecuatoriano', () => {
  assert.ok(validName('María José')); assert.ok(validName('123')); assert.ok(!validName('')); assert.ok(!validName('a'.repeat(101)));
  assert.ok(validEcuadorPhone('')); assert.ok(validEcuadorPhone('0991234567')); assert.ok(validEcuadorPhone('+593991234567'));
  assert.ok(!validEcuadorPhone('123')); assert.ok(validEcuadorPhone('099 123 4567')); assert.ok(validEcuadorPhone('+593 99 123 4567')); assert.ok(!validEcuadorPhone('022345678'));
});
