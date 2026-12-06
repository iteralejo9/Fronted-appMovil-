import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { parseAccess, modules, hasArea } from '../src/access.ts';

test('permisos de área y empresa son acumulativos, sin inferir propietario', () => {
  const warehouse = parseAccess({companyId:'A',membershipId:'m',owner:true,permissions:[],areas:[{id:'v',systemKey:'VIDRIO',permissions:['workorders.read','workorders.update']}]},'A');
  assert.equal(modules(warehouse).commands,true);
  assert.equal(modules(warehouse).inventory,false);
  assert.equal(hasArea(warehouse,'workorders.read','ALUMINIO'),false);
  const counter = parseAccess({...warehouse,permissions:['workorders.read','inventory.read','orders.create','orders.read','orders.deliver','payments.create']},'A');
  assert.equal(modules(counter).commands,true);
  assert.equal(modules(counter).delivery,true);
  assert.equal(hasArea(counter,'workorders.read','ALUMINIO'),true);
  assert.equal(hasArea(counter,'workorders.update','ALUMINIO'),false);
});
test('rechaza contexto de otra empresa o permisos malformados', () => {
  assert.throws(()=>parseAccess({companyId:'A',membershipId:'m',permissions:[],areas:[]},'B'));
  assert.throws(()=>parseAccess({companyId:'A',membershipId:'m',permissions:[],areas:[{id:'v',systemKey:'VIDRIO',permissions:null}]},'A'));
});
