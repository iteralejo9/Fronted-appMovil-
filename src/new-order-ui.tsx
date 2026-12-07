import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ActionButton, Card, typography } from './components';
import { CatalogSearch, ProductCard, inputStyle, searchCatalog } from './catalog-ui';
import { colors, space } from './design';
import { cmToMm, formatCm, makeOrderLine, type CatalogProduct, type Line } from './orders';
import { orderPreview, previewError, schedulePreview, type Preview, type PreviewLine } from './order-preview';
import { router, useFocusEffect } from 'expo-router';
import { BottomSheet, useConfirmation } from './bottom-sheet';
import { currentContextRevision } from './context';
import { session } from './api';
import { formatMoney } from './orders';
import { OrderTicket } from './order-ticket';
import { addedFeedback } from './feedback';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInRight, ZoomIn, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AluminumBars, ChargeModeNote } from './work-order-visuals';
import { validEcuadorPhone, validName } from './validation';

function Field({ label, value, change, numeric = false, icon, error }: { label: string; value: string; change: (s: string) => void; numeric?: boolean; icon?: 'account-outline' | 'phone-outline'; error?: string }) {
  const offset=useSharedValue(0);useEffect(()=>{offset.value=withTiming(value?-space.xs:0,{duration:180,reduceMotion:ReduceMotion.System});},[value,offset]);const labelStyle=useAnimatedStyle(()=>({transform:[{translateY:offset.value}]}));
  return <View style={{ gap: space.sm }}><Animated.Text style={[typography.body,labelStyle]}>{label}</Animated.Text><View style={{flexDirection:'row',alignItems:'center'}}>{icon&&<MaterialCommunityIcons name={icon} size={24} color={colors.muted}/>}<TextInput accessibilityLabel={label} value={value} onChangeText={change} keyboardType={icon==='phone-outline' ? 'phone-pad' : numeric ? 'decimal-pad' : 'default'} style={[inputStyle,{flex:1}]}/></View>{!!error&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{error}</Text>}</View>;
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
  return <View style={{ gap: space.sm }}>{line.areaM2 !== null && <Text style={typography.body}>Superficie: {new Intl.NumberFormat('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(line.areaM2))} m²</Text>}{line.aluminum && <><Text style={typography.body}>Barras: {line.aluminum.barsNeeded} · Retal del {line.aluminum.offcutOwner === 'CLIENTE' ? 'cliente' : 'negocio'}</Text><AluminumBars aluminum={line.aluminum}/></>}<Text style={typography.body}>Subtotal: {formatMoney(line.lineTotal, currency)}</Text></View>;
}
export function NewOrderUI({ company, products, lines, setLines, name, setName, phone, setPhone, busy, submit }: Props) {
  const confirm = useConfirmation();
  const [step, setStep] = useState(0), [query, setQuery] = useState(''), [category, setCategory] = useState('ALL');
  const [selected, setSelected] = useState<CatalogProduct | null>(null), [editing, setEditing] = useState<number | null>(null);
  const [quantity, setQuantity] = useState('1'), [width, setWidth] = useState(''), [height, setHeight] = useState(''), [cut, setCut] = useState(''), [cuts, setCuts] = useState<number[]>([]), [error, setError] = useState('');
  const open = (p: CatalogProduct, index: number | null = null) => { const l = index === null ? undefined : lines[index]; setSelected(p); setEditing(index); setQuantity(l?.quantity ?? '1'); setWidth(l?.widthMm ? String(l.widthMm / 10).replace('.', ',') : ''); setHeight(l?.heightMm ? String(l.heightMm / 10).replace('.', ',') : ''); setCuts(l?.cutsMm ?? []); setCut(''); setError(''); };
  const addCut = () => { const mm = cmToMm(cut); if (!mm || !selected?.lengthMm || cuts.length >= 100) { setError('Revisa la medida del corte.'); return; } if (mm > selected.lengthMm) { setError('Ese corte es más largo que la barra.'); return; } setCuts([...cuts, mm]); setCut(''); setError(''); };
  const save = () => { if (!selected) return; try { if (editing === null && lines.length >= 50) throw Error('Máximo 50 productos.'); const l = makeOrderLine(selected, quantity.replace(',', '.'), width, height, cuts.map(mm => String(mm / 10)).join(';')); setLines(editing === null ? [...lines, l] : lines.map((old, i) => i === editing ? l : old)); addedFeedback(`Agregado: ${selected.name}`); setSelected(null); } catch (e) { setError(e instanceof Error ? e.message : 'Revisa los datos.'); } };
  const changeQuantity = (delta: number) => { const n = Number(quantity.replace(',', '.')); setQuantity(String(Math.max(1, (Number.isFinite(n) ? Math.floor(n) : 1) + delta))); };
  const changeLineQuantity = (index:number, delta:number) => { const line=lines[index]; const n=Number(line?.quantity); if(!line||!Number.isSafeInteger(n)||n<1)return; if(n+delta<1){confirm({title:'Quitar producto',message:'¿Quitar este producto del pedido?',action:'Quitar',onConfirm:()=>setLines(lines.filter((_,i)=>i!==index))});return;} setLines(lines.map((item,i)=>i===index?{...item,quantity:String(n+delta)}:item)); };
  let draft: Line | null = null;
  if (selected) { try { draft = makeOrderLine(selected, quantity.replace(',', '.'), width, height, cuts.map(mm => String(mm / 10)).join(';')); } catch {} }
  const preview = useOrderPreview(company, selected && draft ? [draft] : null);
  const totalPreview = useOrderPreview(company, step === 1 && lines.length ? lines : null);
  const calculation = preview.value;
  const previewMessage = preview.error?.message ?? 'Calculando…';
  return <View style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, flexGrow: 1 }}>
    <Text style={typography.section}>{step === 0 ? '● 1 Cliente' : '✓ 1 Cliente'}  ·  {step === 1 ? '● 2 Productos' : '2 Productos'}</Text>
    <Text style={typography.body}>{lines.length} productos agregados</Text>
    {step === 0 && <Animated.View entering={FadeInRight.duration(180).reduceMotion(ReduceMotion.System)} style={{gap:space.lg}}><Field label="Nombre del cliente" value={name} change={setName} icon="account-outline" error={!!name&&!validName(name,120)?'Indica un nombre de hasta 120 caracteres.':undefined}/><Field label="Teléfono (opcional)" value={phone} change={setPhone} numeric icon="phone-outline" error={!!phone&&!validEcuadorPhone(phone)?'Indica un celular ecuatoriano válido.':undefined}/><ActionButton title="Continuar" disabled={!validName(name,120)||!validEcuadorPhone(phone)} onPress={() => { if (!validName(name,120)) { setError('Indica un nombre válido para el cliente.'); return; } if (!validEcuadorPhone(phone)) { setError('Indica un teléfono ecuatoriano válido.'); return; } setError(''); setStep(1); }}/><ActionButton title="Volver al inicio" secondary onPress={() => router.replace('/dashboard')}/></Animated.View>}
    {step === 1 && <Animated.View entering={FadeInRight.duration(180).reduceMotion(ReduceMotion.System)} style={{gap:space.lg,paddingBottom:lines.length?space.xxl*4:0}}><CatalogSearch products={products} query={query} setQuery={setQuery} category={category} setCategory={setCategory}/>{searchCatalog(products, query, category).map(p => {const matching=lines.map((line,i)=>({line,i})).filter(x=>x.line.productId===p.id);const first=matching[0];return <View key={p.id} style={{gap:space.sm}}><Animated.View key={p.id+":"+matching.length} entering={ZoomIn.duration(180).reduceMotion(ReduceMotion.System)}><ProductCard product={p} selectedCount={matching.reduce((sum,x)=>sum+(x.line.quantity?Number(x.line.quantity):1),0)} onPress={() => open(p)}/></Animated.View>{first&&(p.category==='GLASS'||p.category==='ALUMINUM')&&<ActionButton title="Editar medidas" secondary onPress={()=>open(p,first.i)}/ >}{first&&(p.category==='ACCESSORY'||p.category==='TOOL')&&Number.isSafeInteger(Number(first.line.quantity))&&<View style={{flexDirection:'row',alignItems:'center',gap:space.md}}><View style={{flex:1}}><ActionButton title="−" secondary onPress={()=>changeLineQuantity(first.i,-1)}/></View><Text style={typography.section}>{first.line.quantity}</Text><View style={{flex:1}}><ActionButton title="+" secondary onPress={()=>changeLineQuantity(first.i,1)}/></View></View>}</View>;})}{!searchCatalog(products, query, category).length && <Text style={typography.body}>No hay productos para mostrar.</Text>}<ActionButton title="Volver a cliente" secondary onPress={() => setStep(0)}/></Animated.View>}
    {!!error && !selected && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
  </ScrollView>{step===1&&<OrderTicket lines={lines} products={products} customer={name} preview={totalPreview.value} previewMessage={totalPreview.error?.message??'Calculando…'} busy={busy} onEdit={i=>{const p=products.find(x=>x.id===lines[i]?.productId);if(p)open(p,i);}} onRemove={i=>confirm({title:'Quitar producto',message:'¿Quitar este producto del pedido?',action:'Quitar',onConfirm:()=>setLines(lines.filter((_,j)=>j!==i))})} onSubmit={submit}/>} 
  <BottomSheet visible={!!selected} onClose={() => setSelected(null)}><Text style={typography.title}>{selected?.name}</Text>
    {selected?.category === 'GLASS' && <><Field label="Ancho (cm)" value={width} change={setWidth} numeric error={width&&!cmToMm(width)?"Indica una medida positiva con hasta un decimal.":undefined}/><Field label="Alto (cm)" value={height} change={setHeight} numeric error={height&&!cmToMm(height)?"Indica una medida positiva con hasta un decimal.":undefined}/>{preview.error?.kind === 'field' && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{preview.error.message}</Text>}</>}
    {selected?.category === 'ALUMINUM' ? <><ChargeModeNote mode={selected.aluminumChargeMode}/><Field label="Corte (cm)" value={cut} change={v => { setCut(v); setError(''); }} numeric error={cut&&(!cmToMm(cut)||(selected?.lengthMm!=null&&cmToMm(cut)!>selected.lengthMm))?'Revisa la medida del corte.':undefined}/>{!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{error}</Text>}{preview.error?.kind === 'field' && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{preview.error.message}</Text>}<ActionButton title="Agregar corte" secondary disabled={!cmToMm(cut)||!selected?.lengthMm||cmToMm(cut)!>selected.lengthMm||cuts.length>=100} onPress={addCut}/><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{cuts.map((mm, i) => <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Quitar corte ${formatCm(mm)}`} onPress={() => setCuts(cuts.filter((_, j) => j !== i))} style={({pressed}) => ({ opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }], minHeight: 48, justifyContent: 'center', padding: space.md, backgroundColor: colors.tealLight })}><Text style={typography.body}>{formatCm(mm)} ×</Text></Pressable>)}</View></> : <><Field label="Cantidad" value={quantity} change={setQuantity} numeric error={quantity&&(!/^\d+(?:[.,]\d{1,3})?$/.test(quantity.trim())||!/[1-9]/.test(quantity))?'Indica una cantidad positiva con hasta tres decimales.':undefined}/>{selected?.category !== 'GLASS' && preview.error?.kind === 'field' && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={typography.error}>{preview.error.message}</Text>}{selected?.category !== 'GLASS' && <View style={{ flexDirection: 'row', gap: space.md }}><View style={{ flex: 1 }}><ActionButton title="−" secondary onPress={() => changeQuantity(-1)}/></View><View style={{ flex: 1 }}><ActionButton title="+" secondary onPress={() => changeQuantity(1)}/></View></View>}</>}
    {calculation?.lines[0] ? <Calculation line={calculation.lines[0]} currency={calculation.currency}/> : draft ? <Text style={typography.body}>{previewMessage}</Text> : <Text style={typography.muted}>Completa los datos para calcular.</Text>}{!!error && selected?.category !== 'ALUMINUM' && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}<ActionButton title={editing === null ? 'Agregar al pedido' : 'Guardar cambios'} disabled={!draft} onPress={save}/><ActionButton title="Cancelar" secondary onPress={() => setSelected(null)}/></BottomSheet></View>;
}
