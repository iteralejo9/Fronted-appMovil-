import React from 'react';
import { Text, View } from 'react-native';
import { areaColors, colors, radius, space } from './design';
import { typography } from './components';
import { formatCm, type Aluminum } from './orders';
import { formatMoney, type Order } from './orders';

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

export function AluminumBars({ aluminum }: { aluminum: Aluminum }) {
  return <View style={{ gap: space.md }}>{aluminum.bars.map((bar, index) => <View key={index} style={{ gap: space.sm }}><Text style={typography.body}>Barra {index + 1}</Text><View accessibilityLabel={`Barra ${index + 1}: ${bar.cutsMm.map(formatCm).join(', ')}; retal ${formatCm(bar.offcutMm)}`} style={{ flexDirection: 'row', minHeight: space.xxl, borderWidth: 1, borderColor: areaColors.ALUMINIO.fg, borderRadius: radius.small, overflow: 'hidden' }}>{bar.cutsMm.map((cut, i) => <View key={i} style={{ flex: Math.max(cut, 1), backgroundColor: areaColors.ALUMINIO.bg, borderRightWidth: 1, borderColor: areaColors.ALUMINIO.fg, minWidth: space.xs }}/ >)}{bar.offcutMm > 0 && <View style={{ flex: bar.offcutMm, backgroundColor: colors.border, minWidth: space.xs }}/>}</View><Text style={typography.body}>Cortes: {bar.cutsMm.map(formatCm).join(' · ')} · Retal: {formatCm(bar.offcutMm)}</Text></View>)}</View>;
}
