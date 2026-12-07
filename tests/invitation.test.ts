import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { acceptInvitation, invitationBadFormat, invitationInputNote, invitationRejected, normalizeInvitationInput, validInvitationCode } from '../src/invitation.ts';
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
  assert.match(invitationRejected, /Verifica que hayas entrado con el mismo correo al que se envió la invitación\./);
});

const CODE = 'AbC_-123' + 'x'.repeat(35); // 43 caracteres base64url, como los del servidor
const panelLink = (origin: string, code: string) => `${origin}/invitacion?codigo=${encodeURIComponent(code)}`; // igual que el panel

test('quita todos los espacios, saltos de línea y caracteres invisibles', () => {
  for (const pasted of [`  ${CODE}  `, `${CODE.slice(0, 20)} ${CODE.slice(20)}`, `${CODE.slice(0, 10)}\n${CODE.slice(10, 30)}\r\n${CODE.slice(30)}\t`, `​${CODE}﻿`, `${CODE.slice(0, 5)} ${CODE.slice(5)}`]) {
    const { code, fromLink } = normalizeInvitationInput(pasted);
    assert.equal(code, CODE, JSON.stringify(pasted));
    assert.equal(fromLink, false);
    assert.equal(validInvitationCode(code), true);
  }
});

test('acepta el enlace que copia el panel, aunque llegue partido', () => {
  for (const pasted of [panelLink('http://localhost:5173', CODE), panelLink('https://panel.example.invalid', CODE) + '&x=1',
    `Únete aquí: ${panelLink('http://localhost:5173', CODE)}`, panelLink('http://localhost:5173', CODE).replace('codigo=', 'codigo=\n'),
    `http://localhost:5173/invitacion?CODIGO=${CODE}#arriba`]) {
    const { code, fromLink } = normalizeInvitationInput(pasted);
    assert.equal(code, CODE, pasted);
    assert.equal(fromLink, true);
    assert.equal(invitationInputNote(pasted), 'Enlace reconocido: se usará el código que contiene.');
  }
  assert.equal(invitationInputNote(CODE), '', 'con el código suelto no hace falta nota');
});

test('formato no válido: mensaje distinto del rechazo del servidor', () => {
  for (const pasted of [CODE.slice(1), CODE + 'z', `${CODE.slice(1)}+`, 'http://localhost:5173/invitacion?codigo=', 'http://localhost:5173/invitacion', 'hola']) {
    assert.equal(validInvitationCode(normalizeInvitationInput(pasted).code), false, pasted);
    assert.equal(invitationInputNote(pasted), '');
  }
  assert.notEqual(invitationBadFormat, invitationRejected);
  assert.doesNotMatch(invitationBadFormat, /vencido|otro correo/);
});

test('un enlace con escapes inválidos no rompe la pantalla', () => {
  assert.doesNotThrow(() => normalizeInvitationInput('http://x/invitacion?codigo=%E0%A4%A'));
  assert.equal(validInvitationCode(normalizeInvitationInput('http://x/invitacion?codigo=%E0%A4%A').code), false);
});
