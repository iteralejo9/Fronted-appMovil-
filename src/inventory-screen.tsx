import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { session } from './api';
import { ActionButton, Card, Screen, typography } from './components';
import { useSession } from './context';
import { colors } from './design';
import { categories, units, classifyInventoryError, clearInventoryFilters, filterProducts, loadProduct, loadProducts, emptyDraft, validateDraft, type Category, type InventoryError, type Product, type ProductDraft } from './inventory';

const messages: Record<InventoryError, string> = {
  offline: 'No hay conexión con el servidor. Comprueba la red y vuelve a intentarlo.',
  expired: 'Tu sesión ha terminado. Inicia sesión nuevamente.',
  denied: 'No tienes permiso para consultar el catálogo de esta empresa.',
  unavailable: 'El catálogo, la empresa o el producto solicitado no están disponibles.',
  error: 'No se pudo consultar el catálogo. Inténtalo de nuevo.',
};
const inputStyle = { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 9, padding: 12, minHeight: 48, color: colors.navy, fontSize: 16 } as const;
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
  return <Card>{kind === 'loading' ? <><ActivityIndicator color={colors.tealButton} accessibilityLabel="Cargando catálogo"/><Text style={typography.body}>Cargando catálogo…</Text></> : <><Text accessibilityRole="alert" style={typography.error}>{messages[kind]}</Text>{kind !== 'denied' && kind !== 'expired' && <ActionButton title="Reintentar" onPress={retry}/>}</>}</Card>;
}
function ProductFields({ product: p }: { product: Product }) {
  return <><Text style={typography.body}>Código: {p.code}</Text><Text style={typography.body}>Categoría: {categories[p.category]} · Unidad: {units[p.unit]}</Text>
    <Text style={typography.body}>Precio: {p.currency} {p.salePrice}</Text>
    <Text style={typography.muted}>Estado: {p.status === 'ACTIVE' ? 'Activo' : 'Inactivo'}</Text>
    {p.thicknessMm !== null && <Text style={typography.muted}>Grosor: {p.thicknessMm} mm</Text>}
    {p.widthMm !== null && <Text style={typography.muted}>Ancho: {p.widthMm} mm</Text>}
    {p.heightMm !== null && <Text style={typography.muted}>Alto: {p.heightMm} mm</Text>}
    {p.lengthMm !== null && <Text style={typography.muted}>Largo: {p.lengthMm} mm</Text>}
    {p.color !== null && <Text style={typography.muted}>Color: {p.color}</Text>}
    {p.finish !== null && <Text style={typography.muted}>Acabado: {p.finish}</Text>}
    {p.profileType !== null && <Text style={typography.muted}>Perfil: {p.profileType}</Text>}</>;
}

function InventoryList({ companyId }: { companyId: string }) {
  const { current, retry } = useInventory<Product[]>();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'ALL'>('ALL');
  const kind = current?.kind ?? 'loading';
  const products = current?.value ?? [];
  const filtered = filterProducts(products, query, category);
  return <>
    {kind !== 'ready' ? <Status kind={kind} retry={retry}/> : <>
      <TextInput accessibilityLabel="Buscar por nombre o código" placeholder="Buscar por nombre o código" value={query} onChangeText={setQuery} style={inputStyle}/>
      <Text accessibilityRole="header" style={typography.section}>Categorías</Text>
      {(['ALL', ...Object.keys(categories)] as (Category | 'ALL')[]).map(key => <ActionButton key={key} title={`${category === key ? '✓ ' : ''}${key === 'ALL' ? 'Todas' : categories[key]}`} secondary={category !== key} onPress={() => setCategory(key)}/>)}
      {(query !== '' || category !== 'ALL') && <ActionButton title="Limpiar filtros" secondary onPress={() => { const filters = clearInventoryFilters(); setQuery(filters.query); setCategory(filters.category); }}/>}
      {products.length === 0 ? <Card><Text style={typography.section}>Catálogo vacío</Text><Text style={typography.body}>Esta empresa aún no tiene productos.</Text></Card> : filtered.length === 0 ? <Card><Text style={typography.body}>No hay productos que coincidan con los filtros.</Text></Card> : filtered.map(p => <Card key={p.id}><Text accessibilityRole="header" style={typography.section}>{p.name}</Text><ProductFields product={p}/><ActionButton title={`Ver detalle de ${p.name}`} onPress={() => router.push({ pathname: '/inventory/[productId]', params: { productId: p.id } })}/></Card>)}
    </>}
    <ActionButton title="Ver vista previa de producto · Sin guardar" secondary onPress={() => router.push('/inventory/new')}/>
    <ActionButton title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')}/>
  </>;
}

export function InventoryScreen() {
  const s = useSession();
  useFocusEffect(useCallback(() => { if (s.ready && !s.authenticated) router.replace('/'); else if (s.ready && !s.company) router.replace('/companies'); }, [s.ready, s.authenticated, s.company?.id]));
  if (!s.authenticated || !s.company) return null;
  return <Screen><Text style={typography.eyebrow}>CATÁLOGO · {s.company.name}</Text><Text accessibilityRole="header" style={typography.title}>Inventario</Text><Text style={typography.muted}>Consulta de productos. Existencias y movimientos aún no disponibles.</Text><InventoryList key={s.company.id} companyId={s.company.id}/></Screen>;
}
export function ProductDetailScreen() {
  const params = useLocalSearchParams<{ productId?: string }>();
  const id = typeof params.productId === 'string' ? params.productId : '';
  const { s, current, retry } = useInventory<Product>(id);
  if (!s.authenticated || !s.company) return null;
  const kind = current?.kind ?? 'loading';
  return <Screen><Text style={typography.eyebrow}>CATÁLOGO · {s.company.name}</Text><Text accessibilityRole="header" style={typography.title}>Detalle de producto</Text>
    {kind !== 'ready' ? <Status kind={kind} retry={retry}/> : current?.value && <Card><Text accessibilityRole="header" style={typography.section}>{current.value.name}</Text><ProductFields product={current.value}/></Card>}
    <ActionButton title="Volver a inventario" secondary onPress={() => router.replace('/inventory')}/></Screen>;
}

const fields: { key: keyof ProductDraft; label: string }[] = [
  { key: 'code', label: 'Código' }, { key: 'name', label: 'Nombre' }, { key: 'salePrice', label: 'Precio de venta (decimal)' }, { key: 'currency', label: 'Moneda (3 letras)' },
  { key: 'thicknessMm', label: 'Grosor opcional (mm)' }, { key: 'widthMm', label: 'Ancho opcional (mm)' }, { key: 'heightMm', label: 'Alto opcional (mm)' }, { key: 'lengthMm', label: 'Largo opcional (mm)' },
  { key: 'color', label: 'Color opcional' }, { key: 'finish', label: 'Acabado opcional' }, { key: 'profileType', label: 'Tipo de perfil opcional' },
];
function DraftForm() {
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [checked, setChecked] = useState(false);
  const errors = checked ? validateDraft(draft) : [];
  return <><Card><Text style={typography.body}>Vista previa: el guardado está deshabilitado y no se envían datos.</Text>
    {fields.map(({ key, label }) => <View key={key} style={{ gap: 6 }}><Text style={typography.body}>{label}</Text><TextInput accessibilityLabel={label} value={draft[key]} onChangeText={value => setDraft(d => ({ ...d, [key]: value }))} style={inputStyle}/></View>)}
    <Text style={typography.section}>Categoría</Text>{(Object.keys(categories) as Category[]).map(key => <ActionButton key={key} title={`${draft.category === key ? '✓ ' : ''}${categories[key]}`} secondary={draft.category !== key} onPress={() => setDraft(d => ({ ...d, category: key }))}/>)}
    <Text style={typography.section}>Unidad</Text>{(Object.keys(units) as (keyof typeof units)[]).map(key => <ActionButton key={key} title={`${draft.unit === key ? '✓ ' : ''}${units[key]}`} secondary={draft.unit !== key} onPress={() => setDraft(d => ({ ...d, unit: key }))}/>)}
    <ActionButton title="Comprobar campos" secondary onPress={() => setChecked(true)}/>
    {checked && (errors.length ? errors.map(e => <Text key={e} accessibilityRole="alert" style={typography.error}>{e}</Text>) : <Text style={typography.body}>Campos válidos para el contrato actual. Guardado no disponible.</Text>)}
    <ActionButton title="Guardar producto · No disponible" disabled onPress={() => {}}/>
  </Card><ActionButton title="Volver a inventario" secondary onPress={() => router.replace('/inventory')}/></>;
}
export function ProductDraftScreen() {
  const s = useSession();
  useFocusEffect(useCallback(() => { if (s.ready && !s.authenticated) router.replace('/'); else if (s.ready && !s.company) router.replace('/companies'); }, [s.ready, s.authenticated, s.company?.id]));
  if (!s.authenticated || !s.company) return null;
  return <Screen><Text style={typography.eyebrow}>CATÁLOGO · {s.company.name}</Text><Text accessibilityRole="header" style={typography.title}>Nuevo producto · Vista previa</Text><DraftForm key={s.company.id}/></Screen>;
}
