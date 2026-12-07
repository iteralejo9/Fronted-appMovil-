import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { searchCatalog } from '../src/catalog-search.ts';
import { orderPreview } from '../src/order-preview.ts';

test('busca por nombre o código, filtra categoría y ordena por nombre', () => {
  const products = [{ name: 'Vidrio verde', code: 'V2', category: 'GLASS' }, { name: 'Vidrio claro', code: 'V1', category: 'GLASS' }, { name: 'Accesorio', code: 'V3', category: 'ACCESSORY' }];
  assert.deepEqual(searchCatalog(products, 'v', 'GLASS').map(p => p.name), ['Vidrio claro', 'Vidrio verde']);
  assert.equal(searchCatalog(products, 'v3', 'ALL')[0].name, 'Accesorio');
  assert.equal(products[0].name, 'Vidrio verde');
});
test('la vista previa provisional no inventa importes', () => {
  assert.equal(orderPreview([{ productId: 'x', quantity: '1' }]), 'Calculando…');
});
