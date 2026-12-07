import React, { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { session, configurationError } from './api';
import { SessionState, type Company } from './session-state';

type State = { ready:boolean; authenticated:boolean; notice:string; company:Company|null; email?:string; setCompany:(c:Company|null)=>void; login:(e:string,p:string)=>Promise<void>; logout:()=>Promise<void>; };
const Context = createContext<State>(null as unknown as State);

// Un único estado para toda la app, ligado a la única `Session`.
const sessionState = new SessionState(session, configurationError);
export const currentContextRevision = () => sessionState.revision;
export const useSession = () => useContext(Context);

export function Provider({children}:{children:React.ReactNode}) {
  const snapshot = useSyncExternalStore(sessionState.subscribe, sessionState.getSnapshot);
  useEffect(() => { void sessionState.restore(); }, []);
  const value = useMemo<State>(() => ({
    ...snapshot,
    notice: configurationError || snapshot.notice,
    setCompany: sessionState.setCompany,
    login: sessionState.login,
    logout: sessionState.logout,
  }), [snapshot]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export type { Company };
