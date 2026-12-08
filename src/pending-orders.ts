import {ApiError} from './session.ts';
export type Pending = {version:1; company:string; membership:string; path:string; body:Record<string, unknown>; attempted:boolean};
type Store = {get(key:string):Promise<string|null>;set(key:string,value:string):Promise<void>;clear(key:string):Promise<void>};
type Request = (path:string, init?:RequestInit)=>Promise<unknown>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class PendingOperations {
 private queue:Promise<unknown>=Promise.resolve();
 private store:Store; private randomUUID:()=>string; private request:Request;
 constructor(store:Store,randomUUID:()=>string,request:Request) {this.store=store;this.randomUUID=randomUUID;this.request=request;}
 private key(company:string,membership:string,kind:'order'|'payment'|'offcut') { if(!uuid.test(company)||!uuid.test(membership)) throw Error('Identidad de empresa o membresía inválida.'); return `pending_${kind}_${company}_${membership}`; }
 private exclusive<T>(fn:()=>Promise<T>):Promise<T> { const task=this.queue.then(fn);this.queue=task.catch(()=>{});return task; }
 private async read(key:string,company:string,membership:string):Promise<Pending|null>{const text=await this.store.get(key);if(!text)return null;let value:Pending;try{value=JSON.parse(text)}catch{throw Error('Operación pendiente ilegible; no se enviará otra.');}const root=`/companies/${company}/orders`;const paymentPrefix=root+'/';const paymentId=typeof value.path==='string'&&value.path.startsWith(paymentPrefix)&&value.path.endsWith('/payments')?value.path.slice(paymentPrefix.length,-'/payments'.length):'';const offcutPrefix=`/companies/${company}/work-orders/`;const offcutId=typeof value.path==='string'&&value.path.startsWith(offcutPrefix)&&value.path.endsWith('/offcuts')?value.path.slice(offcutPrefix.length,-'/offcuts'.length):'';const pathValid=key.startsWith('pending_order_')?value.path===root:key.startsWith('pending_offcut_')?uuid.test(offcutId):uuid.test(paymentId);if(value.version!==1||value.company!==company||value.membership!==membership||!pathValid||!value.body||typeof value.body!=='object'||typeof value.body.requestId!=='string'||!uuid.test(value.body.requestId)||typeof value.attempted!=='boolean')throw Error('Operación pendiente inválida; no se enviará otra.');return value;}
 get(company:string,membership:string,kind:'order'|'payment'|'offcut') {return this.exclusive(()=>this.read(this.key(company,membership,kind),company,membership));}
 submit(company:string,membership:string,kind:'order'|'payment'|'offcut',path:string,body:Record<string,unknown>|null,current:()=>boolean) {return this.exclusive(async()=>{
  const key=this.key(company,membership,kind);let pending=await this.read(key,company,membership);if(!current())throw Error('Cambió la empresa o sesión.');
  if(pending && body)throw Error('Hay una operación pendiente. Recupérala antes de iniciar otra.');
  if(!pending){if(!body)throw Error('No hay operación pendiente.');const id=this.randomUUID();if(!uuid.test(id))throw Error('No se pudo generar un identificador seguro.');pending={version:1,company,membership,path,body:{...body,requestId:id},attempted:false};await this.store.set(key,JSON.stringify(pending));const saved=await this.read(key,company,membership);if(!saved||JSON.stringify(saved)!==JSON.stringify(pending))throw Error('No se pudo verificar el almacenamiento seguro.');}
  if(!current())throw Error('Cambió la empresa o sesión.');const wasAttempted=pending.attempted;
  if(!wasAttempted){pending.attempted=true;await this.store.set(key,JSON.stringify(pending));const saved=await this.read(key,company,membership);if(!saved||JSON.stringify(saved)!==JSON.stringify(pending))throw Error('No se pudo verificar el almacenamiento seguro.');}
  if(!current())throw Error('Cambió la empresa o sesión.');
  try {const result=await this.request(pending.path,{method:'POST',body:JSON.stringify(pending.body)});if(kind==='offcut'&&(!result||typeof result!=='object'||!('offcut' in result)||!(result as {offcut:unknown}).offcut||typeof (result as {offcut:unknown}).offcut!=='object'||typeof ((result as {offcut:{id?:unknown}}).offcut.id)!=='string'))throw Error('No se pudo confirmar el retal.');await this.store.clear(key);return result;} catch(e) {if(!wasAttempted&&e instanceof ApiError&&[400,403,404,409,422].includes(e.status)){await this.store.clear(key);}throw e;}
 });}
}
