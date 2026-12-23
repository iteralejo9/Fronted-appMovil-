/** Piezas que comparten las pantallas rediseñadas: carga, vacío, error, muestra de color y campo de formulario. */
import React, { useState } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { router } from 'expo-router';
import { accessFailureMessage, type AccessFailure } from '../access';
import { Card, Icon, SecondaryButton, StatusChip } from './components';
import { useTheme } from './theme-context';
import { radius, sizes, space, type } from './theme';

export function Skeleton({ label }: { label: string }) {
  const { colors } = useTheme();
  return <View accessible accessibilityLabel={label} style={{ gap: space.md }}>
    {[0, 1, 2].map(i => <View key={i} style={{ height: i === 0 ? 160 : sizes.listRow, borderRadius: radius.md, backgroundColor: colors.border, opacity: 0.6 }} />)}
  </View>;
}

export function Empty({ text, icon = 'clipboard-check-outline', children }: { text: string; icon?: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  return <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
    <Icon name={icon} size={40} color={colors.textMuted} />
    <Text style={[type.body, { color: colors.text, textAlign: 'center' }]}>{text}</Text>
    {children}
  </Card>;
}

export function ErrorCard({ failure, onRetry }: { failure: AccessFailure; onRetry: () => void }) {
  const { colors } = useTheme();
  const retry = failure === 'offline' || failure === 'error';
  return <Card>
    <View accessibilityRole="alert" style={{ gap: space.sm }}>
      <StatusChip tone="danger" icon="alert-circle-outline" label={failure === 'denied' ? 'Sin acceso' : failure === 'expired' ? 'Sesión terminada' : 'Error'} />
      <Text style={[type.body, { color: colors.text }]}>{failure === 'denied' ? 'No tienes acceso a esta sección.' : accessFailureMessage[failure]}</Text>
    </View>
    {retry ? <SecondaryButton title="Reintentar" icon="refresh" onPress={onRetry} />
      : failure === 'expired' ? <SecondaryButton title="Volver a entrar" onPress={() => router.replace('/')} /> : null}
  </Card>;
}

/** Puntito de color; siempre junto al nombre. Sin color: sólo el contorno. */
export function Swatch({ hex, size = 14 }: { hex: string | null; size?: number }) {
  const { colors } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.textMuted, backgroundColor: hex ?? 'transparent' }} />;
}

/** Aviso de error dentro de un formulario: ícono y texto, anunciado por el lector de pantalla. */
export function FormError({ text }: { text: string }) {
  return text ? <View accessibilityRole="alert" accessibilityLiveRegion="polite"><StatusChip tone="danger" icon="alert-circle-outline" label={text} /></View> : null;
}

export function Field({ label, error = '', ...input }: { label: string; error?: string } & Omit<TextInputProps, 'style'>) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return <View style={{ gap: space.xs }}>
    <Text style={[type.label, { color: colors.textMuted }]}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={colors.textMuted} {...input} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={[type.body, { minHeight: sizes.minTouch, paddingHorizontal: space.md, borderWidth: 1, borderColor: focused ? colors.primaryText : colors.border, borderRadius: radius.sm, backgroundColor: colors.background, color: colors.text }]} />
    <FormError text={error} />
  </View>;
}
