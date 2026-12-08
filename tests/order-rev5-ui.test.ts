import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { barDisplay, parsePreview, previewSheetSize } from '../src/order-preview.ts';

test('interfaz ofrece modos de vidrio y bloquea planchas sin datos', () => {
  const ui = readFileSync('src/new-order-ui.tsx', 'utf8');
  for (const mode of ['CORTE_A_MEDIDA', 'PLANCHA_COMPLETA', 'MEDIA_PLANCHA']) assert.ok(ui.includes(mode));
  assert.match(ui, /sheetAvailable.*sheetPrice.*widthMm.*heightMm/);
  assert.match(ui, /makeOrderLine\(selected,.*glassSale\)/);
  assert.match(ui, /accessibilityState=\{\{selected:glassSale===mode,disabled\}\}/);
});

test('boleto y comandas usan los datos operativos del servidor', () => {
  const visuals = readFileSync('src/work-order-visuals.tsx', 'utf8');
  const ticket = readFileSync('src/order-ticket.tsx', 'utf8');
  const commands = readFileSync('src/orders-screen.tsx', 'utf8');
  assert.match(visuals, /barDisplay\(aluminum\.chargeMode, bar\)/);
  assert.match(visuals, /complete \? <View/);
  assert.match(visuals, /bar\.paidLengthMm/);
  assert.match(ticket, /result\?\.aluminum&&<AluminumBars/);
  assert.match(ticket, /<GlassMode/);
  assert.match(commands, /l\.glass&&<GlassMode/);
  assert.match(commands, /l\.aluminum&&<AluminumBars/);
});

test('dimensiones de plancha completas y media vienen de la vista previa, o quedan pendientes', () => {
  for (const glassSale of ['PLANCHA_COMPLETA', 'MEDIA_PLANCHA'] as const) {
    const input = [{productId:'glass', quantity:'1', glassSale}];
    const line = {position:0, productId:'glass', widthMm:3300, heightMm:2134, areaM2:'3.5211', lineTotal:'63.38', aluminum:null, glass:{saleMode:glassSale}};
    const preview = parsePreview({currency:'USD',total:'63.38',lines:[line]}, input);
    assert.deepEqual(previewSheetSize(preview.lines[0]), {widthMm:3300,heightMm:2134});
    assert.equal(previewSheetSize(undefined), null);
    assert.equal(previewSheetSize({...preview.lines[0], heightMm:null}), null);
    assert.throws(() => parsePreview({currency:'USD',total:'63.38',lines:[{...line,widthMm:'3300'}]}, input));
  }
  const ticket = readFileSync('src/order-ticket.tsx','utf8');
  assert.match(ticket, /previewSheetSize\(result\)/);
  assert.match(ticket, /Medidas de plancha pendientes/);
});

test('pieza incompleta no usa retal físico ni dibuja barra', () => {
  const base = {offcutMm:4000};
  assert.deepEqual(barDisplay('POR_PIEZA', base), {isPiece:true,complete:false,remainder:undefined});
  assert.deepEqual(barDisplay('POR_PIEZA', {...base,piece:'MEDIA_PIEZA',paidLengthMm:3000,customerOffcutMm:1000}), {isPiece:true,complete:true,remainder:1000});
  assert.equal(barDisplay('POR_PIEZA', {...base,customerOffcutMm:1000}).complete, false);
  assert.equal(barDisplay('POR_METRO', base).remainder, 4000);
});

test('precio unitario opcional procede de vista previa y valida cuatro decimales', () => {
  for (const glassSale of ['PLANCHA_COMPLETA', 'MEDIA_PLANCHA'] as const) {
    const input = [{productId:'glass', quantity:'3', glassSale}];
    const line = {position:0, productId:'glass', areaM2:'3.5211', unitPrice:'63.3800', lineTotal:'190.14', aluminum:null, glass:{saleMode:glassSale}};
    const value = {currency:'USD',total:'190.14',lines:[line]};
    assert.equal(parsePreview(value,input).lines[0].unitPrice, '63.3800');
    for (const invalid of ['63.38', 'abc', 63.38, null]) assert.throws(() => parsePreview({...value,lines:[{...line,unitPrice:invalid}]},input));
    const {unitPrice: _ignored, ...legacy} = line;
    assert.equal(parsePreview({...value,lines:[legacy]},input).lines[0].unitPrice, undefined);
  }
  const ui = readFileSync('src/new-order-ui.tsx','utf8');
  assert.match(ui, /formatMoney\(line\.unitPrice, currency\)/);
  assert.match(ui, /Precio unitario pendiente/);
  assert.match(ui, /Precio por .*media plancha.*plancha/);
});
