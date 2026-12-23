/** Retales en su propia pantalla (diseño anterior, en claro). Antes la lista existía, pero ninguna pantalla la abría. */
import React, { useEffect } from 'react';
import { router } from 'expo-router';
import { useSession } from './context';
import { Screen } from './components';
import { OffcutsList } from './offcuts-list-screen';

export function RetalesScreen() {
  const s = useSession();
  useEffect(() => {
    if (!s.ready) return;
    if (!s.authenticated) router.replace('/');
    else if (!s.company) router.replace('/companies');
  }, [s.ready, s.authenticated, s.company]);
  if (!s.authenticated || !s.company) return null;
  return <Screen><OffcutsList key={s.company.id} company={s.company.id} /></Screen>;
}
