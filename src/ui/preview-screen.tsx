/**
 * Vista previa de los componentes de src/ui, sólo en desarrollo (__DEV__). Se llega desde Ajustes o por la ruta
 * oculta /dev-componentes. Arranca con el modo de la app y tiene su propio interruptor para fijar claro u oscuro.
 */
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import {
  AreaChip, Card, CompactHeader, Fab, FilterChip, ListCard, ListRow, PrimaryButton, RoleTabBar, SecondaryButton,
  SegmentedControl, StatusChip,
} from './components';
import { ThemeProvider, useTheme } from './theme-context';
import { financialChips, operationalChips, palettes, space, stockChips, type, type AreaKey, type Scheme, type Tone } from './theme';
import { tabsForRole, type RoleKind, type TabKey } from './tabs';

export function ComponentsPreview() {
  const [mode, setMode] = useState<PreviewMode>('app');
  if (!__DEV__) return <Redirect href="/" />;
  return <ThemeProvider force={mode === 'app' ? undefined : mode}><Preview mode={mode} onMode={setMode} /></ThemeProvider>;
}

function Title({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text accessibilityRole="header" style={[type.section, { color: colors.text, marginTop: space.md }]}>{children}</Text>;
}
function Note({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={[type.bodySmall, { color: colors.textMuted }]}>{children}</Text>;
}
const Row = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>{children}</View>;

type PreviewMode = 'app' | Scheme;
const PREVIEW_MODES: { key: PreviewMode; label: string }[] = [{ key: 'app', label: 'Como la app' }, { key: 'light', label: 'Claro' }, { key: 'dark', label: 'Oscuro' }];

function Preview({ mode, onMode }: { mode: PreviewMode; onMode: (m: PreviewMode) => void }) {
  const { colors, scheme } = useTheme();
  const [segment, setSegment] = useState<'pend' | 'proc' | 'list'>('pend');
  const [filters, setFilters] = useState<Record<string, boolean>>({ Vidrio: true });
  const [tab, setTab] = useState<TabKey>('inicio');
  const [busy, setBusy] = useState(false);
  const toggle = (k: string) => setFilters(f => ({ ...f, [k]: !f[k] }));
  const p = palettes[scheme];

  return <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl * 3 }}>
    <Card>
      <Text style={[type.bodyStrong, { color: colors.text }]}>Modo de la vista previa</Text>
      <SegmentedControl options={PREVIEW_MODES} value={mode} onChange={onMode} />
    </Card>

    <Title>Tipografía</Title>
    <Card>
      <Text style={[type.screenTitle, { color: colors.text }]}>Título de pantalla 22</Text>
      <Text style={[type.section, { color: colors.text }]}>Sección 17</Text>
      <Text style={[type.body, { color: colors.text }]}>Cuerpo 15: Pedido #128 · Ferretería Sol</Text>
      <Text style={[type.bodySmall, { color: colors.textMuted }]}>Detalle 14: 120 × 80 cm · 6,38 mm</Text>
      <Text style={[type.label, { color: colors.textMuted }]}>ETIQUETA 12</Text>
      <Text style={[type.bodyStrong, { color: colors.primaryText }]}>Texto en color principal</Text>
    </Card>

    <Title>Colores</Title>
    <Card>
      <Row>{(Object.keys(p) as (keyof typeof p)[]).filter(k => k !== 'overlay').map(k =>
        <View key={k} style={{ alignItems: 'center', gap: space.xs, width: 92 }}>
          <View style={{ width: 40, height: 40, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: p[k] }} />
          <Text style={[type.label, { color: colors.textMuted }]}>{k}</Text>
          <Text style={[type.label, { color: colors.text }]}>{p[k]}</Text>
        </View>)}</Row>
    </Card>

    <Title>Encabezado compacto</Title>
    <Card flush>
      <CompactHeader inset={false} title="Pedidos" subtitle="Vidrios Demo" actions={[{ icon: 'magnify', label: 'Buscar', onPress: () => {} }, { icon: 'filter-variant', label: 'Filtrar', onPress: () => {} }]} />
      <CompactHeader inset={false} title="Pedido #128" onBack={() => {}} />
    </Card>

    <Title>Chips de estado</Title>
    <Card>
      <Note>Tonos</Note>
      <Row>{(['warning', 'danger', 'success', 'info', 'neutral'] as Tone[]).map(t => <StatusChip key={t} tone={t} label={t} />)}</Row>
      <Note>Operativo</Note>
      <Row>{Object.values(operationalChips).map(c => <StatusChip key={c.label} {...c} accessibilityLabel={`Estado: ${c.label}`} />)}</Row>
      <Note>Pago</Note>
      <Row>{Object.values(financialChips).map(c => <StatusChip key={c.label} {...c} accessibilityLabel={`Pago: ${c.label}`} />)}</Row>
      <Note>Existencias</Note>
      <Row>{Object.values(stockChips).map(c => <StatusChip key={c.label} {...c} />)}</Row>
      <Note>Áreas</Note>
      <Row>{(['VIDRIO', 'ALUMINIO', 'MOSTRADOR'] as AreaKey[]).map(a => <AreaChip key={a} area={a} />)}</Row>
    </Card>

    <Title>Control segmentado y filtros</Title>
    <SegmentedControl options={[{ key: 'pend', label: 'Pendientes', count: 4 }, { key: 'proc', label: 'En proceso', count: 2 }, { key: 'list', label: 'Listas', count: 7 }]} value={segment} onChange={setSegment} />
    <Row>{['Vidrio', 'Aluminio', 'Mostrador', 'Hoy'].map(k => <FilterChip key={k} label={k} selected={!!filters[k]} onPress={() => toggle(k)} />)}</Row>

    <Title>Lista en tarjeta</Title>
    <ListCard>
      <ListRow title="Pedido #128 · Ferretería Sol" subtitle="2 vidrios · 1 aluminio · hace 12 min" icon="clipboard-text-outline" onPress={() => {}}
        trailing={<StatusChip {...operationalChips.EN_PROCESO} />} />
      <ListRow title="Pedido #127 · Juan Pérez" subtitle="Templado 120 × 80 cm" icon="window-closed-variant" iconColor={colors.primaryText} onPress={() => {}}
        trailing={<StatusChip {...operationalChips.LISTO} />} />
      <ListRow title="Perfil 744 Negro" subtitle="Barra 6 m · Existencia 12" icon="ruler" trailing={<StatusChip {...stockChips.POR_AGOTARSE} />} />
    </ListCard>

    <Title>Botones</Title>
    <Card>
      <PrimaryButton title="Guardar pedido" fullWidth onPress={() => {}} />
      <Row>
        <PrimaryButton title={busy ? 'Guardando…' : 'Con espera'} busy={busy} onPress={() => { setBusy(true); setTimeout(() => setBusy(false), 1500); }} />
        <SecondaryButton title="Secundario" icon="pencil-outline" onPress={() => {}} />
      </Row>
      <Row>
        <PrimaryButton small title="Pequeño" onPress={() => {}} />
        <SecondaryButton small title="Pequeño" onPress={() => {}} />
        <PrimaryButton title="Desactivado" disabled onPress={() => {}} />
      </Row>
    </Card>

    <Title>Botón flotante</Title>
    <Card style={{ height: 140 }}>
      <Note>Abajo a la derecha, sobre la barra de pestañas.</Note>
      <Fab label="Nuevo pedido" onPress={() => {}} />
      <Fab label="Nuevo pedido" extended onPress={() => {}} bottomOffset={space.lg + 64} />
    </Card>

    <Title>Barra de pestañas por rol</Title>
    {([['DUENO', 'Dueño'], ['MOSTRADOR', 'Mostrador'], ['BODEGA', 'Bodega']] as [RoleKind, string][]).map(([role, label]) => <View key={role} style={{ gap: space.xs }}>
      <Note>{label}</Note>
      <Card flush><RoleTabBar inset={false} tabs={tabsForRole(role)} active={tabsForRole(role).some(t => t.key === tab) ? tab : tabsForRole(role)[0]!.key} onSelect={setTab} badges={{ taller: 3 }} /></Card>
    </View>)}
  </ScrollView>;
}
