import { ApiError, NetworkError, SessionEnded } from './session.ts';

export const invitationRejected = 'El código puede ser inválido, vencido, usado o de otro correo. Revisa la invitación con quien te la envió.';
export type InvitationResult = 'accepted' | 'rejected' | 'uncertain' | 'session' | 'rate-limit' | 'error';
export const validInvitationCode = (code: string) => /^[A-Za-z0-9_-]{43}$/.test(code);

/** Never replay acceptance: even a lost response may have created the membership. */
export async function acceptInvitation(requestOnce: (path: string, init: RequestInit) => Promise<unknown>, code: string): Promise<InvitationResult> {
  try {
    await requestOnce('/invitations/accept', { method: 'POST', body: JSON.stringify({ code }) });
    return 'accepted';
  } catch (error) {
    if (error instanceof SessionEnded || (error instanceof ApiError && error.status === 401)) return 'session';
    if (error instanceof ApiError && error.status === 400) return 'rejected';
    if (error instanceof ApiError && error.status === 429) return 'rate-limit';
    if (error instanceof NetworkError || !(error instanceof ApiError) || error.status >= 500) return 'uncertain';
    return 'error';
  }
}
