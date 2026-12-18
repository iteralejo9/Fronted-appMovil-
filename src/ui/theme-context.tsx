import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { palettes, parsePreference, resolveScheme, type Palette, type Scheme, type ThemePreference } from './theme';

const KEY = 'vidrialum.theme';

type ThemeValue = { scheme: Scheme; colors: Palette; preference: ThemePreference; setPreference: (value: ThemePreference) => void };
const ThemeContext = createContext<ThemeValue>({ scheme: 'light', colors: palettes.light, preference: 'system', setPreference: () => {} });

/** El modo sigue al sistema; Ajustes puede fijarlo en claro u oscuro (se guarda en el teléfono). */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [preference, setState] = useState<ThemePreference>('system');
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(KEY).then(value => { if (alive) setState(parsePreference(value)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const value = useMemo<ThemeValue>(() => {
    const scheme = resolveScheme(preference, system);
    return {
      scheme, colors: palettes[scheme], preference,
      setPreference: next => { setState(next); SecureStore.setItemAsync(KEY, next).catch(() => {}); },
    };
  }, [preference, system]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
