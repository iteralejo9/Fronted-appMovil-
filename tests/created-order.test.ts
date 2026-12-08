import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {parseCreatedOrder} from '../src/created-order-data.ts';
test('el número y el total del pedido provienen de la respuesta confirmada',()=>{
  assert.deepEqual(parseCreatedOrder({number:17,total:'62.67',currency:'USD',customer:{name:'Ana'},lines:[{name:'Vidrio',lineTotal:'62.67',costPrice:'3'}]}),{number:17,total:'62.67',currency:'USD',customer:{name:'Ana'},lines:[{name:'Vidrio',lineTotal:'62.67'}]});
  assert.equal(parseCreatedOrder({number:0,total:'62.67',currency:'USD',customer:{name:'Ana'}}),null);
  assert.equal(parseCreatedOrder({number:17,total:'',currency:'USD',customer:{name:'Ana'}}),null);
});
test('pedido confirmado conserva información operativa rev 5',()=>{
 const aluminum={chargeMode:'POR_PIEZA',barLengthMm:6000,kerfMm:3,cutsMm:[2000],barsNeeded:1,cutTotalMm:2000,offcutOwner:'CLIENTE',fullPieces:0,halfPieces:1,bars:[{cutsMm:[2000],usedMm:2000,offcutMm:4000,piece:'MEDIA_PIEZA',paidLengthMm:3000,customerOffcutMm:1000}]};
 const parsed=parseCreatedOrder({number:1,total:'12.00',currency:'USD',customer:{name:'A'},lines:[{name:'Perfil',lineTotal:'12.00',aluminum,glass:null},{name:'Vidrio',lineTotal:'1.00',aluminum:null,glass:{saleMode:'MEDIA_PLANCHA'}}]});
 assert.equal(parsed?.lines[0].aluminum?.bars[0].customerOffcutMm,1000);assert.equal(parsed?.lines[1].glass?.saleMode,'MEDIA_PLANCHA');
});
test('pedido confirmado conserva confirmación pero omite pieza incompleta',()=>{const parsed=parseCreatedOrder({number:1,total:'12.00',currency:'USD',customer:{name:'A'},lines:[{name:'Perfil',lineTotal:'12.00',aluminum:{chargeMode:'POR_PIEZA',bars:[{piece:'MEDIA_PIEZA',paidLengthMm:3000,offcutMm:4000}]}}]});assert.equal(parsed?.number,1);assert.equal(parsed?.lines[0].aluminum,undefined)});
