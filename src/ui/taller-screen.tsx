/**
 * Taller (bodega de aluminio y de vidrio), rediseño compacto. Usa las rutas /workshop de docs/CONTRATO_TALLER.md:
 * comandas por pedido o agrupadas por material, checklist de cortes guardado en el servidor y «Marcar listo».
 * Sin precios (el taller no los recibe). Si el servidor aún no tiene el taller, abre la pantalla de comandas anterior.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { session } from '../api';
import { currentContextRevision, useSession } from '../context';
import { accessFailure, accessFailureMessage, hasArea, parseAccess, type Access, type AccessFailure } from '../access';
import { ApiError } from '../session';
import { stopPolling, updateWorkOrder, type WorkOrder as LegacyWorkOrder } from '../orders';
import { errorFeedback, successFeedback } from '../feedback';
import { OffcutSheet } from '../offcut-sheet';
import {
  applyMarks, applyMarksToGroups, areaName, barDrawings, canMarkPieces, collapsedSummary, cutLabel, leftoverNotes, lineFor, listMaterials,
  listWorkshop, liveWaiting, markKey, matchesSearch, materialName, nextPieceKey, otherAreasText, pieceHistory, pieceText, pieceWord,
  progressText, readyConfirmation, saleLabel, segmentCounts, segmentStatuses, setPiece, toLegacyWorkOrder, urgencyTone, urgencyWord,
  waitLabel, workshopAreas, type HistoryItem, type MaterialGroup, type Piece, type Segment, type Urgency, type WorkshopArea,
  type WorkshopLine, type WorkshopStatus, type WorkshopWorkOrder,
} from '../workshop';
import { Card, CompactHeader, FilterChip, Icon, IconButton, PrimaryButton, SecondaryButton, SegmentedControl, StatusChip } from './components';
import { ConfirmSheet, Sheet } from './sheet';
import { useTheme } from './theme-context';
import { areas, cutColors, orderTagColors, radius, sizes, space, type } from './theme';

const request = session.request.bind(session);
type View_ = 'pedido' | 'material';
const SEGMENTS: Segment[] = ['pendientes', 'proceso', 'listas'];
const EMPTY: Record<Segment, string> = { pendientes: 'No hay comandas pendientes.', proceso: 'No hay comandas en proceso.', listas: 'No hay comandas listas hoy.' };

export function TallerScreen() {
  const s = useSession();
  useEffect(() => {
    if (!s.ready) return;
    if (!s.authenticated) router.replace('/');
    else if (!s.company) router.replace('/companies');
  }, [s.ready, s.authenticated, s.company]);
  const company = s.authenticated ? s.company?.id : undefined;
  return company ? <TallerBody key={company} company={company} /> : null;
}

function TallerBody({ company }: { company: string }) {
  const { colors } = useTheme();
  const [access, setAccess] = useState<Access | null>(null);
  const [area, setArea] = useState<WorkshopArea | null>(null);
  const [segment, setSegment] = useState<Segment>('pendientes');
  const [view, setView] = useState<View_>('pedido');
  const [open, setOpen] = useState<WorkshopWorkOrder[]>([]);
  const [ready, setReady] = useState<WorkshopWorkOrder[] | null>(null);
  const [groups, setGroups] = useState<MaterialGroup[] | null>(null);
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  const [failure, setFailure] = useState<AccessFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  // Comanda que pasó a En proceso al marcar su primer corte desde Pendientes: sigue a la vista hasta cambiar de vista o abrir otra.
  const [sticky, setSticky] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [marks, setMarks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [busyReady, setBusyReady] = useState<string | null>(null);
  const [confirmReady, setConfirmReady] = useState<{ w: WorkshopWorkOrder; message: string } | null>(null);
  const [menuFor, setMenuFor] = useState<WorkshopWorkOrder | null>(null);
  const [offcutOrder, setOffcutOrder] = useState<LegacyWorkOrder | null>(null);
  const scope = useRef({ active: false, blocked: false });
  const inflightMarks = useRef(new Set<string>());
  const lastMarkAt = useRef(0);
  const readyLock = useRef(false);
  const { comanda } = useLocalSearchParams<{ comanda?: string }>();
  const focusTarget = useRef<string | null>(null);
  useEffect(() => { if (typeof comanda === 'string' && comanda) { focusTarget.current = comanda; router.setParams({ comanda: undefined }); } }, [comanda]);

  // Carga y sondeo cada 5 s mientras la pantalla está visible (como hoy). Vuelve a cargar al cambiar área, vista o segmento.
  useFocusEffect(useCallback(() => {
    const revision = currentContextRevision();
    let alive = true, inflight = false, stopped = false, switched = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const valid = () => alive && revision === currentContextRevision();
    const current = { get active() { return valid(); }, set active(v: boolean) { if (!v) alive = false; }, blocked: false };
    scope.current = current;
    const load = async () => {
      if (!valid() || inflight || stopped) return;
      inflight = true;
      const startedAt = Date.now();
      try {
        const fresh = parseAccess(await request(`/companies/${encodeURIComponent(company)}/me/access`), company);
        const mine = workshopAreas(fresh);
        if (!mine.length) throw new ApiError(403, 'Sin acceso');
        const a = area && mine.includes(area) ? area : mine[0]!;
        if (a !== area) { switched = true; if (valid()) { setAccess(fresh); setArea(a); } return; }
        let list: WorkshopWorkOrder[];
        try { list = (await listWorkshop(request, company, a, ['PENDIENTE', 'EN_PROCESO'])).workOrders; }
        catch (e) {
          // Servidor sin el taller (rama main del backend): pantalla de comandas anterior.
          if (e instanceof ApiError && e.status === 404) { stopped = true; const id = focusTarget.current; router.replace(id ? { pathname: '/commands', params: { comanda: id } } : '/commands'); return; }
          throw e;
        }
        const readyList = segment === 'listas' ? (await listWorkshop(request, company, a, ['LISTO'])).workOrders : null;
        const mats = view === 'material' ? (await listMaterials(request, company, a, segmentStatuses(segment))).groups : null;
        if (!valid() || current.blocked) return;
        // Una respuesta que salió antes de la última marca podría traerla vieja: se descarta y llega la siguiente.
        if (startedAt < lastMarkAt.current) return;
        setAccess(fresh); setOpen(list); setReady(readyList); setGroups(mats); setFetchedAt(Date.now()); setFailure(null);
      } catch (e) {
        if (!valid()) return;
        setFailure(accessFailure(e));
        if (stopPolling(e)) stopped = true;
      } finally {
        inflight = false;
        if (valid() && !switched) { setLoading(false); setRefreshing(false); if (!stopped) timer = setTimeout(load, 5000); }
      }
    };
    void load();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [company, area, segment, view, reload]));

  const areaList = access ? workshopAreas(access) : [];
  const canMark = !!access && !!area && canMarkPieces(access, area);
  const canOffcuts = !!access && !!area && hasArea(access, 'offcuts.manage', area);
  const shownOpen = useMemo(() => applyMarks(open, marks), [open, marks]);
  const shownGroups = useMemo(() => (groups ? applyMarksToGroups(groups, marks) : null), [groups, marks]);
  const counts = segmentCounts(shownOpen);
  const items = (segment === 'listas' ? ready ?? [] : shownOpen.filter(w => w.status === segmentStatuses(segment)[0] || (segment === 'pendientes' && w.id === sticky)))
    .filter(w => matchesSearch(w, query));
  const now = Date.now();

  // Llegada desde un aviso: abre esa comanda en su segmento.
  useEffect(() => {
    const id = focusTarget.current;
    if (!id) return;
    const w = shownOpen.find(x => x.id === id);
    if (w) { focusTarget.current = null; setView('pedido'); setSegment(w.status === 'PENDIENTE' ? 'pendientes' : 'proceso'); setExpanded(w.id); }
  }, [shownOpen]);

  const expandedId = expanded && items.some(w => w.id === expanded) ? expanded : items[0]?.id ?? null;

  const toggle = async (workOrderId: string, status: WorkshopStatus, p: Piece) => {
    if (!canMark || status === 'LISTO' || !scope.current.active) return;
    const key = markKey(workOrderId, p.pieceKey);
    if (inflightMarks.current.has(key)) return;
    inflightMarks.current.add(key);
    const done = !p.done;
    if (done && status === 'PENDIENTE') setSticky(workOrderId);
    setMarks(m => new Map(m).set(key, done));
    try {
      await setPiece(request, company, workOrderId, p.pieceKey, done);
      lastMarkAt.current = Date.now();
      const applied = new Map([[key, done]]);
      if (scope.current.active) { setOpen(o => applyMarks(o, applied)); setGroups(g => (g ? applyMarksToGroups(g, applied) : g)); }
    } catch (e) {
      errorFeedback(done ? 'No se pudo marcar el corte.' : 'No se pudo desmarcar el corte.');
      if (scope.current.active && stopPolling(e)) setFailure(accessFailure(e));
    } finally {
      inflightMarks.current.delete(key);
      if (scope.current.active) setMarks(m => { const n = new Map(m); n.delete(key); return n; });
    }
  };

  const doReady = async (w: WorkshopWorkOrder) => {
    if (readyLock.current || !scope.current.active) return;
    readyLock.current = true; setBusyReady(w.id);
    try {
      const fresh = parseAccess(await request(`/companies/${encodeURIComponent(company)}/me/access`), company);
      if (!canMarkPieces(fresh, w.area)) throw new ApiError(403, 'Sin acceso');
      await updateWorkOrder(request, company, w.id, 'LISTO');
      if (!scope.current.active) return;
      successFeedback('Comanda lista');
      if (hasArea(fresh, 'offcuts.manage', w.area)) setOffcutOrder(toLegacyWorkOrder(w));
      setExpanded(null); setReload(n => n + 1);
    } catch (e) {
      errorFeedback('No se pudo marcar lista. Intenta de nuevo.');
      if (scope.current.active && stopPolling(e)) setFailure(accessFailure(e));
    } finally { readyLock.current = false; if (scope.current.active) setBusyReady(null); }
  };
  const askReady = (w: WorkshopWorkOrder) => {
    const message = readyConfirmation(w);
    if (message) setConfirmReady({ w, message }); else void doReady(w);
  };

  const otherArea = areaList.find(x => x !== area);
  const header = <Stack.Screen options={{ header: () => <CompactHeader title="Taller"
    subtitle={area ? `Bodega · ${areaName(area)}` : undefined} subtitleDot={area ? areas[area].color : undefined}
    actions={[
      { icon: searching ? 'close' : 'magnify', label: searching ? 'Cerrar búsqueda' : 'Buscar pedido o cliente', onPress: () => { if (searching) setQuery(''); setSearching(v => !v); } },
      ...(otherArea ? [{ icon: 'swap-horizontal', label: `Cambiar a ${areaName(otherArea)}`, onPress: () => { setArea(otherArea); setExpanded(null); setGroups(null); setReady(null); setLoading(true); } }] : []),
    ]} /> }} />;

  const body = () => {
    if (failure) return <ErrorCard failure={failure} onRetry={() => { setFailure(null); setLoading(true); setReload(n => n + 1); }} />;
    if (loading) return <Skeleton />;
    if (view === 'material') {
      const list = (shownGroups ?? []).map(g => ({ ...g, orders: g.orders.filter(o => matchesSearch(o, query)) })).filter(g => g.orders.length);
      if (!shownGroups) return <Skeleton />;
      if (!list.length) return <Empty text={query ? 'Ningún pedido coincide con la búsqueda.' : EMPTY[segment]} />;
      return list.map(g => <MaterialSection key={g.variantId} group={g} area={area!} open={openGroups.has(g.variantId)}
        onToggleOpen={() => setOpenGroups(s => { const n = new Set(s); if (n.has(g.variantId)) n.delete(g.variantId); else n.add(g.variantId); return n; })}
        lookup={[...shownOpen, ...(ready ?? [])]} canMark={canMark} fetchedAt={fetchedAt} now={now} onToggle={toggle} />);
    }
    if (segment === 'listas' && !ready) return <Skeleton />;
    if (!items.length) return <Empty text={query ? 'Ningún pedido coincide con la búsqueda.' : EMPTY[segment]} />;
    return items.map(w => w.id === expandedId
      ? <OrderCard key={w.id} w={w} waiting={liveWaiting(w, fetchedAt, now)} canMark={canMark && w.status !== 'LISTO'} busy={busyReady === w.id}
          canOffcuts={canOffcuts} onToggle={p => void toggle(w.id, w.status, p)} onReady={() => askReady(w)} onMenu={() => setMenuFor(w)}
          onOffcuts={() => setOffcutOrder(toLegacyWorkOrder(w))} />
      : <CollapsedRow key={w.id} w={w} waiting={liveWaiting(w, fetchedAt, now)} onPress={() => { setExpanded(w.id); setSticky(null); }} />);
  };

  return <>
    {header}
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.primaryText} colors={[colors.primaryText]} onRefresh={() => { setRefreshing(true); setReload(n => n + 1); }} />}>
      {searching && <TextInput value={query} onChangeText={setQuery} autoFocus placeholder="Número de pedido o cliente" placeholderTextColor={colors.textMuted}
        accessibilityLabel="Buscar pedido o cliente" returnKeyType="search" maxLength={60}
        style={[type.body, { minHeight: sizes.minTouch, paddingHorizontal: space.md, borderWidth: 1, borderColor: colors.primaryText, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.text }]} />}
      <SegmentedControl value={segment} onChange={k => { setSegment(k); setExpanded(null); setSticky(null); setGroups(null); }}
        options={SEGMENTS.map(k => ({ key: k, label: k === 'pendientes' ? 'Pendientes' : k === 'proceso' ? 'En proceso' : 'Listas',
          count: k === 'pendientes' ? counts.pendientes : k === 'proceso' ? counts.proceso : undefined }))} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <FilterChip label="Por pedido" selected={view === 'pedido'} onPress={() => setView('pedido')} />
        <FilterChip label="Por material" selected={view === 'material'} onPress={() => { if (view !== 'material') { setGroups(null); setView('material'); } }} />
      </View>
      {body()}
    </ScrollView>
    <ConfirmSheet visible={!!confirmReady} title="Marcar listo" message={confirmReady?.message ?? ''} action="Marcar listo"
      onCancel={() => setConfirmReady(null)} onConfirm={() => { const w = confirmReady?.w; setConfirmReady(null); if (w) void doReady(w); }} />
    <OrderMenu company={company} w={menuFor} onClose={() => setMenuFor(null)} />
    <OffcutSheet company={company} workOrder={offcutOrder} onClose={() => setOffcutOrder(null)} />
  </>;
}

// ---------- Piezas pequeñas ----------

function OrderTag({ number }: { number: number }) {
  const { scheme } = useTheme();
  const c = orderTagColors(scheme);
  return <View style={{ paddingHorizontal: space.sm, minHeight: sizes.chip - 4, justifyContent: 'center', borderRadius: radius.sm, backgroundColor: c.bg }}>
    <Text style={[type.label, { color: c.fg, fontVariant: ['tabular-nums'] }]}>#{number}</Text>
  </View>;
}

function Clock({ seconds, urgency }: { seconds: number; urgency: Urgency }) {
  const label = waitLabel(seconds);
  const word = urgencyWord(urgency);
  return <StatusChip tone={urgencyTone(urgency)} icon="clock-outline" label={label} accessibilityLabel={`Espera ${label}${word ? `, ${word}` : ''}`} />;
}

function Swatch({ hex, size = 14 }: { hex: string | null; size?: number }) {
  const { colors } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: hex ?? colors.background }} />;
}

/** Barra de aluminio en sus proporciones: cortes numerados, hoja de sierra y lo que sobra rayado. */
function CutBar({ lengthMm, segments, compact = false }: ReturnType<typeof barDrawings>[number] & { compact?: boolean }) {
  const { colors, scheme } = useTheme();
  const [width, setWidth] = useState(0);
  const height = compact ? 22 : 30;
  const cuts = segments.filter(s => s.kind === 'cut');
  const rest = segments.find(s => s.kind === 'leftover');
  const label = `Barra de ${lengthMm / 10} centímetros: ${cuts.map(s => `corte ${s.kind === 'cut' && s.number ? s.number + ' ' : ''}de ${s.lengthMm / 10}`).join(', ')}${rest ? `; sobran ${rest.lengthMm / 10}` : ''}`;
  const usable = Math.max(0, width - segments.filter(s => s.kind === 'kerf').length * 2);
  return <View accessible accessibilityLabel={label} onLayout={e => setWidth(e.nativeEvent.layout.width)}
    style={{ flexDirection: 'row', height, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.surface }}>
    {segments.map((s, i) => {
      if (s.kind === 'kerf') return <View key={i} style={{ width: 2, backgroundColor: colors.text }} />;
      const px = (usable * s.lengthMm) / lengthMm;
      if (s.kind === 'leftover') return <Hatch key={i} grow={s.lengthMm} height={height} />;
      const c = cutColors(scheme, s.done);
      const text = compact && s.number !== null ? (px >= 18 ? String(s.number) : '') : cutLabel(s, px);
      return <View key={i} style={{ flexGrow: s.lengthMm, flexBasis: 0, backgroundColor: c.bg, borderRightWidth: 1, borderRightColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
        {text ? <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[type.label, { color: c.fg, fontVariant: ['tabular-nums'] }]}>{text}</Text> : null}
      </View>;
    })}
  </View>;
}

function Hatch({ grow, height }: { grow: number; height: number }) {
  const { colors } = useTheme();
  const stripes = Array.from({ length: 60 }, (_, i) => i);
  return <View style={{ flexGrow: grow, flexBasis: 0, overflow: 'hidden', backgroundColor: colors.background }}>
    {stripes.map(i => <View key={i} style={{ position: 'absolute', top: -height, left: i * 8 - height, width: 2, height: height * 3, backgroundColor: colors.border, transform: [{ rotate: '45deg' }] }} />)}
  </View>;
}

function PieceRow({ text, done, next, area, onPress }: { text: string; done: boolean; next: boolean; area: WorkshopArea; onPress?: () => void }) {
  const { colors, scheme } = useTheme();
  const c = cutColors(scheme, true);
  const doneWord = area === 'ALUMINIO' ? 'Cortado' : 'Cortada';
  const content = <>
    <View style={{ width: 24, height: 24, borderRadius: radius.pill, borderWidth: 2, borderColor: done ? c.border : colors.textMuted, backgroundColor: done ? c.bg : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
      {done && <Icon name="check" size={sizes.iconSmall} color={c.fg} />}
    </View>
    <Text style={[type.bodyStrong, { flex: 1, color: colors.text, fontVariant: ['tabular-nums'] }]}>{text}</Text>
    {done ? <Text style={[type.label, { color: colors.primaryText }]}>{doneWord}</Text>
      : next && onPress ? <Text style={[type.label, { color: colors.textMuted }]}>Tocar al cortar</Text> : null}
  </>;
  const style = { minHeight: sizes.minTouch, flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md, paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: done ? colors.primarySoft : 'transparent' };
  if (!onPress) return <View accessible accessibilityLabel={`${text}, ${done ? doneWord.toLowerCase() : 'sin cortar'}`} style={style}>{content}</View>;
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={text}
    accessibilityHint={done ? 'Toca para desmarcar' : 'Toca cuando esté cortado'} onPress={onPress}
    style={({ pressed }) => [style, pressed && { opacity: 0.85 }]}>{content}</Pressable>;
}

function LineBlock({ line, area, next, onToggle }: { line: WorkshopLine; area: WorkshopArea; next: string | null; onToggle?: (p: Piece) => void }) {
  const { colors } = useTheme();
  const detail = [line.product.line, line.product.sizeLabel].filter(Boolean).join(' · ');
  const notes = leftoverNotes(line);
  return <View style={{ gap: space.sm }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Swatch hex={line.color?.hex ?? null} />
      <Text style={[type.bodyStrong, { flex: 1, color: colors.text }]}>{materialName(line)}</Text>
      <Text style={[type.label, { color: colors.textMuted }]}>{saleLabel(line)}</Text>
    </View>
    {detail ? <Text style={[type.bodySmall, { color: colors.textMuted }]}>{detail}</Text> : null}
    {barDrawings(line).map((d, i) => <CutBar key={i} {...d} />)}
    {line.pieces.length
      ? <View style={{ gap: space.xs }}>{line.pieces.map((p, i) => <PieceRow key={p.pieceKey} text={pieceText(line, p, i + 1)} done={p.done} next={p.pieceKey === next} area={area} onPress={onToggle ? () => onToggle(p) : undefined} />)}</View>
      : line.widthMm !== null && line.heightMm !== null ? <Text style={[type.bodySmall, { color: colors.text }]}>{pieceText(line, { pieceKey: '', label: '', lengthMm: null, widthMm: line.widthMm, heightMm: line.heightMm, bar: null, done: false, doneAt: null, doneBy: null }, 1)}</Text> : null}
    {notes.map(n => <View key={n} style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center' }}>
      <Icon name="content-cut" size={sizes.iconSmall} color={colors.textMuted} />
      <Text style={[type.bodySmall, { flex: 1, color: colors.textMuted }]}>{n}</Text>
    </View>)}
  </View>;
}

function OrderCard({ w, waiting, canMark, busy, canOffcuts, onToggle, onReady, onMenu, onOffcuts }: {
  w: WorkshopWorkOrder; waiting: number; canMark: boolean; busy: boolean; canOffcuts: boolean;
  onToggle: (p: Piece) => void; onReady: () => void; onMenu: () => void; onOffcuts: () => void;
}) {
  const { colors } = useTheme();
  const next = canMark ? nextPieceKey(w) : null;
  const others = otherAreasText(w);
  return <Card style={{ gap: space.md }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <OrderTag number={w.orderNumber} />
      <Text numberOfLines={2} style={[type.bodyStrong, { flex: 1, color: colors.text }]}>{w.customerName}</Text>
      <Clock seconds={waiting} urgency={w.urgency} />
    </View>
    {others ? <Text style={[type.bodySmall, { color: colors.textMuted }]}>{others}</Text> : null}
    {w.notes ? <Text style={[type.bodySmall, { color: colors.text }]}>Nota: {w.notes}</Text> : null}
    {w.lines.map((l, i) => <React.Fragment key={l.id}>
      {i > 0 && <View style={{ height: 1, backgroundColor: colors.border }} />}
      <LineBlock line={l} area={w.area} next={next} onToggle={canMark ? onToggle : undefined} />
    </React.Fragment>)}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.md }}>
      <Text style={[type.bodySmall, { flex: 1, color: colors.textMuted, fontVariant: ['tabular-nums'] }]}>{progressText(w)}</Text>
      <IconButton icon="dots-horizontal" label="Más opciones del pedido" onPress={onMenu} />
      {canMark ? <PrimaryButton small title="Marcar listo" busy={busy} onPress={onReady} />
        : w.status === 'LISTO' && canOffcuts ? <SecondaryButton small title="Ver retales" onPress={onOffcuts} /> : null}
    </View>
  </Card>;
}

function CollapsedRow({ w, waiting, onPress }: { w: WorkshopWorkOrder; waiting: number; onPress: () => void }) {
  const { colors } = useTheme();
  const summary = collapsedSummary(w, waiting);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Pedido ${w.orderNumber}, ${w.customerName}, ${summary}. Abrir`} onPress={onPress}
    style={({ pressed }) => [{ minHeight: sizes.listRow, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.primarySoft : colors.surface }]}>
    <OrderTag number={w.orderNumber} />
    <View style={{ flex: 1 }}>
      <Text numberOfLines={1} style={[type.bodyStrong, { color: colors.text }]}>{w.customerName}</Text>
      <Text numberOfLines={1} style={[type.bodySmall, { color: colors.textMuted }]}>{summary}</Text>
    </View>
    {w.urgency === 'ATENCION' || w.urgency === 'URGENTE' ? <Clock seconds={waiting} urgency={w.urgency} /> : null}
    <Icon name="chevron-down" color={colors.textMuted} />
  </Pressable>;
}

function MaterialSection({ group, area, open, onToggleOpen, lookup, canMark, fetchedAt, now, onToggle }: {
  group: MaterialGroup; area: WorkshopArea; open: boolean; onToggleOpen: () => void; lookup: WorkshopWorkOrder[]; canMark: boolean;
  fetchedAt: number; now: number; onToggle: (workOrderId: string, status: WorkshopStatus, p: Piece) => void;
}) {
  const { colors } = useTheme();
  const name = materialName(group);
  const pieces = group.orders.reduce((n, o) => n + o.pieces.length, 0);
  const done = group.orders.reduce((n, o) => n + o.pieces.filter(p => p.done).length, 0);
  const summary = [`${group.orders.length} ${group.orders.length === 1 ? 'pedido' : 'pedidos'}`, `${pieces} ${pieceWord(area, pieces)}`, done ? `${done} ${area === 'ALUMINIO' ? 'cortados' : 'cortadas'}` : null].filter(Boolean).join(' · ');
  return <Card flush>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${name}, ${summary}`} onPress={onToggleOpen}
      style={({ pressed }) => [{ minHeight: sizes.listRow, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm }, pressed && { backgroundColor: colors.primarySoft }]}>
      <Swatch hex={group.color?.hex ?? null} size={20} />
      <View style={{ flex: 1 }}>
        <Text style={[type.bodyStrong, { color: colors.text }]}>{name}</Text>
        <Text style={[type.bodySmall, { color: colors.textMuted }]}>{summary}</Text>
      </View>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} color={colors.textMuted} />
    </Pressable>
    {open && group.orders.map(o => {
      const line = lineFor(lookup, o.workOrderId, group.variantId);
      const markable = canMark && o.status !== 'LISTO';
      const firstPending = markable ? o.pieces.find(p => !p.done)?.pieceKey ?? null : null;
      const shape: WorkshopLine = line ?? { id: '', variantId: group.variantId, code: '', product: group.product, color: group.color, quantity: '1', widthMm: null, heightMm: null,
        aluminum: null, glass: area === 'VIDRIO' ? { saleMode: 'CORTE_A_MEDIDA' } : null, pieces: o.pieces };
      const drawings = line ? barDrawings({ ...line, pieces: o.pieces }) : [];
      return <View key={o.workOrderId} style={{ borderTopWidth: 1, borderTopColor: colors.border, padding: space.lg, gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <OrderTag number={o.orderNumber} />
          <Text numberOfLines={1} style={[type.bodyStrong, { flex: 1, color: colors.text }]}>{o.customerName}</Text>
          <Clock seconds={liveWaiting(o, fetchedAt, now)} urgency={o.urgency} />
        </View>
        {drawings.map((d, i) => <CutBar key={i} {...d} compact />)}
        {o.pieces.map((p, i) => <PieceRow key={p.pieceKey} text={pieceText(shape, p, i + 1)} done={p.done} next={p.pieceKey === firstPending} area={area}
          onPress={markable ? () => onToggle(o.workOrderId, o.status, p) : undefined} />)}
      </View>;
    })}
  </Card>;
}

function OrderMenu({ company, w, onClose }: { company: string; w: WorkshopWorkOrder | null; onClose: () => void }) {
  const { colors } = useTheme();
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setHistory(null); setError(false);
    if (!w) return;
    let alive = true;
    pieceHistory(request, company, w.id).then(h => { if (alive) setHistory(h); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [company, w]);
  const others = w ? otherAreasText(w) : null;
  const time = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }); };
  return <Sheet visible={!!w} onClose={onClose} title={w ? `Pedido #${w.orderNumber} · ${w.customerName}` : ''}>
    {others ? <Text style={[type.body, { color: colors.text }]}>{others}</Text> : null}
    {w?.notes ? <Text style={[type.body, { color: colors.text }]}>Nota: {w.notes}</Text> : null}
    <Text accessibilityRole="header" style={[type.label, { color: colors.textMuted }]}>QUIÉN MARCÓ CADA CORTE</Text>
    {error ? <Text style={[type.bodySmall, { color: colors.textMuted }]}>No se pudo cargar. Intenta de nuevo.</Text>
      : !history ? <Text style={[type.bodySmall, { color: colors.textMuted }]}>Cargando…</Text>
      : !history.length ? <Text style={[type.bodySmall, { color: colors.textMuted }]}>Todavía no se ha marcado nada.</Text>
      : history.slice().reverse().slice(0, 30).map((h, i) => <Text key={i} style={[type.bodySmall, { color: colors.text }]}>
          {time(h.at)} · {h.by}: {h.done ? 'marcó' : 'desmarcó'} {h.label.toLocaleLowerCase('es')}
        </Text>)}
    <SecondaryButton title="Cerrar" fullWidth onPress={onClose} />
  </Sheet>;
}

function Skeleton() {
  const { colors } = useTheme();
  return <View accessible accessibilityLabel="Cargando comandas…" style={{ gap: space.md }}>
    {[0, 1, 2].map(i => <View key={i} style={{ height: i === 0 ? 160 : sizes.listRow, borderRadius: radius.md, backgroundColor: colors.border, opacity: 0.6 }} />)}
  </View>;
}

function Empty({ text }: { text: string }) {
  const { colors } = useTheme();
  return <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
    <Icon name="clipboard-check-outline" size={40} color={colors.textMuted} />
    <Text style={[type.body, { color: colors.text, textAlign: 'center' }]}>{text}</Text>
  </Card>;
}

function ErrorCard({ failure, onRetry }: { failure: AccessFailure; onRetry: () => void }) {
  const { colors } = useTheme();
  const retry = failure === 'offline' || failure === 'error';
  return <Card>
    <View accessibilityRole="alert" style={{ gap: space.sm }}>
      <StatusChip tone="danger" icon="alert-circle-outline" label={failure === 'denied' ? 'Sin acceso' : failure === 'expired' ? 'Sesión terminada' : 'Error'} />
      <Text style={[type.body, { color: colors.text }]}>{failure === 'denied' ? 'No tienes acceso a esta sección.' : accessFailureMessage[failure]}</Text>
    </View>
    {retry ? <SecondaryButton title="Reintentar" icon="refresh" onPress={onRetry} />
      : failure === 'expired' ? <SecondaryButton title="Volver a entrar" onPress={() => router.replace('/')} /> : null}
  </Card>;
}
