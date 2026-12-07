import * as Haptics from 'expo-haptics';
import { toast } from 'sonner-native';

export function touchFeedback() { try { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); } catch {} }
export function successFeedback(message: string) { try { toast.success(message); } catch {} try { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); } catch {} }
export function errorFeedback(message: string) { try { toast.error(message); } catch {} try { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); } catch {} }
export function addedFeedback(message: string) { try { toast.success(message); } catch {} touchFeedback(); }
