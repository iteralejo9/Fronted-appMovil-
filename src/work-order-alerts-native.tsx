/**
 * Avisos locales de comandas nuevas para Bodega (expo-notifications; funcionan en Expo Go).
 * Consulta periódicamente las comandas mientras la app está abierta, en cualquier pantalla.
 * Los avisos remotos (con la app cerrada) requieren una versión compilada: no están aquí.
 */
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState, Platform, Text } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { toast } from 'sonner-native';
import { session } from './api';
import { useSession, currentContextRevision } from './context';
import { parseAccess } from './access';
import { listWorkOrders, stopPolling } from './orders';
import { BottomSheet } from './bottom-sheet';
import { ActionButton, typography } from './components';
import { StockAlertCursor, managesAnyStock, parseAlerts, stockAlertContent, stockAlertData, stockTapTarget } from './stock';
import { AlertsStore, NewWorkOrderTracker, alertContent, alertData, alertScope, bodegaAreas, pendingCount, shouldAskPermission, tapTarget, type AlertArea } from './work-order-alerts';

const CHANNEL = 'comandas';
/** El mismo intervalo que la pantalla Mis comandas. */
const POLL_MS = 5_000;
/** Los roles cambian poco: el acceso se vuelve a verificar cada minuto (y al volver a primer plano). */
const ACCESS_MS = 60_000;
const RETRY_MS = 15_000;

const tracker = new NewWorkOrderTracker();
/** Avisos de stock bajo (dueño y Bodega con stock.manage): cursor por membresía, la primera consulta sólo fija la base. */
const stockCursor = new StockAlertCursor();
const STOCK_POLL_MS = 15_000;
export const alertsStore = new AlertsStore();
/** "Ahora no" vale para esta sesión: se vuelve a ofrecer tras iniciar sesión otra vez. */
let postponed = false;

let configured = false;
let channelReady: Promise<void> = Promise.resolve();
function configure() {
  if (configured) return; configured = true;
  try {
    // También con la app en primer plano: banner, lista y sonido.
    Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
    if (Platform.OS === 'android') {
      channelReady = Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Comandas', description: 'Nuevas comandas de tu área', importance: Notifications.AndroidImportance.HIGH,
        sound: 'default', enableVibrate: true, vibrationPattern: [0, 250, 200, 250], lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      }).then(() => {}, () => {});
    }
  } catch { /* sin módulo de notificaciones: quedan el toast y la insignia */ }
}

async function notify(companyId: string, item: Parameters<typeof alertContent>[0], granted: boolean) {
  const { title, body } = alertContent(item);
  try { toast(title, { description: body }); } catch {}
  if (!granted) return;
  await schedule(title, body, alertData(companyId, item.id));
}

async function schedule(title: string, body: string, data: Record<string, unknown>) {
  try {
    await channelReady; // en Android, un aviso con un canal inexistente no se muestra
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: 'default', data, ...(Platform.OS === 'android' ? { priority: Notifications.AndroidNotificationPriority.HIGH } : {}) },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    });
  } catch {}
}

async function permissionGranted() {
  try { return (await Notifications.getPermissionsAsync()).granted; } catch { return false; }
}

/** Abre Mis comandas con la comanda resaltada, si el aviso es de la empresa activa. */
function openFromNotification(data: unknown, companyId: string | null | undefined) {
  const id = tapTarget(data, companyId);
  if (id) { router.push({ pathname: '/commands', params: { comanda: id } }); return; }
  const productId = stockTapTarget(data, companyId);
  if (productId) router.push({ pathname: '/inventory/[productId]', params: { productId } });
}

/** Insignia del inicio: comandas por hacer de mis áreas en la empresa indicada (null si no aplica). */
export function usePendingWorkOrders(companyId: string | undefined) {
  const snap = useSyncExternalStore(alertsStore.subscribe, alertsStore.getSnapshot);
  return companyId && snap.companyId === companyId ? snap.pending : null;
}

export function WorkOrderAlerts() {
  const s = useSession();
  const companyId = s.authenticated ? s.company?.id ?? null : null;
  const companyRef = useRef(companyId); companyRef.current = companyId;
  const snap = useSyncExternalStore(alertsStore.subscribe, alertsStore.getSnapshot);

  useEffect(() => {
    configure();
    let sub: { remove: () => void } | undefined;
    try {
      sub = Notifications.addNotificationResponseReceivedListener(r => openFromNotification(r.notification.request.content.data, companyRef.current));
      const last = Notifications.getLastNotificationResponse();
      if (last) { openFromNotification(last.notification.request.content.data, companyRef.current); Notifications.clearLastNotificationResponse?.(); }
    } catch {}
    return () => sub?.remove();
  }, []);

  useEffect(() => {
    // Sin sesión o sin empresa: base reiniciada, insignia fuera y avisos viejos retirados de la barra.
    tracker.reset(); alertsStore.clear();
    try { void Notifications.dismissAllNotificationsAsync().catch(() => {}); } catch {}
    if (!s.authenticated) postponed = false;
    if (!companyId) return;

    const revision = currentContextRevision();
    let cancelled = false, inflight = false, timer: ReturnType<typeof setTimeout> | undefined;
    let areas: AlertArea[] = [], checkedAt = 0, asked = false;
    const alive = () => !cancelled && currentContextRevision() === revision;
    const schedule = (ms: number) => { clearTimeout(timer); if (alive()) timer = setTimeout(() => void tick(), ms); };

    const tick = async (forceAccess = false) => {
      if (!alive() || inflight) return;
      inflight = true;
      let next = POLL_MS;
      try {
        if (forceAccess || Date.now() - checkedAt > ACCESS_MS) {
          const access = parseAccess(await session.request(`/companies/${encodeURIComponent(companyId)}/me/access`), companyId);
          if (!alive()) return;
          areas = bodegaAreas(access); checkedAt = Date.now();
        }
        if (!areas.length) { alertsStore.set({ companyId, pending: null, askPermission: false }); next = ACCESS_MS; return; }
        if (!asked) {
          asked = true;
          try { const p = await Notifications.getPermissionsAsync(); if (alive() && shouldAskPermission(p, postponed)) alertsStore.set({ askPermission: true }); } catch {}
        }
        const items = await listWorkOrders(session.request.bind(session), companyId);
        if (!alive()) return;
        const fresh = tracker.observe(alertScope(revision, companyId, areas), items, areas);
        alertsStore.set({ companyId, pending: pendingCount(items, areas) });
        if (fresh.length) {
          const granted = await permissionGranted();
          for (const w of fresh) if (alive()) await notify(companyId, w, granted);
        }
      } catch (e) {
        // Sesión terminada o sin permiso: se detiene hasta el próximo cambio de sesión o empresa.
        if (stopPolling(e)) { alertsStore.set({ companyId, pending: null }); cancelled = true; return; }
        next = RETRY_MS; // sin conexión u otro fallo pasajero
      } finally {
        inflight = false;
        if (alive()) schedule(next);
      }
    };

    void tick(true);
    // Al volver a primer plano, consulta enseguida (y revisa el acceso por si cambiaron los roles).
    const appState = AppState.addEventListener('change', state => { if (state === 'active') { clearTimeout(timer); void tick(true); } });
    return () => { cancelled = true; clearTimeout(timer); appState.remove(); };
  }, [s.authenticated, companyId]);

  // Stock bajo: mismo mecanismo (toast + notificación local), consulta propia porque el dueño no es Bodega.
  useEffect(() => {
    if (!companyId) return;
    const revision = currentContextRevision();
    let cancelled = false, timer: ReturnType<typeof setTimeout> | undefined, membership: string | null = null, checkedAt = 0, asked = false;
    const alive = () => !cancelled && currentContextRevision() === revision;
    const tick = async () => {
      let next = STOCK_POLL_MS;
      try {
        if (!membership || Date.now() - checkedAt > ACCESS_MS) {
          const access = parseAccess(await session.request(`/companies/${encodeURIComponent(companyId)}/me/access`), companyId);
          if (!alive()) return;
          membership = managesAnyStock(access) ? access.membershipId : null; checkedAt = Date.now();
        }
        if (!membership) { next = ACCESS_MS; return; }
        if (!asked) {
          asked = true;
          try { const p = await Notifications.getPermissionsAsync(); if (alive() && shouldAskPermission(p, postponed)) alertsStore.set({ askPermission: true }); } catch {}
        }
        const key = `${companyId}|${membership}`;
        const after = stockCursor.after(key);
        const result = parseAlerts(await session.request(`/companies/${encodeURIComponent(companyId)}/stock/alerts${after === undefined ? '?limit=1' : `?after=${after}`}`));
        if (!alive()) return;
        const fresh = stockCursor.observe(key, result);
        if (fresh.length) {
          const granted = await permissionGranted();
          for (const a of fresh) {
            if (!alive()) break;
            const { title, body } = stockAlertContent(a);
            try { toast(title, { description: body }); } catch {}
            if (granted) await schedule(title, body, stockAlertData(companyId, a.productId));
          }
        }
      } catch (e) {
        if (stopPolling(e)) { cancelled = true; return; }
        next = RETRY_MS;
      } finally { if (alive()) timer = setTimeout(() => void tick(), next); }
    };
    void tick();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [s.authenticated, companyId]);

  const close = () => { postponed = true; alertsStore.set({ askPermission: false }); };
  const enable = async () => {
    alertsStore.set({ askPermission: false });
    try { await Notifications.requestPermissionsAsync(); } catch {}
  };
  return <BottomSheet visible={snap.askPermission && !!companyId} onClose={close}>
    <Text accessibilityRole="header" style={typography.section}>🔔 Activa los avisos</Text>
    <Text style={typography.body}>Activa las notificaciones para enterarte al instante de nuevas comandas y de productos que se están acabando.</Text>
    <Text style={typography.muted}>Sólo de tu área, sin precios.</Text>
    <ActionButton title="Activar notificaciones" large onPress={() => void enable()}/>
    <ActionButton title="Ahora no" secondary onPress={close}/>
  </BottomSheet>;
}
