import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {parseCreatedOrder} from '../src/created-order-data.ts';
test('el número y el total del pedido provienen de la respuesta confirmada',()=>{
  assert.deepEqual(parseCreatedOrder({number:17,total:'62.67',currency:'USD',customer:{name:'Ana'},lines:[{name:'Vidrio',lineTotal:'62.67',costPrice:'3'}]}),{number:17,total:'62.67',currency:'USD',customer:{name:'Ana'},lines:[{name:'Vidrio',lineTotal:'62.67'}]});
  assert.equal(parseCreatedOrder({number:0,total:'62.67',currency:'USD',customer:{name:'Ana'}}),null);
  assert.equal(parseCreatedOrder({number:17,total:'',currency:'USD',customer:{name:'Ana'}}),null);
});
