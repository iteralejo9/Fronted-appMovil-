import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { confirmedBalance, localPaymentDate, paymentAmount, validPaymentAmount } from '../src/payment-ui.ts';

test('sólo usa el saldo devuelto por el servidor', () => {
  assert.equal(confirmedBalance({ order: { balance: '12.34' } }), '12.34');
  assert.equal(confirmedBalance({ order: { balance: 12.34 } }), null);
  assert.equal(confirmedBalance({ order: { balance: 'NaN' } }), null);
  assert.equal(confirmedBalance({}), null);
});
test('acepta coma decimal sin calcular el pago', () => { assert.equal(paymentAmount(' 12,50 '), '12.50'); });
test('monto positivo y precisión de pago', () => { assert.ok(validPaymentAmount('12,50')); assert.ok(validPaymentAmount('12.50')); for (const v of ['0', '-1', '1,234', '1,2.3', '']) assert.equal(validPaymentAmount(v), false); });
test('usa la fecha civil local sin conversión UTC', () => { assert.equal(localPaymentDate(new Date(2026, 0, 2, 23, 59)), '2026-01-02'); });
