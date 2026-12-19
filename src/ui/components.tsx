/**
 * Componentes base del rediseño (estilo compacto). Toman los colores del tema activo (claro u oscuro);
 * la lógica sin interfaz vive en theme.ts y tabs.ts, que tienen pruebas.
 */
import React from 'react';
import { ActivityIndicator, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { touchFeedback } from '../feedback';
import { useTheme } from './theme-context';
import { tabBarColors } from './theme-store';
import {
  areaChipColors, areas, buttonColors, floating, radius, segmentLabel, selectableColors, sizes, space, toneColors, touchSlop, type,
  type AreaKey, type ButtonKind, type Tone,
} from './theme';
import type { Tab, TabKey } from './tabs';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
export const Icon = ({ name, size = sizes.icon, color }: { name: string; size?: number; color: string }) =>
  <MaterialCommunityIcons name={name as IconName} size={size} color={color} accessibilityElementsHidden importantForAccessibility="no" />;
const slop = (height: number) => { const v = touchSlop(height); return { top: v, bottom: v, left: 0, right: 0 }; };
const pressedStyle = { opacity: 0.85, transform: [{ scale: 0.98 }] };

/** Superficie con borde de 1 px; `flush` sin relleno para listas con separadores. */
export function Card({ children, flush = false, style }: { children: React.ReactNode; flush?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' }, !flush && { padding: space.lg, gap: space.md }, style]}>{children}</View>;
}

/** Lista compacta dentro de una tarjeta, con separadores entre filas. */
export function ListCard({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const rows = React.Children.toArray(children).filter(Boolean);
  return <Card flush>{rows.map((row, i) => <React.Fragment key={i}>{i > 0 && <View style={{ height: 1, backgroundColor: colors.border, marginLeft: space.lg }} />}{row}</React.Fragment>)}</Card>;
}

/** Fila de lista: ícono opcional, título, detalle y contenido a la derecha (chip, importe). Pulsable sólo si lleva a algo. */
export function ListRow({ title, subtitle, icon, iconColor, trailing, onPress, accessibilityLabel, chevron = !!onPress }: {
  title: string; subtitle?: string; icon?: string; iconColor?: string; trailing?: React.ReactNode;
  onPress?: () => void; accessibilityLabel?: string; chevron?: boolean;
}) {
  const { colors } = useTheme();
  const body = <>
    {icon && <Icon name={icon} color={iconColor ?? colors.textMuted} />}
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={2}>{title}</Text>
      {subtitle ? <Text style={[type.bodySmall, { color: colors.textMuted }]} numberOfLines={2}>{subtitle}</Text> : null}
    </View>
    {trailing}
    {chevron && <Icon name="chevron-right" color={colors.textMuted} />}
  </>;
  const style = { minHeight: sizes.listRow, paddingHorizontal: space.lg, paddingVertical: space.sm, flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md };
  if (!onPress) return <View style={style} accessible accessibilityLabel={accessibilityLabel}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')}
    onPress={() => { touchFeedback(); onPress(); }} style={({ pressed }) => [style, pressed && { backgroundColor: colors.primarySoft }]}>{body}</Pressable>;
}

/** Chip de estado: siempre ícono y texto; `accessibilityLabel` completo ("Estado: Pendiente"). */
export function StatusChip({ label, tone, icon, accessibilityLabel }: { label: string; tone: Tone; icon?: string; accessibilityLabel?: string }) {
  const { scheme } = useTheme();
  const c = toneColors(scheme, tone);
  return <View accessible accessibilityLabel={accessibilityLabel ?? label} style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs, minHeight: sizes.chip, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.bg }}>
    {icon && <Icon name={icon} size={sizes.iconSmall} color={c.fg} />}
    <Text style={[type.label, { color: c.fg }]}>{label}</Text>
  </View>;
}

/** Chip de área: color fijo del área + ícono + nombre. */
export function AreaChip({ area }: { area: AreaKey }) {
  const { scheme } = useTheme();
  const c = areaChipColors(scheme, area);
  const a = areas[area];
  return <View accessible accessibilityLabel={`Área: ${a.label}`} style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs, minHeight: sizes.chip, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
    <Icon name={a.icon} size={sizes.iconSmall} color={c.fg} />
    <Text style={[type.label, { color: c.fg }]}>{a.label}</Text>
  </View>;
}

/** Control segmentado (p. ej. Pendientes / En proceso / Listas), con conteo opcional. */
export function SegmentedControl<K extends string>({ options, value, onChange }: {
  options: { key: K; label: string; count?: number }[]; value: K; onChange: (key: K) => void;
}) {
  const { colors, scheme } = useTheme();
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 2, gap: 2, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
    {options.map((o, i) => {
      const selected = o.key === value;
      const c = selectableColors(scheme, selected);
      return <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={segmentLabel(o.label, i, options.length, o.count)}
        hitSlop={slop(sizes.segmented)} onPress={() => { if (!selected) { touchFeedback(); onChange(o.key); } }}
        style={{ flex: 1, minHeight: sizes.segmented - 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: selected ? c.bg : 'transparent' }}>
        <Text numberOfLines={1} style={[type.button, { color: c.fg, fontWeight: c.fontWeight }]}>{o.count === undefined ? o.label : `${o.label} · ${o.count}`}</Text>
      </Pressable>;
    })}
  </View>;
}

/** Chip de filtro: alterna un filtro de la lista; el seleccionado lleva marca, borde y fondo. */
export function FilterChip({ label, selected, onPress, count }: { label: string; selected: boolean; onPress: () => void; count?: number }) {
  const { scheme } = useTheme();
  const c = selectableColors(scheme, selected);
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
    hitSlop={slop(sizes.buttonSmall)} onPress={() => { touchFeedback(); onPress(); }}
    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: sizes.buttonSmall, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg }, pressed && pressedStyle]}>
    {selected && <Icon name="check" size={sizes.iconSmall} color={c.fg} />}
    <Text style={[type.button, { color: c.fg, fontWeight: c.fontWeight }]}>{count === undefined ? label : `${label} · ${count}`}</Text>
  </Pressable>;
}

type ButtonProps = { title: string; onPress: () => void; icon?: string; disabled?: boolean; busy?: boolean; small?: boolean; fullWidth?: boolean };
function BaseButton({ kind, title, onPress, icon, disabled = false, busy = false, small = false, fullWidth = false }: ButtonProps & { kind: ButtonKind }) {
  const { scheme } = useTheme();
  const off = disabled || busy;
  const c = buttonColors(scheme, kind, off);
  const height = small ? sizes.buttonSmall : sizes.button;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: off, busy }} disabled={off}
    hitSlop={slop(height)} onPress={() => { touchFeedback(); onPress(); }}
    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: height, paddingHorizontal: space.lg, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, opacity: c.opacity, alignSelf: fullWidth ? 'stretch' : 'flex-start' }, pressed && pressedStyle]}>
    {busy ? <ActivityIndicator size="small" color={c.fg} /> : icon ? <Icon name={icon} size={sizes.iconSmall + 2} color={c.fg} /> : null}
    <Text style={[type.button, { color: c.fg }]}>{title}</Text>
  </Pressable>;
}
/** Una sola acción principal por pantalla. */
export const PrimaryButton = (props: ButtonProps) => <BaseButton kind="primary" {...props} />;
export const SecondaryButton = (props: ButtonProps) => <BaseButton kind="secondary" {...props} />;

/** Botón flotante para crear (abajo a la derecha, sobre la barra de pestañas). */
export function Fab({ label, onPress, icon = 'plus', extended = false, bottomOffset = space.lg }: { label: string; onPress: () => void; icon?: string; extended?: boolean; bottomOffset?: number }) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { touchFeedback(); onPress(); }}
    style={({ pressed }) => [{ position: 'absolute', right: space.lg, bottom: bottomOffset, minWidth: sizes.fab, height: sizes.fab, paddingHorizontal: extended ? space.lg : 0, borderRadius: radius.pill, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, ...floating }, pressed && pressedStyle]}>
    <Icon name={icon} size={24} color={colors.onPrimary} />
    {extended && <Text style={[type.button, { color: colors.onPrimary }]}>{label}</Text>}
  </Pressable>;
}

type HeaderAction = { icon: string; label: string; onPress: () => void };
/** Botón de sólo ícono (⋯, buscar): zona táctil de 44 y etiqueta accesible obligatoria. */
export function IconButton({ icon, label, onPress, color }: { icon: string; label: string; onPress: () => void; color?: string }) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { touchFeedback(); onPress(); }}
    style={({ pressed }) => [{ width: sizes.minTouch, height: sizes.minTouch, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill }, pressed && { backgroundColor: colors.primarySoft }]}>
    <Icon name={icon} size={22} color={color ?? colors.text} />
  </Pressable>;
}
/** Encabezado compacto: título de 22 px, volver opcional y hasta dos acciones de ícono. Reemplaza la franja azul. */
export function CompactHeader({ title, subtitle, subtitleDot, onBack, actions = [], inset = true }: { title: string; subtitle?: string; subtitleDot?: string; onBack?: () => void; actions?: HeaderAction[]; inset?: boolean }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const iconButton = (a: HeaderAction) => <Pressable key={a.label} accessibilityRole="button" accessibilityLabel={a.label} onPress={() => { touchFeedback(); a.onPress(); }}
    style={({ pressed }) => [{ width: sizes.minTouch, height: sizes.minTouch, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill }, pressed && { backgroundColor: colors.primarySoft }]}>
    <Icon name={a.icon} size={22} color={colors.text} />
  </Pressable>;
  return <View style={{ paddingTop: inset ? insets.top : 0, backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.border }}>
    <View style={{ minHeight: sizes.header, flexDirection: 'row', alignItems: 'center', paddingHorizontal: onBack ? space.xs : space.lg, gap: space.xs }}>
      {onBack && iconButton({ icon: 'arrow-left', label: 'Volver', onPress: onBack })}
      <View style={{ flex: 1, paddingVertical: space.sm }}>
        <Text accessibilityRole="header" numberOfLines={1} style={[type.screenTitle, { color: colors.text }]}>{title}</Text>
        {subtitle ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          {subtitleDot ? <View style={{ width: space.sm, height: space.sm, borderRadius: radius.pill, backgroundColor: subtitleDot }} /> : null}
          <Text numberOfLines={1} style={[type.bodySmall, { color: colors.textMuted, flexShrink: 1 }]}>{subtitle}</Text>
        </View> : null}
      </View>
      {actions.slice(0, 2).map(iconButton)}
    </View>
  </View>;
}

/** Barra de pestañas inferior; las pestañas salen de tabsForAccess (según el rol). */
export function RoleTabBar({ tabs, active, onSelect, badges = {}, inset = true }: { tabs: Tab[]; active?: TabKey; onSelect: (key: TabKey) => void; badges?: Partial<Record<TabKey, number | null>>; inset?: boolean }) {
  const { colors } = useTheme();
  const c = tabBarColors(colors);
  const insets = useSafeAreaInsets();
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingBottom: inset ? insets.bottom : 0, backgroundColor: c.background, borderTopWidth: 1, borderTopColor: c.border }}>
    {tabs.map((t, i) => {
      const selected = t.key === active;
      const badge = badges[t.key];
      const color = selected ? c.active : c.inactive;
      return <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected }}
        accessibilityLabel={[t.label, badge ? `${badge} pendientes` : null, `${i + 1} de ${tabs.length}`].filter(Boolean).join(', ')}
        onPress={() => { if (!selected) { touchFeedback(); onSelect(t.key); } }}
        style={{ flex: 1, minHeight: sizes.tabBar, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <View style={{ paddingHorizontal: space.lg, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: selected ? c.activePill : 'transparent' }}>
          <Icon name={t.icon} size={22} color={color} />
          {badge ? <View style={{ position: 'absolute', top: -2, right: space.sm, minWidth: 18, height: 18, paddingHorizontal: space.xs, borderRadius: radius.pill, backgroundColor: c.badge, alignItems: 'center', justifyContent: 'center' }}>
            <Text maxFontSizeMultiplier={1.2} style={[type.label, { color: c.onBadge, lineHeight: 14, fontWeight: '700' }]}>{badge > 99 ? '99+' : badge}</Text>
          </View> : null}
        </View>
        <Text style={[type.label, { color, fontWeight: selected ? '700' : '500' }]}>{t.label}</Text>
      </Pressable>;
    })}
  </View>;
}
