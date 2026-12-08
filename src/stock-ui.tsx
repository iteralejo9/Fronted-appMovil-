/**
 * Pantallas de existencias del móvil (docs/CONTRATO_EXISTENCIAS.md rev. 2). Sin precios ni costos.
 * Dueño y Bodega de su área registran entradas y ajustes; Mostrador sólo consulta. El servidor decide igual.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { session } from './api';
import { useSession } from './context';
import { ActionButton, Card, Screen, SkeletonList, typography } from './components';
import { colors, radius, space, stockStatusColors } from './design';
import { touchFeedback, successFeedback, errorFeedback } from './feedback';
import { BottomSheet } from './bottom-sheet';
import { parseAccess, type Access } from './access';
import { ApiError, NetworkError } from './session';
import { badgeText } from './work-order-alerts';
import { canManageStock, canReadStock, formatStock, lowStock, managesAnyStock, noteError, parseQuantity, parseStockList, reasonError, stockItemValid, unitLabel, type StockItem, type StockStatus } from './stock';

const base = (companyId: string) => `/companies/${encodeURIComponent(companyId)}`;
const inputStyle = { ...typography.body, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.small, padding: space.md, minHeight: 48, color: colors.navy } as const;

export function StockChip({ status }: { status: StockStatus }) {
  const s = stockStatusColors[status];
  return <View accessibilityLabel={`Estado: ${s.label}`} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xs, backgroundColor: s.bg, borderRadius: radius.small, paddingHorizontal: space.sm, paddingVertical: space.xs }}>
    <MaterialCommunityIcons name={s.icon} size={18} color={s.fg}/><Text style={{ ...typography.label, color: s.fg }}>{s.label}</Text>
  </View>;
}

/** Acceso verificado de la empresa activa, recargado al enfocar la pantalla. */
function useAccess(companyId: string | undefined) {
  const [access, setAccess] = useState<Access | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true; setAccess(null);
    if (companyId) void session.request(`${base(companyId)}/me/access`).then(v => { if (active) setAccess(parseAccess(v, companyId)); }).catch(() => {});
    return () => { active = false; };
  }, [companyId]));
  return access?.companyId === companyId ? access : null;
}

/** Existencias por producto para la lista de inventario (vacío si no hay permiso o falla: la lista sigue igual). */
export function useStockMap(companyId: string | undefined) {
  const [state, setState] = useState<{ companyId: string; map: Map<string, StockItem> } | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    if (companyId) void session.request(`${base(companyId)}/stock`).then(v => { if (active) setState({ companyId, map: new Map(parseStockList(v).map(i => [i.productId, i])) }); }).catch(() => {});
    return () => { active = false; };
  }, [companyId]));
  return state && state.companyId === companyId ? state.map : null;
}

/** Línea compacta para la tarjeta del producto en Inventario. */
export function StockLine({ item }: { item: StockItem }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
    <MaterialCommunityIcons name="package-variant" size={20} color={colors.muted}/>
    <Text style={[typography.body, { fontWeight: '700', fontVariant: ['tabular-nums'] }]}>{item.counted ? formatStock(item.quantity, item.stockUnit) : 'Sin conteo inicial'}</Text>
    <StockChip status={item.status}/>
    {item.needsReview && <Text style={{ ...typography.label, color: colors.error }}>Revisar existencia</Text>}
  </View>;
}

/** Tarjeta del inicio: «Por agotarse» con insignia. Dueño y Bodega (stock.manage). */
export function LowStockCard({ access }: { access: Access }) {
  const [count, setCount] = useState<number | null>(null);
  const show = managesAnyStock(access);
  useFocusEffect(useCallback(() => {
    let active = true; setCount(null);
    if (show) void session.request(`${base(access.companyId)}/stock/low`).then(v => { if (active) setCount(lowStock(parseStockList(v)).length); }).catch(() => {});
    return () => { active = false; };
  }, [access.companyId, show]));
  if (!show) return null;
  const low = !!count;
  return <Pressable accessibilityRole="button" accessibilityLabel={count === null ? 'Por agotarse' : `Por agotarse, ${count} ${count === 1 ? 'producto' : 'productos'}`} onPress={() => { touchFeedback(); router.push('/stock-low'); }} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
    <Card style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: low ? stockStatusColors.POR_AGOTARSE.bg : colors.surface, borderColor: low ? stockStatusColors.POR_AGOTARSE.fg : colors.border }}>
      <MaterialCommunityIcons name={low ? 'alert-outline' : 'package-variant-closed-check'} size={32} color={low ? stockStatusColors.POR_AGOTARSE.fg : colors.tealButton}/>
      <View style={{ flex: 1, gap: space.xs }}>
        <Text style={typography.section}>Por agotarse</Text>
        <Text style={typography.muted}>{count === null ? 'Consultando existencias…' : count === 0 ? 'Todo en orden' : `${count} ${count === 1 ? 'producto en o bajo su mínimo' : 'productos en o bajo su mínimo'}`}</Text>
      </View>
      {low && <View importantForAccessibility="no-hide-descendants" style={{ minWidth: space.xl + space.xs, height: space.xl + space.xs, paddingHorizontal: space.sm, borderRadius: radius.circle, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center' }}><Text style={{ ...typography.label, color: colors.surface }}>{badgeText(count!)}</Text></View>}
      <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted}/>
    </Card>
  </Pressable>;
}

/** Lista «Por agotarse»: producto, existencia, mínimo, unidad y estado. Sin productos sin conteo. */
export function LowStockScreen() {
  const s = useSession();
  const companyId = s.authenticated ? s.company?.id : undefined;
  const [state, setState] = useState<{ companyId: string; kind: 'loading' | 'ready' | 'denied' | 'offline' | 'error'; items: StockItem[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    if (s.ready && !s.authenticated) { router.replace('/'); return; }
    if (s.ready && !s.company) { router.replace('/companies'); return; }
    if (!companyId) return;
    setState({ companyId, kind: 'loading', items: [] });
    void session.request(`${base(companyId)}/stock/low`).then(v => { if (active) setState({ companyId, kind: 'ready', items: lowStock(parseStockList(v)) }); })
      .catch(e => { if (active) setState({ companyId, kind: e instanceof ApiError && e.status === 403 ? 'denied' : e instanceof NetworkError ? 'offline' : 'error', items: [] }); });
    return () => { active = false; };
  }, [s.ready, s.authenticated, companyId, attempt]));
  if (!s.authenticated || !s.company) return null;
  const current = state?.companyId === companyId ? state : null;
  const kind = current?.kind ?? 'loading';
  return <Screen>
    <Text style={typography.eyebrow}>EXISTENCIAS · {s.company.name}</Text>
    <Text accessibilityRole="header" style={typography.title}>Por agotarse</Text>
    <Text style={typography.muted}>Productos en o bajo su mínimo. Los que aún no tienen conteo inicial no aparecen.</Text>
    {kind === 'loading' ? <SkeletonList label="Cargando existencias"/>
      : kind !== 'ready' ? <Card><Text accessibilityRole="alert" style={typography.error}>{kind === 'denied' ? 'No tienes permiso para consultar existencias.' : kind === 'offline' ? 'No hay conexión con el servidor. Comprueba la red.' : 'No se pudieron consultar las existencias.'}</Text>{kind !== 'denied' && <ActionButton title="Reintentar" onPress={() => setAttempt(a => a + 1)}/>}</Card>
      : current!.items.length === 0 ? <Card><MaterialCommunityIcons name="package-variant-closed-check" size={48} color={stockStatusColors.OK.fg}/><Text style={typography.section}>Todo en orden</Text><Text style={typography.body}>Ningún producto está por agotarse.</Text></Card>
      : current!.items.map(i => <Pressable key={i.productId} accessibilityRole="button" accessibilityLabel={`${i.name}, quedan ${formatStock(i.quantity, i.stockUnit)}, mínimo ${formatStock(i.minimum, i.stockUnit)}, ${stockStatusColors[i.status].label}`} onPress={() => { touchFeedback(); router.push({ pathname: '/inventory/[productId]', params: { productId: i.productId } }); }} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <Card style={{ borderLeftWidth: 6, borderLeftColor: stockStatusColors[i.status].fg }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm }}><Text style={[typography.section, { flexShrink: 1 }]}>{i.name}</Text><StockChip status={i.status}/></View>
          <Text style={typography.muted}>{i.code}</Text>
          <Text style={[typography.bodyLarge, { fontVariant: ['tabular-nums'] }]}>Quedan {formatStock(i.quantity, i.stockUnit)} · mínimo {formatStock(i.minimum, i.stockUnit)}</Text>
          {i.needsReview && <Text style={{ ...typography.label, color: colors.error }}>Revisar existencia</Text>}
        </Card>
      </Pressable>)}
    <ActionButton title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')}/>
  </Screen>;
}

type Mode = 'entry' | 'adjust';
/** Existencia en el detalle del producto, con «Registrar entrada» y «Ajustar conteo» para quien gestiona su área. */
export function StockPanel({ companyId, productId }: { companyId: string; productId: string }) {
  const access = useAccess(companyId);
  const [item, setItem] = useState<{ key: string; value: StockItem } | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const key = `${companyId}:${productId}`;
  const keyRef = useRef(key); keyRef.current = key;
  useFocusEffect(useCallback(() => {
    let active = true; setItem(null); setFailed(false);
    void session.request(`${base(companyId)}/products/${encodeURIComponent(productId)}/stock`).then(v => { if (active && stockItemValid(v) && v.productId === productId) setItem({ key, value: v }); else if (active) setFailed(true); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [companyId, productId, key]));
  if (!access || !canReadStock(access)) return null;
  const current = item?.key === key ? item.value : null;
  if (!current) return failed ? null : <Card><Text style={typography.muted}>Consultando existencia…</Text></Card>;
  const manage = canManageStock(access, current.area);
  return <Card>
    <Text accessibilityRole="header" style={typography.section}>Existencia</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}>
      <Text style={[typography.title, { fontVariant: ['tabular-nums'] }]}>{current.counted ? formatStock(current.quantity, current.stockUnit) : 'Sin conteo inicial'}</Text>
      <StockChip status={current.status}/>
    </View>
    <Text style={typography.body}>Mínimo: {formatStock(current.minimum, current.stockUnit)} ({current.minimumSource === 'PRODUCTO' ? 'propio del producto' : 'de la empresa'})</Text>
    {current.needsReview && <Text style={{ ...typography.label, color: colors.error }}>Revisar existencia: quedó negativa o sin calcular. Un ajuste de conteo la corrige.</Text>}
    {!current.counted && <Text style={typography.muted}>Aún no se registró la existencia de este producto.</Text>}
    {manage ? <>
      <ActionButton title="Registrar entrada" onPress={() => setMode('entry')}/>
      <ActionButton title="Ajustar conteo" secondary onPress={() => setMode('adjust')}/>
    </> : <Text style={typography.muted}>Sólo consulta.</Text>}
    {mode && <MovementSheet mode={mode} item={current} companyId={companyId} onClose={() => setMode(null)} onSaved={value => { if (keyRef.current === key) setItem({ key, value }); setMode(null); }}/>}
  </Card>;
}

function MovementSheet({ mode, item, companyId, onClose, onSaved }: { mode: Mode; item: StockItem; companyId: string; onClose: () => void; onSaved: (s: StockItem) => void }) {
  const [amount, setAmount] = useState('');
  const [text, setText] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Un requestId por intento: si la red falla, el reintento usa el mismo y el servidor no duplica (200 = ya registrado).
  const requestId = useRef(Crypto.randomUUID());
  const entry = mode === 'entry';
  const quantity = parseQuantity(amount, !entry);
  const textError = entry ? noteError(text) : reasonError(text);
  const valid = quantity !== null && !textError;
  const result = quantity === null ? null : entry ? Number(item.quantity) + Number(quantity) : Number(quantity);
  const submit = async () => {
    if (busy || !valid) return;
    setBusy(true); setError('');
    const path = `${base(companyId)}/products/${encodeURIComponent(item.productId)}/stock/${entry ? 'entries' : 'adjustments'}`;
    const body = entry ? { requestId: requestId.current, quantity, ...(text.trim() ? { note: text.trim() } : {}) } : { requestId: requestId.current, countedQuantity: quantity, reason: text.trim() };
    try {
      const response = await session.requestOnce(path, { method: 'POST', body: JSON.stringify(body) }) as { stock?: unknown };
      if (!stockItemValid(response?.stock)) throw new Error('Respuesta inválida');
      successFeedback(entry ? `Entrada registrada: ${formatStock(quantity!, item.stockUnit)}` : `Conteo ajustado: ${formatStock(quantity!, item.stockUnit)}`);
      onSaved(response.stock);
    } catch (e) {
      const message = e instanceof ApiError && e.status === 403 ? 'No tienes permiso para mover existencias de esta área.'
        : e instanceof ApiError && e.status === 400 ? (entry ? 'El servidor rechazó la cantidad o la nota. Revísalas.' : 'Revisa la cantidad y el motivo del ajuste.')
        : e instanceof ApiError && e.status === 409 ? 'Este registro ya se envió con otros datos. Cierra y vuelve a intentarlo.'
        : 'No se pudo confirmar el registro. Puedes reintentar: no se duplicará.';
      setError(message); errorFeedback(message); setStep('form');
    } finally { setBusy(false); }
  };
  const unit = unitLabel(item.stockUnit, '2');
  return <BottomSheet visible onClose={() => { if (!busy) onClose(); }}>
    <Text accessibilityRole="header" style={typography.section}>{entry ? 'Registrar entrada' : 'Ajustar conteo'}</Text>
    <Text style={typography.body}>{item.name}</Text>
    <Text style={typography.muted}>Existencia actual: {item.counted ? formatStock(item.quantity, item.stockUnit) : 'sin conteo inicial'}</Text>
    {step === 'form' ? <>
      <Text style={typography.label}>{entry ? `Cantidad que llegó (${unit})` : `Cantidad contada (${unit})`}</Text>
      <TextInput accessibilityLabel={entry ? `Cantidad que llegó en ${unit}` : `Cantidad contada en ${unit}`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" editable={!busy} style={inputStyle} placeholder={item.stockUnit === 'PLANCHA' || item.stockUnit === 'PIEZA' ? 'Ej.: 12 o 0,5' : 'Ej.: 12'}/>
      {!!amount && quantity === null && <Text accessibilityRole="alert" style={typography.error}>{entry ? 'Escribe una cantidad mayor que cero, con hasta 4 decimales.' : 'Escribe una cantidad de 0 o más, con hasta 4 decimales.'}</Text>}
      <Text style={typography.label}>{entry ? 'Nota (opcional)' : 'Motivo (obligatorio)'}</Text>
      <TextInput accessibilityLabel={entry ? 'Nota opcional' : 'Motivo del ajuste, obligatorio'} value={text} onChangeText={setText} editable={!busy} style={inputStyle} placeholder={entry ? 'Ej.: Proveedor, factura' : 'Ej.: Conteo físico, plancha rota'} maxLength={300}/>
      {(!!text || !entry) && !!textError && (text.length > 0 || !!amount) && <Text accessibilityRole="alert" style={typography.error}>{textError}</Text>}
      {!!error && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
      <ActionButton title="Continuar" disabled={!valid || busy} onPress={() => setStep('confirm')}/>
    </> : <>
      <Card style={{ backgroundColor: colors.tealLight }}>
        <Text style={typography.bodyLarge}>{entry ? `Se sumarán ${formatStock(quantity!, item.stockUnit)}.` : `La existencia quedará en ${formatStock(quantity!, item.stockUnit)}.`}</Text>
        {result !== null && entry && <Text style={typography.body}>Quedará en {formatStock(String(Math.round(result * 10000) / 10000), item.stockUnit)}.</Text>}
        <Text style={typography.muted}>{entry ? (text.trim() ? `Nota: ${text.trim()}` : 'Sin nota.') : `Motivo: ${text.trim()}`}</Text>
      </Card>
      <ActionButton title={busy ? 'Guardando…' : entry ? 'Confirmar entrada' : 'Confirmar ajuste'} large disabled={busy} onPress={() => void submit()}/>
      <ActionButton title="Corregir" secondary disabled={busy} onPress={() => setStep('form')}/>
    </>}
    <ActionButton title="Cancelar" secondary disabled={busy} onPress={onClose}/>
  </BottomSheet>;
}
