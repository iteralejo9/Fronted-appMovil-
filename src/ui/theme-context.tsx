import React, { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { palettes, type Palette, type Scheme, type ThemePreference } from './theme';
import { createThemeStore, themeFor } from './theme-store';

/** Un solo almacén para toda la app: Ajustes escribe aquí y el proveedor de la raíz vuelve a dibujar. */
export const appThemeStore = createThemeStore({
  get: key => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: key => SecureStore.deleteItemAsync(key),
});

type ThemeValue = { scheme: Scheme; colors: Palette; preference: ThemePreference; setPreference: (value: ThemePreference) => void };
const ThemeContext = createContext<ThemeValue>({ scheme: 'light', colors: palettes.light, preference: 'system', setPreference: () => {} });

/**
 * Por defecto sigue al sistema (y cambia en cuanto el teléfono cambia); Ajustes puede fijarlo en claro u oscuro.
 * Sólo lo usan las piezas nuevas (src/ui): las pantallas viejas tienen colores fijos y siguen en claro hasta rediseñarlas.
 * `force` fija el modo de un subárbol (vista previa de componentes).
 */
export function ThemeProvider({ children, force }: { children: React.ReactNode; force?: Scheme }) {
  const system = useColorScheme();
  const preference = useSyncExternalStore(appThemeStore.subscribe, appThemeStore.getPreference, appThemeStore.getPreference);
  useEffect(() => { void appThemeStore.hydrate(); }, []);
  const value = useMemo<ThemeValue>(() => {
    const { scheme, colors } = force ? { scheme: force, colors: palettes[force] } : themeFor(preference, system);
    return { scheme, colors, preference, setPreference: appThemeStore.setPreference };
  }, [preference, system, force]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
