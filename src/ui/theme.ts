/**
 * Tokens del rediseño (skill diseno-ui-vidrialum, estilo compacto). Sin React Native: lo prueban
 * tests/ui-theme.test.ts. Las pantallas importan de aquí; nunca hex sueltos.
 */
export type Scheme = 'light' | 'dark';
export type ThemePreference = 'system' | 'light' | 'dark';

export type Palette = {
  background: string; surface: string; border: string;
  text: string; textMuted: string;
  /** Fondo de botón principal, botón flotante y pestaña activa (relleno). */
  primary: string;
  /** Color principal para textos e íconos (en oscuro se aclara). */
  primaryText: string;
  /** Texto e íconos sobre `primary`. */
  onPrimary: string;
  /** Fondo suave: segmento o chip de filtro seleccionado, pestaña activa. */
  primarySoft: string;
  overlay: string;
};

export const palettes: Record<Scheme, Palette> = {
  light: {
    background: '#F6F7F8', surface: '#FFFFFF', border: '#E3E8EA',
    text: '#0F1F24', textMuted: '#5B6B70',
    primary: '#0B6E70', primaryText: '#0B6E70', onPrimary: '#FFFFFF', primarySoft: '#E3F1F0',
    overlay: 'rgba(15,31,36,0.5)',
  },
  dark: {
    background: '#0E1517', surface: '#172124', border: '#2A393E',
    text: '#E8EEF0', textMuted: '#9AABB0',
    primary: '#0B6E70', primaryText: '#5CC8C6', onPrimary: '#FFFFFF',
    // Derivado del principal para el modo oscuro (no venía en la guía): #5CC8C6 encima da 6,1:1.
    primarySoft: '#123B3C',
    overlay: 'rgba(0,0,0,0.6)',
  },
};

/** Tonos de los chips de estado: el mismo par en claro y oscuro (el chip lleva su propio fondo). */
export type Tone = 'warning' | 'danger' | 'success' | 'neutral' | 'info';
export const statusTones = {
  warning: { bg: '#FDF1DC', fg: '#8A5300' },
  danger: { bg: '#FDE7E4', fg: '#A8321F' },
  success: { bg: '#DFF3E7', fg: '#1B6B3A' },
} as const;

export function toneColors(scheme: Scheme, tone: Tone): { bg: string; fg: string } {
  const p = palettes[scheme];
  if (tone === 'neutral') return { bg: p.border, fg: p.text };
  if (tone === 'info') return { bg: p.primarySoft, fg: p.primaryText };
  return statusTones[tone];
}

/** Colores fijos por área: se reconocen siempre con ícono y nombre, nunca sólo por el color. */
export type AreaKey = 'VIDRIO' | 'ALUMINIO' | 'MOSTRADOR';
export const areas: Record<AreaKey, { color: string; label: string; icon: string }> = {
  VIDRIO: { color: '#1F5FAE', label: 'Vidrio', icon: 'window-closed-variant' },
  ALUMINIO: { color: '#475569', label: 'Aluminio', icon: 'ruler' },
  MOSTRADOR: { color: '#A44A2A', label: 'Mostrador', icon: 'storefront-outline' },
};

/**
 * Chip de área. Claro: texto del color del área sobre la superficie. Oscuro: chip relleno con el color
 * del área y texto blanco (los colores de área no llegan a 4,5:1 sobre las superficies oscuras).
 */
export function areaChipColors(scheme: Scheme, area: AreaKey): { bg: string; fg: string; border: string } {
  const { color } = areas[area];
  return scheme === 'light'
    ? { bg: palettes.light.surface, fg: color, border: color }
    : { bg: color, fg: '#FFFFFF', border: color };
}

/** Sombra mínima del botón flotante (el resto de superficies sólo lleva borde). */
export const floating = { elevation: 3, shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 8, md: 12, pill: 999 } as const;

/** Tipografía del sistema. Título 22 negrita, cuerpo 14–15, etiquetas 12. */
export const type = {
  screenTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  section: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  bodySmall: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  button: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
} as const;

/** Medidas de controles: botones compactos, zona táctil de al menos 44. */
export const sizes = {
  minTouch: 44,
  button: 40, buttonSmall: 36,
  chip: 28, segmented: 36,
  listRow: 56, header: 52, tabBar: 56,
  fab: 56, icon: 20, iconSmall: 16,
} as const;

/** `hitSlop` vertical para que un control de `height` alcance la zona táctil mínima. */
export function touchSlop(height: number): number {
  return Math.max(0, Math.ceil((sizes.minTouch - height) / 2));
}

export function resolveScheme(preference: ThemePreference, system: string | null | undefined): Scheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return system === 'dark' ? 'dark' : 'light';
}

export function parsePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Contraste WCAG entre dos colores #RRGGBB. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export type ButtonKind = 'primary' | 'secondary';
export function buttonColors(scheme: Scheme, kind: ButtonKind, disabled = false) {
  const p = palettes[scheme];
  const base = kind === 'primary'
    ? { bg: p.primary, fg: p.onPrimary, border: p.primary }
    : { bg: p.surface, fg: p.primaryText, border: p.border };
  return { ...base, opacity: disabled ? 0.5 : 1 };
}

/** Segmento o chip de filtro: el seleccionado se distingue por fondo, borde y peso, no sólo color. */
export function selectableColors(scheme: Scheme, selected: boolean) {
  const p = palettes[scheme];
  return selected
    ? { bg: p.primarySoft, fg: p.primaryText, border: p.primaryText, fontWeight: '700' as const }
    : { bg: p.surface, fg: p.textMuted, border: p.border, fontWeight: '500' as const };
}

/** Etiqueta del número de pedido en el taller: oscura en claro; en oscuro se invierte para seguir destacando. */
export function orderTagColors(scheme: Scheme) {
  const p = palettes[scheme];
  return { bg: p.text, fg: p.surface };
}

/** Corte en la barra de aluminio y círculo de la lista de cortes: pendiente suave con borde, cortado relleno. */
export function cutColors(scheme: Scheme, done: boolean) {
  const p = palettes[scheme];
  return done ? { bg: p.primary, fg: p.onPrimary, border: p.primary } : { bg: p.primarySoft, fg: p.primaryText, border: p.primaryText };
}

/** Etiqueta accesible de un segmento: "Pendientes, 3, 1 de 3". */
export function segmentLabel(label: string, index: number, total: number, count?: number): string {
  return [label, count === undefined ? null : String(count), `${index + 1} de ${total}`].filter(Boolean).join(', ');
}

/**
 * Estados → tono del chip. Operativo y financiero van siempre en chips separados; el financiero
 * pendiente se rotula "Sin pagar" para no confundirlo con el operativo.
 */
type Chip = { tone: Tone; label: string; icon: string };
export const operationalChips: Record<'PENDIENTE' | 'EN_PROCESO' | 'LISTO' | 'ENTREGADO', Chip> = {
  PENDIENTE: { tone: 'warning', label: 'Pendiente', icon: 'clock-outline' },
  EN_PROCESO: { tone: 'info', label: 'En proceso', icon: 'progress-wrench' },
  LISTO: { tone: 'success', label: 'Listo', icon: 'check-circle-outline' },
  ENTREGADO: { tone: 'neutral', label: 'Entregado', icon: 'truck-check-outline' },
};
export const financialChips: Record<'PENDIENTE' | 'PARCIAL' | 'PAGADO', Chip> = {
  PENDIENTE: { tone: 'danger', label: 'Sin pagar', icon: 'cash-remove' },
  PARCIAL: { tone: 'warning', label: 'Abono parcial', icon: 'cash-minus' },
  PAGADO: { tone: 'success', label: 'Pagado', icon: 'cash-check' },
};
export const stockChips: Record<'OK' | 'POR_AGOTARSE' | 'AGOTADO' | 'SIN_CONTEO', Chip> = {
  OK: { tone: 'success', label: 'OK', icon: 'check-circle-outline' },
  POR_AGOTARSE: { tone: 'warning', label: 'Por agotarse', icon: 'alert-outline' },
  AGOTADO: { tone: 'danger', label: 'Agotado', icon: 'close-octagon-outline' },
  SIN_CONTEO: { tone: 'neutral', label: 'Sin conteo', icon: 'help-circle-outline' },
};
