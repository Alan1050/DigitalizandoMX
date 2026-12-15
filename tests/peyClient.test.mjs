import test from 'node:test';
import assert from 'node:assert/strict';
import { PeyClient, PeyApiError } from '../backend/src/services/pey.ts';

test('crea QR con el contrato oficial y autorización solo en el servidor', async () => {
  let observed;
  const client = new PeyClient('private-test-key', async (url, init) => {
    observed = { url: String(url), init };
    return Response.json({ id: 'qr-test', qrString: 'pey-qr-payload' }, { status: 201 });
  }, 'https://pey.test');
  const result = await client.createCodiQr({ amount: 20, concept: 'POS test', expiration: 600, numRef: '123', bankAccountId: 'bank-test', metadata: { paymentId: 'p-test' } });
  assert.equal(observed.url, 'https://pey.test/codi/qr');
  assert.equal(observed.init.method, 'POST');
  assert.equal(observed.init.headers.Authorization, 'Bearer private-test-key');
  assert.deepEqual(JSON.parse(observed.init.body), { amount: 20, concept: 'POS test', expiration: 600, numRef: '123', bankAccountId: 'bank-test', metadata: { paymentId: 'p-test' }, generateImage: false });
  assert.deepEqual(result, { id: 'qr-test', qrString: 'pey-qr-payload' });
});

test("crea una notificación CoDi Push con el contrato oficial de Pey", async () => {
  let observed;

  const client = new PeyClient(
    "private-test-key",
    async (url, init) => {
      observed = { url: String(url), init };

      return Response.json({
        transactionId: "transaction-test-123",
        codiId: "12345678901234567890",
      });
    },
    "https://pey.test",
  );

  const input = {
    amount: 20,
    phoneNumber: "3111234567",
    concept: "Pedido DigitalizandoMX",
    expiration: 600,
    numRef: "123456",
    bankAccountId: "bank-test",
    metadata: {
      digitalizandoPaymentId: "payment-test",
      businessId: "business-test",
    },
  };

  const result = await client.createCodiPush(input);

  assert.equal(observed.url, "https://pey.test/codi/pn");
  assert.equal(observed.init.method, "POST");
  assert.equal(observed.init.headers.Authorization, "Bearer private-test-key");

  assert.deepEqual(JSON.parse(observed.init.body), input);

  assert.deepEqual(result, {
    transactionId: "transaction-test-123",
    codiId: "12345678901234567890",
  });
});

test('usa las rutas oficiales de cuenta y transacciones CoDi', async () => {
  const paths = [];
  const client = new PeyClient('test-key', async (url) => { paths.push(String(url)); return Response.json({ id: 'test', codiStatus: 'ACTIVE' }); }, 'https://pey.test');
  await client.registerBankAccount({ alias: 'Cuenta', name: 'Negocio', clabe: '000000000000000000', entity: 'BUSINESS' });
  await client.getBankAccount('bank/123');
  await client.getCodiQrTransactions('qr/123', 'token +');
  assert.deepEqual(paths, [
    'https://pey.test/bank-account',
    'https://pey.test/bank-account/bank%2F123',
    'https://pey.test/transaction/codi/qr/qr%2F123?nextToken=token%20%2B',
  ]);
});

test('errores del proveedor nunca incluyen la API key', async () => {
  const client = new PeyClient('secret-never-return', async () => Response.json({ error: { type: 'INVALID_STATE', message: 'blocked' } }, { status: 400 }), 'https://pey.test');
  await assert.rejects(client.getBankAccount('x'), (error) => {
    assert.ok(error instanceof PeyApiError);
    assert.equal(error.providerCode, 'INVALID_STATE');
    assert.equal(error.message.includes('secret-never-return'), false);
    return true;
  });
});
