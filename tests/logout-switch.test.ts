import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { Session, SessionEnded, StorageError } from '../src/session.ts';
import { SessionState, LOCAL_CLEANUP_FAILED, SESSION_EXPIRED, type Company } from '../src/session-state.ts';
import { registerAccount } from '../src/registration.ts';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
const json = (v: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
function memoryStore() { let value: string | null = null; return { get: async () => value, set: async (v: string) => { value = v; }, clear: async () => { value = null; }, peek: () => value }; }
const companyA: Company = { id: '00000000-0000-4000-8000-00000000000a', name: 'Empresa A', status: 'ACTIVE', createdAt: '2026-01-01' };

/** Servidor falso: cada login entrega tokens con el correo; registra qué token usa cada consulta. */
function fakeServer(opts: { logout?: () => Promise<Response> } = {}) {
  const seen: { path: string; auth: string | null; body?: string }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input).replace('https://api', '');
    const auth = new Headers(init?.headers).get('Authorization');
    seen.push({ path, auth, body: init?.body ? String(init.body) : undefined });
    if (path === '/auth/login') { const { email } = JSON.parse(String(init!.body)); return json({ accessToken: `access-${email}`, refreshToken: `refresh-${email}` }); }
    if (path === '/auth/logout') return opts.logout ? opts.logout() : json(null, 204);
    if (path === '/companies') return json(auth === 'Bearer access-a@x' ? [companyA] : []);
    return json({});
  }) as typeof fetch;
  return { fetcher, seen };
}

test('cerrar sesión y entrar con otra cuenta: no queda nada de la anterior', async () => {
  const store = memoryStore();
  const { fetcher, seen } = fakeServer();
  const session = new Session('https://api', store, fetcher, 200);
  const state = new SessionState(session);
  await state.login('a@x', 'p');
  state.setCompany(companyA);
  assert.deepEqual(await session.request('/companies'), [companyA]);
  const revisionA = state.revision;

  await state.logout();
  assert.equal(state.getSnapshot().authenticated, false);
  assert.equal(state.getSnapshot().company, null);
  assert.equal(state.getSnapshot().notice, '');
  assert.notEqual(state.revision, revisionA, 'las consultas periódicas de la cuenta anterior deben detenerse');
  assert.equal(session.hasAccess, false);
  assert.equal(store.peek(), '', 'el refresh token guardado se borra');
  await assert.rejects(session.request('/companies'), SessionEnded);

  await state.login('b@x', 'p');
  const after = state.getSnapshot();
  assert.equal(after.authenticated, true);
  assert.equal(after.company, null, 'no hereda la empresa de la cuenta anterior');
  assert.equal(after.notice, '');
  assert.equal(store.peek(), 'refresh-b@x');
  assert.deepEqual(await session.request('/companies'), [], 'la cuenta nueva no ve las empresas de la anterior');
  const afterLogin = seen.slice(seen.findIndex(c => c.path === '/auth/login' && c.body?.includes('b@x')));
  assert.ok(afterLogin.every(c => !c.auth?.includes('a@x')), 'ninguna consulta posterior usa el token anterior');
  assert.ok(seen.some(c => c.path === '/auth/logout' && c.body?.includes('refresh-a@x')), 'se revoca el refresh de la cuenta anterior');
});

test('revocación lenta o fallida en el servidor no bloquea el siguiente inicio de sesión', async () => {
  const store = memoryStore();
  const slow = deferred<Response>();
  const { fetcher } = fakeServer({ logout: () => slow.promise });
  const session = new Session('https://api', store, fetcher, 5_000);
  const state = new SessionState(session);
  await state.login('a@x', 'p');
  state.setCompany(companyA);

  const started = Date.now();
  await state.logout();
  await state.login('b@x', 'p');
  assert.ok(Date.now() - started < 1_000, 'no espera la respuesta del servidor');
  assert.equal(state.getSnapshot().authenticated, true);
  assert.equal(state.getSnapshot().company, null);

  slow.resolve(json({}, 500)); // la revocación de A falla después
  await sleep(10);
  assert.equal(state.getSnapshot().notice, '', 'un resultado tardío de la cuenta anterior no muestra avisos');
  assert.equal(store.peek(), 'refresh-b@x', 'ni toca la sesión nueva');
  assert.equal(session.hasAccess, true);
});

test('pulsar "Cerrar sesión" dos veces y entrar con otra cuenta', async () => {
  const slow = deferred<Response>();
  const { fetcher } = fakeServer({ logout: () => slow.promise });
  const session = new Session('https://api', memoryStore(), fetcher, 5_000);
  const state = new SessionState(session);
  await state.login('a@x', 'p');
  await Promise.all([state.logout(), state.logout()]);
  await state.login('b@x', 'p');
  assert.equal(state.getSnapshot().authenticated, true);
  slow.resolve(json(null, 204));
});

test('si el almacenamiento seguro tardó una vez, se recupera sin reiniciar la app', async () => {
  let value: string | null = null; let slowOnce = false; const writes: string[] = [];
  const store = { get: async () => value, set: async (v: string) => { if (slowOnce && v === '') { slowOnce = false; await sleep(80); } writes.push(v); value = v; }, clear: async () => { value = null; } };
  const { fetcher } = fakeServer();
  const session = new Session('https://api', store, fetcher, 30);
  const state = new SessionState(session);
  await state.login('a@x', 'p');
  slowOnce = true; // la próxima escritura (la del cierre de sesión) tarda más que el plazo
  await state.logout();
  assert.equal(state.getSnapshot().authenticated, false);
  // Mientras la operación lenta no termina, se informa el problema en vez de escribir a ciegas.
  await assert.rejects(state.login('b@x', 'p'), StorageError);
  await sleep(120);
  await state.login('b@x', 'p');
  assert.equal(state.getSnapshot().authenticated, true);
  assert.equal(value, 'refresh-b@x');
});

test('una escritura cuyo plazo venció no se ejecuta después', async () => {
  let value = 'r0'; const release = deferred<void>(); const writes: string[] = [];
  const store = { get: async () => value, set: async (v: string) => { writes.push(v); if (v === '' && writes.length === 1) await release.promise; value = v; }, clear: async () => {} };
  const session = new Session('https://api', store, fakeServer().fetcher, 20);
  await session.logout(); // la primera escritura se queda colgada y vence; la segunda vence esperando en la cola
  release.resolve(); await sleep(30);
  assert.deepEqual(writes, [''], 'la escritura vencida no se ejecutó tarde');
});

test('fallo de la limpieza local se avisa, salvo que ya se haya entrado con otra cuenta', async () => {
  let failClear = true; let value: string | null = null;
  const store = { get: async () => value, set: async (v: string) => { if (v === '' && failClear) throw Error('disco'); value = v; }, clear: async () => {} };
  const session = new Session('https://api', store, fakeServer().fetcher, 200);
  const state = new SessionState(session);
  failClear = false; await state.login('a@x', 'p'); failClear = true;
  await state.logout(); await sleep(5);
  assert.equal(state.getSnapshot().notice, LOCAL_CLEANUP_FAILED);
  assert.equal(session.hasAccess, false, 'aun así no quedan credenciales en memoria');
  failClear = false;
  await state.login('b@x', 'p');
  assert.equal(state.getSnapshot().notice, '');
});

test('sesión vencida: limpia empresa y detiene consultas', async () => {
  const session = new Session('https://api', memoryStore(), fakeServer().fetcher, 200);
  const state = new SessionState(session);
  await state.login('a@x', 'p');
  state.setCompany(companyA);
  const revision = state.revision;
  session.onExpired?.();
  assert.deepEqual({ ...state.getSnapshot(), ready: true }, { ready: true, authenticated: false, company: null, notice: SESSION_EXPIRED, email: undefined });
  assert.notEqual(state.revision, revision);
});

test('cada cambio de cuenta o empresa avisa a la interfaz', async () => {
  const session = new Session('https://api', memoryStore(), fakeServer().fetcher, 200);
  const state = new SessionState(session);
  let calls = 0; const stop = state.subscribe(() => { calls++; });
  await state.login('a@x', 'p'); state.setCompany(companyA); await state.logout();
  stop(); await state.login('b@x', 'p');
  assert.equal(calls, 3);
});

test('registrar A no abre sesión; entrar con B no conserva datos de A', async () => {
  const store = memoryStore(); const { fetcher, seen } = fakeServer();
  const session = new Session('https://api', store, fetcher, 200); const state = new SessionState(session);
  await registerAccount(session, state.getSnapshot().authenticated, 'Cuenta A', 'a@x', 'password');
  assert.equal(session.hasAccess, false); assert.equal(store.peek(), null);
  assert.equal(state.getSnapshot().authenticated, false);
  await state.login('b@x', 'password');
  assert.equal(state.getSnapshot().email, 'b@x'); assert.equal(state.getSnapshot().company, null);
  assert.equal(store.peek(), 'refresh-b@x'); assert.deepEqual(await session.request('/companies'), []);
  assert.equal(seen.find(c => c.path === '/auth/register')?.auth, null);
  assert.equal(seen.at(-1)?.auth, 'Bearer access-b@x');
});

test('cerrar A, registrar C y entrar con B no reutiliza la cuenta anterior', async () => {
  const store = memoryStore(); const { fetcher, seen } = fakeServer();
  const session = new Session('https://api', store, fetcher, 200); const state = new SessionState(session);
  await state.login('a@x', 'password'); state.setCompany(companyA);
  await assert.rejects(registerAccount(session, state.getSnapshot().authenticated, 'C', 'c@x', 'password'), /sesión abierta/);
  await state.logout();
  await registerAccount(session, state.getSnapshot().authenticated, 'C', 'c@x', 'password');
  assert.equal(session.hasAccess, false); assert.equal(store.peek(), '');
  await state.login('b@x', 'password');
  assert.equal(state.getSnapshot().email, 'b@x'); assert.equal(state.getSnapshot().company, null);
  assert.equal(store.peek(), 'refresh-b@x'); assert.deepEqual(await session.request('/companies'), []);
  const start = seen.findIndex(c => c.path === '/auth/login' && c.body?.includes('b@x'));
  assert.ok(seen.slice(start).every(c => !c.auth?.includes('a@x') && !c.auth?.includes('c@x')));
});
