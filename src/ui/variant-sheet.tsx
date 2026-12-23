/**
 * Hoja de un producto y color en Inventario: existencia, precio y sus cambios (entrada, conteo, precio).
 * Sólo muestra lo que el servidor envió; los botones salen de los permisos y el servidor vuelve a comprobarlos.
 */
import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { session } from '../api';
import { ApiError, SessionEnded } from '../session';
import { successFeedback } from '../feedback';
import { formatStock, noteError, parseQuantity, reasonError, stockItemValid } from '../stock';
import { formatMoney } from '../orders';
import {
  canHaveSheetPrice, colorName, otherMissing, priceErrors, priceInput, priceItems, priceTexts, productDetail, saleUnit, savePrices, stockText, stockUnitWord, variantTitle,
  type Item,
} from '../catalog';
import { Icon, PrimaryButton, SecondaryButton, StatusChip } from './components';
import { Sheet } from './sheet';
import { Field, FormError, Swatch } from './states';
import { useTheme } from './theme-context';
import { radius, sizes, space, stockChips, type } from './theme';

type Mode = 'detail' | 'entry' | 'adjust' | 'price';
const TITLES: Record<Exclude<Mode, 'detail'>, string> = { entry: 'Registrar entrada', adjust: 'Ajustar conteo', price: 'Poner precio' };
const send = session.requestOnce.bind(session);

function failureText(e: unknown, uncertain: string): string {
  if (e instanceof SessionEnded || (e instanceof ApiError && e.status === 401)) return 'Tu sesión terminó. Vuelve a entrar.';
  if (e instanceof ApiError && e.status === 403) return 'No tienes permiso para este cambio.';
  if (e instanceof ApiError && e.status === 404) return 'Este producto ya no está disponible.';
  if (e instanceof ApiError && e.status === 409) return 'Ya se envió con otros datos. Cierra y revisa.';
  if (e instanceof ApiError && e.status === 400) return 'Revisa los datos escritos.';
  return uncertain;
}

export function VariantSheet({ company, item, startWithPrice, canStock, canCatalog, onClose, onSaved, onEdit }: {
  company: string; item: Item; startWithPrice: boolean; canStock: boolean; canCatalog: boolean;
  onClose: () => void; onSaved: () => void; onEdit: () => void;
}) {
  const [mode, setMode] = useState<Mode>(startWithPrice && canCatalog ? 'price' : 'detail');
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) onClose(); };
  const back = () => { if (!busy) setMode('detail'); };
  const title = variantTitle(item.product, item.variant);
  return <Sheet visible onClose={close} title={mode === 'detail' ? title : `${TITLES[mode]} · ${title}`}>
    {mode === 'detail' ? <Detail item={item} canStock={canStock} canCatalog={canCatalog} onMode={setMode} onEdit={onEdit} onClose={close} />
      : mode === 'price' ? <PriceForm company={company} item={item} busy={busy} setBusy={setBusy} onBack={back} onSaved={onSaved} />
      : <StockForm key={mode} company={company} item={item} entry={mode === 'entry'} busy={busy} setBusy={setBusy} onBack={back} onSaved={onSaved} />}
  </Sheet>;
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
    <Text style={[type.bodySmall, { color: colors.textMuted }]}>{label}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>{children}</View>
  </View>;
}

function Detail({ item: { product, variant }, canStock, canCatalog, onMode, onEdit, onClose }: {
  item: Item; canStock: boolean; canCatalog: boolean; onMode: (m: Mode) => void; onEdit: () => void; onClose: () => void;
}) {
  const { colors } = useTheme();
  const value = [type.bodyStrong, { color: colors.text, fontVariant: ['tabular-nums' as const] }];
  const prices = priceTexts(product, variant);
  const s = variant.stock;
  const chip = s ? stockChips[s.status] : null;
  // La ficha completa sigue siendo la pantalla anterior, que necesita un precio de venta para abrirse.
  const canEdit = canCatalog && !!variant.salePrice;
  return <>
    <Text style={[type.bodySmall, { color: colors.textMuted }]}>{productDetail(product, true)}</Text>
    <Line label="Color"><Swatch hex={variant.color?.hex ?? null} /><Text style={value}>{colorName(variant.color)}</Text></Line>
    <Line label="Código"><Text style={value}>{variant.code}</Text></Line>
    {s && chip && <>
      <Line label="Existencia"><Text style={value}>{stockText(s)}</Text><StatusChip tone={chip.tone} icon={chip.icon} label={chip.label} accessibilityLabel={`Existencia: ${chip.label}`} /></Line>
      <Line label="Mínimo"><Text style={value}>{formatStock(s.minimum, s.stockUnit)}</Text></Line>
      {s.needsReview && <StatusChip tone="danger" icon="alert-circle-outline" label="Revisar: haz un conteo" />}
    </>}
    {prices && <Line label="Precio">{prices.length ? prices.map(x => <Text key={x} style={value}>{x}</Text>) : <StatusChip tone="warning" icon="tag-off-outline" label="Falta precio" />}</Line>}
    {variant.costPrice != null && <Line label="Costo"><Text style={value}>{formatMoney(variant.costPrice)} / {saleUnit(product)}</Text></Line>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingTop: space.sm }}>
      {canStock && s && <PrimaryButton title="Registrar entrada" icon="plus" onPress={() => onMode('entry')} />}
      {canStock && s && <SecondaryButton title="Ajustar conteo" icon="clipboard-edit-outline" onPress={() => onMode('adjust')} />}
      {canCatalog && <SecondaryButton title={variant.missingPrice ? 'Poner precio' : 'Cambiar precio'} icon="tag-outline" onPress={() => onMode('price')} />}
      {canEdit && <SecondaryButton title="Editar ficha" icon="pencil-outline" onPress={onEdit} />}
      <SecondaryButton title="Cerrar" onPress={onClose} />
    </View>
  </>;
}

type FormProps = { company: string; item: Item; busy: boolean; setBusy: (b: boolean) => void; onBack: () => void; onSaved: () => void };

function StockForm({ company, item: { variant }, entry, busy, setBusy, onBack, onSaved }: FormProps & { entry: boolean }) {
  const { colors } = useTheme();
  const [amount, setAmount] = useState('');
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  // Un identificador por hoja: si la red falla, reintentar no duplica la entrada en el servidor.
  const requestId = useRef(Crypto.randomUUID());
  const s = variant.stock;
  if (!s) return null;
  const quantity = parseQuantity(amount, !entry);
  const textError = entry ? noteError(text) : reasonError(text);
  const result = quantity === null ? null : entry ? String(Math.round((Number(s.quantity) + Number(quantity)) * 10000) / 10000) : quantity;
  const unit = stockUnitWord(s);
  const submit = async () => {
    setTried(true);
    if (lock.current || quantity === null || textError) return;
    lock.current = true; setBusy(true); setError('');
    const note = text.trim();
    const body = entry ? { requestId: requestId.current, quantity, ...(note ? { note } : {}) } : { requestId: requestId.current, countedQuantity: quantity, reason: note };
    try {
      const r = await send(`/companies/${encodeURIComponent(company)}/catalog/variants/${encodeURIComponent(variant.id)}/stock/${entry ? 'entries' : 'adjustments'}`,
        { method: 'POST', body: JSON.stringify(body) }) as { stock?: unknown } | null;
      if (!stockItemValid(r?.stock)) throw Error('Respuesta inválida');
      successFeedback(entry ? `Entrada registrada: ${formatStock(quantity, s.stockUnit)}` : `Conteo ajustado: ${formatStock(quantity, s.stockUnit)}`);
      setBusy(false); onSaved();
    } catch (e) { setError(failureText(e, 'No se pudo confirmar. Reintenta: no se duplica.')); setBusy(false); }
    finally { lock.current = false; }
  };
  return <>
    <Text style={[type.bodySmall, { color: colors.textMuted }]}>Ahora: {stockText(s)}</Text>
    <Field label={entry ? `Cantidad que llegó (${unit})` : `Cantidad contada (${unit})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" editable={!busy} autoFocus maxLength={15}
      error={(tried || !!amount) && quantity === null ? (entry ? 'Escribe una cantidad mayor que cero.' : 'Escribe una cantidad de 0 o más.') : ''} />
    <Field label={entry ? 'Nota (opcional)' : 'Motivo'} value={text} onChangeText={setText} editable={!busy} maxLength={300}
      placeholder={entry ? 'Proveedor o factura' : 'Conteo físico, pieza dañada'} error={tried || (entry && !!text) ? textError : ''} />
    {result !== null && <Text accessibilityLiveRegion="polite" style={[type.bodyStrong, { color: colors.text }]}>Quedará en {formatStock(result, s.stockUnit)}</Text>}
    <FormError text={error} />
    <Buttons action={entry ? 'Registrar entrada' : 'Guardar conteo'} busy={busy} onSubmit={() => void submit()} onBack={onBack} />
  </>;
}

function PriceForm({ company, item: { product, variant }, busy, setBusy, onBack, onSaved }: FormProps) {
  const { colors } = useTheme();
  const [form, setForm] = useState({ sale: priceInput(variant.salePrice), sheet: priceInput(variant.sheetPrice) });
  const others = otherMissing(product, variant);
  const [all, setAll] = useState(variant.missingPrice && others.length > 0);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  // Mismo envío = mismo identificador; si cambia el precio, uno nuevo (si no, el servidor repetiría la respuesta anterior).
  const attempt = useRef({ body: '', id: '' });
  const errors = priceErrors(product, form);
  const submit = async () => {
    setTried(true);
    if (lock.current || errors.sale || errors.sheet || errors.form) return;
    lock.current = true; setBusy(true); setError('');
    const items = priceItems(product, variant, form, all ? others : []);
    const body = JSON.stringify(items);
    if (attempt.current.body !== body) attempt.current = { body, id: Crypto.randomUUID() };
    try {
      const n = await savePrices(send, company, attempt.current.id, items);
      successFeedback(n === 1 ? 'Precio guardado' : `Precio guardado en ${n} colores`);
      setBusy(false); onSaved();
    } catch (e) { setError(failureText(e, 'No se pudo confirmar. Intenta de nuevo.')); setBusy(false); }
    finally { lock.current = false; }
  };
  return <>
    <Field label={`Precio por ${saleUnit(product)} ($)`} value={form.sale} onChangeText={sale => setForm(f => ({ ...f, sale }))} keyboardType="decimal-pad" editable={!busy} autoFocus maxLength={15} error={errors.sale} />
    {canHaveSheetPrice(product) && <Field label="Precio por plancha ($)" value={form.sheet} onChangeText={sheet => setForm(f => ({ ...f, sheet }))} keyboardType="decimal-pad" editable={!busy} maxLength={15} error={errors.sheet} />}
    {others.length > 0 && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: all, disabled: busy }} disabled={busy} onPress={() => setAll(v => !v)}
      accessibilityLabel={`Usar también en ${others.map(o => colorName(o.color)).join(', ')}`}
      style={{ minHeight: sizes.minTouch, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: all ? colors.primarySoft : 'transparent' }}>
      <Icon name={all ? 'checkbox-marked-outline' : 'checkbox-blank-outline'} size={24} color={all ? colors.primaryText : colors.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: colors.text }]}>Usar también en los otros colores sin precio</Text>
        <Text style={[type.bodySmall, { color: colors.textMuted }]}>{others.map(o => colorName(o.color)).join(', ')}</Text>
      </View>
    </Pressable>}
    <FormError text={error || (tried ? errors.form : '')} />
    <Buttons action="Guardar precio" busy={busy} onSubmit={() => void submit()} onBack={onBack} />
  </>;
}

function Buttons({ action, busy, onSubmit, onBack }: { action: string; busy: boolean; onSubmit: () => void; onBack: () => void }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.md }}>
    <SecondaryButton title="Volver" disabled={busy} onPress={onBack} />
    <PrimaryButton title={action} busy={busy} onPress={onSubmit} />
  </View>;
}
