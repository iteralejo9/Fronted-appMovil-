import * as SecureStore from 'expo-secure-store';
import { Session } from './session';
const url = process.env.EXPO_PUBLIC_API_URL ?? '';
function validateUrl(value: string) {
  try {
    const parsed = new URL(value);
    const privateIp = /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(parsed.hostname);
    if (parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.protocol !== 'https:' && !(__DEV__ && parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || privateIp)))) throw new Error();
    return value.replace(/\/$/, '');
  } catch { return ''; }
}
const base = validateUrl(url);
export const configurationError = !base ? 'Configura EXPO_PUBLIC_API_URL con HTTPS; HTTP local solo está permitido en desarrollo.' : '';
const key = 'vidrialum_refresh';
export const session = new Session(base, {
  get: () => SecureStore.getItemAsync(key),
  set: (value) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync(key),
});
