import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { Session } from '../src/session.ts';

// A browser-like fetch rejects an unexpected receiver, unlike Node's fetch.
function browserLikeFetch(this: unknown, _input: string | URL | Request, _init?: RequestInit): Promise<Response> {
  if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
  return Promise.resolve(new Response(JSON.stringify({ accessToken: 'a', refreshToken: 'r' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

test('la sesión llama a fetch sin vincularlo a la instancia', async () => {
  let stored = '';
  const session = new Session('https://test', { get: async () => stored, set: async value => { stored = value; }, clear: async () => { stored = ''; } }, browserLikeFetch as typeof fetch);
  await session.login('e@example.invalid', 'x');
  assert.equal(stored, 'r');
});

test('el fetch global predeterminado también conserva un receptor válido', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = browserLikeFetch as typeof fetch;
  try {
    let stored = '';
    const session = new Session('https://test', { get: async () => stored, set: async value => { stored = value; }, clear: async () => { stored = ''; } });
    await session.login('e@example.invalid', 'x');
    assert.equal(stored, 'r');
  } finally {
    globalThis.fetch = original;
  }
});
