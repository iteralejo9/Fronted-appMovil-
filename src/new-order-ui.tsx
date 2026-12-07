import React, { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ActionButton, Card, typography } from './components';
import { CatalogSearch, ProductCard, inputStyle, searchCatalog } from './catalog-ui';
import { colors, space } from './design';
import { cmToMm, formatCm, makeOrderLine, type CatalogProduct, type Line } from './orders';
import { orderPreview, previewError, schedulePreview, type Preview, type PreviewLine } from './order-preview';
import { router, useFocusEffect } from 'expo-router';
import { useConfirmation } from './bottom-sheet';
import { currentContextRevision } from './context';
import { session } from './api';
import { formatMoney } from './orders';

function Field({ label, value, change, numeric = false }: { label: string; value: string; change: (s: string) => void; numeric?: boolean }) {
  return <View style={{ gap: space.sm }}><Text style={typography.body}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change} keyboardType={numeric ? 'decimal-pad' : 'default'} style={inputStyle}/></View>;
}
type Props = { company: string; products: CatalogProduct[]; lines: Line[]; setLines: (v: Line[]) => void; name: string; setName: (v: string) => void; phone: string; setPhone: (v: string) => void; busy: boolean; submit: () => void };
type PreviewState = { key: string; value?: Preview; error?: { kind: 'field' | 'error'; message: string } };
function useOrderPreview(company: string, input: Line[] | null) {
  const key = input?.length ? JSON.stringify(input) : '';
  const [state, setState] = useState<PreviewState>({ key: '' });
  useFocusEffect(useCallback(() => {
    let active = true;
    const revision = currentContextRevision();
    if (!key) return () => { active = false; };
    setState({ key });
    const cancel = schedulePreview(() => {
      if (!active || revision !== currentContextRevision()) return Promise.reject(new Error('Contexto cambiado'));
      return orderPreview((path, init) => session.request(path, init), company, JSON.parse(key) as Line[]);
    }, value => {
      if (active && revision === currentContextRevision()) setState({ key, value });
    }, error => { if (active && revision === currentContextRevision()) setState({ key, error: previewError(error) }); });
    return () => { active = false; cancel(); };
  }, [company, key]));
  return key && state.key === key ? state : { key };
}
function Calculation({ line, currency }: { line: PreviewLine; currency: string }) {
  return <View style={{ gap: space.sm }}>{line.areaM2 !== null && <Text style={typography.body}>Superficie: {new Intl.NumberFormat('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(line.areaM2))} m²</Text>}{line.aluminum && <><Text style={typography.body}>Barras: {line.aluminum.barsNeeded} · Retal del {line.aluminum.offcutOwner === 'CLIENTE' ? 'cliente' : 'negocio'}</Text>{line.aluminum.bars.map((bar, i) => <Text key={i} style={typography.body}>Barra {i + 1}: {bar.cutsMm.map(formatCm).join(' · ')} · Retal: {formatCm(bar.offcutMm)}</Text>)}</>}<Text style={typography.body}>Subtotal: {formatMoney(line.lineTotal, currency)}</Text></View>;
}
export function NewOrderUI({ company, products, lines, setLines, name, setName, phone, setPhone, busy, submit }: Props) {
  const confirm = useConfirmation();
  const [step, setStep] = useState(0), [query, setQuery] = useState(''), [category, setCategory] = useState('ALL');
  const [selected, setSelected] = useState<CatalogProduct | null>(null), [editing, setEditing] = useState<number | null>(null);
  const [quantity, setQuantity] = useState('1'), [width, setWidth] = useState(''), [height, setHeight] = useState(''), [cut, setCut] = useState(''), [cuts, setCuts] = useState<number[]>([]), [error, setError] = useState('');
  const open = (p: CatalogProduct, index: number | null = null) => { const l = index === null ? undefined : lines[index]; setSelected(p); setEditing(index); setQuantity(l?.quantity ?? '1'); setWidth(l?.widthMm ? String(l.widthMm / 10).replace('.', ',') : ''); setHeight(l?.heightMm ? String(l.heightMm / 10).replace('.', ',') : ''); setCuts(l?.cutsMm ?? []); setCut(''); setError(''); };
  const addCut = () => { const mm = cmToMm(cut); if (!mm || !selected?.lengthMm || cuts.length >= 100) { setError('Revisa la medida del corte.'); return; } if (mm > selected.lengthMm) { setError('Ese corte es más largo que la barra.'); return; } setCuts([...cuts, mm]); setCut(''); setError(''); };
  const save = () => { if (!selected) return; try { if (editing === null && lines.length >= 50) throw Error('Máximo 50 productos.'); const l = makeOrderLine(selected, quantity.replace(',', '.'), width, height, cuts.map(mm => String(mm / 10)).join(';')); setLines(editing === null ? [...lines, l] : lines.map((old, i) => i === editing ? l : old)); setSelected(null); } catch (e) { setError(e instanceof Error ? e.message : 'Revisa los datos.'); } };
  const changeQuantity = (delta: number) => { const n = Number(quantity.replace(',', '.')); setQuantity(String(Math.max(1, (Number.isFinite(n) ? Math.floor(n) : 1) + delta))); };
  let draft: Line | null = null;
  if (selected) { try { draft = makeOrderLine(selected, quantity.replace(',', '.'), width, height, cuts.map(mm => String(mm / 10)).join(';')); } catch {} }
  const preview = useOrderPreview(company, selected ? (draft ? [draft] : null) : step === 2 ? lines : null);
  const calculation = preview.value;
  const previewMessage = preview.error?.message ?? 'Calculando…';
  return <View style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, flexGrow: 1 }}>
    <Text style={typography.section}>{step + 1} de 3 · {['Cliente', 'Productos', 'Resumen'][step]}</Text>
    <Text style={typography.body}>{lines.length} productos agregados</Text>
    {step === 0 && <><Field label="Nombre del cliente" value={name} change={setName}/><Field label="Teléfono" value={phone} change={setPhone}/><ActionButton title="Continuar" onPress={() => { if (!name.trim() || name.trim().length > 120) { setError('Indica el nombre del cliente.'); return; } setError(''); setStep(1); }}/><ActionButton title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')}/></>}
    {step === 1 && <><CatalogSearch products={products} query={query} setQuery={setQuery} category={category} setCategory={setCategory}/>{searchCatalog(products, query, category).map(p => <ProductCard key={p.id} product={p} onPress={() => open(p)}/>)}{!searchCatalog(products, query, category).length && <Text style={typography.body}>No hay productos para mostrar.</Text>}<ActionButton title="Ver resumen" onPress={() => setStep(2)}/><ActionButton title="Volver a cliente" secondary onPress={() => setStep(0)}/></>}
    {step === 2 && <>{!lines.length && <Text style={typography.body}>Agrega productos al pedido.</Text>}{lines.map((line, i) => { const p = products.find(x => x.id === line.productId); const result = calculation?.lines.find(item => item.position === i); return <Card key={i}><Text style={typography.section}>{p?.name ?? 'Producto'}</Text>{line.widthMm && line.heightMm ? <Text style={typography.body}>{formatCm(line.widthMm)} × {formatCm(line.heightMm)} · {line.quantity}</Text> : <Text style={typography.body}>{line.cutsMm ? line.cutsMm.map(formatCm).join(' · ') : `Cantidad: ${line.quantity}`}</Text>}{result && calculation ? <Calculation line={result} currency={calculation.currency}/> : <Text style={typography.body}>{previewMessage}</Text>}{p && <ActionButton title="Editar" secondary onPress={() => open(p, i)}/>}<ActionButton title="Quitar" secondary onPress={() => confirm({title:'Quitar producto',message:'¿Quitar este producto del pedido?',action:'Quitar',onConfirm:()=>setLines(lines.filter((_, j)=>j!==i))})}/></Card>; })}<ActionButton title="Volver a productos" secondary onPress={() => setStep(1)}/></>}
    {!!error && !selected && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
  </ScrollView>{step === 2 && <View style={{ padding: space.lg, gap: space.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border }}><Text style={typography.section}>Total: {lines.length ? calculation ? formatMoney(calculation.total, calculation.currency) : previewMessage : '—'}</Text><ActionButton title={busy ? 'Creando…' : 'Crear pedido'} disabled={busy || !lines.length} onPress={submit}/></View>}
  <Modal visible={!!selected} animationType="slide" onRequestClose={() => setSelected(null)}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, backgroundColor: colors.background, flexGrow: 1 }}><Text style={typography.title}>{selected?.name}</Text>
    {selected?.category === 'GLASS' && <><Field label="Ancho (cm)" value={width} change={setWidth} numeric/><Field label="Alto (cm)" value={height} change={setHeight} numeric/>{preview.error?.kind === 'field' && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{preview.error.message}</Text>}</>}
    {selected?.category === 'ALUMINUM' ? <><Field label="Corte (cm)" value={cut} change={v => { setCut(v); setError(''); }} numeric/>{!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{error}</Text>}{preview.error?.kind === 'field' && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{preview.error.message}</Text>}<ActionButton title="Agregar corte" secondary onPress={addCut}/><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{cuts.map((mm, i) => <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Quitar corte ${formatCm(mm)}`} onPress={() => setCuts(cuts.filter((_, j) => j !== i))} style={({pressed}) => ({ opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }], minHeight: 48, justifyContent: 'center', padding: space.md, backgroundColor: colors.tealLight })}><Text style={typography.body}>{formatCm(mm)} ×</Text></Pressable>)}</View></> : <><Field label="Cantidad" value={quantity} change={setQuantity} numeric/>{selected?.category !== 'GLASS' && preview.error?.kind === 'field' && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{preview.error.message}</Text>}{selected?.category !== 'GLASS' && <View style={{ flexDirection: 'row', gap: space.md }}><View style={{ flex: 1 }}><ActionButton title="−" secondary onPress={() => changeQuantity(-1)}/></View><View style={{ flex: 1 }}><ActionButton title="+" secondary onPress={() => changeQuantity(1)}/></View></View>}</>}
    {calculation?.lines[0] ? <Calculation line={calculation.lines[0]} currency={calculation.currency}/> : draft ? <Text style={typography.body}>{previewMessage}</Text> : <Text style={typography.muted}>Completa los datos para calcular.</Text>}{!!error && selected?.category !== 'ALUMINUM' && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}<ActionButton title={editing === null ? 'Agregar al pedido' : 'Guardar cambios'} onPress={save}/><ActionButton title="Cancelar" secondary onPress={() => setSelected(null)}/></ScrollView></Modal></View>;
}
