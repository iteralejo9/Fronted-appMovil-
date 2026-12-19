/**
 * Preferencia de modo de color, sin React Native (la prueba tests/ui-theme.test.ts la usa directamente).
 * El proveedor de la raíz (theme-context.tsx) se suscribe a este almacén: al cambiar la opción en Ajustes
 * se vuelven a dibujar al instante la barra de pestañas, el encabezado y las pantallas nuevas.
 */
import { palettes, parsePreference, resolveScheme, type Palette, type Scheme, type ThemePreference } from './theme.ts';

/** Clave nueva: lo guardado con la clave vieja (cuando el modo oscuro aún no funcionaba) se descarta. */
export const THEME_KEY = 'vidrialum.theme.v2';
export const LEGACY_THEME_KEYS = ['vidrialum.theme'];

export type ThemeStorage = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

export type ThemeStore = {
  getPreference(): ThemePreference;
  subscribe(listener: () => void): () => void;
  setPreference(next: ThemePreference): void;
  /** Lee la opción guardada una sola vez; no pisa una elección hecha mientras se leía. */
  hydrate(): Promise<void>;
};

export function createThemeStore(storage?: ThemeStorage): ThemeStore {
  let preference: ThemePreference = 'system';
  let chosen = false;
  let hydration: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const update = (next: ThemePreference) => {
    if (next === preference) return;
    preference = next;
    for (const l of [...listeners]) l();
  };
  return {
    getPreference: () => preference,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setPreference(next) {
      const value = parsePreference(next);
      chosen = true;
      update(value);
      storage?.set(THEME_KEY, value).catch(() => {});
    },
    hydrate() {
      if (!storage) return Promise.resolve();
      hydration ??= (async () => {
        for (const key of LEGACY_THEME_KEYS) await storage.remove(key).catch(() => {});
        try {
          const saved = await storage.get(THEME_KEY);
          if (!chosen) update(parsePreference(saved));
        } catch { /* sin almacenamiento: se queda en «seguir al sistema» */ }
      })();
      return hydration;
    },
  };
}

/** Modo y paleta efectivos: la opción manda; con «Sistema», el modo del teléfono (sin dato → claro). */
export function themeFor(preference: ThemePreference, system: string | null | undefined): { scheme: Scheme; colors: Palette } {
  const scheme = resolveScheme(preference, system);
  return { scheme, colors: palettes[scheme] };
}

/** Colores que recibe la barra de pestañas (RoleTabBar) para una paleta. */
export function tabBarColors(colors: Palette) {
  return {
    background: colors.surface, border: colors.border, active: colors.primaryText, inactive: colors.textMuted,
    activePill: colors.primarySoft, badge: colors.primary, onBadge: colors.onPrimary,
  };
}
