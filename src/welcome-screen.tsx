import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInLeft, ReduceMotion } from 'react-native-reanimated';
import { useSession } from './context';
import { typography } from './components';
import { brand, colors, radius, space } from './design';
import { touchFeedback } from './feedback';

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const BENEFITS: { place: string; title: string; text: string; icon: Icon }[] = [
  { place: 'MOSTRADOR', title: 'Pedidos en segundos', text: 'Vidrio, aluminio y accesorios en un solo pedido, con el precio al instante.', icon: 'storefront-outline' },
  { place: 'TALLER', title: 'Cada bodega recibe lo suyo al instante', text: 'Vidrio y aluminio ven sólo sus comandas, con medidas y cortes.', icon: 'hammer-wrench' },
  { place: 'CAJA', title: 'Cobros y saldos claros', text: 'Abonos y saldos de cada pedido, sin cuentas a mano.', icon: 'cash-register' },
];
/** Entradas suaves y cortas (≤ 200 ms); con "reducir movimiento" del sistema no se animan. */
const enter = (delay: number) => FadeInDown.duration(200).delay(delay).reduceMotion(ReduceMotion.System);

export function Welcome() {
  const s = useSession();
  const insets = useSafeAreaInsets();
  useEffect(() => { if (s.ready && s.authenticated) router.replace('/companies'); }, [s.ready, s.authenticated]);
  return <View style={{ flex: 1 }}>
    <StatusBar style="light"/>
    <LinearGradient colors={brand.gradient} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}/>
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.lg, gap: space.xl }}>
      <Animated.View entering={enter(0)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: space.xxl * 2, height: space.xxl * 2, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="window-closed-variant" size={space.xxl + space.sm} color={colors.tealButton}/>
        </View>
        <View style={{ flex: 1, gap: space.xs }}>
          <Text accessibilityRole="header" style={[typography.title, { color: brand.onBrand }]}>VidriAlum Control</Text>
          <Text style={[typography.bodyLarge, { color: brand.onBrandMuted }]}>Del mostrador al taller, sin papeles.</Text>
        </View>
      </Animated.View>
      <Illustration/>
      <Benefits/>
      <View style={{ gap: space.md, marginTop: 'auto' }}>
        {!s.ready
          ? <View style={{ alignItems: 'center', gap: space.sm, minHeight: 56 }}><ActivityIndicator color={brand.onBrand} accessibilityLabel="Cargando sesión"/><Text style={[typography.body, { color: brand.onBrandMuted }]}>Cargando…</Text></View>
          : <>
            <BrandButton title="Iniciar sesión" primary onPress={() => router.push('/login')}/>
            <BrandButton title="Crear cuenta" onPress={() => router.push('/register')}/>
          </>}
        {!!s.notice && <View style={{ backgroundColor: colors.errorBackground, borderRadius: radius.small, padding: space.md }}><Text accessibilityRole="alert" style={typography.error}>{s.notice}</Text></View>}
      </View>
    </ScrollView>
  </View>;
}

/** Dos paneles de vidrio translúcidos sobre una barra de aluminio. Decorativa: oculta al lector de pantalla. */
function Illustration() {
  return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ height: 190, alignItems: 'center', justifyContent: 'flex-end' }}>
    <View style={{ width: 260, height: 190 }}>
      {/* La animación de entrada va en un contenedor sin transform; el giro, en la vista interior (evita el aviso de Reanimated). */}
      <Animated.View entering={enter(60)} style={{ position: 'absolute', left: space.lg, top: space.lg, width: 118, height: 148 }}>
        <View style={{ flex: 1, borderRadius: radius.small, backgroundColor: brand.glass, borderWidth: 1, borderColor: brand.glassEdge, transform: [{ rotate: '-6deg' }] }}/>
      </Animated.View>
      <Animated.View entering={enter(140)} style={{ position: 'absolute', right: space.lg, top: space.xs, width: 128, height: 160, borderRadius: radius.small, backgroundColor: brand.glassStrong, borderWidth: 1.5, borderColor: brand.glassEdge, overflow: 'hidden' }}>
        {/* Brillos del vidrio */}
        <View style={{ position: 'absolute', left: space.xl, top: -space.xl, width: space.sm + space.xs, height: 220, backgroundColor: brand.glassStrong, transform: [{ rotate: '28deg' }] }}/>
        <View style={{ position: 'absolute', left: space.xxl * 2, top: -space.xl, width: space.xs, height: 220, backgroundColor: brand.glass, transform: [{ rotate: '28deg' }] }}/>
      </Animated.View>
      <Animated.View entering={FadeInLeft.duration(200).delay(220).reduceMotion(ReduceMotion.System)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <LinearGradient colors={brand.aluminum} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ height: space.lg + space.xs, borderRadius: space.xs, borderWidth: 1, borderColor: brand.aluminumEdge }}/>
      </Animated.View>
    </View>
  </View>;
}

/** Carrusel de 3 beneficios: se desliza o se elige con los puntos (no depende sólo del gesto). */
function Benefits() {
  const { width } = useWindowDimensions();
  const pageWidth = width - space.lg * 2;
  const [index, setIndex] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.max(0, Math.min(BENEFITS.length - 1, Math.round(e.nativeEvent.contentOffset.x / pageWidth))));
  const go = (i: number) => { touchFeedback(); setIndex(i); scroller.current?.scrollTo({ x: i * pageWidth, animated: true }); };
  return <Animated.View entering={enter(200)} style={{ gap: space.sm }}>
    <ScrollView ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd} style={{ width: pageWidth }}>
      {BENEFITS.map((b, i) => <View key={b.title} accessible accessibilityLabel={`${b.title}. ${b.text} Beneficio ${i + 1} de ${BENEFITS.length}.`} style={{ width: pageWidth }}>
        <View style={{ backgroundColor: brand.panel, borderColor: brand.panelEdge, borderWidth: 1, borderRadius: radius.card, padding: space.xl, gap: space.md, minHeight: 190 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ width: space.xxl + space.lg, height: space.xxl + space.lg, borderRadius: radius.circle, backgroundColor: brand.glassStrong, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name={b.icon} size={space.xl + space.xs} color={brand.onBrand}/>
            </View>
            <Text style={[typography.eyebrow, { color: brand.onBrand }]}>{b.place}</Text>
          </View>
          <Text style={[typography.section, { color: brand.onBrand }]}>{b.title}</Text>
          <Text style={[typography.body, { color: brand.onBrandMuted }]}>{b.text}</Text>
        </View>
      </View>)}
    </ScrollView>
    <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {BENEFITS.map((b, i) => <Pressable key={b.title} accessibilityRole="button" accessibilityLabel={`Ver beneficio ${i + 1} de ${BENEFITS.length}: ${b.title}`} accessibilityState={{ selected: i === index }} onPress={() => go(i)}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ height: space.sm + space.xs, width: i === index ? space.xl : space.sm + space.xs, borderRadius: radius.circle, backgroundColor: i === index ? brand.onBrand : brand.dot }}/>
      </Pressable>)}
    </View>
  </Animated.View>;
}

/** Botones sobre el degradado: el principal relleno en blanco (texto del color principal) y el secundario con contorno. */
function BrandButton({ title, onPress, primary = false }: { title: string; onPress: () => void; primary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => { touchFeedback(); onPress(); }}
    style={({ pressed }) => ({ minHeight: 56, borderRadius: radius.small, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg,
      backgroundColor: primary ? colors.surface : 'transparent', borderWidth: primary ? 0 : 1.5, borderColor: brand.onBrand,
      opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
    <Text style={[typography.button, { color: primary ? colors.tealButton : brand.onBrand }]}>{title}</Text>
  </Pressable>;
}
