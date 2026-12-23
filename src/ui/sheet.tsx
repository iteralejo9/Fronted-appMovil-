/**
 * Hoja inferior y confirmación con los colores del tema (claro u oscuro), para las pantallas rediseñadas.
 * src/bottom-sheet.tsx sigue para las pantallas viejas (colores fijos en claro). Se cierra sin gestos:
 * botón «Cerrar», tocar fuera o el botón atrás de Android.
 */
import React from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton, SecondaryButton } from './components';
import { useTheme } from './theme-context';
import { radius, space, type } from './theme';

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={{ flex: 1 }} />
      <View accessibilityViewIsModal style={{ maxHeight: '80%', backgroundColor: colors.surface, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, borderTopWidth: 1, borderColor: colors.border, paddingBottom: insets.bottom + space.lg }}>
        <View style={{ alignSelf: 'center', width: 36, height: space.xs, borderRadius: radius.pill, backgroundColor: colors.border, marginTop: space.sm }} />
        <Text accessibilityRole="header" style={[type.section, { color: colors.text, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }]}>{title}</Text>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

/** Confirmación con verbo explícito («Marcar listo»), nunca «Aceptar». */
export function ConfirmSheet({ visible, title, message, action, onConfirm, onCancel }: {
  visible: boolean; title: string; message: string; action: string; onConfirm: () => void; onCancel: () => void;
}) {
  const { colors } = useTheme();
  return <Sheet visible={visible} onClose={onCancel} title={title}>
    <Text style={[type.body, { color: colors.text }]}>{message}</Text>
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, flexWrap: 'wrap' }}>
      <SecondaryButton title="Cancelar" onPress={onCancel} />
      <PrimaryButton title={action} onPress={onConfirm} />
    </View>
  </Sheet>;
}
