import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { hasCustomGlassCuts, mmToCmText, suggestionQueue } from '../src/offcuts.ts';

test('aluminio: el sobrante calculado por el servidor llega listo para guardar', () => {
  const q = suggestionQueue({ area: 'ALUMINIO', suggestions: [{ productId: 'p', code: 'A', name: 'Perfil', lengthMm: 1600 }, { productId: 'p', code: 'A', name: 'Perfil', lengthMm: 0 }] });
  assert.deepEqual(q.map(s => s.lengthMm), [1600]);
  assert.equal(mmToCmText(1600), '160');
  assert.equal(mmToCmText(3000), '300');
});

test('vidrio en media plancha: la otra mitad llega con ancho y alto', () => {
  const q = suggestionQueue({ area: 'VIDRIO', suggestions: [], glassSuggestions: [{ productId: 'g', code: 'V', name: 'Vidrio claro', widthMm: 1650, heightMm: 2134 }] });
  assert.deepEqual(q.map(s => [s.widthMm, s.heightMm]), [[1650, 2134]]);
  assert.equal(mmToCmText(2134), '213.4');
  // Un backend anterior (sin glassSuggestions) no rompe la hoja.
  assert.deepEqual(suggestionQueue({ area: 'VIDRIO', suggestions: [] }), []);
});

test('vidrio: sólo el corte a medida pregunta «¿Sobró algo aprovechable?»', () => {
  assert.equal(hasCustomGlassCuts([{ glass: { saleMode: 'MEDIA_PLANCHA' } }]), false);
  assert.equal(hasCustomGlassCuts([{ glass: { saleMode: 'PLANCHA_COMPLETA' } }]), false);
  assert.equal(hasCustomGlassCuts([{ glass: { saleMode: 'MEDIA_PLANCHA' } }, { glass: { saleMode: 'CORTE_A_MEDIDA' } }]), true);
  assert.equal(hasCustomGlassCuts([{ glass: null }]), true, 'líneas antiguas sin forma de venta = corte a medida');
});

test('vidrio a medida: sobrantes calculados por el servidor; lo pequeño se desecha; sólo se pregunta si no se pudo calcular', async () => {
  const { discardedGlass, needsManualGlass } = await import('../src/offcuts.ts');
  const data = { area: 'VIDRIO', suggestions: [], glassUncalculated: 0,
    glassSuggestions: [{ productId: 'g', code: 'V', name: 'Vidrio claro 4 mm', widthMm: 2300, heightMm: 2134, note: 'Calculado…' }, { productId: 'g', code: 'V', name: 'Vidrio claro 4 mm', widthMm: 1000, heightMm: 1634, note: 'Calculado…' }],
    glassDiscarded: [{ productId: 'g', name: 'Vidrio claro 4 mm', widthMm: 300, heightMm: 2134 }] };
  assert.deepEqual(suggestionQueue(data).map(s => [s.widthMm, s.heightMm]), [[2300, 2134], [1000, 1634]]);
  assert.deepEqual(discardedGlass(data).map(d => d.widthMm), [300]);
  const custom = [{ glass: { saleMode: 'CORTE_A_MEDIDA' } }];
  assert.equal(needsManualGlass(data, custom), false);
  assert.equal(needsManualGlass({ glassUncalculated: 1 }, custom), true);
  assert.equal(needsManualGlass({}, custom), true, 'servidor anterior: se pregunta como antes');
});
