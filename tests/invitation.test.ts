import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { acceptInvitation, invitationRejected, validInvitationCode } from '../src/invitation.ts';
import { ApiError, NetworkError, SessionEnded } from '../src/session.ts';

test('validación de código base64url', () => {
  assert.equal(validInvitationCode('a'.repeat(43)), true);
  assert.equal(validInvitationCode('_-'.repeat(21) + 'a'), true);
  assert.equal(validInvitationCode('a'.repeat(42)), false);
  assert.equal(validInvitationCode('a'.repeat(42) + '+'), false);
});
test('aceptación autenticada se envía una sola vez con el contrato', async () => {
  let calls = 0;
  assert.equal(await acceptInvitation(async (path, init) => { calls++; assert.equal(path, '/invitations/accept'); assert.equal(init.method, 'POST'); assert.deepEqual(JSON.parse(String(init.body)), { code: 'a'.repeat(43) }); return {}; }, 'a'.repeat(43)), 'accepted');
  assert.equal(calls, 1);
});
test('errores no causan reenvío y se clasifican sin motivos inventados', async () => {
  for (const [error, expected] of [[new ApiError(400, 'detalle privado'), 'rejected'], [new ApiError(429, ''), 'rate-limit'], [new ApiError(401, ''), 'session'], [new SessionEnded(), 'session'], [new NetworkError(), 'uncertain'], [new ApiError(500, ''), 'uncertain'], [new Error(), 'uncertain']] as const) {
    let calls = 0;
    assert.equal(await acceptInvitation(async () => { calls++; throw error; }, 'a'.repeat(43)), expected);
    assert.equal(calls, 1);
  }
  assert.match(invitationRejected, /inválido, vencido, usado o de otro correo/);
});
