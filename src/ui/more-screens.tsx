/** Pantallas nuevas del esqueleto: Más, Ajustes y Clientes (esta última, sólo un aviso hasta que exista). */
import React, { useEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSession } from '../context';
import { modules } from '../access';
import { Card, ListCard, ListRow, SecondaryButton, SegmentedControl } from './components';
import { useShellAccess } from './shell';
import { DARK_MODE_READY, useTheme } from './theme-context';
import { space, type, type ThemePreference } from './theme';

/** Contenedor de pantalla con los tokens del tema; redirige si no hay sesión o empresa. */
export function Page({ children, needsCompany = true }: { children: React.ReactNode; needsCompany?: boolean }) {
  const s = useSession();
  const { colors } = useTheme();
  useEffect(() => {
    if (!s.ready) return;
    if (!s.authenticated) router.replace('/');
    else if (needsCompany && !s.company) router.replace('/companies');
  }, [s.ready, s.authenticated, s.company, needsCompany]);
  if (!s.authenticated || (needsCompany && !s.company)) return null;
  return <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl }}>{children}</ScrollView>;
}

function SectionLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text accessibilityRole="header" style={[type.label, { color: colors.textMuted, marginTop: space.sm }]}>{children.toLocaleUpperCase('es')}</Text>;
}

export function MoreScreen() {
  const s = useSession();
  const access = useShellAccess();
  const m = access ? modules(access) : null;
  return <Page>
    {(m?.team || m?.areas) && <><SectionLabel>Tu empresa</SectionLabel>
      <ListCard>
        {m?.team && <ListRow title="Equipo" subtitle="Integrantes, roles e invitaciones" icon="account-group-outline" onPress={() => router.push('/team')} />}
        {m?.areas && <ListRow title="Áreas" subtitle="Vidrio, Aluminio y Mostrador" icon="view-grid-outline" onPress={() => router.push('/areas')} />}
      </ListCard></>}
    <SectionLabel>Aplicación</SectionLabel>
    <ListCard>
      <ListRow title="Ajustes" subtitle="Apariencia" icon="cog-outline" onPress={() => router.push('/ajustes')} />
      <ListRow title="Cambiar empresa" subtitle={s.company?.name} icon="swap-horizontal" onPress={() => { s.setCompany(null); router.replace('/companies'); }} />
    </ListCard>
    <View style={{ marginTop: space.sm }}>
      <SecondaryButton title="Cerrar sesión" icon="logout" fullWidth onPress={() => void s.logout().then(() => router.replace('/'))} />
    </View>
  </Page>;
}

const MODES: { key: ThemePreference; label: string }[] = [
  { key: 'system', label: 'Sistema' }, { key: 'light', label: 'Claro' }, { key: 'dark', label: 'Oscuro' },
];

export function SettingsScreen() {
  const { colors, preference, setPreference } = useTheme();
  return <Page needsCompany={false}>
    <SectionLabel>Apariencia</SectionLabel>
    <Card>
      <Text style={[type.bodyStrong, { color: colors.text }]}>Modo de color</Text>
      <SegmentedControl options={MODES} value={preference} onChange={setPreference} />
      {!DARK_MODE_READY && <Text style={[type.bodySmall, { color: colors.textMuted }]}>El modo oscuro se verá cuando lleguen las pantallas nuevas.</Text>}
    </Card>
    {__DEV__ && <><SectionLabel>Desarrollo</SectionLabel>
      <ListCard>
        <ListRow title="Vista previa de componentes" subtitle="Sólo en desarrollo" icon="palette-outline" onPress={() => router.push('/dev-componentes')} />
      </ListCard></>}
  </Page>;
}

export function ClientsScreen() {
  const { colors } = useTheme();
  return <Page>
    <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
      <MaterialCommunityIcons name="account-group-outline" size={40} color={colors.textMuted} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={[type.bodyStrong, { color: colors.text, textAlign: 'center' }]}>La lista de clientes llegará pronto.</Text>
      <Text style={[type.bodySmall, { color: colors.textMuted, textAlign: 'center' }]}>Mientras tanto, el cliente se escribe en cada pedido.</Text>
    </Card>
  </Page>;
}
