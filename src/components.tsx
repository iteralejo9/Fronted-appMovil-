import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors, radius, space } from './design';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming, cancelAnimation } from 'react-native-reanimated';
import { touchFeedback } from './feedback';

export function Screen({ children }: { children: React.ReactNode }) {
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.screen}>{children}</ScrollView>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function ActionButton({ title, onPress, secondary = false, disabled = false, large = false }: {
  title: string; onPress: () => void; secondary?: boolean; disabled?: boolean; large?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }}
    disabled={disabled} onPress={() => { touchFeedback(); onPress(); }} style={({ pressed }) => [styles.button, large && { minHeight: 56 }, secondary && styles.secondary, (pressed || disabled) && styles.dimmed, pressed && { transform: [{ scale: 0.97 }] }]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
  </Pressable>;
}

export function SkeletonList({ label }: { label: string }) {
  const opacity = useSharedValue(0.55);
  useEffect(() => { opacity.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease), reduceMotion: ReduceMotion.System }), -1, true, undefined, ReduceMotion.System); return () => cancelAnimation(opacity); }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <View accessibilityLabel={label} accessibilityRole="progressbar" style={{ gap: space.lg }}>{[0, 1, 2].map(i => <Card key={i}><Animated.View style={[{ height: space.xl, width: '65%', backgroundColor: colors.border, borderRadius: radius.small }, style]}/><Animated.View style={[{ height: space.lg, width: '85%', backgroundColor: colors.border, borderRadius: radius.small }, style]}/></Card>)}</View>;
}

export const typography = StyleSheet.create({
  eyebrow: { color: colors.tealButton, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  title: { color: colors.navy, fontSize: 28, lineHeight: 35, fontWeight: '700' },
  section: { color: colors.navy, fontSize: 20, lineHeight: 27, fontWeight: '700' },
  body: { color: colors.text, fontSize: 16, lineHeight: 24 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  label: { color: colors.navy, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  bodyLarge: { color: colors.text, fontSize: 18, lineHeight: 26, fontWeight: '500' },
  button: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  error: { color: colors.error, fontSize: 16, lineHeight: 24 },
});

const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: space.lg, paddingBottom: space.xxl, gap: space.lg, backgroundColor: colors.background },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.xl, gap: space.md },
  button: { backgroundColor: colors.tealButton, borderRadius: radius.small, minHeight: 48, paddingHorizontal: space.lg, paddingVertical: space.md, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonText: { color: colors.surface, fontWeight: '700', fontSize: 16, textAlign: 'center' },
  secondaryText: { color: colors.navy }, dimmed: { opacity: 0.65 },
});
