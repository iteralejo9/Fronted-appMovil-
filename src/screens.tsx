import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { session, configurationError } from './api';
import { useSession, type Company } from './context';
import { ActionButton, Card, Screen, typography } from './components';
import { colors } from './design';
import { accessFailure, accessFailureMessage, dashboardSections, parseAccess, type Access, type AccessFailure } from './access';
import { currentContextRevision } from './context';
const styles=StyleSheet.create({page:{flexGrow:1,padding:24,backgroundColor:colors.background,gap:16},brand:{color:colors.tealButton,fontSize:16,fontWeight:'700'},title:{color:colors.navy,fontSize:29,fontWeight:'700'},text:{color:colors.text,fontSize:16,lineHeight:24},card:{backgroundColor:colors.surface,padding:20,borderRadius:14,gap:12,borderWidth:1,borderColor:colors.border},button:{backgroundColor:colors.tealButton,padding:15,borderRadius:10,minHeight:48,alignItems:'center',justifyContent:'center'},secondary:{backgroundColor:colors.navy},buttonText:{color:'white',fontSize:16,fontWeight:'700'},input:{borderWidth:1,borderColor:'#627d89',backgroundColor:'white',borderRadius:9,padding:12,fontSize:16,minHeight:48,color:colors.navy},error:{color:colors.error,fontSize:16,lineHeight:23},label:{color:colors.navy,fontSize:16,fontWeight:'600'}});
function Button({title,onPress,secondary,disabled}:{title:string;onPress:()=>void;secondary?:boolean;disabled?:boolean}) {return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{disabled:!!disabled}} disabled={disabled} onPress={onPress} style={[styles.button,secondary&&styles.secondary,disabled&&{opacity:.55}]}><Text style={styles.buttonText}>{title}</Text></Pressable>}
function Input({label,value,onChangeText,secret,email}:{label:string;value:string;onChangeText:(v:string)=>void;secret?:boolean;email?:boolean}) {return <View style={{gap:6}}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} secureTextEntry={secret} autoCapitalize={email||secret?'none':'sentences'} keyboardType={email?'email-address':'default'} autoCorrect={!email&&!secret} style={styles.input}/></View>}
function Page({children}:{children:React.ReactNode}) {return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>{children}</ScrollView>}
function message(e:unknown) {return e instanceof Error ? e.message : 'No se pudo completar la solicitud.'}
export function Welcome() {const s=useSession(); useEffect(()=>{if(s.ready&&s.authenticated) router.replace('/companies')},[s.ready,s.authenticated]);return <Page><Text style={styles.brand}>VIDRIALUMCONTROL</Text><Text style={styles.title}>Tu negocio, conectado.</Text><Text style={styles.text}>Una herramienta para organizar el trabajo de tu vidriería o aluminiería.</Text>{!s.ready?<ActivityIndicator accessibilityLabel="Cargando sesión"/>:<><Button title="Iniciar sesión" onPress={()=>router.push('/login')}/><Button title="Crear cuenta" secondary onPress={()=>router.push('/register')}/></>}{!!s.notice&&<Text accessibilityRole="alert" style={styles.error}>{s.notice}</Text>}</Page>}
export function Auth({register=false}:{register?:boolean}) {const s=useSession();const [name,N]=useState(''),[email,E]=useState(''),[password,P]=useState(''),[error,X]=useState(''),[busy,B]=useState(false),[done,D]=useState(false);const submit=async()=>{if(busy)return; X(''); if(!email.trim()||email.trim().length>254||!/^\S+@\S+\.\S+$/.test(email.trim())){X('Introduce un correo válido de hasta 254 caracteres.');return} if(!password||password.length>128||(register&&password.length<8)){X(register?'La contraseña debe tener entre 8 y 128 caracteres.':'Introduce una contraseña de hasta 128 caracteres.');return} if(register&&(!name.trim()||name.trim().length>100)){X('Introduce un nombre de hasta 100 caracteres.');return} B(true);try {if(configurationError)throw Error(configurationError);if(register){await session.post('/auth/register',{name,email,password});D(true);P('')} else {await s.login(email,password);P('');router.replace('/companies')}}catch(e){X(message(e))}finally{B(false)}};return <Page><Text style={styles.title}>{register?'Crear cuenta':'Bienvenido de nuevo'}</Text><Text style={styles.text}>{register?'Registra tus datos para solicitar una cuenta.':'Ingresa con tu cuenta para continuar.'}</Text>{done?<><Text accessibilityRole="alert" style={styles.text}>Si la solicitud es válida, será procesada.</Text><Button title="Ir a iniciar sesión" onPress={()=>router.replace('/login')}/></>:<><View style={styles.card}>{register&&<Input label="Nombre" value={name} onChangeText={N}/>}<Input label="Correo electrónico" value={email} onChangeText={E} email/><Input label="Contraseña" value={password} onChangeText={P} secret/></View>{!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}<Button title={busy?'Procesando…':register?'Enviar solicitud':'Entrar'} disabled={busy} onPress={submit}/></>}</Page>}
export function Companies() {const s=useSession(); const [list,L]=useState<Company[]>([]),[error,X]=useState(''),[busy,B]=useState(false);const sequence=useRef(0);const load=async()=>{const current=++sequence.current;L([]);B(true);X('');try{const result=await session.request('/companies');if(current===sequence.current)L(result)}catch(e){if(current===sequence.current)X(message(e))}finally{if(current===sequence.current)B(false)}};useFocusEffect(useCallback(()=>{if(!s.ready)return;if(!s.authenticated){router.replace('/');return} void load();return()=>{sequence.current++;L([]);X('');B(false)}},[s.ready,s.authenticated])); if(!s.authenticated)return null;return <Page><Text style={styles.brand}>ESPACIO DE TRABAJO</Text><Text style={styles.title}>Tus empresas</Text><Text style={styles.text}>Selecciona una empresa para continuar. El servidor verifica tu acceso.</Text>{busy&&<><ActivityIndicator accessibilityLabel="Cargando empresas"/><Text style={styles.text}>Cargando empresas…</Text></>}{!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}{!busy&&!error&&list.length===0&&<Text style={styles.text}>Aún no hay empresas disponibles para esta cuenta.</Text>}{list.map(c=><Button key={c.id} title={c.name} onPress={()=>{s.setCompany(c);router.push('/dashboard')}}/>)}<Button title="Actualizar lista" secondary onPress={()=>void load()} disabled={busy}/><Button title="Unirme a una empresa" secondary onPress={()=>router.push('/join-company')}/><Button title="Crear empresa" onPress={()=>router.push('/create-company')}/><Button title="Cerrar sesión" secondary onPress={()=>void s.logout().then(()=>router.replace('/'))}/></Page>}
export function CreateCompany(){const s=useSession();const [name,N]=useState(''),[error,X]=useState(''),[busy,B]=useState(false);useEffect(()=>{if(s.ready&&!s.authenticated)router.replace('/')},[s.ready,s.authenticated]);if(!s.authenticated)return null;const submit=async()=>{if(busy)return;if(!name.trim()||name.trim().length>100){X('Escribe un nombre de empresa de hasta 100 caracteres.');return}B(true);X('');try{await session.request('/companies',{method:'POST',body:JSON.stringify({name})});router.replace('/companies')}catch(e){X(message(e)+' Si hubo una interrupción, revisa la lista antes de volver a intentar.')}finally{B(false)}};return <Page><Text style={styles.title}>Nueva empresa</Text><Text style={styles.text}>Crea un espacio para tu negocio.</Text><Input label="Nombre de la empresa" value={name} onChangeText={N}/>{!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}<Button title={busy?'Creando…':'Crear empresa'} disabled={busy} onPress={()=>void submit()}/></Page>}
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
      <Text accessibilityRole="header" style={typography.section}>Tu trabajo</Text>
      {sections.length === 0
        ? <Card><Text style={typography.body}>Todavía no tienes un rol en esta empresa.</Text><Text style={typography.muted}>Pide al dueño que te asigne uno.</Text><ActionButton title="Actualizar" secondary onPress={() => A(attempt + 1)}/></Card>
        : sections.map(section => <Card key={section.title}>
            <Text style={typography.section}>{section.title}</Text>
            {section.description ? <Text style={typography.body}>{section.description}</Text> : null}
            {section.actions.map(action => <ActionButton key={action.route} title={action.title} secondary={!action.primary} onPress={() => router.push(action.route)}/>)}
          </Card>)}
    </>}
    <ActionButton title="Cambiar empresa" secondary onPress={() => { s.setCompany(null); router.replace('/companies'); }}/>
    <ActionButton title="Cerrar sesión" secondary onPress={() => void s.logout().then(() => router.replace('/'))}/>
  </Screen>;
}


