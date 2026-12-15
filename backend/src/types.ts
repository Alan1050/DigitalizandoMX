export interface Env {
  APP_ENV: string;
  FIREBASE_PROJECT_ID: string;

  /** JSON service account stored only as a Cloudflare Worker secret. */
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;

  /** Local only: Firestore Emulator host (host:port), never set in staging/production. */
  FIRESTORE_EMULATOR_HOST?: string;

  /** Local-only Auth Emulator verifier gate. Must explicitly equal "true" and is rejected outside development. */
  FIREBASE_AUTH_EMULATOR_ENABLED?: string;

  /** Local-only Auth Emulator host (host:port); loopback only. */
  FIREBASE_AUTH_EMULATOR_HOST?: string;

  CORS_ALLOWED_ORIGINS: string;
  R2_PUBLIC_BASE_URL?: string;

  PEY_API_KEY?: string;

  /** Pey API key ID (identifier, not the API secret); checked against webhook payloads. */
  PEY_API_KEY_ID?: string;

  PEY_WEBHOOK_SECRET?: string;

  /** Explicit operational switch. Must remain false until configuration and compliance checks are complete. */
  PEY_ENABLED?: string;

  /** Explicit platform compliance gate: Pey has approved the multi-merchant model and platform-level obligations are verified. */
  PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED?: string;

  /** Enables the restricted Pey test-payment flow. */
  PEY_TEST_MODE?: string;

  /** Pey bank account ULID reserved exclusively for test payments. Not a CLABE or API key ID. */
  PEY_TEST_BANK_ACCOUNT_ID?: string;

  /** Internal MVP test gate for explicitly authorized businesses and payment flows. */
  PEY_MVP_TEST_ENABLED?: string;
  PEY_MVP_TEST_PROVIDER_APPROVED?: string;
  PEY_MVP_TEST_ALLOWED_BUSINESSES_JSON?: string;

  MEDIA_BUCKET: R2Bucket;
}

export interface AuthClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  [claim: string]: unknown;
}

export interface ApiContext {
  request: Request;
  env: Env;
  user?: AuthClaims;
}
