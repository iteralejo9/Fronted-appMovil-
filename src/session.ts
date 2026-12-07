export type Tokens = { accessToken: string; refreshToken: string };
export type Store = { get(): Promise<string | null>; set(value: string): Promise<void>; clear(): Promise<void> };
export class ApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export class NetworkError extends Error { constructor() { super('Sin conexión con el servidor. Comprueba tu red.'); } }
export class TimeoutError extends NetworkError { constructor() { super(); this.message = 'El servidor tardó demasiado en responder. Comprueba la conexión e inténtalo de nuevo.'; } }
export class SessionEnded extends Error { constructor() { super('La sesión terminó. Inicia sesión nuevamente.'); } }
export class StorageError extends Error { constructor() { super('El almacenamiento seguro no responde. Cierra y vuelve a abrir la aplicación.'); } }
export class Session {
  private access: string | null = null;
  private generation = 0;
  private rotating: Promise<string | null> | null = null;
  private loggingOut: Promise<void> | null = null;
  private logoutResult: Promise<{local: boolean; remote: boolean}> | null = null;
  private loggingIn: Promise<void> | null = null;
  private refreshCandidate: string | null = null;
  private storageQueue: Promise<void> = Promise.resolve();
  private storageUnavailable = false;
  private storage<T>(operation: () => Promise<T>, generation?: number): Promise<T> {
    if (this.storageUnavailable) return Promise.reject(new StorageError());
    let timedOut = false;
    // Una operación cuyo plazo venció ya se informó como fallida: nunca se ejecuta después.
    const task = this.storageQueue.then(async () => { if (timedOut) throw new StorageError(); if (generation !== undefined && generation !== this.generation) throw new SessionEnded(); return operation(); });
    // Mantener la cola ligada a la operación nativa real; nunca iniciar una escritura nueva tras un timeout ambiguo.
    this.storageQueue = task.then(() => undefined, () => undefined).then(() => {
      // La operación lenta terminó de verdad: la cola vuelve a estar libre y en orden, así que el almacenamiento
      // se puede usar de nuevo sin reiniciar la app. Si nunca termina, sigue bloqueado.
      if (timedOut) this.storageUnavailable = false;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { timedOut = true; this.storageUnavailable = true; reject(new StorageError()); }, this.timeoutMs); });
    return Promise.race([task, timeout]).finally(() => { if (timer) clearTimeout(timer); });
  }
  private base: string; private store: Store; private fetcher: typeof fetch; private timeoutMs: number;
  onExpired: (() => void) | null = null;
  constructor(base: string, store: Store, fetcher: typeof fetch = fetch, timeoutMs = 15000) { this.base = base; this.store = store; this.fetcher = (input, init) => fetcher(input, init); this.timeoutMs = timeoutMs; }
  private async raw(path: string, init: RequestInit = {}) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { reject(new TimeoutError()); controller.abort(); }, this.timeoutMs); });
    const request = async () => {
      let res: Response;
      try { res = await this.fetcher(this.base + path, { ...init, signal: controller.signal, headers: { 'Content-Type': 'application/json', ...init.headers } }); }
      catch { throw new NetworkError(); }
      if (!res.ok) {
        if (res.status === 400 && /^\/companies\/[^/]+\/orders\/preview$/.test(path)) {
          try { const body: unknown = await res.json(); if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string' && body.message.length <= 300) throw new ApiError(400, body.message); } catch (error) { if (error instanceof ApiError) throw error; }
        }
        throw new ApiError(res.status, res.status === 401 ? 'Credenciales o sesión inválidas.' : res.status === 429 ? 'Demasiados intentos. Espera e inténtalo de nuevo.' : 'No se pudo completar la solicitud.');
      }
      try { return res.status === 204 ? null : await res.json(); } catch { throw new Error('El servidor devolvió una respuesta inválida.'); }
    };
    try { return await Promise.race([request(), timeout]); } finally { if (timer) clearTimeout(timer); }
  }
  public post(path: string, body: object) { return this.raw(path, { method: 'POST', body: JSON.stringify(body) }); }
  async login(email: string, password: string) {
    if (this.loggingIn) throw new Error('Ya hay un inicio de sesión en curso.');
    const operation = this.performLogin(email, password);
    this.loggingIn = operation;
    try { await operation; } finally { if (this.loggingIn === operation) this.loggingIn = null; }
  }
  private async performLogin(email: string, password: string) {
    if (this.loggingOut) await this.loggingOut;
    if (this.access) throw new Error('Cierra la sesión actual antes de iniciar otra.');
    const generation = ++this.generation;
    this.access = null;
    if (this.rotating) { try { await this.rotating; } catch {} }
    if (generation !== this.generation) throw new SessionEnded();
    this.refreshCandidate = null;
    // Invalidate any previous stored session before replacing it.
    await this.storage(() => this.store.set(''), generation);
    if (generation !== this.generation) throw new SessionEnded();
    const tokens: Tokens = await this.post('/auth/login', { email, password });
    this.refreshCandidate = tokens.refreshToken;
    if (generation !== this.generation) throw new SessionEnded();
    try { await this.storage(() => this.store.set(tokens.refreshToken), generation); } catch { try { await this.post('/auth/logout', { refreshToken: tokens.refreshToken }); } catch {} if (generation === this.generation) this.refreshCandidate = null; throw new SessionEnded(); }
    if (generation !== this.generation) throw new SessionEnded();
    this.access = tokens.accessToken;
    this.refreshCandidate = null;
  }
  async restore() { return this.rotate(); }
  async recoverSession() { const token=await this.rotate(); if(!token) throw new SessionEnded(); }
  private async rotate(): Promise<string | null> {
    if (this.rotating) return this.rotating;
    const generation = this.generation;
    const run = async () => {
      this.refreshCandidate = null;
      let old: string | null;
      try { old = await this.storage(() => this.store.get(), generation); }
      catch (error) { if (generation === this.generation && this.access) { this.access = null; this.onExpired?.(); } throw error; }
      if (generation !== this.generation) return null;
      if (!old) { if (this.access) { this.access = null; this.onExpired?.(); } return null; }
      // Tombstone before transmission: even a lost response must never reuse old token.
      try { await this.storage(() => this.store.set(''), generation); } catch (error) { if (generation === this.generation) { this.access = null; this.onExpired?.(); } throw error; }
      if (generation !== this.generation) return null;
      try {
        const tokens: Tokens = await this.post('/auth/refresh', { refreshToken: old });
        this.refreshCandidate = tokens.refreshToken;
        if (generation !== this.generation) return null;
        await this.storage(() => this.store.set(tokens.refreshToken), generation);
        if (generation !== this.generation) return null;
        this.access = tokens.accessToken;
        this.refreshCandidate = null;
        return this.access;
      } catch (error) {
        if (generation === this.generation) {
          this.access = null; try { await this.storage(() => this.store.set(''), generation); } catch {}
          if (generation === this.generation && this.refreshCandidate) { const candidate = this.refreshCandidate; this.refreshCandidate = null; try { await this.post('/auth/logout', { refreshToken: candidate }); } catch {} }
          if (generation === this.generation) this.onExpired?.();
        }
        throw error;
      }
    };
    const promise = run(); this.rotating = promise;
    try { return await promise; } finally { if (this.rotating === promise) this.rotating = null; }
  }
  async request(path: string, init: RequestInit = {}, retryUnauthorized = true) {
    const generation = this.generation;
    const used = this.access;
    if (!used) throw new SessionEnded();
    const call = (token: string) => this.raw(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
    try { const result = await call(used); if (generation !== this.generation) throw new SessionEnded(); return result; } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401 || !retryUnauthorized) throw error;
      if (generation !== this.generation) throw new SessionEnded();
      const token = this.access && this.access !== used ? this.access : await this.rotate();
      if (!token || generation !== this.generation) throw new SessionEnded();
      try { const result = await call(token); if (generation !== this.generation) throw new SessionEnded(); return result; }
      catch (retryError) { if (generation === this.generation && this.access === token && retryError instanceof ApiError && retryError.status === 401) { this.access = null; let refresh: string | null = null; try { refresh = await this.storage(async () => { const value = await this.store.get(); if (generation !== this.generation) throw new SessionEnded(); await this.store.set(''); return value; }, generation); } catch {} if (generation === this.generation) this.onExpired?.(); if (refresh) { try { await this.post('/auth/logout', {refreshToken:refresh}); } catch {} } } throw retryError; }
    }
  }
  /** Mutations are never replayed automatically, including after a 401. */
  async requestOnce(path: string, init: RequestInit = {}) {
    const generation = this.generation;
    const token = this.access;
    if (!token) throw new SessionEnded();
    const result = await this.raw(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
    if (generation !== this.generation) throw new SessionEnded();
    return result;
  }
  /**
   * Cierra la sesión en dos fases. La local deja la app sin credenciales y es lo único que espera un
   * nuevo inicio de sesión. La revocación en el servidor sigue después, con su propio plazo y sin bloquear;
   * usa el token capturado, así que no puede tocar la sesión de otra cuenta.
   * La promesa devuelta termina con ambas fases.
   */
  logout(): Promise<{local: boolean; remote: boolean}> {
    ++this.generation; this.access = null;
    if (this.loggingOut && this.logoutResult) return this.logoutResult;
    const pending = this.rotating;
    const pendingLogin = this.loggingIn;
    const localPhase = (async () => {
      let token: string | null = null; let local = true;
      try { await this.storage(async () => { token = await this.store.get(); await this.store.set(''); }); } catch { local = false; }
      if (pending) { try { await pending; } catch {} }
      if (pendingLogin) { try { await pendingLogin; } catch {} }
      token = this.refreshCandidate || token; this.refreshCandidate = null;
      try { await this.storage(() => this.store.set('')); } catch { local = false; }
      return { local, token: token as string | null };
    })();
    const result = localPhase.then(async ({ local, token }) => {
      if (!token) return { local, remote: false };
      try { await this.post('/auth/logout', { refreshToken: token }); return { local, remote: true }; } catch { return { local, remote: false }; }
    });
    const cleared = localPhase.then(() => undefined);
    this.loggingOut = cleared; this.logoutResult = result;
    void cleared.finally(() => { if (this.loggingOut === cleared) this.loggingOut = null; });
    return result;
  }
  /** Termina cuando la fase local del último cierre de sesión acabó (no espera al servidor). */
  whenLoggedOutLocally(): Promise<void> { return this.loggingOut ?? Promise.resolve(); }
  /** Hay credenciales en memoria (para comprobaciones; nunca expone el token). */
  get hasAccess() { return this.access !== null; }
}
