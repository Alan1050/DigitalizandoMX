import type {
  PaymentContext,
  PaymentIntentSnapshot,
  PaymentMethodFlow,
  PaymentTransactionStatus,
  PaymentUIState,
} from '../../types';

export interface PaymentRequestPayload {
  context: PaymentContext;
  flow: PaymentMethodFlow;
  referenceId: string;
  referenceNumber: string;
  businessId: string;
  businessName: string;
  amount: number;
  currency: 'MXN';
  idempotencyKey: string;
  customerEmail?: string;
}

export interface PaymentProviderResponse {
  integrationConfigured: boolean;
  flow: PaymentMethodFlow;
  status: PaymentTransactionStatus;
  uiState: PaymentUIState;
  externalReference?: string;
  paymentUrl?: string;
  qrPayload?: string;
  qrImageUrl?: string;
  expiresAt?: string;
  message: string;
}

export interface PaymentStatusLogEntry {
  timestamp: string;
  status: PaymentTransactionStatus;
  uiState: PaymentUIState;
  reason: string;
}

export interface PaymentRecord extends PaymentIntentSnapshot {
  id: string;
  orderId: string;
  context: PaymentContext;
  amount: number;
  currency: 'MXN';
  idempotencyKey: string;
  createdAt: string;
  statusHistory: PaymentStatusLogEntry[];
}

export interface PaymentProvider {
  readonly providerKey: 'pey';
  isConfigured(): boolean;
  createPaymentLink(payload: PaymentRequestPayload): Promise<PaymentProviderResponse>;
  createQrCharge(payload: PaymentRequestPayload): Promise<PaymentProviderResponse>;
  getTransactionStatus(
    flow: PaymentMethodFlow,
    externalReference?: string
  ): Promise<PaymentProviderResponse>;
  cancelTransaction(
    flow: PaymentMethodFlow,
    externalReference?: string
  ): Promise<PaymentProviderResponse>;
}
