export type CreatedOrder = { number: number; total: string; currency: string; customer: { name: string }; lines: {name:string;lineTotal:string}[] };
export function parseCreatedOrder(value:unknown):CreatedOrder|null {
  if(!value||typeof value!=='object')return null;
  const v=value as Record<string,unknown>; const customer=v.customer as Record<string,unknown>|null;
  if(!Number.isSafeInteger(v.number)||Number(v.number)<1||typeof v.total!=='string'||!/^\d+\.\d{2}$/.test(v.total)||typeof v.currency!=='string'||!/^[A-Z]{3}$/.test(v.currency)||!customer||typeof customer.name!=='string')return null;
  const lines=Array.isArray(v.lines)?v.lines.filter((x:unknown):x is {name:string;lineTotal:string}=>!!x&&typeof x==='object'&&typeof (x as Record<string,unknown>).name==='string'&&typeof (x as Record<string,unknown>).lineTotal==='string'&&/^\d+\.\d{2}$/.test((x as Record<string,string>).lineTotal)).map(x=>({name:x.name,lineTotal:x.lineTotal})):[];
  return {number:Number(v.number),total:v.total,currency:v.currency,customer:{name:customer.name},lines};
}
