import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { session } from './api';
import { ActionButton, Card, Screen, typography } from './components';
import { useSession } from './context';
import { colors } from './design';
import { loadMemberDetail, type MemberDetail } from './member-detail';
import { classifyTeamError, type TeamError } from './team';
import { loadAssignmentPreview, type PreviewArea } from './assignment-preview';

type State = { companyId: string; membershipId: string; kind: 'loading' | 'ready' | TeamError; detail?: MemberDetail };
type PreviewState = { companyId: string; membershipId: string; kind: 'loading' | 'ready' | TeamError; areas: PreviewArea[] };
const messages: Record<TeamError, string> = {
  offline: 'No hay conexión con el servidor. Comprueba tu red y vuelve a intentarlo.',
  expired: 'Tu sesión ha terminado. Inicia sesión nuevamente.',
  denied: 'No tienes permiso para consultar este miembro.',
  unavailable: 'El miembro, la empresa o el módulo no están disponibles.',
  error: 'No se pudo cargar el detalle. Inténtalo de nuevo.',
};
const memberStatus: Record<MemberDetail['status'], string> = { INVITED: 'Invitada', ACTIVE: 'Activa', SUSPENDED: 'Suspendida', REVOKED: 'Revocada' };

export function MemberDetailScreen() {
  const s = useSession();
  const companyId = s.company?.id;
  const params = useLocalSearchParams<{ membershipId?: string }>();
  const membershipId = typeof params.membershipId === 'string' ? params.membershipId : '';
  const [state, setState] = useState<State | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setState(null);
    setPreview(null);
    if (!s.ready) return () => { active = false; };
    if (!s.authenticated) { router.replace('/'); return () => { active = false; }; }
    if (!companyId) { router.replace('/companies'); return () => { active = false; }; }
    if (!membershipId) { router.replace('/team'); return () => { active = false; }; }
    setState({ companyId, membershipId, kind: 'loading' });
    void loadMemberDetail(path => session.request(path), companyId, membershipId, () => active).then(detail => {
      if (!active || !detail) return;
      setState({ companyId, membershipId, kind: 'ready', detail });
      setPreview({ companyId, membershipId, kind: 'loading', areas: [] });
      void loadAssignmentPreview(path => session.request(path), companyId, detail.areas.map(area => area.id), () => active).then(result => {
        if (!active || result.kind === 'stale') return;
        setPreview(result.kind === 'ready' ? { companyId, membershipId, kind: 'ready', areas: result.areas } : { companyId, membershipId, kind: 'denied', areas: [] });
      }).catch(error => { if (active) setPreview({ companyId, membershipId, kind: classifyTeamError(error), areas: [] }); });
    }).catch(error => { if (active) setState({ companyId, membershipId, kind: classifyTeamError(error) }); });
    return () => { active = false; };
  }, [s.ready, s.authenticated, companyId, membershipId, attempt]));

  if (!s.authenticated || !s.company) return null;
  const current = state?.companyId === s.company.id && state.membershipId === membershipId ? state : null;
  const kind = current?.kind ?? 'loading';
  const detail = current?.detail;
  const currentPreview = preview?.companyId === s.company.id && preview.membershipId === membershipId ? preview : null;
  return <Screen>
    <Text style={typography.eyebrow}>EQUIPO · {s.company.name}</Text>
    <Text accessibilityRole="header" style={typography.title}>Detalle del miembro</Text>
    {kind === 'loading' ? <Card><ActivityIndicator color={colors.tealButton} accessibilityLabel="Cargando miembro"/><Text style={typography.body}>Cargando detalle…</Text></Card> :
      kind === 'ready' && detail ? <>
        <Card><Text accessibilityRole="header" style={typography.section}>{detail.user.name}</Text>
          <Text style={typography.muted}>Membresía: {memberStatus[detail.status]}</Text>
          <Text style={typography.muted}>Cuenta: {detail.user.status === 'ACTIVE' ? 'Activa' : 'Desactivada'}</Text></Card>
        <Card><Text accessibilityRole="header" style={typography.section}>Roles globales</Text>
          {detail.globalRoles.length === 0 ? <Text style={typography.muted}>Sin roles globales asignados.</Text> :
            detail.globalRoles.map(role => <Text key={role.id} style={typography.body}>{role.name}</Text>)}
        </Card>
        <Text accessibilityRole="header" style={typography.section}>Áreas asignadas</Text>
        {detail.areas.length === 0 ? <Card><Text style={typography.muted}>Sin áreas asignadas.</Text></Card> : detail.areas.map(area => <Card key={area.id}>
          <Text accessibilityRole="header" style={typography.section}>{area.name}</Text>
          <Text style={typography.muted}>Estado: {area.status === 'ACTIVE' ? 'Activa' : 'Desactivada'}</Text>
          {area.roles.length === 0 ? <Text style={typography.muted}>Sin roles en esta área.</Text> : area.roles.map(role => <Text key={role.id} style={typography.body}>{role.name}</Text>)}
        </Card>)}
        <Card>
          <Text accessibilityRole="header" style={typography.section}>Administrar áreas · Vista previa</Text>
          <Text style={typography.body}>La selección múltiple y el guardado aún no están disponibles. No se realizarán cambios.</Text>
          {!currentPreview || currentPreview.kind === 'loading' ? <><ActivityIndicator color={colors.tealButton} accessibilityLabel="Cargando áreas disponibles"/><Text style={typography.muted}>Cargando áreas disponibles…</Text></> :
            currentPreview.kind === 'ready' ? currentPreview.areas.length === 0 ? <Text style={typography.muted}>No hay áreas disponibles en esta empresa.</Text> :
              currentPreview.areas.map(area => <View key={area.id} accessible accessibilityRole="checkbox"
                accessibilityLabel={`${area.name}, ${area.status === 'ACTIVE' ? 'activa' : 'desactivada'}, ${area.assigned ? 'asignada' : 'no asignada'}`}
                accessibilityState={{ checked: area.assigned, disabled: true }}
                style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Text accessible={false} style={{ color: colors.navy, fontSize: 20 }}>{area.assigned ? '☑' : '☐'}</Text>
                <Text accessible={false} style={[typography.body, { flexShrink: 1 }]}>{area.name} · {area.status === 'ACTIVE' ? 'Activa' : 'Desactivada'}</Text>
              </View>) : <Text accessibilityRole="alert" style={typography.muted}>{currentPreview.kind === 'denied' ? 'No tienes permiso para consultar las áreas disponibles.' : messages[currentPreview.kind]}</Text>}
          <ActionButton title="Guardar cambios · No disponible" disabled onPress={() => {}}/>
        </Card>
      </> : kind !== 'ready' ? <Card><Text accessibilityRole="alert" style={typography.error}>{messages[kind]}</Text>
        {kind !== 'denied' && kind !== 'expired' && <ActionButton title="Reintentar" onPress={() => setAttempt(value => value + 1)}/>}
      </Card> : null}
    <ActionButton title="Volver a equipo" secondary onPress={() => router.replace('/team')}/>
  </Screen>;
}
