import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { chargeModeText } from '../src/orders.ts';

test('forma de cobro del aluminio: texto claro según el modo', () => {
  assert.equal(chargeModeText('POR_METRO'), 'Se cobra por metro cortado · el retal queda en el negocio');
  assert.equal(chargeModeText('BARRA_COMPLETA'), 'Se cobra la barra completa · el retal es del cliente');
  assert.equal(chargeModeText(null), null);
  assert.equal(chargeModeText(undefined), null);
  assert.equal(chargeModeText('OTRO'), null);
});

test('la hoja de configuración del aluminio y el boleto muestran la forma de cobro del producto', () => {
  const sheet = readFileSync(new URL('../src/new-order-ui.tsx', import.meta.url), 'utf8');
  assert.match(sheet, /selected\?\.category === 'ALUMINUM' \? <><ChargeModeNote mode=\{selected\.aluminumChargeMode\}\/>/);
  const ticket = readFileSync(new URL('../src/order-ticket.tsx', import.meta.url), 'utf8');
  assert.match(ticket, /p\?\.category==='ALUMINUM'&&<ChargeModeNote mode=\{p\.aluminumChargeMode\}\/>/);
  const note = readFileSync(new URL('../src/work-order-visuals.tsx', import.meta.url), 'utf8');
  assert.match(note, /accessibilityLabel=\{text\}/); // el lector de pantalla lee el mismo texto
});
