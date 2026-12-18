import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { palettes, parsePreference, resolveScheme, type Palette, type Scheme, type ThemePreference } from './theme';

const KEY = 'vidrialum.theme';
/**
 * Las pantallas actuales sólo existen en claro: hasta rediseñarlas, la app entera va en claro aunque la preferencia
 * guardada sea otra. La vista previa de componentes fuerza el modo con `force`.
 */
export const DARK_MODE_READY = false;

type ThemeValue = { scheme: Scheme; colors: Palette; preference: ThemePreference; setPreference: (value: ThemePreference) => void };
const ThemeContext = createContext<ThemeValue>({ scheme: 'light', colors: palettes.light, preference: 'system', setPreference: () => {} });

/** El modo sigue al sistema; Ajustes puede fijarlo en claro u oscuro (se guarda en el teléfono). */
export function ThemeProvider({ children, force }: { children: React.ReactNode; force?: Scheme }) {
  const system = useColorScheme();
  const [preference, setState] = useState<ThemePreference>('system');
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(KEY).then(value => { if (alive) setState(parsePreference(value)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const value = useMemo<ThemeValue>(() => {
    const scheme = force ?? (DARK_MODE_READY ? resolveScheme(preference, system) : 'light');
    return {
      scheme, colors: palettes[scheme], preference,
      setPreference: next => { setState(next); SecureStore.setItemAsync(KEY, next).catch(() => {}); },
    };
  }, [preference, system, force]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
