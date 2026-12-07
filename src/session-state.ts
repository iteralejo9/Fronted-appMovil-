import { NetworkError, StorageError } from './session.ts';

export type Company = { id: string; name: string; status: string; createdAt: string; roleLabel?: string };
export type SessionSnapshot = { ready: boolean; authenticated: boolean; notice: string; company: Company | null; email?: string };

/** Lo que el estado necesita de `Session` (así se puede probar con la clase real o con un doble). */
export interface SessionLike {
  login(email: string, password: string): Promise<void>;
  logout(): Promise<{ local: boolean; remote: boolean }>;
  whenLoggedOutLocally(): Promise<void>;
  restore(): Promise<string | null>;
  onExpired: (() => void) | null;
}

export const LOCAL_CLEANUP_FAILED = 'No se pudo confirmar la limpieza local del almacenamiento seguro.';
export const SESSION_EXPIRED = 'La sesión ya no está disponible. Inicia sesión nuevamente.';

/**
 * Estado de sesión de la app: cuenta, empresa seleccionada y avisos.
 *
 * `revision` cambia con cada cambio de cuenta o empresa. Las pantallas lo comparan antes de aplicar una
 * respuesta y para seguir con sus consultas periódicas (comandas cada 5 s): al cerrar o iniciar sesión
 * dejan de aplicar y de repetir lo que pertenecía a la cuenta o empresa anterior.
 */
export class SessionState {
  private snapshot: SessionSnapshot = { ready: false, authenticated: false, notice: '', company: null };
  private listeners = new Set<() => void>();
  /** Cambia con cada inicio, cierre o vencimiento de sesión: descarta resultados tardíos de la anterior. */
  private epoch = 0;
  revision = 0;

  private readonly session: SessionLike;
  private readonly configurationError: string;
  constructor(session: SessionLike, configurationError = '') {
    this.session = session; this.configurationError = configurationError;
    session.onExpired = () => this.expire();
  }

  getSnapshot = (): SessionSnapshot => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };

  private update(patch: Partial<SessionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  setCompany = (company: Company | null) => { this.revision++; this.update({ company }); };

  private restoring: Promise<void> | null = null;
  /** Al abrir la app: intenta recuperar la sesión guardada (una sola vez). */
  restore() { return (this.restoring ??= this.runRestore()); }
  private async runRestore() {
    const epoch = this.epoch;
    try {
      if (!this.configurationError) {
        const token = await this.session.restore();
        if (epoch === this.epoch) this.update({ authenticated: !!token });
      }
    } catch (e) {
      if (epoch === this.epoch) this.update({ notice: e instanceof StorageError ? e.message : e instanceof NetworkError ? 'No hay conexión. Por seguridad, inicia sesión de nuevo.' : 'No se pudo restaurar la sesión. Inicia sesión de nuevo.' });
    } finally {
      this.update({ ready: true });
    }
  }

  login = async (email: string, password: string) => {
    if (this.configurationError) throw Error(this.configurationError);
    await this.session.login(email, password);
    // Nada de la cuenta anterior: ni empresa, ni avisos, ni respuestas en curso (revision).
    this.epoch++; this.revision++;
    this.update({ authenticated: true, company: null, notice: '', email: email.trim() });
  };

  /**
   * Primero deja la interfaz sin cuenta ni empresa; después espera sólo la limpieza local, para que se pueda
   * entrar con otra cuenta enseguida aunque la revocación en el servidor tarde o falle.
   */
  logout = async () => {
    const epoch = ++this.epoch; this.revision++;
    this.update({ authenticated: false, company: null, notice: '', email: undefined });
    const result = this.session.logout();
    await this.session.whenLoggedOutLocally();
    void result.then(({ local }) => { if (!local && epoch === this.epoch) this.update({ notice: LOCAL_CLEANUP_FAILED }); }, () => {});
  };

  private expire() {
    this.epoch++; this.revision++;
    this.update({ authenticated: false, company: null, notice: SESSION_EXPIRED, email: undefined });
  }
}
