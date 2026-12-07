import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { session, configurationError } from './api';
import { currentContextRevision, useSession } from './context';
import { ActionButton, Card, Screen, typography } from './components';
import { colors, radius, space } from './design';
import { parseProfile } from './profile';
import { registerAccount } from './registration';
import { normalizeEmail, passwordChecks, passwordStrength, validEmail, validName } from './validation';

function Field({label,value,onChangeText,secret,email,error}:{label:string;value:string;onChangeText:(v:string)=>void;secret?:boolean;email?:boolean;error?:string}) {
  const [visible,setVisible]=useState(false);
  return <View style={{gap:space.sm}}><Text style={typography.body}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:colors.border,borderRadius:radius.small,backgroundColor:colors.surface,paddingHorizontal:space.md}}><MaterialCommunityIcons name={secret?'lock-outline':email?'email-outline':'account-outline'} size={24} color={colors.muted}/><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} secureTextEntry={secret&&!visible} autoCapitalize={email||secret?'none':'sentences'} keyboardType={email?'email-address':'default'} autoCorrect={!email&&!secret} style={{...typography.body,flex:1,minHeight:48,padding:space.md}}/>{secret&&<Pressable accessibilityRole="button" accessibilityLabel={`${visible?'Ocultar':'Mostrar'} ${label.toLowerCase()}`} accessibilityState={{selected:visible}} onPress={()=>setVisible(!visible)} style={{minWidth:48,minHeight:48,alignItems:'center',justifyContent:'center'}}><MaterialCommunityIcons name={visible?'eye-off-outline':'eye-outline'} size={24} color={colors.muted}/></Pressable>}</View>{!!error&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{error}</Text>}</View>;
}

export function Auth({register=false}:{register?:boolean}) {
  const s=useSession();
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[currentEmail,setCurrentEmail]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const formValid=validEmail(email)&&!!password&&(!register||(validName(name)&&passwordChecks(password).every(Boolean)&&password===confirmation));
  const lock=useRef(false);
  const active=s.authenticated||session.hasAccess;
  useFocusEffect(useCallback(()=>{let live=true;const revision=currentContextRevision();setCurrentEmail('');if(s.ready&&active&&!s.email) void session.request('/auth/me').then(value=>{if(live&&revision===currentContextRevision())setCurrentEmail(parseProfile(value)?.email??'');}).catch(()=>{});return()=>{live=false;setCurrentEmail('');};},[s.ready,active,s.email]));
  const switchAccount=async()=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await s.logout();setName('');setEmail('');setPassword('');setConfirmation('');setDone(false);setCurrentEmail('');if(register)router.replace('/login');}catch{setError('No se pudo cerrar la sesión. Intenta de nuevo.');}finally{lock.current=false;setBusy(false);}};
  const submit=async()=>{
    if(lock.current||!s.ready||s.authenticated||session.hasAccess)return;
    setError('');
    if(!validEmail(email)){setError('Introduce un correo válido, sin espacios internos.');return;}
    if(!password||(register&&!passwordChecks(password).every(Boolean))){setError(register?'Revisa los requisitos de la contraseña.':'Introduce tu contraseña.');return;}
    if(register&&password!==confirmation){setError('Las contraseñas no coinciden.');return;}
    if(register&&!validName(name)){setError('Introduce un nombre válido de hasta 100 caracteres.');return;}
    lock.current=true;setBusy(true);
    try{if(configurationError)throw Error(configurationError);if(register){await registerAccount(session,s.authenticated,name.trim(),normalizeEmail(email),password);setDone(true);setPassword('');setConfirmation('');}else{await s.login(normalizeEmail(email),password);setPassword('');router.replace('/companies');}}
    catch(e){setError(e instanceof Error?e.message:'No se pudo completar la solicitud.');}
    finally{lock.current=false;setBusy(false);}
  };
  return <Screen><View style={{alignItems:'center',gap:space.sm,padding:space.xl}}><MaterialCommunityIcons name="window-closed-variant" size={48} color={colors.tealButton}/><Text style={typography.section}>VidriAlumControl</Text></View><Text accessibilityRole="header" style={typography.title}>{register?'Crear cuenta':'Bienvenido de nuevo'}</Text>
    {!s.ready?<Card><ActivityIndicator color={colors.tealButton} accessibilityLabel="Preparando sesión"/><Text style={typography.body}>Preparando sesión…</Text></Card>:active?<Card><Text style={typography.body}>Ya hay una sesión abierta{(s.email||currentEmail)?` con ${s.email||currentEmail}`:''}.</Text><ActionButton title="Continuar" disabled={busy} onPress={()=>router.replace('/companies')}/><ActionButton title={busy?'Cerrando sesión…':'Cerrar sesión y entrar con otra cuenta'} secondary disabled={busy} onPress={()=>void switchAccount()}/></Card>:done?<><Text accessibilityRole="alert" style={typography.body}>Si la solicitud es válida, será procesada.</Text><ActionButton title="Ir a iniciar sesión" onPress={()=>router.replace('/login')}/></>:<><Text style={typography.body}>{register?'Registra tus datos para solicitar una cuenta.':'Ingresa con tu cuenta para continuar.'}</Text><Card>
      {register&&<Field label="Nombre" value={name} onChangeText={setName} error={name&&!validName(name)?'Indica un nombre de hasta 100 caracteres.':undefined}/>}
      <Field label="Correo electrónico" value={email} onChangeText={value=>setEmail(value.toLowerCase())} email error={email&&!validEmail(email)?'Indica un correo válido sin espacios internos.':undefined}/>
      <Field label="Contraseña" value={password} onChangeText={setPassword} secret error={register&&password&&!passwordChecks(password).every(Boolean)?'Revisa los requisitos de la contraseña.':undefined}/>
      {register&&<><Text style={typography.body}>Seguridad: {passwordStrength(password)}</Text><View accessibilityLabel={`Seguridad: ${passwordStrength(password)}`} style={{height:space.sm,backgroundColor:colors.border,borderRadius:radius.small}}><View style={{height:space.sm,width:passwordStrength(password)==='Fuerte'?'100%':passwordStrength(password)==='Media'?'66%':'33%',backgroundColor:colors.tealButton,borderRadius:radius.small}}/></View>{['De 8 a 128 caracteres','Una letra','Un número'].map((label,i)=><Text key={label} style={typography.muted}>{passwordChecks(password)[i]?'✓':'○'} {label}</Text>)}<Field label="Confirmar contraseña" value={confirmation} onChangeText={setConfirmation} secret error={confirmation&&password!==confirmation?'Las contraseñas no coinciden.':undefined}/></>}
    </Card><ActionButton title={busy?'Procesando…':register?'Enviar solicitud':'Entrar'} disabled={busy||!formValid} onPress={()=>void submit()}/></>}
    {!!error&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{error}</Text>}
  </Screen>;
}
