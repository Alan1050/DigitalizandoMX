import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSale, normalizePaymentMethod, normalizeSaleLines, PosError } from '../backend/src/services/posDomain.ts';

test('normaliza líneas duplicadas para no descontar dos veces por cada línea repetida', () => {
  assert.deepEqual(normalizeSaleLines([
    { productId: 'coffee', quantity: 1 },
    { productId: 'coffee', quantity: 2 },
  ]), [{ productId: 'coffee', quantity: 3 }]);
});

test('rechaza cantidades inválidas y métodos de pago no habilitados', () => {
  assert.throws(() => normalizeSaleLines([{ productId: 'coffee', quantity: 0 }]), (error) => error instanceof PosError && error.code === 'INVALID_QUANTITY');
  assert.throws(() => normalizePaymentMethod('pey_qr'), (error) => error instanceof PosError && error.code === 'INVALID_PAYMENT_METHOD');
});

test('calcula importe y descuento en centavos usando precios recibidos del catálogo confiable', () => {
  const result = calculateSale([{ productId: 'coffee', quantity: 2, sku: 'CF-1', name: 'Café', unitPrice: 10.01 }], 10);
  assert.equal(result.subtotal, 20.02);
  assert.equal(result.discount, 2);
  assert.equal(result.total, 18.02);
  assert.equal(result.taxRate, 0.16);
  assert.equal(result.items[0].lineTotal, 18.02);
});

