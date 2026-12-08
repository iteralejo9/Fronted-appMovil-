import React, { useCallback, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { session } from './api';
import { currentContextRevision } from './context';
import { ActionButton, Card, typography } from './components';
import { colors, radius, space } from './design';
import { aluminumChargeModes, productColors, productValid, units, type Product } from './inventory';
import { editBody, editDraft, editFieldError, submitEdit, type EditDraft } from './product-edit';
import { ApiError } from './session';
import { errorFeedback, successFeedback } from './feedback';

const input = { ...typography.body, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.small, padding: space.md, minHeight: 48, color: colors.navy } as const;
const store = { get: (key: string) => SecureStore.getItemAsync(key), set: (key: string, value: string) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }), clear: (key: string) => SecureStore.deleteItemAsync(key) };
type Access = { membershipId: string; cost: boolean };
async function access(companyId: string): Promise<Access | null> {
  const value = await session.request(`/companies/${encodeURIComponent(companyId)}/me/access`) as Record<string, unknown>;
  if (!value || value.companyId !== companyId || typeof value.membershipId !== 'string' || !/^[a-zA-Z0-9-]+$/.test(value.membershipId) || !Array.isArray(value.permissions) || !value.permissions.every(x => typeof x === 'string')) throw Error('Acceso inválido');
  return value.permissions.includes('inventory.manage') ? { membershipId: value.membershipId, cost: value.permissions.includes('inventory.cost.read') } : null;
}

export function ProductEdit({ product, onClose, onSaved }: { product: Product; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState(() => editDraft(product));
  const [permission, setPermission] = useState<Access | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [other, setOther] = useState(() => (product.category === 'GLASS' || product.category === 'ALUMINUM') && !!product.color && !(productColors[product.category] as readonly string[]).includes(product.color));
  const active = useRef(false), sending = useRef(false), epoch = useRef(0);
  useFocusEffect(useCallback(() => {
    active.current = true; const e = ++epoch.current; const revision = currentContextRevision();
    const current = () => active.current && epoch.current === e && currentContextRevision() === revision;
    setLoading(true); setPermission(null);
    void access(product.companyId).then(a => { if (current()) { setPermission(a); setLoading(false); } }).catch(() => { if (current()) { setMessage('No se pudieron comprobar los permisos.'); setLoading(false); } });
    return () => { active.current = false; ++epoch.current; };
  }, [product.companyId, product.id]));
  const update = (key: keyof EditDraft, value: string) => setDraft(d => ({ ...d, [key]: value }));
  let valid = true;
  try { editBody(product, draft, !!permission?.cost); } catch { valid = false; }
  const submit = async () => {
    if (sending.current || !permission) return;
    let body: ReturnType<typeof editBody>;
    try { body = editBody(product, draft, permission.cost); if (!Object.keys(body).length) { setMessage('No hay cambios para guardar.'); return; } } catch (e) { setMessage(e instanceof Error ? e.message : 'Revisa los datos del producto.'); return; }
    sending.current = true; setBusy(true); setMessage('');
    const e = epoch.current, revision = currentContextRevision();
    const current = () => active.current && epoch.current === e && currentContextRevision() === revision;
    try {
      const verified = await access(product.companyId);
      if (!current()) return;
      if (!verified || verified.membershipId !== permission.membershipId) { setPermission(null); setMessage('No tienes permiso para editar productos.'); return; }
      setPermission(verified);
      body = editBody(product, draft, verified.cost);
      if (!Object.keys(body).length) { setMessage('No hay cambios para guardar.'); return; }
      if (!/^[a-zA-Z0-9-]+$/.test(product.companyId) || !/^[a-zA-Z0-9-]+$/.test(product.id)) throw Error('Identificador inválido');
      // A membership can change while the same company and product remain in use.
      const key = `product-edit.${product.companyId}.${product.id}`;
      const result = await submitEdit(store, key, async () => {
        const response = await session.requestOnce(`/companies/${encodeURIComponent(product.companyId)}/products/${encodeURIComponent(product.id)}`, { method: 'PATCH', body: JSON.stringify(body) });
        if (!productValid(response, product.companyId) || response.id !== product.id || (response.category === 'ALUMINUM' && (!response.aluminumChargeMode || !Object.hasOwn(aluminumChargeModes, response.aluminumChargeMode)))) throw Error('Respuesta inválida');
      }, current);
      if (!current()) return;
      if (result === 'done') { successFeedback('Producto actualizado'); onSaved(); }
      else if (result === 'locked') setMessage('No se confirmó un cambio anterior. Contacta al administrador.');
    } catch (error) {
      if (!current()) return;
      errorFeedback('No se pudo confirmar el resultado.');
      if (error instanceof ApiError && error.status === 400) setMessage('Revisa los datos del producto.');
      else if (error instanceof ApiError && error.status === 403) { setPermission(null); setMessage('No tienes permiso para editar productos.'); }
      else if (error instanceof ApiError && error.status === 404) setMessage('Este producto ya no está disponible.');
      else if (error instanceof ApiError && error.status === 401) {
        try { await session.recoverSession(); if (current()) setMessage('Sesión renovada. Vuelve a guardar.'); }
        catch { if (current()) setMessage('Tu sesión terminó. Vuelve a entrar.'); }
      }
      else setMessage('No se confirmó el cambio. Contacta al administrador.');
    } finally { sending.current = false; if (current()) setBusy(false); }
  };
  const fields: { key: keyof EditDraft; label: string; numeric?: boolean }[] = [
    { key: 'name', label: 'Nombre' }, { key: 'salePrice', label: `Precio de venta por ${product.unit === 'UNIT' && draft.aluminumChargeMode === 'POR_PIEZA' ? 'pieza' : product.unit === 'UNIT' && draft.aluminumChargeMode === 'BARRA_COMPLETA' ? 'barra' : units[product.unit].toLocaleLowerCase()}`, numeric: true },
    ...(product.category === 'GLASS' ? [{ key: 'sheetPrice' as const, label: 'Precio de plancha opcional', numeric: true }] : []),
    ...(permission?.cost && Object.hasOwn(product, 'costPrice') ? [{ key: 'costPrice' as const, label: 'Costo opcional', numeric: true }] : []),
    { key: 'thicknessMm', label: 'Grosor (mm)', numeric: true }, { key: 'widthMm', label: 'Ancho (cm)', numeric: true }, { key: 'heightMm', label: 'Alto (cm)', numeric: true }, { key: 'lengthMm', label: 'Largo (cm)', numeric: true },
    { key: 'finish', label: 'Acabado' }, { key: 'profileType', label: 'Tipo de perfil' },
  ];
  return <><Card><Text accessibilityRole="header" style={typography.section}>Editar producto</Text>
    {loading ? <Text style={typography.body}>Comprobando permisos…</Text> : !permission ? <Text accessibilityRole="alert" style={typography.error}>{message || 'No tienes permiso para editar productos.'}</Text> : <>
      <Text style={typography.muted}>Código, categoría y unidad no se pueden cambiar.</Text>
      {fields.map(f => <View key={f.key} style={{ gap: space.sm }}><Text style={typography.body}>{f.label}</Text><TextInput accessibilityLabel={f.label} style={input} editable={!busy} keyboardType={f.numeric ? 'decimal-pad' : 'default'} value={draft[f.key]} onChangeText={v => update(f.key, v)}/>{!!editFieldError(product,draft,f.key,!!permission?.cost)&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{editFieldError(product,draft,f.key,!!permission?.cost)}</Text>}</View>)}
      <Text style={typography.section}>Color</Text>
      {(product.category === 'GLASS' || product.category === 'ALUMINUM') ? <>{productColors[product.category].map(color => <ActionButton key={color} title={`${!other && draft.color === color ? '✓ ' : ''}${color}`} secondary disabled={busy} onPress={() => { setOther(false); update('color', color); }}/>) }<ActionButton title="Sin color" secondary disabled={busy} onPress={() => { setOther(false); update('color', ''); }}/><ActionButton title={`${other ? '✓ ' : ''}Otro`} secondary disabled={busy} onPress={() => { setOther(true); update('color', ''); }}/>{other && <TextInput accessibilityLabel="Otro color" style={input} editable={!busy} value={draft.color} onChangeText={v => update('color', v)}/>}</> : <TextInput accessibilityLabel="Color" style={input} editable={!busy} value={draft.color} onChangeText={v => update('color', v)}/>}
      {!!editFieldError(product,draft,'color',!!permission?.cost)&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{editFieldError(product,draft,'color',!!permission?.cost)}</Text>}
      <Text style={typography.section}>Estado</Text>{(['ACTIVE', 'INACTIVE'] as const).map(v => <ActionButton key={v} title={`${draft.status === v ? '✓ ' : ''}${v === 'ACTIVE' ? 'Activo' : 'Inactivo'}`} secondary disabled={busy} onPress={() => update('status', v)}/>)}
      {product.category === 'ALUMINUM' && <><Text style={typography.section}>Forma de cobro</Text>{(Object.keys(aluminumChargeModes) as (keyof typeof aluminumChargeModes)[]).map(v => <ActionButton key={v} title={`${draft.aluminumChargeMode === v ? '✓ ' : ''}${aluminumChargeModes[v]}`} secondary disabled={busy} onPress={() => update('aluminumChargeMode', v)}/>)}</>}
      <ActionButton title={busy ? 'Guardando…' : 'Guardar cambios'} disabled={busy || !valid} onPress={() => void submit()}/>
      {!!message && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{message}</Text>}
    </>}
  </Card><ActionButton title="Volver al detalle" secondary onPress={onClose}/></>;
}
