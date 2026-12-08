import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { session } from './api';
import { ActionButton, Card, Screen, SkeletonList, typography } from './components';
import { useSession } from './context';
import { colors, radius, space } from './design';
import { categories, units, aluminumChargeModes, productColors, formatInventoryCm, formatThicknessMm, matchesDimensions, classifyInventoryError, clearInventoryFilters, filterProducts, loadProduct, loadProducts, emptyDraft, validateDraft, draftFieldError, canManageProducts, createProduct, type Category, type InventoryError, type Product, type ProductDraft } from './inventory';
import { ApiError, SessionEnded } from './session';
import { OffcutsList } from './offcuts-list-screen';
import { ProductEdit } from './product-edit-screen';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { errorFeedback, successFeedback } from './feedback';
import { CatalogSearch, ProductCard, catalogCategories, searchCatalog } from './catalog-ui';
import { StockLine, StockPanel, useStockMap } from './stock-ui';

const messages: Record<InventoryError, string> = {
  offline: 'No hay conexión con el servidor. Comprueba la red y vuelve a intentarlo.',
  expired: 'Tu sesión ha terminado. Inicia sesión nuevamente.',
  denied: 'No tienes permiso para consultar el catálogo de esta empresa.',
  unavailable: 'El catálogo, la empresa o el producto solicitado no están disponibles.',
  error: 'No se pudo consultar el catálogo. Inténtalo de nuevo.',
};
const inputStyle = { ...typography.body, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.small, padding: space.md, minHeight: 48, color: colors.navy } as const;
const money = (value: string, currency: string) => new Intl.NumberFormat('es-EC', { style: 'currency', currency }).format(Number(value));
type State<T> = { companyId: string; id?: string; kind: 'loading' | 'ready' | InventoryError; value?: T };

function useInventory<T>(id?: string) {
  const s = useSession();
  const companyId = s.company?.id;
  const [state, setState] = useState<State<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setState(null);
    if (!s.ready) return () => { active = false; };
    if (!s.authenticated) { router.replace('/'); return () => { active = false; }; }
    if (!companyId) { router.replace('/companies'); return () => { active = false; }; }
    if (id === '') { router.replace('/inventory'); return () => { active = false; }; }
    setState({ companyId, id, kind: 'loading' });
    const request = (path: string) => session.request(path);
    const pending = id === undefined ? loadProducts(request, companyId, () => active) : loadProduct(request, companyId, id, () => active);
    void pending.then(result => {
      if (!active || result.kind === 'stale') return;
      setState(result.kind === 'denied' ? { companyId, id, kind: 'denied' } : { companyId, id, kind: 'ready', value: result.value as T });
    }).catch(error => { if (active) setState({ companyId, id, kind: classifyInventoryError(error) }); });
    return () => { active = false; };
  }, [s.ready, s.authenticated, companyId, id, attempt]));
  const current = state?.companyId === companyId && state?.id === id ? state : null;
  return { s, current, retry: () => setAttempt(v => v + 1) };
}

function Status({ kind, retry }: { kind: 'loading' | InventoryError; retry: () => void }) {
  return kind === 'loading' ? <SkeletonList label="Cargando catálogo"/> : <Card><Text accessibilityRole="alert" style={typography.error}>{messages[kind]}</Text>{kind !== 'denied' && kind !== 'expired' && <ActionButton title="Reintentar" onPress={retry}/>}</Card>;
}
function ProductFields({ product: p }: { product: Product }) {
  return <><Text style={typography.body}>Código: {p.code}</Text><Text style={typography.body}>Categoría: {categories[p.category]} · Unidad: {units[p.unit]}</Text>
    <Text style={typography.body}>Precio por {p.unit === 'METER' ? 'metro' : p.unit === 'SQUARE_METER' ? 'm²' : p.unit === 'KILOGRAM' ? 'kg' : p.unit === 'LITER' ? 'litro' : p.aluminumChargeMode === 'POR_PIEZA' ? 'pieza' : p.aluminumChargeMode === 'BARRA_COMPLETA' ? 'barra' : 'unidad'}: {money(p.salePrice, p.currency)}</Text>
    {p.category === 'GLASS' && p.sheetPrice != null && <Text style={typography.body}>Precio de plancha: {money(p.sheetPrice, p.currency)}</Text>}
    {p.costPrice != null && <Text style={typography.body}>Costo: {money(p.costPrice, p.currency)}</Text>}
    <Text style={typography.muted}>Estado: {p.status === 'ACTIVE' ? 'Activo' : 'Inactivo'}</Text>
    {p.thicknessMm !== null && <Text style={typography.body}>Grosor: {formatThicknessMm(p.thicknessMm)}</Text>}
    {p.widthMm !== null && <Text style={typography.body}>Ancho: {formatInventoryCm(p.widthMm)}</Text>}
    {p.heightMm !== null && <Text style={typography.body}>Alto: {formatInventoryCm(p.heightMm)}</Text>}
    {p.lengthMm !== null && <Text style={typography.body}>Largo: {formatInventoryCm(p.lengthMm)}</Text>}
    {p.color !== null && <Text style={typography.muted}>Color: {p.color}</Text>}
    {p.finish !== null && <Text style={typography.muted}>Acabado: {p.finish}</Text>}
    {p.profileType !== null && <Text style={typography.muted}>Perfil: {p.profileType}</Text>}</>;
}

function InventoryList({ companyId }: { companyId: string }) {
  const { current, retry } = useInventory<Product[]>();
  const stock = useStockMap(companyId);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [color, setColor] = useState('');
  const [thickness, setThickness] = useState('');
  const [length, setLength] = useState('');
  const [status, setStatus] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const kind = current?.kind ?? 'loading';
  const products = current?.value ?? [];
  const filtered = searchCatalog(products, query, category).filter(p => (!color || (p.color ?? '').toLocaleLowerCase().includes(color.trim().toLocaleLowerCase())) && matchesDimensions(p, thickness, length) && (status === 'ALL' || p.status === status));
  return <>
    {kind !== 'ready' ? <Status kind={kind} retry={retry}/> : <>
      <CatalogSearch query={query} setQuery={setQuery} category={category} setCategory={setCategory} products={products}/>
      <Text style={typography.section}>Filtros</Text>
      <Text style={typography.muted}>Las medidas buscan valores exactos.</Text>
      <Text style={typography.body}>Color</Text><TextInput accessibilityLabel="Filtrar por color" value={color} onChangeText={setColor} style={inputStyle}/>
      <Text style={typography.body}>Espesor (mm)</Text><TextInput accessibilityLabel="Filtrar por espesor en milímetros" value={thickness} onChangeText={setThickness} keyboardType="decimal-pad" style={inputStyle}/>
      <Text style={typography.body}>Largo (cm)</Text><TextInput accessibilityLabel="Filtrar por largo en centímetros" value={length} onChangeText={setLength} keyboardType="decimal-pad" style={inputStyle}/>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{([['ALL', 'Todos'], ['ACTIVE', 'Activos'], ['INACTIVE', 'Inactivos']] as const).map(([key, label]) => <View key={key} style={{ flexGrow: 1 }}><ActionButton title={label} secondary={status !== key} onPress={() => setStatus(key)}/></View>)}</View>
      {(query || color || thickness || length || category !== 'ALL' || status !== 'ALL') ? <ActionButton title="Limpiar filtros" secondary onPress={() => { setQuery(''); setCategory('ALL'); setColor(''); setThickness(''); setLength(''); setStatus('ALL'); }}/> : null}
      {filtered.length === 0 ? <Card><MaterialCommunityIcons name="package-variant-closed" size={48} color={colors.muted}/><Text style={typography.body}>No encontramos productos. Prueba otros filtros.</Text></Card> : catalogCategories.filter(c => c.key !== 'ALL').map(c => { const group = filtered.filter(p => p.category === c.key); return group.length ? <View key={c.key} style={{ gap: space.lg }}><Text accessibilityRole="header" style={typography.section}>{c.label} ({group.length})</Text>{group.map(p => <ProductCard key={p.id} product={p} footer={stock?.get(p.id) ? <StockLine item={stock.get(p.id)!}/> : undefined} onPress={() => router.push({ pathname: '/inventory/[productId]', params: { productId: p.id } })}/>)}</View> : null; })}
    </>}
    <ActionButton title="Nuevo producto" secondary onPress={() => router.push('/inventory/new')}/>
    <ActionButton title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')}/>
  </>;
}

export function InventoryScreen() {
  const s = useSession();
  useFocusEffect(useCallback(() => { if (s.ready && !s.authenticated) router.replace('/'); else if (s.ready && !s.company) router.replace('/companies'); }, [s.ready, s.authenticated, s.company?.id]));
  if (!s.authenticated || !s.company) return null;
  return <Screen><Text style={typography.eyebrow}>CATÁLOGO · {s.company.name}</Text><Text accessibilityRole="header" style={typography.title}>Inventario</Text><Text style={typography.muted}>Consulta de productos con su existencia.</Text><InventoryList key={s.company.id} companyId={s.company.id}/></Screen>;
}
export function ProductDetailScreen() {
  const params = useLocalSearchParams<{ productId?: string }>();
  const id = typeof params.productId === 'string' ? params.productId : '';
  const { s, current, retry } = useInventory<Product>(id);
  const [editing, setEditing] = useState(false);
  const [manageScope, setManageScope] = useState('');
  const companyId = s.company?.id;
  useFocusEffect(useCallback(() => {
    let active = true;
    setManageScope('');
    if (companyId && s.authenticated) void canManageProducts(path => session.request(path), companyId, () => active).then(result => { if (active && result.kind === 'allowed') setManageScope(`${companyId}:${id}`); }).catch(() => {});
    return () => { active = false; };
  }, [companyId, id, s.authenticated]));
  if (!s.authenticated || !s.company) return null;
  const kind = current?.kind ?? 'loading';
  return <Screen><Text style={typography.eyebrow}>CATÁLOGO · {s.company.name}</Text><Text accessibilityRole="header" style={typography.title}>Detalle de producto</Text>
    {kind !== 'ready' ? <Status kind={kind} retry={retry}/> : current?.value && (editing && manageScope === `${s.company.id}:${id}` ? <ProductEdit key={`${s.company.id}:${id}`} product={current.value} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); retry(); }}/> : <Card><Text accessibilityRole="header" style={typography.section}>{current.value.name}</Text><ProductFields product={current.value}/>{manageScope === `${s.company.id}:${id}` && <ActionButton title="Editar producto" secondary onPress={() => setEditing(true)}/>}</Card>)}
    {kind === 'ready' && !editing && <StockPanel key={`${s.company.id}:${id}`} companyId={s.company.id} productId={id}/>}
    <ActionButton title="Volver a inventario" secondary onPress={() => router.replace('/inventory')}/></Screen>;
}

const fields: { key: keyof ProductDraft; label: string }[] = [
  { key: 'code', label: 'Código' }, { key: 'name', label: 'Nombre' }, { key: 'salePrice', label: 'Precio de venta (decimal)' },
  { key: 'thicknessMm', label: 'Grosor opcional (mm)' }, { key: 'widthMm', label: 'Ancho opcional (cm)' }, { key: 'heightMm', label: 'Alto opcional (cm)' },
  { key: 'finish', label: 'Acabado opcional' }, { key: 'profileType', label: 'Tipo de perfil opcional' },
];
function DraftForm({ companyId, authenticated }: { companyId: string; authenticated: boolean }) {
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [otherColor, setOtherColor] = useState(false);
  const [checked, setChecked] = useState(false);
  const [access, setAccess] = useState<'loading' | 'allowed' | 'denied' | 'error'>('loading');
  const [canReadCost, setCanReadCost] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const sending = useRef(false);
  const interrupted = useRef(false);
  const epoch = useRef(0);
  const scope = useRef({ companyId, authenticated, active: false });
  scope.current.companyId = companyId; scope.current.authenticated = authenticated;
  useFocusEffect(useCallback(() => {
    let active = true;
    scope.current.active = true; ++epoch.current;
    if (interrupted.current) { setBusy(false); setLocked(true); setMessage('No se pudo confirmar si se creó el producto. Consulta el catálogo antes de intentar de nuevo.'); }
    const current = () => active && scope.current.active && scope.current.companyId === companyId && scope.current.authenticated;
    setAccess('loading'); setCanReadCost(false);
    void canManageProducts(path => session.request(path), companyId, current).then(result => { if (current() && result.kind !== 'stale') { setAccess(result.kind); setCanReadCost(result.kind === 'allowed' && result.canReadCost); } }).catch(() => { if (current()) setAccess('error'); });
    return () => { if (sending.current) interrupted.current = true; active = false; scope.current.active = false; ++epoch.current; };
  }, [companyId, authenticated]));
  const errors = checked ? validateDraft(draft, canReadCost) : [];
  const submit = async () => {
    setChecked(true);
    if (sending.current || locked || access !== 'allowed' || validateDraft(draft, canReadCost).length) return;
    sending.current = true; setBusy(true); setMessage('');
    const started = epoch.current;
    const current = () => epoch.current === started && scope.current.active && scope.current.companyId === companyId && scope.current.authenticated;
    try {
      const verified = await canManageProducts(path => session.request(path), companyId, current);
      if (!current() || verified.kind === 'stale') return;
      if (verified.kind === 'denied') { setAccess('denied'); setCanReadCost(false); return; }
      setCanReadCost(verified.canReadCost);
      const result = await createProduct((path, init) => session.requestOnce(path, init), companyId, draft, current, verified.canReadCost);
      if (current() && result === 'created') { setLocked(true); setMessage('Producto creado.'); successFeedback('Producto creado'); }
    } catch (error) {
      if (!current()) return;
      errorFeedback('No se pudo confirmar el resultado.');
      if (error instanceof ApiError && error.status === 400) setMessage('El servidor rechazó los datos. Revísalos.');
      else if (error instanceof ApiError && error.status === 409) setMessage('Ya existe un producto con este código.');
      else if (error instanceof ApiError && [401, 403, 404].includes(error.status) || error instanceof SessionEnded) { setLocked(true); setMessage('Sesión, permiso o empresa no disponibles. Vuelve a iniciar sesión o consulta al administrador.'); }
      else { setLocked(true); setMessage('No se pudo confirmar si se creó el producto. Consulta el catálogo antes de intentar de nuevo; no se reenviará automáticamente.'); }
    } finally { sending.current = false; if (current()) setBusy(false); }
  };
  return <><Card>{access === 'loading' ? <Text style={typography.body}>Comprobando permisos…</Text> : access !== 'allowed' ? <Text accessibilityRole="alert" style={typography.error}>{access === 'denied' ? 'No tienes permiso para crear productos.' : 'No se pudieron comprobar los permisos. Vuelve al catálogo e inténtalo de nuevo.'}</Text> : <>
    {fields.map(({ key, label: baseLabel }) => { const label = key === 'salePrice' && Object.hasOwn(units, draft.unit) ? `Precio de venta por ${draft.unit === 'UNIT' && draft.category === 'ALUMINUM' && draft.aluminumChargeMode === 'POR_PIEZA' ? 'pieza' : draft.unit === 'UNIT' && draft.category === 'ALUMINUM' && draft.aluminumChargeMode === 'BARRA_COMPLETA' ? 'barra' : units[draft.unit as keyof typeof units].toLocaleLowerCase()}` : baseLabel; return <View key={key} style={{ gap: space.sm }}><Text style={typography.body}>{label}</Text><TextInput accessibilityLabel={label} keyboardType={['salePrice','thicknessMm', 'widthMm', 'heightMm'].includes(key) ? 'decimal-pad' : 'default'} editable={!busy && !locked} value={draft[key]} onChangeText={value => setDraft(d => ({ ...d, [key]: value }))} style={inputStyle}/>{(checked||!!draft[key])&&!!draftFieldError(draft,key,canReadCost)&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{draftFieldError(draft,key,canReadCost)}</Text>}</View>; })}
    {draft.category === 'GLASS' && <View style={{ gap: space.sm }}><Text style={typography.body}>Precio de plancha opcional</Text><Text style={typography.muted}>Para vender planchas, indica también ancho y alto.</Text><TextInput accessibilityLabel="Precio de plancha opcional" keyboardType="decimal-pad" editable={!busy && !locked} value={draft.sheetPrice} onChangeText={sheetPrice => setDraft(d => ({ ...d, sheetPrice }))} style={inputStyle}/>{!!draftFieldError(draft,'sheetPrice',canReadCost) && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{draftFieldError(draft,'sheetPrice',canReadCost)}</Text>}</View>}
    <View style={{ gap: space.sm }}><Text style={typography.body}>{draft.category === 'ALUMINUM' ? 'Largo de la barra obligatorio (cm)' : 'Largo opcional (cm)'}</Text><TextInput accessibilityLabel={draft.category === 'ALUMINUM' ? 'Largo de la barra obligatorio en centímetros' : 'Largo opcional en centímetros'} keyboardType="decimal-pad" editable={!busy && !locked} value={draft.lengthMm} onChangeText={value => setDraft(d => ({ ...d, lengthMm: value }))} style={inputStyle}/>{(checked||!!draft.lengthMm)&&!!draftFieldError(draft,'lengthMm',canReadCost)&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{draftFieldError(draft,'lengthMm',canReadCost)}</Text>}</View>
    {canReadCost && <View style={{ gap: space.sm }}><Text style={typography.body}>Costo opcional (decimal)</Text><TextInput accessibilityLabel="Costo opcional (decimal)" keyboardType="decimal-pad" editable={!busy && !locked} value={draft.costPrice} onChangeText={value => setDraft(d => ({ ...d, costPrice: value }))} style={inputStyle}/>{!!draftFieldError(draft,'costPrice',canReadCost)&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{draftFieldError(draft,'costPrice',canReadCost)}</Text>}</View>}
    <Text style={typography.section}>Categoría</Text>{(Object.keys(categories) as Category[]).map(key => <ActionButton key={key} title={`${draft.category === key ? '✓ ' : ''}${categories[key]}`} disabled={busy || locked} secondary={draft.category !== key} onPress={() => { setOtherColor(false); setDraft(d => ({ ...d, category: key, color: d.category === key ? d.color : '' })); }}/>) }
    {(draft.category === 'ALUMINUM' || draft.category === 'GLASS') ? <><Text style={typography.section}>Color opcional</Text>{productColors[draft.category].map(color => <ActionButton key={color} title={`${!otherColor && draft.color === color ? '✓ ' : ''}${color}`} secondary disabled={busy || locked} onPress={() => { setOtherColor(false); setDraft(d => ({ ...d, color })); }}/>) }<ActionButton title={`${otherColor ? '✓ ' : ''}Otro`} secondary disabled={busy || locked} onPress={() => { setOtherColor(true); setDraft(d => ({ ...d, color: '' })); }}/>{otherColor && <><Text style={typography.body}>Otro color</Text><TextInput accessibilityLabel="Otro color" editable={!busy && !locked} value={draft.color} onChangeText={color => setDraft(d => ({ ...d, color }))} style={inputStyle}/></>}</> : <><Text style={typography.body}>Color opcional</Text><TextInput accessibilityLabel="Color opcional" editable={!busy && !locked} value={draft.color} onChangeText={color => setDraft(d => ({ ...d, color }))} style={inputStyle}/></>}
    {!!draftFieldError(draft,'color',canReadCost)&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{draftFieldError(draft,'color',canReadCost)}</Text>}
    {draft.category === 'ALUMINUM' && <><Text style={typography.section}>Forma de cobro del aluminio</Text>{(Object.keys(aluminumChargeModes) as (keyof typeof aluminumChargeModes)[]).map(key => <ActionButton key={key} title={`${draft.aluminumChargeMode === key ? '✓ Seleccionado: ' : ''}${aluminumChargeModes[key]}`} disabled={busy || locked} secondary={draft.aluminumChargeMode !== key} onPress={() => setDraft(d => ({ ...d, aluminumChargeMode: key }))}/>)}</>}
    <Text style={typography.section}>Unidad</Text>{(Object.keys(units) as (keyof typeof units)[]).map(key => <ActionButton key={key} title={`${draft.unit === key ? '✓ ' : ''}${units[key]}`} disabled={busy || locked} secondary={draft.unit !== key} onPress={() => setDraft(d => ({ ...d, unit: key }))}/>)}
    <ActionButton title="Comprobar campos" secondary onPress={() => setChecked(true)}/>
    {checked && (errors.length ? errors.map(e => <Text key={e} accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{e}</Text>) : <Text style={typography.body}>Campos válidos.</Text>)}
    <ActionButton title={busy ? 'Guardando…' : 'Guardar producto'} disabled={busy || locked || validateDraft(draft,canReadCost).length>0} onPress={() => void submit()}/>
    {message !== '' && <Text accessibilityRole="alert" style={typography.body}>{message}</Text>}
  </>}</Card><ActionButton title="Volver a inventario" secondary onPress={() => router.replace('/inventory')}/></>;
}
export function ProductDraftScreen() {
  const s = useSession();
  useFocusEffect(useCallback(() => { if (s.ready && !s.authenticated) router.replace('/'); else if (s.ready && !s.company) router.replace('/companies'); }, [s.ready, s.authenticated, s.company?.id]));
  if (!s.authenticated || !s.company) return null;
  return <Screen><Text style={typography.eyebrow}>CATÁLOGO · {s.company.name}</Text><Text accessibilityRole="header" style={typography.title}>Nuevo producto</Text><DraftForm key={s.company.id} companyId={s.company.id} authenticated={s.authenticated}/></Screen>;
}
