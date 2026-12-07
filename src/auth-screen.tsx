import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { session, configurationError } from './api';
import { currentContextRevision, useSession } from './context';
import { ActionButton, Card, Screen, typography } from './components';
import { colors, radius, space } from './design';
import { parseProfile } from './profile';
import { registerAccount } from './registration';

function Field({label,value,onChangeText,secret,email}:{label:string;value:string;onChangeText:(v:string)=>void;secret?:boolean;email?:boolean}) {
  return <View style={{gap:space.sm}}><Text style={typography.body}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:colors.border,borderRadius:radius.small,backgroundColor:colors.surface,paddingHorizontal:space.md}}><MaterialCommunityIcons name={secret?'lock-outline':email?'email-outline':'account-outline'} size={24} color={colors.muted}/><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} secureTextEntry={secret} autoCapitalize={email||secret?'none':'sentences'} keyboardType={email?'email-address':'default'} autoCorrect={!email&&!secret} style={{...typography.body,flex:1,minHeight:48,padding:space.md}}/></View></View>;
}

export function Auth({register=false}:{register?:boolean}) {
  const s=useSession();
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[currentEmail,setCurrentEmail]=useState('');
  const lock=useRef(false);
  const active=s.authenticated||session.hasAccess;
  useFocusEffect(useCallback(()=>{let live=true;const revision=currentContextRevision();setCurrentEmail('');if(s.ready&&active&&!s.email) void session.request('/auth/me').then(value=>{if(live&&revision===currentContextRevision())setCurrentEmail(parseProfile(value)?.email??'');}).catch(()=>{});return()=>{live=false;setCurrentEmail('');};},[s.ready,active,s.email]));
  const switchAccount=async()=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await s.logout();setName('');setEmail('');setPassword('');setDone(false);setCurrentEmail('');if(register)router.replace('/login');}catch{setError('No se pudo cerrar la sesión. Intenta de nuevo.');}finally{lock.current=false;setBusy(false);}};
  const submit=async()=>{
    if(lock.current||!s.ready||s.authenticated||session.hasAccess)return;
    setError('');
    if(!email.trim()||email.trim().length>254||!/^\S+@\S+\.\S+$/.test(email.trim())){setError('Introduce un correo válido de hasta 254 caracteres.');return;}
    if(!password||password.length>128||(register&&password.length<8)){setError(register?'La contraseña debe tener entre 8 y 128 caracteres.':'Introduce una contraseña de hasta 128 caracteres.');return;}
    if(register&&(!name.trim()||name.trim().length>100)){setError('Introduce un nombre de hasta 100 caracteres.');return;}
    lock.current=true;setBusy(true);
    try{if(configurationError)throw Error(configurationError);if(register){await registerAccount(session,s.authenticated,name,email,password);setDone(true);setPassword('');}else{await s.login(email,password);setPassword('');router.replace('/companies');}}
    catch(e){setError(e instanceof Error?e.message:'No se pudo completar la solicitud.');}
    finally{lock.current=false;setBusy(false);}
  };
  return <Screen><View style={{alignItems:'center',gap:space.sm,padding:space.xl}}><MaterialCommunityIcons name="window-closed-variant" size={48} color={colors.tealButton}/><Text style={typography.section}>VidriAlumControl</Text></View><Text accessibilityRole="header" style={typography.title}>{register?'Crear cuenta':'Bienvenido de nuevo'}</Text>
    {!s.ready?<Card><ActivityIndicator color={colors.tealButton} accessibilityLabel="Preparando sesión"/><Text style={typography.body}>Preparando sesión…</Text></Card>:active?<Card><Text style={typography.body}>Ya hay una sesión abierta{(s.email||currentEmail)?` con ${s.email||currentEmail}`:''}.</Text><ActionButton title="Continuar" disabled={busy} onPress={()=>router.replace('/companies')}/><ActionButton title={busy?'Cerrando sesión…':'Cerrar sesión y entrar con otra cuenta'} secondary disabled={busy} onPress={()=>void switchAccount()}/></Card>:done?<><Text accessibilityRole="alert" style={typography.body}>Si la solicitud es válida, será procesada.</Text><ActionButton title="Ir a iniciar sesión" onPress={()=>router.replace('/login')}/></>:<><Text style={typography.body}>{register?'Registra tus datos para solicitar una cuenta.':'Ingresa con tu cuenta para continuar.'}</Text><Card>{register&&<Field label="Nombre" value={name} onChangeText={setName}/>}<Field label="Correo electrónico" value={email} onChangeText={setEmail} email/><Field label="Contraseña" value={password} onChangeText={setPassword} secret/></Card><ActionButton title={busy?'Procesando…':register?'Enviar solicitud':'Entrar'} disabled={busy} onPress={()=>void submit()}/></>}
    {!!error&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{error}</Text>}
  </Screen>;
}
