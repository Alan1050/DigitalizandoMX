import type {
  PaymentContext,
  PaymentIntentSnapshot,
  PaymentMethodFlow,
} from '../../types';
import { resolvePaymentFlowForContext } from './PaymentContextResolver';
import { defaultPeyProvider } from './PeyPaymentProvider';
import { defaultPaymentRepository, PaymentRepository } from './PaymentRepository';
import {
  defaultPaymentStatusService,
  PaymentStatusService,
} from './PaymentStatusService';
import type { PaymentProvider, PaymentRecord } from './types';

export interface InitiatePaymentParams {
  context: PaymentContext;
  referenceId: string;
  referenceNumber: string;
  businessId: string;
  businessName: string;
  amount: number;
  idempotencyKey: string;
  customerEmail?: string;
}

export class PaymentService {
  private readonly provider: PaymentProvider;
  private readonly repository: PaymentRepository;
  private readonly statusService: PaymentStatusService;

  constructor(
    provider: PaymentProvider = defaultPeyProvider,
    repository: PaymentRepository = defaultPaymentRepository,
    statusService: PaymentStatusService = defaultPaymentStatusService
  ) {
    this.provider = provider;
    this.repository = repository;
    this.statusService = statusService;
  }

  get isProviderConfigured(): boolean {
    return this.provider.isConfigured();
  }

  resolveFlow(context: PaymentContext): PaymentMethodFlow {
    return resolvePaymentFlowForContext(context);
  }

  async initiatePayment(params: InitiatePaymentParams): Promise<PaymentIntentSnapshot> {
    const existing =
      this.repository.findByOrderId(params.referenceId) ??
      this.repository.findByIdempotencyKey(params.idempotencyKey);

    if (existing) {
      return existing;
    }

    const flow = this.resolveFlow(params.context);
    const payload = {
      context: params.context,
      flow,
      referenceId: params.referenceId,
      referenceNumber: params.referenceNumber,
      businessId: params.businessId,
      businessName: params.businessName,
      amount: params.amount,
      currency: 'MXN' as const,
      idempotencyKey: params.idempotencyKey,
      customerEmail: params.customerEmail,
    };

    const now = new Date().toISOString();

    try {
      const response =
        flow === 'pey_payment_link'
          ? await this.provider.createPaymentLink(payload)
          : await this.provider.createQrCharge(payload);

      const record: PaymentRecord = {
        id: `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        orderId: params.referenceId,
        context: params.context,
        amount: params.amount,
        currency: 'MXN',
        idempotencyKey: params.idempotencyKey,
        provider: this.provider.providerKey,
        flow: response.flow,
        integrationConfigured: response.integrationConfigured,
        status: response.status,
        uiState: response.uiState,
        externalReference: response.externalReference,
        paymentReference: response.externalReference,
        paymentUrl: response.paymentUrl,
        qrPayload: response.qrPayload,
        qrImageUrl: response.qrImageUrl,
        expiresAt: response.expiresAt,
        statusMessage: response.message,
        createdAt: now,
        updatedAt: now,
        statusHistory: [
          {
            timestamp: now,
            status: response.status,
            uiState: response.uiState,
            reason: response.message,
          },
        ],
      };

      return this.repository.save(record);
    } catch {
      const errorRecord: PaymentRecord = {
        id: `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        orderId: params.referenceId,
        context: params.context,
        amount: params.amount,
        currency: 'MXN',
        idempotencyKey: params.idempotencyKey,
        provider: this.provider.providerKey,
        flow,
        integrationConfigured: false,
        status: 'pending',
        uiState: 'provider_error',
        statusMessage: 'Error de comunicación al preparar el cobro con Pey.',
        createdAt: now,
        updatedAt: now,
        statusHistory: [
          {
            timestamp: now,
            status: 'pending',
            uiState: 'provider_error',
            reason: 'Error de comunicación al preparar el cobro con Pey.',
          },
        ],
      };
      return this.repository.save(errorRecord);
    }
  }

  async refreshPaymentStatus(params: {
    referenceId: string;
    flow: PaymentMethodFlow;
    externalReference?: string;
    fallbackSnapshot: PaymentIntentSnapshot;
  }): Promise<PaymentIntentSnapshot> {
    return this.statusService.refreshStatus(params);
  }

  async cancelPayment(params: {
    referenceId: string;
    flow: PaymentMethodFlow;
    currentStatus: PaymentIntentSnapshot['status'];
    externalReference?: string;
    fallbackSnapshot: PaymentIntentSnapshot;
  }): Promise<PaymentIntentSnapshot> {
    return this.statusService.cancelStatus(params);
  }
}

export const defaultPaymentService = new PaymentService();
