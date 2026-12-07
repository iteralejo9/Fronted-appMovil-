import { ApiError, NetworkError, SessionEnded } from './session.ts';

export const invitationRejected = 'El código puede ser inválido, vencido, usado o de otro correo. Verifica que hayas entrado con el mismo correo al que se envió la invitación.';
export const invitationBadFormat = 'Eso no parece un código de invitación. Pega el código completo o el enlace que te enviaron.';
export type InvitationResult = 'accepted' | 'rejected' | 'uncertain' | 'session' | 'rate-limit' | 'error';
export const validInvitationCode = (code: string) => /^[A-Za-z0-9_-]{43}$/.test(code);

/**
 * Convierte lo que se pegó en el código que espera el servidor. Quita todos los espacios, saltos de línea
 * y caracteres invisibles (WhatsApp y el correo a veces parten o adornan el texto) y, si es el enlace
 * del panel (`…/invitacion?codigo=…`), extrae el código. No valida: eso lo hace `validInvitationCode`.
 */
export function normalizeInvitationInput(input: string): { code: string; fromLink: boolean } {
  const compact = input.replace(/[\s​-‍⁠﻿]+/g, '');
  const match = /[?&#]codigo=([^&#]*)/i.exec(compact);
  if (!match) return { code: compact, fromLink: false };
  let code = match[1] ?? '';
  try { code = decodeURIComponent(code); } catch { /* se valida después */ }
  return { code, fromLink: true };
}

/** Nota bajo el campo: confirma que se reconoció el enlace, sin mostrar el código otra vez. */
export function invitationInputNote(input: string): string {
  const { code, fromLink } = normalizeInvitationInput(input);
  return fromLink && validInvitationCode(code) ? 'Enlace reconocido: se usará el código que contiene.' : '';
}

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
