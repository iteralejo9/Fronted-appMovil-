/** El registro público no crea sesión; se bloquea si hay una cuenta abierta. */
export async function registerAccount(session: { readonly hasAccess: boolean; post(path: string, body: object): Promise<unknown> }, authenticated: boolean, name: string, email: string, password: string): Promise<void> {
  if (authenticated || session.hasAccess) throw new Error('Ya hay una sesión abierta.');
  await session.post('/auth/register', { name, email, password });
}
