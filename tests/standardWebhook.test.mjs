import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyStandardWebhookSignature } from '../backend/src/services/standardWebhook.ts';

const secretBytes = Buffer.from('test-only-webhook-secret');
const secret = `whsec_${secretBytes.toString('base64')}`;

function signedHeaders(body, id = 'evt-test-001', timestamp = 1_800_000_000) {
  const signature = createHmac('sha256', secretBytes).update(`${id}.${timestamp}.${body}`).digest('base64');
  return new Headers({ 'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': `v1,${signature}` });
}

test('acepta firma Standard Webhooks válida sobre el cuerpo original', async () => {
  const body = '{"type":"codi.qr.payment_received","amount":1}';
  const result = await verifyStandardWebhookSignature(body, signedHeaders(body), secret, 1_800_000_000);
  assert.deepEqual(result, { valid: true, webhookId: 'evt-test-001' });
});

test('verifica exactamente los bytes originales, aunque el JSON use escapes Unicode y espacios', async () => {
  const body = Buffer.from('{ "type" : "payment\u005flink.status_updated", "label":"caf\\u00e9" }', 'utf8');
  const signature = createHmac('sha256', secretBytes).update(`evt-bytes.1800000000.`).update(body).digest('base64');
  const headers = new Headers({ 'webhook-id': 'evt-bytes', 'webhook-timestamp': '1800000000', 'webhook-signature': `v1,${signature}` });
  assert.equal((await verifyStandardWebhookSignature(new Uint8Array(body), headers, secret, 1_800_000_000)).valid, true);
  const changed = new Uint8Array(body);
  changed[2] ^= 1;
  assert.equal((await verifyStandardWebhookSignature(changed, headers, secret, 1_800_000_000)).valid, false);
});

test('rechaza cuerpo alterado y marcas de tiempo fuera de tolerancia', async () => {
  const body = '{"type":"codi.qr.payment_received"}';
  const headers = signedHeaders(body);
  assert.equal((await verifyStandardWebhookSignature(`${body} `, headers, secret, 1_800_000_000)).valid, false);
  assert.equal((await verifyStandardWebhookSignature(body, headers, secret, 1_800_001_000)).valid, false);
});

test('rechaza secreto y encabezados mal formados', async () => {
  const body = '{}';
  assert.equal((await verifyStandardWebhookSignature(body, signedHeaders(body), 'not-a-secret', 1_800_000_000)).valid, false);
  assert.equal((await verifyStandardWebhookSignature(body, new Headers(), secret, 1_800_000_000)).valid, false);
});
