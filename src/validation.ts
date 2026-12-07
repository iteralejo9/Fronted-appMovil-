export const normalizeEmail = (value: string) => value.trim().toLowerCase();
export const validEmail = (value: string) => { const email = normalizeEmail(value); return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); };
export const validName = (value: string, max = 100) => { const name = value.trim(); return name.length > 0 && name.length <= max; };
export const validEcuadorPhone = (value: string) => !value.trim() || /^(?:09\d{8}|\+5939\d{8})$/.test(value.replace(/ /g, ''));
export const passwordChecks = (value: string) => [value.length >= 8 && value.length <= 128, /\p{L}/u.test(value), /[0-9]/.test(value)];
export const passwordStrength = (value: string): 'Débil' | 'Media' | 'Fuerte' => {
  if (!passwordChecks(value).every(Boolean)) return 'Débil';
  return value.length >= 12 && /[^\p{L}\p{N}\s]/u.test(value) ? 'Fuerte' : 'Media';
};
