import { apiRequest } from "../api/client";

export interface PeyAccountView {
  configured: boolean;
  accountRegistered: boolean;
  accountActive: boolean;
  merchantAuthorized: boolean;
  methodAvailable: boolean;
  methodSupported: boolean;
  codiEnabled: boolean;
  businessAssociationValid: boolean;
  canManageCodi: boolean;
  codiStatus: "PENDING" | "PROCESSING" | "ACTIVE" | "ERROR" | null;
  internalStatus:
    | "registration_pending"
    | "registration_unknown"
    | "registration_failed"
    | "linked"
    | null;
  /** Internal consent record only; it does not prove Pey-side onboarding/acceptance. */
  localConsentRecorded: boolean;
  /** Set only by trusted platform operations after verifying Pey-side merchant requirements. */
  providerOnboardingVerified: boolean;
  canOperate: boolean;
  canCharge: boolean;
  statusMessage?: string | null;
  alias?: string;
  accountName?: string;
  entity?: "BUSINESS" | "PERSON";
  enabledMethods: {
    codiQr: boolean;
    codiPush: boolean;
    paymentLink: boolean;
  };
  codiPushEnabled: boolean;
  canRegister: boolean;
  paymentLinkAvailable: boolean;
  paymentLinkBlocker: string;
  createdAt?: string;
  updatedAt?: string;
  lastValidatedAt?: string;
  testAuthorization?: {
    enabled: boolean;
    qr: boolean;
    push: boolean;
  };
}

export interface PeyPaymentDetailView {
  events: Record<string, unknown>[];
  transactions: Record<string, unknown>[];
}

export interface PeyPaymentView {
  paymentId: string;
  businessId: string;
  providerReference?: string;
  flow: "pey_qr" | "pey_push" | "pey_payment_link";
  paymentMethod: string;
  status:
    | "pending"
    | "processing"
    | "paid"
    | "partially_paid"
    | "overpaid"
    | "failed"
    | "expired"
    | "cancelled"
    | "refunded";
  fulfillmentStatus?: string;
  expectedAmountMinor: number;
  receivedAmountMinor: number;
  currency: string;
  qrPayload?: string;
  expiresAt?: string;
  saleId?: string | null;
  reconciliationStatus?: string;
  providerCreationState?: string;
  qrOperationState?:
    | "prepared"
    | "request_sent"
    | "result_unknown"
    | "provider_reference_recovered"
    | "reconciliation_pending"
    | "qr_confirmed"
    | "payment_received"
    | "resolved"
    | "manual_intervention_required";
  reconciliationAttemptCount?: number;
  lastReconciliationRequestedAt?: string;
  lastReconciledAt?: string;
  lastReconciliationErrorCode?: string;
  statusMessage?: string | null;
  providerRequestStartedAt?: string;
  manualReviewRequired?: boolean;
  createdAt: string;
  updatedAt: string;
  pushCodiId?: string;
}

interface Envelope<T> {
  data: T;
  duplicate?: boolean;
}

export async function getPeyAccount(businessId: string) {
  return apiRequest<Envelope<PeyAccountView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/account`,
  );
}

export async function registerPeyAccount(
  businessId: string,
  input: {
    alias: string;
    name: string;
    clabe: string;
    entity: "BUSINESS" | "PERSON";
    taxId?: string;
    acknowledgedPeyTermsRead: true;
    accountOwnershipConfirmed: true;
  },
) {
  return apiRequest<Envelope<PeyAccountView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/account`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function confirmPeyAccountConsent(businessId: string) {
  return apiRequest<Envelope<PeyAccountView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/account/consent`,
    {
      method: "POST",
      body: JSON.stringify({
        acknowledgedPeyTermsRead: true,
        accountOwnershipConfirmed: true,
      }),
    },
  );
}

export async function refreshPeyAccount(businessId: string) {
  return apiRequest<Envelope<PeyAccountView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/account/refresh`,
    { method: "POST" },
  );
}

export async function setPeyCodiEnabled(
  businessId: string,
  codiQr: boolean,
  codiPush: boolean,
) {
  return apiRequest<Envelope<PeyAccountView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/account/methods`,
    {
      method: "POST",
      body: JSON.stringify({ codiQr, codiPush }),
    },
  );
}

export async function createPeyQr(
  businessId: string,
  idempotencyKey: string,
  input: {
    items: { productId: string; quantity: number }[];
    discountPercent: number;
  },
) {
  return apiRequest<Envelope<PeyPaymentView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/pos/payments/qr`,
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    },
  );
}

export async function getPeyPayment(businessId: string, paymentId: string) {
  return apiRequest<Envelope<PeyPaymentView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/${encodeURIComponent(paymentId)}`,
  );
}

export async function getPeyPaymentDetail(
  businessId: string,
  paymentId: string,
) {
  return apiRequest<Envelope<PeyPaymentDetailView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/${encodeURIComponent(paymentId)}/events`,
  );
}

export async function reconcilePeyPayment(
  businessId: string,
  paymentId: string,
) {
  return apiRequest<
    Envelope<PeyPaymentView> & {
      processedTransactions?: number;
      moreTransactions?: boolean;
      reconciliation?: "manual_review_required";
    }
  >(
    `/api/businesses/${encodeURIComponent(businessId)}/payments/${encodeURIComponent(paymentId)}/reconcile`,
    { method: "POST" },
  );
}

export async function listPeyPayments(businessId: string, limit = 50) {
  return apiRequest<Envelope<PeyPaymentView[]>>(
    `/api/businesses/${encodeURIComponent(businessId)}/payments?limit=${limit}`,
  );
}

export async function createPeyPush(
  businessId: string,
  idempotencyKey: string,
  input: {
    items: { productId: string; quantity: number }[];
    discountPercent: number;
    phoneNumber: string;
  },
) {
  return apiRequest<Envelope<PeyPaymentView>>(
    `/api/businesses/${encodeURIComponent(businessId)}/pos/payments/push`,
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    },
  );
}