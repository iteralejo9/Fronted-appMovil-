/**
 * Inventario, rediseño compacto: productos con sus colores, por producto o por color, con existencia y precio.
 * Usa GET /inventory (docs/CONTRATO_PRODUCTOS.md R3.5). Con un servidor que aún no lo tiene, abre la pantalla anterior.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { session } from '../api';
import { currentContextRevision, useSession } from '../context';
import { accessFailure, parseAccess, type Access, type AccessFailure } from '../access';
import { ApiError } from '../session';
import { canManageStock } from '../stock';
import {
  canManageCatalog, canSeeOffcuts, categoryArea, categoryLabels, colorName, colorSections, filterProducts, loadInventory, noFilters, priceTexts, productDetail, statusCounts,
  stockText, variantTitle, worstStatus, type CatalogProduct, type Category, type ColorSection, type Filters, type Inventory, type Item, type StatusFilter, type Variant,
} from '../catalog';
import { InventoryScreen as PreviousInventory } from '../inventory-screen';
import { Card, CompactHeader, Fab, FilterChip, Icon, SegmentedControl, StatusChip } from './components';
import { Empty, ErrorCard, Skeleton, Swatch } from './states';
import { VariantSheet } from './variant-sheet';
import { useTheme } from './theme-context';
import { palettes, radius, sizes, space, stockChips, type } from './theme';

const request = session.request.bind(session);
type ViewMode = 'producto' | 'color';
type Row = { kind: 'line'; key: string; text: string } | { kind: 'product'; key: string; product: CatalogProduct } | { kind: 'color'; key: string; section: ColorSection };
const CATEGORIES: Category[] = ['ALUMINUM', 'GLASS', 'ACCESSORY'];
const STATUS_LABELS: Record<StatusFilter, string> = {
  AGOTADO: 'Agotado', POR_AGOTARSE: 'Por agotarse', FALTA_PRECIO: 'Falta precio', SIN_CONTEO: 'Sin conteo', INACTIVOS: 'Inactivos',
};
const STATUS_ORDER: StatusFilter[] = ['AGOTADO', 'POR_AGOTARSE', 'FALTA_PRECIO', 'SIN_CONTEO', 'INACTIVOS'];

export function InventoryScreen() {
  const s = useSession();
  useEffect(() => {
    if (!s.ready) return;
    if (!s.authenticated) router.replace('/');
    else if (!s.company) router.replace('/companies');
  }, [s.ready, s.authenticated, s.company]);
  const company = s.authenticated ? s.company : null;
  return company ? <InventoryBody key={company.id} company={company.id} companyName={company.name} /> : null;
}

function InventoryBody({ company, companyName }: { company: string; companyName: string }) {
  const { colors } = useTheme();
  const [access, setAccess] = useState<Access | null>(null);
  const [data, setData] = useState<{ inventory: Inventory; withInactive: boolean } | null>(null);
  const [previous, setPrevious] = useState(false);
  const [failure, setFailure] = useState<AccessFailure | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<ViewMode>('producto');
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [searching, setSearching] = useState(false);
  // Tarjetas que el usuario abrió o cerró a mano, respecto a lo que toca por defecto.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const focused = useRef(false);
  const inactive = filters.status === 'INACTIVOS';

  useFocusEffect(useCallback(() => {
    const revision = currentContextRevision();
    let alive = true;
    focused.current = true;
    const valid = () => alive && revision === currentContextRevision();
    void (async () => {
      try {
        const fresh = parseAccess(await request(`/companies/${encodeURIComponent(company)}/me/access`), company);
        let inventory: Inventory;
        try { inventory = await loadInventory(request, company, inactive); }
        catch (e) {
          // El acceso a la empresa está comprobado: un 404 aquí es un servidor sin inventario por variantes.
          if (e instanceof ApiError && e.status === 404) { if (valid()) setPrevious(true); return; }
          throw e;
        }
        if (valid()) { setAccess(fresh); setData({ inventory, withInactive: inactive }); setFailure(null); }
      } catch (e) { if (valid()) setFailure(accessFailure(e)); }
      finally { if (valid()) setRefreshing(false); }
    })();
    return () => { alive = false; focused.current = false; };
  }, [company, inactive, reload]));

  const products = data?.inventory.products ?? [];
  const change = (f: Partial<Filters>) => { setFilters(v => ({ ...v, ...f })); setToggled(new Set()); };
  const shown = useMemo(() => filterProducts(products, filters), [products, filters]);
  const counts = useMemo(() => statusCounts(products, filters), [products, filters]);
  // Al buscar o filtrar por estado se abren las tarjetas: lo encontrado se ve sin tocar nada más.
  const openByDefault = !!filters.query.trim() || !!filters.status;
  const rows = useMemo<Row[]>(() => {
    if (view === 'color') return colorSections(data?.inventory.colors ?? [], shown).map(section => ({ kind: 'color', key: section.key, section }));
    const out: Row[] = [];
    let last: string | null = null;
    for (const product of shown) {
      const text = [categoryLabels[product.category], product.line].filter(Boolean).join(' · ');
      if (text !== last) { out.push({ kind: 'line', key: `l:${product.id}`, text }); last = text; }
      out.push({ kind: 'product', key: product.id, product });
    }
    return out;
  }, [view, shown, data]);

  // El producto completo (no el filtrado): la hoja de precio ofrece también los demás colores sin precio.
  const selectedItem = useMemo<Item | null>(() => {
    for (const product of products) { const variant = product.variants.find(v => v.id === selected); if (variant) return { product, variant }; }
    return null;
  }, [products, selected]);

  // La pantalla anterior tiene colores fijos en claro: necesita su fondo claro también en modo oscuro.
  if (previous) return <View style={{ flex: 1, backgroundColor: palettes.light.background }}><PreviousInventory /></View>;

  const manage = !!access && canManageCatalog(access);
  const hasFilters = !!filters.category || !!filters.status || !!filters.query.trim();
  const isOpen = (key: string) => toggled.has(key) !== openByDefault;
  const toggle = (key: string) => setToggled(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const loading = !data || (inactive && !data.withInactive);

  const header = <Stack.Screen options={{ header: () => <CompactHeader title="Inventario" subtitle={companyName} actions={[
    { icon: searching ? 'close' : 'magnify', label: searching ? 'Cerrar búsqueda' : 'Buscar producto', onPress: () => { if (searching) change({ query: '' }); setSearching(v => !v); } },
    ...(access && canSeeOffcuts(access) ? [{ icon: 'content-cut', label: 'Ver retales', onPress: () => router.push('/retales') }] : []),
  ]} /> }} />;

  const controls = <View style={{ gap: space.md, paddingBottom: space.md }}>
    {searching && <TextInput value={filters.query} onChangeText={query => change({ query })} autoFocus placeholder="Nombre, color, medida o código" placeholderTextColor={colors.textMuted}
      accessibilityLabel="Buscar por nombre, color, medida o código" returnKeyType="search" maxLength={80}
      style={[type.body, { minHeight: sizes.minTouch, paddingHorizontal: space.md, borderWidth: 1, borderColor: colors.primaryText, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.text }]} />}
    <SegmentedControl value={view} onChange={v => { setView(v); setToggled(new Set()); }} options={[{ key: 'producto', label: 'Por producto' }, { key: 'color', label: 'Por color' }]} />
    <ChipRow>{CATEGORIES.filter(c => filters.category === c || products.some(p => p.category === c)).map(c =>
      <FilterChip key={c} label={categoryLabels[c]} selected={filters.category === c} onPress={() => change({ category: filters.category === c ? null : c })} />)}</ChipRow>
    <ChipRow>{STATUS_ORDER.filter(k => filters.status === k || (k === 'INACTIVOS' ? manage : counts[k] > 0)).map(k =>
      <FilterChip key={k} label={STATUS_LABELS[k]} count={k === 'INACTIVOS' ? undefined : counts[k]} selected={filters.status === k} onPress={() => change({ status: filters.status === k ? null : k })} />)}</ChipRow>
    {data?.inventory.truncated ? <StatusChip tone="warning" icon="alert-outline" label="Catálogo muy grande: no se muestra completo" /> : null}
  </View>;

  const empty = failure ? <ErrorCard failure={failure} onRetry={() => { setFailure(null); setReload(n => n + 1); }} />
    : loading ? <Skeleton label="Cargando inventario…" />
    : <Empty icon="package-variant-closed" text={hasFilters ? 'Ningún producto coincide.' : 'Todavía no hay productos.'}>
        {hasFilters ? <FilterChip label="Quitar filtros" selected={false} onPress={() => { change(noFilters); setSearching(false); }} /> : null}
      </Empty>;

  return <View style={{ flex: 1, backgroundColor: colors.background }}>
    {header}
    <FlatList data={failure || loading ? [] : rows} keyExtractor={r => r.key} extraData={[toggled, openByDefault, colors]}
      ListHeaderComponent={controls} ListEmptyComponent={empty} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, paddingBottom: manage ? sizes.fab + space.xl * 2 : space.xl }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.primaryText} colors={[colors.primaryText]} onRefresh={() => { setRefreshing(true); setReload(n => n + 1); }} />}
      renderItem={({ item: r }) => r.kind === 'line'
        ? <Text accessibilityRole="header" style={[type.label, { color: colors.textMuted, paddingTop: space.sm, paddingBottom: space.sm }]}>{r.text}</Text>
        : <View style={{ paddingBottom: space.sm }}>
          {r.kind === 'product' ? <ProductCard product={r.product} open={isOpen(r.key)} onToggle={() => toggle(r.key)} onSelect={setSelected} />
            : <ColorCard section={r.section} open={isOpen(r.key)} onToggle={() => toggle(r.key)} onSelect={setSelected} />}
        </View>} />
    {manage && <Fab label="Nuevo producto" onPress={() => router.push('/inventory/new')} />}
    {selectedItem && access && <VariantSheet key={selectedItem.variant.id} company={company} item={selectedItem} startWithPrice={filters.status === 'FALTA_PRECIO'}
      canCatalog={manage} canStock={canManageStock(access, categoryArea(selectedItem.product.category))}
      onClose={() => setSelected(null)} onSaved={() => { setSelected(null); if (focused.current) setReload(n => n + 1); }}
      onEdit={() => { const productId = selectedItem.variant.id; setSelected(null); router.push({ pathname: '/inventory/[productId]', params: { productId } }); }} />}
  </View>;
}

function ChipRow({ children }: { children: React.ReactNode }) {
  if (!React.Children.count(children)) return null;
  // El margen vertical deja sitio a la zona táctil de 44 de los chips.
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.sm, paddingVertical: space.xs }}>{children}</ScrollView>;
}

/** Existencia, precio y estado de una variante, a la derecha de su fila. */
function VariantFacts({ product, variant }: { product: CatalogProduct; variant: Variant }) {
  const { colors } = useTheme();
  const s = variant.stock;
  const chip = s && s.status !== 'OK' ? stockChips[s.status] : null;
  const prices = priceTexts(product, variant);
  return <View style={{ alignItems: 'flex-end', gap: 2, flexShrink: 1 }}>
    {s && (s.counted || !chip) ? <Text style={[type.bodyStrong, { color: colors.text, fontVariant: ['tabular-nums'] }]}>{stockText(s)}</Text> : null}
    {prices?.map(x => <Text key={x} style={[type.bodySmall, { color: colors.textMuted, fontVariant: ['tabular-nums'] }]}>{x}</Text>)}
    {chip && <StatusChip tone={chip.tone} icon={chip.icon} label={chip.label} />}
    {s?.needsReview && <StatusChip tone="danger" icon="alert-circle-outline" label="Revisar" />}
    {prices && variant.missingPrice && <StatusChip tone="warning" icon="tag-off-outline" label="Falta precio" />}
  </View>;
}

const spoken = (p: CatalogProduct, v: Variant) => [variantTitle(p, v), v.stock ? stockText(v.stock) : null, v.stock && v.stock.counted ? stockChips[v.stock.status].label : null,
  v.missingPrice ? 'Falta precio' : priceTexts(p, v)?.join(', ')].filter(Boolean).join(', ');

function VariantRow({ product, variant, title, detail, onPress, divider = true }: {
  product: CatalogProduct; variant: Variant; title: string; detail?: string; onPress: () => void; divider?: boolean;
}) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={spoken(product, variant)} onPress={onPress}
    style={({ pressed }) => [{ minHeight: sizes.listRow, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, borderColor: colors.border, borderTopWidth: divider ? 1 : 0 }, pressed && { backgroundColor: colors.primarySoft }]}>
    <Swatch hex={variant.color?.hex ?? null} size={20} />
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[type.bodyStrong, { color: colors.text }]}>{title}</Text>
      {detail ? <Text style={[type.bodySmall, { color: colors.textMuted }]}>{detail}</Text> : null}
      {!(product.active && variant.active) && <StatusChip tone="neutral" icon="eye-off-outline" label="Inactivo" />}
    </View>
    <VariantFacts product={product} variant={variant} />
  </Pressable>;
}

/** Un solo color: fila directa. Varios: tarjeta que se abre, con los colores y lo más urgente a la vista. */
function ProductCard({ product, open, onToggle, onSelect }: { product: CatalogProduct; open: boolean; onToggle: () => void; onSelect: (id: string) => void }) {
  const { colors } = useTheme();
  const [only] = product.variants;
  if (product.variants.length === 1 && only) {
    return <Card flush><VariantRow product={product} variant={only} title={product.name} divider={false}
      detail={[colorName(only.color), productDetail(product).split(' · ').slice(1).join(' · ')].filter(Boolean).join(' · ')} onPress={() => onSelect(only.id)} /></Card>;
  }
  const worst = worstStatus(product.variants);
  const missing = product.variants.filter(v => v.missingPrice).length;
  const summary = [`${product.variants.length} colores`, productDetail(product).split(' · ').slice(1).join(' · ')].filter(Boolean).join(' · ');
  const chip = worst && worst !== 'OK' ? stockChips[worst] : null;
  return <Card flush>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle}
      accessibilityLabel={[product.name, summary, chip?.label, missing ? `falta precio en ${missing}` : null].filter(Boolean).join(', ')}
      style={({ pressed }) => [{ minHeight: sizes.listRow, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm }, pressed && { backgroundColor: colors.primarySoft }]}>
      <View style={{ flex: 1, gap: space.xs }}>
        <Text style={[type.bodyStrong, { color: colors.text }]}>{product.name}</Text>
        <Text style={[type.bodySmall, { color: colors.textMuted }]}>{summary}</Text>
        {!open && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>{product.variants.map(v => <Swatch key={v.id} hex={v.color?.hex ?? null} />)}</View>}
      </View>
      {!open && <View style={{ alignItems: 'flex-end', gap: space.xs }}>
        {chip && <StatusChip tone={chip.tone} icon={chip.icon} label={chip.label} />}
        {missing > 0 && <StatusChip tone="warning" icon="tag-off-outline" label={missing === product.variants.length ? 'Falta precio' : `Falta precio · ${missing}`} />}
      </View>}
      <Icon name={open ? 'chevron-up' : 'chevron-down'} color={colors.textMuted} />
    </Pressable>
    {open && product.variants.map(v => <VariantRow key={v.id} product={product} variant={v} title={colorName(v.color)} onPress={() => onSelect(v.id)} />)}
  </Card>;
}

function ColorCard({ section, open, onToggle, onSelect }: { section: ColorSection; open: boolean; onToggle: () => void; onSelect: (id: string) => void }) {
  const { colors } = useTheme();
  const summary = `${section.count} ${section.count === 1 ? 'producto' : 'productos'}`;
  return <Card flush>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${colorName(section.color)}, ${summary}`} onPress={onToggle}
      style={({ pressed }) => [{ minHeight: sizes.listRow, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm }, pressed && { backgroundColor: colors.primarySoft }]}>
      <Swatch hex={section.color?.hex ?? null} size={24} />
      <View style={{ flex: 1 }}>
        <Text style={[type.bodyStrong, { color: colors.text }]}>{colorName(section.color)}</Text>
        <Text style={[type.bodySmall, { color: colors.textMuted }]}>{summary}</Text>
      </View>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} color={colors.textMuted} />
    </Pressable>
    {open && section.lines.map((l, i) => <View key={l.line ?? `sin-linea-${i}`}>
      {l.line ? <Text accessibilityRole="header" style={[type.label, { color: colors.textMuted, paddingHorizontal: space.lg, paddingVertical: space.sm, borderTopWidth: 1, borderColor: colors.border }]}>{l.line}</Text> : null}
      {l.items.map(({ product, variant }) => <VariantRow key={variant.id} product={product} variant={variant} title={product.name} detail={productDetail(product)} onPress={() => onSelect(variant.id)} />)}
    </View>)}
  </Card>;
}
