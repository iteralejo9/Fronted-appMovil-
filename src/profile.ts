export type Profile = { userId: string; name: string; email: string };
export function parseProfile(value: unknown): Profile | null {
  if (!value || typeof value !== 'object') return null;
  const p = value as Record<string, unknown>;
  return typeof p.userId === 'string' && typeof p.name === 'string' && typeof p.email === 'string' && !!p.userId.trim() && !!p.email.trim() ? { userId: p.userId, name: p.name, email: p.email } : null;
}
export function roleLabel(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const label = (value as Record<string, unknown>).roleLabel;
  return typeof label === 'string' && label.trim() ? label : null;
}
