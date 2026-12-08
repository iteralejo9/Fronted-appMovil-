import React from 'react';
import { Text, View } from 'react-native';
import { areaColors, colors, radius, space } from './design';
import { typography } from './components';
import { chargeModeText, formatCm, type Aluminum } from './orders';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { formatMoney, type Order } from './orders';
import Svg, { Defs, Pattern, Rect, Path } from 'react-native-svg';
import { barDisplay } from './order-preview';

/** Cómo se cobra un aluminio y de quién es el retal; con icono y texto, nunca sólo color. */
export function ChargeModeNote({ mode }: { mode?: string | null }) {
  const text = chargeModeText(mode);
  if (!text) return null;
  return <View accessible accessibilityLabel={text} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.tealLight, borderRadius: radius.small, padding: space.sm }}>
    <MaterialCommunityIcons name={mode === 'POR_METRO' ? 'ruler' : 'package-variant-closed'} size={20} color={colors.tealButton}/>
    <Text style={[typography.body, { flex: 1 }]}>{text}</Text>
  </View>;
}

export function ageLabel(date: string, now = Date.now()): string {
  const elapsed = now - Date.parse(date);
  if (!Number.isFinite(elapsed) || elapsed < 0) return 'Ahora';
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return 'Ahora';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `Hace ${hours} h` : `Hace ${Math.floor(hours / 24)} días`;
}

export function PaymentProgress({ order }: { order: Order }) {
  const total = Number(order.total), paid = Number(order.paid);
  const progress = total > 0 && Number.isFinite(total) && Number.isFinite(paid) ? Math.max(0, Math.min(1, paid / total)) : 0;
  return <View style={{gap:space.sm}}><Text style={typography.section}>Saldo: {formatMoney(order.balance, order.currency)}</Text><View accessibilityRole="progressbar" accessibilityLabel="Progreso del pago" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} style={{height:space.md,backgroundColor:colors.border,borderRadius:radius.small,overflow:'hidden'}}><View style={{width:`${progress * 100}%`,height:'100%',backgroundColor:colors.tealButton}}/></View><Text style={typography.body}>Pagado: {formatMoney(order.paid, order.currency)} · Total: {formatMoney(order.total, order.currency)}</Text></View>;
}

export function GlassMode({ mode }: { mode?: string | null }) {
  const label = mode === 'PLANCHA_COMPLETA' ? 'Plancha completa' : mode === 'MEDIA_PLANCHA' ? 'Media plancha' : mode === 'CORTE_A_MEDIDA' ? 'Corte a medida' : null;
  return label ? <Text style={typography.body}>{label}</Text> : null;
}

export function AluminumBars({ aluminum }: { aluminum: { chargeMode?: string; bars: { cutsMm:number[]; offcutMm:number; piece?: 'PIEZA'|'MEDIA_PIEZA'; paidLengthMm?:number; customerOffcutMm?:number }[] } }) {
  return <View style={{ gap: space.md }}>{aluminum.bars.map((bar, index) => { const { isPiece, complete, remainder } = barDisplay(aluminum.chargeMode, bar); return <View key={index} style={{ gap: space.sm }}><Text style={typography.section}>Barra {index + 1}{bar.piece ? ` · ${bar.piece === 'PIEZA' ? 'Pieza' : 'Media pieza'}` : ''}</Text>{bar.paidLengthMm !== undefined && <Text style={typography.body}>Largo pagado: {formatCm(bar.paidLengthMm)}</Text>}{complete ? <View accessibilityLabel={`Barra ${index + 1}: cortes ${bar.cutsMm.map(formatCm).join(', ')}${remainder !== undefined ? `; sobrante ${formatCm(remainder)}` : ''}`} style={{ flexDirection: 'row', minHeight: space.xxl * 2, borderWidth: 1, borderColor: areaColors.ALUMINIO.fg, borderRadius: radius.small, overflow: 'hidden' }}>{bar.cutsMm.map((cut, i) => <View key={i} style={{ flex: Math.max(cut, 1), backgroundColor: areaColors.ALUMINIO.bg, borderRightWidth: 1, borderColor: areaColors.ALUMINIO.fg, minWidth: space.xs, justifyContent: 'center', overflow:'hidden' }}><Text style={[typography.muted, { textAlign:'center' }]} numberOfLines={1}>{formatCm(cut)}</Text></View>)}{remainder !== undefined && remainder > 0 && <View style={{ flex: remainder, backgroundColor: colors.border, minWidth: space.xs, justifyContent:'center', overflow:'hidden' }}><Svg width="100%" height="100%" style={{ position:'absolute' }}><Defs><Pattern id="stripes" width="8" height="8" patternUnits="userSpaceOnUse"><Path d="M-2 8 L8 -2 M2 10 L10 2" stroke={colors.muted} strokeWidth="1"/></Pattern></Defs><Rect width="100%" height="100%" fill="url(#stripes)"/></Svg><Text style={[typography.muted, { textAlign:'center', backgroundColor:colors.surface }]} numberOfLines={1}>{formatCm(remainder)}</Text></View>}</View> : <Text style={typography.body}>Detalle de pieza pendiente.</Text>}<Text style={typography.body}>Cortes: {bar.cutsMm.map(formatCm).join(' · ')}</Text>{remainder !== undefined && <Text style={typography.body}>{isPiece ? 'Sobrante del cliente' : 'Retal'}: {formatCm(remainder)}</Text>}</View>})}</View>;
}
