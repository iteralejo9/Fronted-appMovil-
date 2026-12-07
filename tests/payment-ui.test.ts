import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { confirmedBalance, paymentAmount } from '../src/payment-ui.ts';

test('sólo usa el saldo devuelto por el servidor', () => {
  assert.equal(confirmedBalance({ order: { balance: '12.34' } }), '12.34');
  assert.equal(confirmedBalance({ order: { balance: 12.34 } }), null);
  assert.equal(confirmedBalance({ order: { balance: 'NaN' } }), null);
  assert.equal(confirmedBalance({}), null);
});
test('acepta coma decimal sin calcular el pago', () => { assert.equal(paymentAmount(' 12,50 '), '12.50'); });
