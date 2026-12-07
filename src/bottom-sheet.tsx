import React, { createContext, useContext, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { colors, radius, space } from './design';
import { ActionButton, typography } from './components';
import { Toaster } from 'sonner-native';

/** Hoja para formularios y confirmaciones; también se cierra sin gestos. */
export function BottomSheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const y = useSharedValue(0);
  useEffect(() => { if (visible) { y.value = 80; y.value = withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System }); } }, [visible, y]);
  const gesture = Gesture.Pan().onUpdate(event => { y.value = Math.max(0, event.translationY); }).onEnd(event => { if (event.translationY > 100) runOnJS(onClose)(); else y.value = withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System }); });
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Modal transparent visible={visible} onRequestClose={onClose} statusBarTranslucent><GestureHandlerRootView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay }}><Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={{ flex: 1 }}/><Animated.View accessibilityViewIsModal style={[{ backgroundColor: colors.surface, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, padding: space.lg, maxHeight: '85%' }, animated]}><GestureDetector gesture={gesture}><View accessibilityLabel="Deslizar para cerrar" style={{ alignItems: 'center', padding: space.md }}><View style={{ width: space.xxl, height: space.xs, borderRadius: radius.small, backgroundColor: colors.muted }}/></View></GestureDetector><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.lg }}>{children}</ScrollView></Animated.View><Toaster /></GestureHandlerRootView></Modal>;
}

type Confirmation = { title: string; message: string; action: string; onConfirm: () => void };
const ConfirmationContext = createContext<(value: Confirmation) => void>(() => {});
export const useConfirmation = () => useContext(ConfirmationContext);
export function ConfirmationProvider({ children }: { children: React.ReactNode }) {
  const [value, setValue] = useState<Confirmation | null>(null);
  return <ConfirmationContext.Provider value={setValue}>{children}<BottomSheet visible={!!value} onClose={() => setValue(null)}><Text accessibilityRole="header" style={typography.section}>{value?.title}</Text><Text style={typography.body}>{value?.message}</Text><ActionButton title={value?.action ?? 'Confirmar'} onPress={() => { const action = value?.onConfirm; setValue(null); action?.(); }}/><ActionButton title="Cancelar" secondary onPress={() => setValue(null)}/></BottomSheet></ConfirmationContext.Provider>;
}
