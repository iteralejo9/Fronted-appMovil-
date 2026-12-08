import React,{useCallback,useState,useRef} from 'react';
import {Text,TextInput} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {BottomSheet} from './bottom-sheet';
import {ActionButton,Card,typography} from './components';
import {colors,radius,space} from './design';
import {session} from './api';
import {currentContextRevision} from './context';
import {hasArea,parseAccess} from './access';
import {cmToMm,formatCm,type WorkOrder} from './orders';
import {workOrderOffcuts,pendingForWorkOrder,hasAmbiguousRegistered,suggestionQueue,mmToCmText,discardedGlass,needsManualGlass,type OffcutSuggestion} from './offcuts';
import {pendingOperations} from './pending-orders-native';
import {successFeedback} from './feedback';
import type {Pending} from './pending-orders';

const request=session.request.bind(session);
const style={...typography.body,borderWidth:1,borderColor:colors.border,borderRadius:radius.small,padding:space.md,minHeight:48,color:colors.text};
type Product={productId:string;name:string;code:string};
type Data={area:'VIDRIO'|'ALUMINIO';status:string;products:Product[];suggestions:unknown[];glassSuggestions?:unknown[];glassDiscarded?:unknown[];glassUncalculated?:number;registered:unknown[]};
/** Medidas escritas por el cortador; null = usar las calculadas por el servidor. */
type Edits={length:string|null;width:string|null;height:string|null};
const noEdits:Edits={length:null,width:null,height:null};
function Field({label,value,onChangeText,numeric=false}:{label:string;value:string;onChangeText:(s:string)=>void;numeric?:boolean}){return <><Text style={typography.body}>{label}</Text><TextInput accessibilityLabel={label} style={style} value={value} onChangeText={onChangeText} keyboardType={numeric?'decimal-pad':'default'} maxLength={numeric?20:80}/></>}
/**
 * Hoja de retales al marcar LISTO (o «Ver retales»):
 * - Aluminio y media plancha de vidrio: el sobrante calculado por el servidor viene lleno; «Guardar» con un toque, editable sólo para corregir.
 * - Vidrio con corte a medida: «¿Sobró algo aprovechable?» con «No» grande; la medida se escribe sólo si sobró.
 */
export function OffcutSheet({company,workOrder,onClose}:{company:string;workOrder:WorkOrder|null;onClose:()=>void}){
 const [data,setData]=useState<Data|null>(null),[member,setMember]=useState(''),[pending,setPending]=useState<Pending|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[index,setIndex]=useState(0),[edits,setEdits]=useState<Edits>(noEdits),[manual,setManual]=useState(false),[product,setProduct]=useState(''),[width,setWidth]=useState(''),[height,setHeight]=useState(''),[location,setLocation]=useState(''),[attempt,setAttempt]=useState(0);
 const scope=useRef({active:false});const lock=useRef(false);
 useFocusEffect(useCallback(()=>{let active=true;const rev=currentContextRevision();const valid=()=>active&&rev===currentContextRevision();scope.current={get active(){return valid()}};setData(null);setPending(null);setError('');setIndex(0);setEdits(noEdits);setManual(false);setProduct('');setWidth('');setHeight('');setLocation('');if(!workOrder)return()=>{active=false};setLoading(true);(async()=>{try{const a=parseAccess(await request(`/companies/${encodeURIComponent(company)}/me/access`),company);if(!valid())return;if(!hasArea(a,'offcuts.manage',workOrder.area))throw Error();setMember(a.membershipId);const p=await pendingOperations.get(company,a.membershipId,'offcut');if(!valid())return;setPending(p);const value=await workOrderOffcuts(request,company,workOrder.id);if(!valid())return;const d=value as Data;if(!d||d.area!==workOrder.area||d.status!=='LISTO'||!Array.isArray(d.products)||!Array.isArray(d.suggestions)||!Array.isArray(d.registered))throw Error();setData(d);setProduct(d.products[0]?.productId??'');}catch{if(valid())setError('No se pudo preparar el retal. Intenta de nuevo.')}finally{if(valid())setLoading(false)}})();return()=>{active=false}},[company,workOrder?.id,attempt]));
 const queue:OffcutSuggestion[]=data?suggestionQueue(data):[];
 const suggestion=queue[index];
 // Lo calculado se muestra ya escrito; si el cortador lo cambia, vale lo que escribió.
 const length=edits.length??(suggestion?.lengthMm?mmToCmText(suggestion.lengthMm):'');
 const sWidth=edits.width??(suggestion?.widthMm?mmToCmText(suggestion.widthMm):'');
 const sHeight=edits.height??(suggestion?.heightMm?mmToCmText(suggestion.heightMm):'');
 const askGlass=data?.area==='VIDRIO'&&!!workOrder&&needsManualGlass(data,workOrder.lines);
 const discarded=data?.area==='VIDRIO'?discardedGlass(data):[];
 const discardedNote=discarded.length?<Card style={{backgroundColor:colors.amberBackground}}><Text style={{...typography.label,color:colors.amber}}>Sobrante muy pequeño, se desecha</Text><Text style={typography.body}>{discarded.map(d=>`${formatCm(d.widthMm)} × ${formatCm(d.heightMm)}`).join(' · ')}</Text></Card>:null;
 const next=()=>{setIndex(n=>n+1);setEdits(noEdits);setLocation('');};
 const finishedQueue=()=>{next();if(index+1>=queue.length&&!askGlass)onClose();};
 const submit=async(recover:boolean,from:'suggestion'|'manual'='suggestion')=>{if(lock.current||!scope.current.active||!workOrder||(recover&&(!pending||!pendingForWorkOrder(pending.path,company,workOrder.id))))return;lock.current=true;const current=scope.current;setBusy(true);setError('');try{let body:Record<string,unknown>|null=null;if(!recover){const fromSuggestion=from==='suggestion'&&!!suggestion;const p=fromSuggestion?suggestion!.productId:product;const aluminum=data?.area==='ALUMINIO';const l=cmToMm(length),w=cmToMm(fromSuggestion?sWidth:width),h=cmToMm(fromSuggestion?sHeight:height);if(!p||(aluminum&&!l)||(!aluminum&&(!w||!h)))throw Error('Revisa el producto y las medidas.');body={productId:p,...(aluminum?{lengthMm:l}:{widthMm:w,heightMm:h}),...(location.trim()?{location:location.trim()}:{})};}await pendingOperations.submit(company,member,'offcut',`/companies/${encodeURIComponent(company)}/work-orders/${encodeURIComponent(workOrder.id)}/offcuts`,body,()=>current.active);if(!current.active)return;setPending(null);if(recover){setAttempt(n=>n+1);return;}successFeedback('Retal guardado');if(from==='suggestion')finishedQueue();else onClose();}catch(e){if(current.active){setError(e instanceof Error&&e.message==='Revisa el producto y las medidas.'?e.message:'No se pudo confirmar. Reintenta el envío pendiente.');try{const p=await pendingOperations.get(company,member,'offcut');if(current.active)setPending(p)}catch{if(current.active)setError('No se pudo acceder al envío pendiente.')}}}finally{lock.current=false;if(current.active)setBusy(false)}};
 const ambiguous=!!data&&hasAmbiguousRegistered(data.registered);const pendingHere=!!pending&&!!workOrder&&pendingForWorkOrder(pending.path,company,workOrder.id);
 const title=suggestion?'Guardar retal':data?.area==='VIDRIO'?(askGlass?'¿Sobró algo aprovechable?':'Sobrante del vidrio'):'Guardar retales';
 const body=()=>{
  if(!data)return !loading&&<ActionButton title="Reintentar" secondary onPress={()=>setAttempt(n=>n+1)}/>;
  if(ambiguous)return <Text style={typography.body}>Ya hay retales registrados. Revisa el inventario para evitar duplicados.</Text>;
  if(suggestion)return <>
   <Card style={{backgroundColor:colors.tealLight}}>
    <Text style={typography.label}>{data.area==='ALUMINIO'?'Sobrante calculado':'Sobrante aprovechable calculado'}{queue.length>1?` · ${index+1} de ${queue.length}`:''}</Text>
    <Text style={typography.section}>{suggestion.name}</Text>
    <Text style={typography.bodyLarge}>{suggestion.lengthMm?formatCm(suggestion.lengthMm):`${formatCm(suggestion.widthMm!)} × ${formatCm(suggestion.heightMm!)}`}</Text>
    {!!suggestion.note&&<Text style={typography.muted}>{suggestion.note} Si salió de un retal o de una plancha empezada, corrige la medida u omítelo.</Text>}
   </Card>
   {discardedNote}
   <ActionButton title={busy?'Guardando…':'Guardar'} large disabled={busy} onPress={()=>void submit(false)}/>
   <Text style={typography.muted}>Corrige la medida sólo si es distinta:</Text>
   {data.area==='ALUMINIO'?<Field label="Largo (cm)" value={length} onChangeText={v=>setEdits(e=>({...e,length:v}))} numeric/>:<><Field label="Ancho (cm)" value={sWidth} onChangeText={v=>setEdits(e=>({...e,width:v}))} numeric/><Field label="Alto (cm)" value={sHeight} onChangeText={v=>setEdits(e=>({...e,height:v}))} numeric/></>}
   <Field label="Ubicación (opcional)" value={location} onChangeText={setLocation}/>
   <ActionButton title="Omitir" secondary disabled={busy} onPress={finishedQueue}/>
  </>;
  if(data.area==='ALUMINIO')return <Text style={typography.body}>No queda sobrante para guardar: lo cortado no deja retal del negocio.</Text>;
  if(!askGlass)return discardedNote&&index===0?<>{discardedNote}<Text style={typography.body}>No queda sobrante aprovechable.</Text></>:<Text style={typography.body}>Listo: no hay más retales que guardar.</Text>;
  if(!manual)return <>
   <Text style={typography.body}>¿Quedó un pedazo de vidrio que sirva para otro trabajo?</Text>
   <ActionButton title="No" large onPress={onClose}/>
   <ActionButton title="Sí, escribir la medida" secondary onPress={()=>setManual(true)}/>
  </>;
  return <>
   {data.products.length>1&&<><Text style={typography.body}>Producto</Text>{data.products.map(p=><ActionButton key={p.productId} title={`${product===p.productId?'✓ ':''}${p.name}`} secondary={product!==p.productId} onPress={()=>setProduct(p.productId)}/>)}</>}
   {data.products.length===1&&<Text style={typography.section}>{data.products[0]!.name}</Text>}
   <Field label="Ancho (cm)" value={width} onChangeText={setWidth} numeric/><Field label="Alto (cm)" value={height} onChangeText={setHeight} numeric/><Field label="Ubicación (opcional)" value={location} onChangeText={setLocation}/>
   <ActionButton title={busy?'Guardando…':'Guardar retal'} large disabled={busy} onPress={()=>void submit(false,'manual')}/>
   <ActionButton title="No sobró nada" secondary disabled={busy} onPress={onClose}/>
  </>;
 };
 return <BottomSheet visible={!!workOrder} onClose={()=>{if(!busy)onClose()}}><Text accessibilityRole="header" style={typography.section}>{title}</Text>{loading&&<Text style={typography.body}>Preparando retales…</Text>}{!!error&&<Text accessibilityRole="alert" style={typography.error}>{error}</Text>}{pending?<><Text style={typography.body}>{pendingHere?'Hay un retal pendiente de confirmar. Reintenta antes de guardar otro.':'Hay un retal pendiente en otra comanda. Abre la comanda original para confirmarlo.'}</Text>{pendingHere&&<ActionButton title={busy?'Confirmando…':'Reintentar retal pendiente'} disabled={busy} onPress={()=>void submit(true)}/>}</>:body()}<ActionButton title="Cerrar" secondary disabled={busy} onPress={onClose}/></BottomSheet>;
}
