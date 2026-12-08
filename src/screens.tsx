import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { session, configurationError } from './api';
import { useSession, type Company } from './context';
import { ActionButton, Card, Screen, SkeletonList, typography } from './components';
import { colors, radius, space } from './design';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { touchFeedback } from './feedback';
import { accessFailure, accessFailureMessage, dashboardSections, parseAccess, type Access, type AccessFailure } from './access';
import { currentContextRevision } from './context';
import { parseProfile, roleLabel, type Profile } from './profile';
import { usePendingWorkOrders } from './work-order-alerts-native';
import { badgeText } from './work-order-alerts';
import { LowStockCard } from './stock-ui';
const styles=StyleSheet.create({page:{flexGrow:1,padding:24,backgroundColor:colors.background,gap:16},brand:{color:colors.tealButton,fontSize:16,fontWeight:'700'},title:{color:colors.navy,fontSize:29,fontWeight:'700'},text:{color:colors.text,fontSize:16,lineHeight:24},card:{backgroundColor:colors.surface,padding:20,borderRadius:14,gap:12,borderWidth:1,borderColor:colors.border},button:{backgroundColor:colors.tealButton,padding:15,borderRadius:10,minHeight:48,alignItems:'center',justifyContent:'center'},secondary:{backgroundColor:colors.navy},buttonText:{color:'white',fontSize:16,fontWeight:'700'},input:{borderWidth:1,borderColor:'#627d89',backgroundColor:'white',borderRadius:9,padding:12,fontSize:16,minHeight:48,color:colors.navy},error:{color:colors.error,fontSize:16,lineHeight:23},label:{color:colors.navy,fontSize:16,fontWeight:'600'}});
function Button({title,onPress,secondary,disabled}:{title:string;onPress:()=>void;secondary?:boolean;disabled?:boolean}) {return <ActionButton title={title} onPress={onPress} secondary={secondary} disabled={disabled}/>}
function Input({label,value,onChangeText,secret,email}:{label:string;value:string;onChangeText:(v:string)=>void;secret?:boolean;email?:boolean}) {return <View style={{gap:space.sm}}><Text style={typography.body}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:colors.border,borderRadius:radius.small,backgroundColor:colors.surface,paddingHorizontal:space.md}}><MaterialCommunityIcons name={secret?'lock-outline':email?'email-outline':'account-outline'} size={24} color={colors.muted}/><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} secureTextEntry={secret} autoCapitalize={email||secret?'none':'sentences'} keyboardType={email?'email-address':'default'} autoCorrect={!email&&!secret} style={{...typography.body,flex:1,minHeight:48,padding:space.md}}/></View></View>}
function Page({children}:{children:React.ReactNode}) {return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>{children}</ScrollView>}
function message(e:unknown) {return e instanceof Error ? e.message : 'No se pudo completar la solicitud.'}
export { Welcome } from './welcome-screen';
export { Auth } from './auth-screen';
export function Companies() {
 const s=useSession(); const [list,L]=useState<Company[]>([]),[error,X]=useState(''),[busy,B]=useState(false),[profile,setProfile]=useState<Profile|null>(null);const sequence=useRef(0);
 const load=async()=>{const current=++sequence.current;L([]);B(true);X('');try{const result=await session.request('/companies');if(current===sequence.current)L(result)}catch(e){if(current===sequence.current)X(message(e))}finally{if(current===sequence.current)B(false)}};
 useFocusEffect(useCallback(()=>{if(!s.ready)return;if(!s.authenticated){router.replace('/');return}let active=true;const revision=currentContextRevision();setProfile(null);void session.request('/auth/me').then(value=>{if(active&&revision===currentContextRevision())setProfile(parseProfile(value));}).catch(()=>{});void load();return()=>{active=false;sequence.current++;setProfile(null);L([]);X('');B(false)}},[s.ready,s.authenticated]));
 if(!s.authenticated)return null;
 return <Page><Text style={typography.eyebrow}>VIDRIALUMCONTROL</Text><Text style={typography.title}>{profile?.name?.trim() ? 'Hola, '+profile.name : (profile?.email || s.email) ? 'Hola, '+(profile?.email || s.email) : 'Hola'}</Text><Text style={typography.section}>Tus empresas</Text><Text style={typography.body}>Elige una empresa para continuar.</Text>{busy&&<SkeletonList label="Cargando empresas"/>}{!!error&&<Text accessibilityRole="alert" style={typography.error}>{error}</Text>}{!busy&&!error&&list.length===0&&<Card><Text style={typography.body}>Aún no tienes empresas.</Text></Card>}{list.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.name} onPress={()=>{touchFeedback();s.setCompany(c);router.push('/dashboard')}} style={({pressed})=>pressed?{opacity:0.8,transform:[{scale:0.97}]}:undefined}><Card style={{flexDirection:'row',alignItems:'center'}}><View style={{backgroundColor:colors.tealLight,borderRadius:radius.circle,width:space.xxl*2,height:space.xxl*2,alignItems:'center',justifyContent:'center'}}><Text style={typography.section}>{c.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]?.toLocaleUpperCase()).join('')}</Text></View><View style={{flex:1,gap:space.sm}}><Text style={typography.section}>{c.name}</Text>{roleLabel(c) && <View style={{alignSelf:'flex-start',backgroundColor:colors.tealLight,borderRadius:radius.small,padding:space.sm}}><Text style={typography.body}>{roleLabel(c)}</Text></View>}</View><MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted}/></Card></Pressable>)}<Button title="Unirme a una empresa" secondary onPress={()=>router.push('/join-company')}/><Button title="Crear empresa" secondary onPress={()=>router.push('/create-company')}/><Button title="Actualizar lista" secondary onPress={()=>void load()} disabled={busy}/><Button title="Cerrar sesión" secondary onPress={()=>void s.logout().then(()=>router.replace('/'))}/></Page>;
}
export function CreateCompany(){const s=useSession();const [name,N]=useState(''),[error,X]=useState(''),[busy,B]=useState(false);useEffect(()=>{if(s.ready&&!s.authenticated)router.replace('/')},[s.ready,s.authenticated]);if(!s.authenticated)return null;const submit=async()=>{if(busy)return;if(!name.trim()||name.trim().length>100){X('Escribe un nombre de empresa de hasta 100 caracteres.');return}B(true);X('');try{await session.request('/companies',{method:'POST',body:JSON.stringify({name})});router.replace('/companies')}catch(e){X(message(e)+' Si hubo una interrupción, revisa la lista antes de volver a intentar.')}finally{B(false)}};return <Page><Text style={styles.title}>Nueva empresa</Text><Text style={styles.text}>Crea un espacio para tu negocio.</Text><Input label="Nombre de la empresa" value={name} onChangeText={N}/>{!!name&&(!name.trim()||name.trim().length>100)&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>Escribe un nombre de hasta 100 caracteres.</Text>}{!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}<Button title={busy?'Creando…':'Crear empresa'} disabled={busy||!name.trim()||name.trim().length>100} onPress={()=>void submit()}/></Page>}
export function Dashboard() {
  const s = useSession();
  const [error, X] = useState<AccessFailure | null>(null), [access, V] = useState<Access | null>(null), [attempt, A] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true; const revision = currentContextRevision(); V(null); X(null);
    if (!s.ready) return;
    if (!s.authenticated) { router.replace('/'); return; }
    if (!s.company) { router.replace('/companies'); return; }
    const id = s.company.id;
    session.request('/companies/' + encodeURIComponent(id) + '/me/access').then(result => { const verified = parseAccess(result, id); if (active && revision === currentContextRevision()) V(verified); }).catch(e => { if (active && revision === currentContextRevision()) X(accessFailure(e)); });
    return () => { active = false; };
  }, [s.ready, s.authenticated, s.company?.id, attempt]));
  // Todos los hooks antes de cualquier return: el orden no puede depender de la sesión, la empresa ni el rol.
  const pendingWork = usePendingWorkOrders(s.authenticated ? s.company?.id : undefined);
  if (!s.authenticated || !s.company) return null;
  const current = access?.companyId === s.company.id ? access : null;
  const sections = current ? dashboardSections(current) : [];
  return <Screen>
    <Text style={typography.eyebrow}>VIDRIALUMCONTROL · ESPACIO DE TRABAJO</Text>
    {current && <><Text accessibilityRole="header" style={typography.title}>{s.company.name}</Text><Text style={typography.muted}>Tu empresa seleccionada</Text></>}
    {error ? <Card style={{ backgroundColor: colors.errorBackground }}><Text accessibilityRole="alert" style={typography.error}>{accessFailureMessage[error]}</Text>{(error === 'offline' || error === 'error') && <ActionButton title="Reintentar" onPress={() => A(attempt + 1)}/>}{error === 'expired' && <ActionButton title="Volver a entrar" onPress={() => void s.logout().then(() => router.replace('/'))}/>}</Card> : !current ? <Card><ActivityIndicator color={colors.tealButton} accessibilityLabel="Verificando acceso"/><Text style={typography.body}>Verificando acceso…</Text></Card> : <>
      <Card style={{ backgroundColor: colors.tealLight }}>
        <Text style={typography.eyebrow}>TU ESPACIO DE TRABAJO</Text>
        <Text accessibilityRole="header" style={typography.section}>Todo tu trabajo en un lugar</Text>
        <Text style={typography.body}>Elige una sección para continuar.</Text>
      </Card>
      <LowStockCard access={current}/>
      <Text accessibilityRole="header" style={typography.section}>Tu trabajo</Text>
      {sections.length === 0
        ? <Card><Text style={typography.body}>Todavía no tienes un rol en esta empresa.</Text><Text style={typography.muted}>Pide al dueño que te asigne uno.</Text><ActionButton title="Actualizar" secondary onPress={() => A(attempt + 1)}/></Card>
        : <View style={{flexDirection:'row',flexWrap:'wrap',gap:space.md}}>{sections.flatMap(section => section.actions).map(action => <Pressable key={action.route} accessibilityRole="button" accessibilityLabel={action.route==='/commands'&&pendingWork ? `${action.title}, ${pendingWork} ${pendingWork===1?'comanda por hacer':'comandas por hacer'}` : action.title} onPress={() => { touchFeedback(); router.push(action.route); }} style={({pressed}) => ({flexGrow:1,flexBasis:'44%',opacity:pressed?0.8:1,transform:[{scale:pressed?0.97:1}]})}><Card style={{backgroundColor:colors.tealLight,alignItems:'flex-start'}}><MaterialCommunityIcons name={action.route==='/new-order'?'cart-plus':action.route==='/commands'?'clipboard-list-outline':action.route==='/delivery'?'truck-delivery-outline':action.route==='/inventory'?'package-variant-closed':action.route==='/team'?'account-group-outline':'warehouse'} color={colors.tealButton} size={32}/><Text style={typography.section}>{action.title}</Text>{action.route==='/commands'&&!!pendingWork&&<View importantForAccessibility="no-hide-descendants" style={{position:'absolute',top:space.md,right:space.md,minWidth:space.xl+space.xs,height:space.xl+space.xs,paddingHorizontal:space.sm,borderRadius:radius.circle,backgroundColor:colors.error,alignItems:'center',justifyContent:'center'}}><Text style={{...typography.label,color:colors.surface}}>{badgeText(pendingWork)}</Text></View>}</Card></Pressable>)}</View>}
    </>}
    <ActionButton title="Cambiar empresa" secondary onPress={() => { s.setCompany(null); router.replace('/companies'); }}/>
    <ActionButton title="Cerrar sesión" secondary onPress={() => void s.logout().then(() => router.replace('/'))}/>
  </Screen>;
}


