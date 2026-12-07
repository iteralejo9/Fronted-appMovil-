import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { session } from './api';
import { currentContextRevision, useSession } from './context';
import { ActionButton, Card, Screen, typography } from './components';
import { colors, radius, space } from './design';
import { acceptInvitation, invitationBadFormat, invitationInputNote, invitationRejected, normalizeInvitationInput, validInvitationCode } from './invitation';
import { errorFeedback, successFeedback } from './feedback';

const styles = StyleSheet.create({ input: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.small, padding: space.md, minHeight: 48, ...typography.body } });

export function JoinCompany() {
  const s = useSession();
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [uncertain, setUncertain] = useState(false);
  const active = useRef(false), submitting = useRef(false), focusRevision = useRef(0);
  useFocusEffect(useCallback(() => {
    if (!s.ready) return;
    if (!s.authenticated) { router.replace('/'); return; }
    active.current = true; focusRevision.current++;
    return () => { active.current = false; focusRevision.current++; setCode(''); if (submitting.current) { setBusy(false); setUncertain(true); setError('No pudimos confirmar el resultado. Consulta tus empresas antes de intentar de nuevo.'); } };
  }, [s.ready, s.authenticated]));
  if (!s.authenticated) return null;
  const linkNote = invitationInputNote(code);
  const submit = async () => {
    if (submitting.current || uncertain) return;
    const { code: value } = normalizeInvitationInput(code);
    if (!code.trim()) { setError('Escribe tu código de invitación.'); return; }
    if (!validInvitationCode(value)) { setError(invitationBadFormat); return; }
    submitting.current = true; setBusy(true); setError('');
    const revision = currentContextRevision(), focus = focusRevision.current;
    const result = await acceptInvitation((path, init) => session.requestOnce(path, init), value);
    submitting.current = false;
    if (!active.current || focus !== focusRevision.current || revision !== currentContextRevision()) return;
    setBusy(false);
    if (result !== 'accepted') errorFeedback('No se pudo confirmar la invitación.');
    if (result === 'accepted') { setCode(''); successFeedback('Invitación aceptada'); router.replace('/companies'); }
    else if (result === 'rejected') setError(invitationRejected);
    else if (result === 'rate-limit') setError('Demasiados intentos. Espera antes de volver a intentarlo.');
    else if (result === 'session') { setCode(''); setUncertain(true); setError('Tu sesión no está disponible. Vuelve a iniciar sesión y consulta tus empresas.'); }
    else if (result === 'uncertain') { setCode(''); setUncertain(true); setError('No pudimos confirmar el resultado. Consulta tus empresas antes de intentar de nuevo.'); }
    else setError('No se pudo completar la solicitud. Intenta de nuevo.');
  };
  return <Screen>
    <Text accessibilityRole="header" style={typography.title}>Unirme a una empresa</Text>
    <Text style={typography.body}>Pega el código o el enlace que te compartieron. Debes haber entrado con el mismo correo al que se envió la invitación.</Text>
    <Card>
      <Text style={typography.body}>Código o enlace de invitación</Text>
      <TextInput accessibilityLabel="Código o enlace de invitación" value={code} onChangeText={value => { setCode(value); if (error) setError(''); }} autoCapitalize="none" autoCorrect={false} spellCheck={false} multiline editable={!busy && !uncertain} style={styles.input}/>
      {!!linkNote && <Text style={typography.body}>{linkNote}</Text>}
    </Card>
    {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{error}</Text>}
    {!uncertain && <ActionButton title={busy ? 'Enviando…' : 'Unirme'} disabled={busy} onPress={() => void submit()}/>}
    <ActionButton title={uncertain ? 'Consultar mis empresas' : 'Volver a mis empresas'} secondary disabled={busy} onPress={() => { setCode(''); router.replace('/companies'); }}/>
  </Screen>;
}
