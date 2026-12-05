import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { session } from './api';
import { ActionButton, Card, Screen, typography } from './components';
import { useSession } from './context';
import { colors } from './design';
import { classifyTeamError, loadTeam, type TeamError, type TeamMember } from './team';

type ViewState = { companyId: string; kind: 'loading' | 'ready' | TeamError; members: TeamMember[]; membershipId?: string; owner?: boolean };
const messages: Record<TeamError, string> = {
  offline: 'No hay conexión con el servidor. Comprueba tu red y vuelve a intentarlo.',
  expired: 'Tu sesión ha terminado. Inicia sesión nuevamente.',
  denied: 'No tienes permiso para consultar el equipo de esta empresa.',
  unavailable: 'La empresa o el módulo de equipo no están disponibles. Comprueba tu acceso o vuelve a seleccionar la empresa.',
  error: 'No se pudo cargar el equipo. Inténtalo de nuevo.',
};
const membershipStatus: Record<TeamMember['status'], string> = { INVITED: 'Invitada', ACTIVE: 'Activa', SUSPENDED: 'Suspendida', REVOKED: 'Revocada' };

export function TeamScreen() {
  const s = useSession();
  const companyId = s.company?.id;
  const [state, setState] = useState<ViewState | null>(null);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setState(null);
    if (!s.ready) return () => { active = false; };
    if (!s.authenticated) { router.replace('/'); return () => { active = false; }; }
    if (!companyId) { router.replace('/companies'); return () => { active = false; }; }
    setState({ companyId, kind: 'loading', members: [] });
    void loadTeam(path => session.request(path), companyId, () => active).then(result => {
      if (!active || result.kind === 'stale') return;
      setState(result.kind === 'ready'
        ? { companyId, kind: 'ready', members: result.members, membershipId: result.membershipId, owner: result.owner }
        : { companyId, kind: 'denied', members: [] });
    }).catch(error => { if (active) setState({ companyId, kind: classifyTeamError(error), members: [] }); });
    return () => { active = false; };
  }, [s.ready, s.authenticated, companyId, attempt]));

  if (!s.authenticated || !s.company) return null;
  const current = state?.companyId === s.company.id ? state : null;
  const kind = current?.kind ?? 'loading';
  return <Screen>
    <Text style={typography.eyebrow}>ESPACIO DE TRABAJO</Text>
    <Text accessibilityRole="header" style={typography.title}>Equipo</Text>
    <Text style={typography.muted}>{s.company.name}</Text>
    {kind === 'loading' ? <Card><ActivityIndicator color={colors.tealButton} accessibilityLabel="Cargando equipo"/><Text style={typography.body}>Cargando equipo…</Text></Card> :
      kind === 'ready' ? <>
        {current?.members.length === 0 ? <Card><Text style={typography.section}>Sin miembros disponibles</Text><Text style={typography.body}>No hay miembros para mostrar en esta empresa.</Text></Card> :
          current?.members.map(member => <Card key={member.id}>
            <Text accessibilityRole="header" style={typography.section}>{member.user.name}</Text>
            {member.id === current.membershipId && <Text style={typography.eyebrow}>{current.owner ? 'PROPIETARIO · TÚ' : 'TÚ'}</Text>}
            <Text style={typography.muted}>Membresía: {membershipStatus[member.status]}</Text>
            <Text style={typography.muted}>Cuenta: {member.user.status === 'ACTIVE' ? 'Activa' : 'Desactivada'}</Text>
            <ActionButton title={`Ver detalle de ${member.user.name}`} secondary onPress={() => router.push({ pathname: '/team/[membershipId]', params: { membershipId: member.id } })}/>
          </Card>)}
      </> : <Card><Text accessibilityRole="alert" style={typography.error}>{messages[kind]}</Text>
        {kind !== 'denied' && kind !== 'expired' && <ActionButton title="Reintentar" onPress={() => setAttempt(value => value + 1)}/>}
        {kind === 'unavailable' && <ActionButton title="Seleccionar empresa" secondary onPress={() => { s.setCompany(null); router.replace('/companies'); }}/>} 
      </Card>}
    <ActionButton title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')}/>
  </Screen>;
}
