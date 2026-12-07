import React, { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { ActionButton, Card, typography } from './components';
import { colors, space } from './design';
import { formatMoney } from './orders';
import type { CreatedOrder } from './created-order-data';

export function OrderCreated({order,onNew}:{order:CreatedOrder;onNew:()=>void}) {
  const [detail,setDetail]=useState(false);
  return <ScrollView contentContainerStyle={{padding:space.lg,gap:space.lg}}><Animated.View entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={{alignItems:'center',gap:space.md}}><MaterialCommunityIcons name="check-circle-outline" size={64} color={colors.tealButton}/><Text accessibilityRole="header" style={typography.title}>Pedido #{order.number} creado</Text></Animated.View>{detail&&<Card><Text style={typography.section}>Cliente: {order.customer.name}</Text>{order.lines.map((line,i)=><Text key={i} style={typography.body}>{line.name} · {formatMoney(line.lineTotal,order.currency)}</Text>)}<Text style={typography.section}>Total: {formatMoney(order.total,order.currency)}</Text></Card>}<ActionButton title="Nuevo pedido" onPress={onNew}/><ActionButton title={detail?'Ocultar pedido':'Ver pedido'} secondary onPress={()=>setDetail(!detail)}/></ScrollView>;
}
