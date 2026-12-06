import React, { createContext, useContext, useEffect, useState } from 'react';
import { session, configurationError } from './api';
import { NetworkError, StorageError } from './session';
type Company = { id: string; name: string; status: string; createdAt: string };
type State = { ready:boolean; authenticated:boolean; notice:string; company:Company|null; setCompany:(c:Company|null)=>void; login:(e:string,p:string)=>Promise<void>; logout:()=>Promise<void>; };
const Context = createContext<State>(null as unknown as State);
let contextRevision=0;
export const currentContextRevision=()=>contextRevision;
export const useSession = () => useContext(Context);
export function Provider({children}:{children:React.ReactNode}) {
 const [ready,setReady]=useState(false), [authenticated,setAuthenticated]=useState(false), [notice,setNotice]=useState(''), [company,setCompanyState]=useState<Company|null>(null);
 const setCompany=(c:Company|null)=>{contextRevision++;setCompanyState(c)};
 useEffect(()=>{session.onExpired=()=>{setAuthenticated(false);setCompany(null);setNotice('La sesión ya no está disponible. Inicia sesión nuevamente.')};return()=>{session.onExpired=null}},[]);
 useEffect(()=>{ let active=true; (async()=>{ try { if (!configurationError) { const token=await session.restore(); if(active) setAuthenticated(!!token); } } catch(e) { if(active) setNotice(e instanceof StorageError ? e.message : e instanceof NetworkError ? 'No hay conexión. Por seguridad, inicia sesión de nuevo.' : 'No se pudo restaurar la sesión. Inicia sesión de nuevo.'); } finally { if(active) setReady(true); } })(); return ()=>{active=false}; },[]);
 return <Context.Provider value={{ready,authenticated,notice:configurationError||notice,company,setCompany,login:async(e,p)=>{if(configurationError) throw Error(configurationError); await session.login(e,p);setNotice('');setAuthenticated(true)},logout:async()=>{setAuthenticated(false);setCompany(null); const result=await session.logout();setNotice(!result.local?'No se pudo confirmar la limpieza local del almacenamiento seguro.':'Sesión cerrada localmente; no se puede garantizar la revocación remota.');}}}>{children}</Context.Provider>
}
export type { Company };


