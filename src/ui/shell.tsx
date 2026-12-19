/**
 * Esqueleto de navegación del rediseño: encabezado compacto en todas las pantallas y barra de pestañas por rol
 * en las raíces de pestaña. Sustituye la franja azul del Stack. Las pestañas abren, por ahora, las pantallas actuales.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { session } from '../api';
import { currentContextRevision, useSession } from '../context';
import { parseAccess, type Access } from '../access';
import { usePendingWorkOrders } from '../work-order-alerts-native';
import { CompactHeader, RoleTabBar } from './components';
import { useTheme } from './theme-context';
import { palettes } from './theme';
import { TAB_ROUTES, isRedesignedRoute, isTabRoot, roleKind, routePath, screenTitle, tabForPath, tabsForAccess } from './tabs';

const ShellAccess = createContext<Access | null>(null);
/** Acceso verificado de la empresa activa (o null mientras carga o si falló: cada pantalla verifica el suyo). */
export const useShellAccess = () => useContext(ShellAccess);

function useCompanyAccess(companyId: string | undefined): Access | null {
  const [access, setAccess] = useState<Access | null>(null);
  useEffect(() => {
    setAccess(null);
    if (!companyId) return;
    let active = true;
    const revision = currentContextRevision();
    session.request('/companies/' + encodeURIComponent(companyId) + '/me/access')
      .then(result => { const verified = parseAccess(result, companyId); if (active && revision === currentContextRevision()) setAccess(verified); })
      .catch(() => {});
    return () => { active = false; };
  }, [companyId]);
  return access?.companyId === companyId ? access : null;
}

export function AppShell() {
  const s = useSession();
  const { colors, scheme } = useTheme();
  const pathname = usePathname();
  const companyId = s.authenticated ? s.company?.id : undefined;
  const access = useCompanyAccess(companyId);
  const pending = usePendingWorkOrders(companyId);
  const tabs = access ? tabsForAccess(access) : null;
  const role = access ? roleKind(access) : null;

  // Bodega no tiene Inicio: al entrar a la empresa va directo a Taller.
  useEffect(() => { if (role === 'BODEGA' && pathname === '/dashboard') router.replace('/commands'); }, [role, pathname]);

  return <ShellAccess.Provider value={access}>
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={({ route }) => ({
        // Las pantallas viejas siguen en claro: su fondo no cambia con el modo.
        contentStyle: { backgroundColor: isRedesignedRoute(routePath(route.name)) ? colors.background : palettes.light.background },
        header: ({ route, navigation, back }) => {
          const root = isTabRoot(routePath(route.name));
          return <CompactHeader title={screenTitle(route.name)} subtitle={root ? s.company?.name : undefined}
            onBack={back && !root ? () => navigation.goBack() : undefined} />;
        },
      })}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
      </Stack>
      {tabs && isTabRoot(pathname) && <RoleTabBar tabs={tabs} active={tabForPath(pathname, tabs)} badges={{ taller: pending }}
        onSelect={key => router.replace(TAB_ROUTES[key] as never)} />}
    </View>
  </ShellAccess.Provider>;
}
