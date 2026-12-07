import { ApiError, SessionEnded } from './session.ts';
export type Area = 'VIDRIO' | 'ALUMINIO' | 'MOSTRADOR';
export type Status = 'PENDIENTE' | 'EN_PROCESO' | 'LISTO';
export type Aluminum = {chargeMode:'BARRA_COMPLETA'|'POR_METRO';barLengthMm:number;kerfMm:number;cutsMm:number[];barsNeeded:number;cutTotalMm:number;offcutOwner:'CLIENTE'|'NEGOCIO';bars:{cutsMm:number[];usedMm:number;offcutMm:number}[]};
export type WorkOrder = { id: string; orderId: string; orderNumber: number; customerName: string; createdAt: string; area: Area; status: Status; lines: {code:string; name:string; quantity:string; widthMm:number|null; heightMm:number|null; aluminum:Aluminum|null}[] };
export type Order = { id:string; number:number; customer:{name:string}; currency:string; operationalStatus:string; financialStatus:string; total:string; paid:string; balance:string };
type Request = (path:string, init?:RequestInit)=>Promise<unknown>;
const root = (companyId:string) => `/companies/${encodeURIComponent(companyId)}`;
export async function listWorkOrders(request:Request, companyId:string):Promise<WorkOrder[]> {
 const data = await request(`${root(companyId)}/work-orders`);
 if (!Array.isArray(data)) throw Error('Respuesta de comandas inválida.');
 // Only copy explicitly whitelisted fields: warehouse UI never receives financial fields.
 return data.map((w:WorkOrder) => ({id:w.id,orderId:w.orderId,orderNumber:w.orderNumber,customerName:w.customerName,createdAt:w.createdAt,area:w.area,status:w.status,lines:w.lines.map(l=>({code:l.code,name:l.name,quantity:l.quantity,widthMm:l.widthMm,heightMm:l.heightMm,aluminum:l.aluminum?{chargeMode:l.aluminum.chargeMode,barLengthMm:l.aluminum.barLengthMm,kerfMm:l.aluminum.kerfMm,cutsMm:l.aluminum.cutsMm,barsNeeded:l.aluminum.barsNeeded,cutTotalMm:l.aluminum.cutTotalMm,offcutOwner:l.aluminum.offcutOwner,bars:l.aluminum.bars.map(b=>({cutsMm:b.cutsMm,usedMm:b.usedMm,offcutMm:b.offcutMm}))}:null}))}));
}
export async function listOrders(request:Request, companyId:string):Promise<Order[]> {
 const data=await request(`${root(companyId)}/orders`);
 if(!Array.isArray(data)) throw Error('Respuesta de pedidos inválida.');
 return data as Order[];
}
export async function updateWorkOrder(request:Request,companyId:string,id:string,status:Status) {
 return request(`${root(companyId)}/work-orders/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify({status})});
}
export function stopPolling(error:unknown) { return error instanceof SessionEnded || (error instanceof ApiError && (error.status===401 || error.status===403)); }

export type CatalogProduct={id:string;name:string;code:string;category:'GLASS'|'ALUMINUM'|'ACCESSORY'|'TOOL'|'OTHER';unit:string;status:string;salePrice?:string;currency?:string;lengthMm?:number|null;aluminumChargeMode?:'BARRA_COMPLETA'|'POR_METRO'|null};
export type Line = {productId:string;quantity?:string;widthMm?:number;heightMm?:number;cutsMm?:number[]};
export function cmToMm(input:string):number|null { const s=input.trim().replace(',', '.'); if(!/^\d+(?:\.\d)?$/.test(s))return null;const n=Math.round(Number(s)*10);return Number.isSafeInteger(n)&&n>0&&n<=2147483647?n:null; }
/** Forma de cobro del aluminio, explicada al vendedor y al cliente (null si no es aluminio o no se conoce). */
export const chargeModeText=(mode?:string|null)=>mode==='POR_METRO'?'Se cobra por metro cortado · el retal queda en el negocio':mode==='BARRA_COMPLETA'?'Se cobra la barra completa · el retal es del cliente':null;
export const formatCm=(mm:number)=>`${new Intl.NumberFormat('es-EC',{maximumFractionDigits:1}).format(mm/10)} cm`;
export const formatMoney=(amount:string,currency='USD')=>new Intl.NumberFormat('es-EC',{style:'currency',currency}).format(Number(amount));
export function filterCommands(items:WorkOrder[], tab:'pending'|'ready') { return items.filter(w=>tab==='ready'?w.status==='LISTO':w.status==='PENDIENTE'||w.status==='EN_PROCESO').slice().sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)); }
export function filterDelivery(items:Order[],tab:'deliver'|'collect'|'completed') {return items.filter(o=>tab==='deliver'?o.operationalStatus==='LISTO':tab==='collect'?Number(o.balance)>0:o.operationalStatus==='ENTREGADO'&&o.financialStatus==='PAGADO');}
export function makeOrderLine(product:CatalogProduct,quantity:string,width:string,height:string,cuts:string):Line {
 const dim=(s:string)=>{const n=cmToMm(s);if(n===null)throw Error('Indica centímetros positivos con hasta un decimal.');return n};
 if(product.category==='ALUMINUM'){if(!product.lengthMm||!Number.isSafeInteger(product.lengthMm)||product.lengthMm<1)throw Error('El producto necesita largo de barra configurado.');const parts=cuts.split(/[;\n]/).map(x=>x.trim());if(parts.length<1||parts.length>100||parts.some(x=>!x))throw Error('Introduce entre 1 y 100 cortes separados por punto y coma o salto de línea.');const cutsMm=parts.map(dim);if(cutsMm.some(x=>x>product.lengthMm!))throw Error('Un corte supera el largo de la barra.');return {productId:product.id,cutsMm};}
 if(!/^\d+(?:\.\d{1,3})?$/.test(quantity)||!/[1-9]/.test(quantity))throw Error('Cantidad inválida; usa hasta tres decimales.');
 return product.category==='GLASS'?{productId:product.id,quantity,widthMm:dim(width),heightMm:dim(height)}:{productId:product.id,quantity};
}
export async function getMembership(request:Request,company:string):Promise<string>{const c=await request(`${root(company)}/me/access`) as {companyId?:unknown;membershipId?:unknown};if(!c||c.companyId!==company||typeof c.membershipId!=='string')throw Error('No se pudo verificar la membresía.');return c.membershipId;}
export async function getCatalog(request:Request,company:string):Promise<CatalogProduct[]>{const p=await request(`${root(company)}/products`);if(!Array.isArray(p))throw Error('Catálogo inválido.');return (p as CatalogProduct[]).filter(x=>x.status==='ACTIVE');}
export async function deliverOrder(request:Request,company:string,id:string){return request(`${root(company)}/orders/${encodeURIComponent(id)}/deliver`,{method:'POST',body:'{}'});}
