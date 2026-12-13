function decodeSecret(secret: string): Uint8Array | undefined {
  if (!secret.startsWith('whsec_')) return undefined;
  const encoded = secret.slice(6).replace(/-/g, '+').replace(/_/g, '/');
  try {
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  } catch { return undefined; }
}

function constantTimeEqual(left: string, right: string): boolean {
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index++) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

/** Standard Webhooks v1 HMAC verification over the original, unparsed body. */
export async function verifyStandardWebhookSignature(
  rawBody: string | Uint8Array,
  headers: Headers,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): Promise<{ valid: boolean; webhookId?: string }> {
  const webhookId = headers.get('webhook-id') ?? '';
  const timestamp = headers.get('webhook-timestamp') ?? '';
  const signatureHeader = headers.get('webhook-signature') ?? '';
  const timestampSeconds = Number(timestamp);
  const keyBytes = decodeSecret(secret);
  if (!webhookId || webhookId.length > 200 || !/^\d{1,12}$/.test(timestamp) || !Number.isSafeInteger(timestampSeconds)
    || Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds || !signatureHeader || !keyBytes) {
    return { valid: false, webhookId: webhookId || undefined };
  }
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const prefix = new TextEncoder().encode(`${webhookId}.${timestamp}.`);
  const bodyBytes = typeof rawBody === 'string' ? new TextEncoder().encode(rawBody) : rawBody;
  const signed = new Uint8Array(prefix.length + bodyBytes.length);
  signed.set(prefix);
  signed.set(bodyBytes, prefix.length);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, signed));
  let binary = '';
  for (const byte of signature) binary += String.fromCharCode(byte);
  const expected = btoa(binary);
  const candidates = signatureHeader.trim().split(/\s+/).map((part) => part.split(',', 2)).filter((part) => part.length === 2 && part[0] === 'v1');
  return { valid: candidates.some(([, candidate]) => constantTimeEqual(candidate, expected)), webhookId };
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
