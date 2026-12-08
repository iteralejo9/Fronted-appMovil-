export const colors = {
  navy: '#102C57', teal: '#168F91', tealButton: '#086F72', background: '#F5F7FA',
  surface: '#FFFFFF', text: '#182D46', muted: '#4A6076', border: '#DCE5ED',
  error: '#A32B2B', errorBackground: '#FDECEC', amber: '#805400', amberBackground: '#FFF5DC', tealLight: '#E4F3F3', overlay: 'rgba(16,44,87,0.55)',
} as const;

/**
 * Bienvenida: degradado del color principal y formas translúcidas sobre él. El texto encima es blanco
 * (≥ 5,9:1 sobre tealButton y más sobre navy); `onBrandMuted` sólo para texto secundario de 16 px o más.
 */
export const brand = {
  gradient: ['#086F72', '#0A5A6B', '#102C57'] as const,
  onBrand: '#FFFFFF', onBrandMuted: 'rgba(255,255,255,0.88)',
  glass: 'rgba(255,255,255,0.16)', glassStrong: 'rgba(255,255,255,0.30)', glassEdge: 'rgba(255,255,255,0.55)',
  aluminum: ['#E6EBEF', '#B7C1C9', '#8E9AA4'] as const, aluminumEdge: '#6F7C87',
  dot: 'rgba(255,255,255,0.45)',
  /** Tarjetas con texto sobre el degradado: oscurecen el fondo para que el blanco supere 7:1. */
  panel: 'rgba(16,44,87,0.42)', panelEdge: 'rgba(255,255,255,0.22)',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { small: 10, card: 16, circle: 999 } as const;
export const productSwatches: Record<string, string> = { negro:'#182D46', 'madera claro':'#C49361', 'madera oscuro':'#6B4423', natural:'#9BA6AD', blanco:'#FFFFFF', claro:'#E4F3F3', bronce:'#9C6948', gris:'#6B7280', verde:'#327451', azul:'#1E56A0', espejo:'#B5C4CB', reflectivo:'#8EA3A8', 'esmerilado/satinado':'#DCE5ED', catedral:'#D8C7A9' };

export const areaColors = {
  VIDRIO: { fg: '#1E56A0', bg: '#E7EFFA', label: 'Vidrio', icon: 'window-closed-variant' },
  ALUMINIO: { fg: '#4A5565', bg: '#EDF0F3', label: 'Aluminio', icon: 'ruler' },
  MOSTRADOR: { fg: '#9C4221', bg: '#FCEDE6', label: 'Mostrador', icon: 'storefront-outline' },
} as const;

export const operationalStatus = {
  PENDIENTE: { fg: '#805400', bg: '#FFF5DC', label: 'Pendiente', icon: 'clock-outline' },
  EN_PROCESO: { fg: '#5B3BA6', bg: '#EFEAFB', label: 'En proceso', icon: 'progress-wrench' },
  LISTO: { fg: '#1B6B3A', bg: '#E3F4E8', label: 'Listo', icon: 'check-circle-outline' },
  ENTREGADO: { fg: '#102C57', bg: '#E6ECF5', label: 'Entregado', icon: 'truck-check-outline' },
} as const;

export const financialStatus = {
  PENDIENTE: { fg: '#805400', bg: '#FFF5DC', label: 'Sin pagar', icon: 'clock-outline' },
  PARCIAL: { fg: '#9D174D', bg: '#FCE7F0', label: 'Abono parcial', icon: 'cash-minus' },
  PAGADO: { fg: '#FFFFFF', bg: '#1B6B3A', label: 'Pagado', icon: 'cash-check' },
} as const;

/** Estado de existencias (docs/CONTRATO_EXISTENCIAS.md): siempre con icono y texto, nunca sólo color. */
export const stockStatusColors = {
  OK: { fg: '#1B6B3A', bg: '#E3F4E8', label: 'OK', icon: 'check-circle-outline' },
  POR_AGOTARSE: { fg: '#805400', bg: '#FFF5DC', label: 'Por agotarse', icon: 'alert-outline' },
  AGOTADO: { fg: '#A32B2B', bg: '#FDECEC', label: 'Agotado', icon: 'close-octagon-outline' },
  SIN_CONTEO: { fg: '#4A6076', bg: '#EDF0F3', label: 'Sin conteo', icon: 'help-circle-outline' },
} as const;
