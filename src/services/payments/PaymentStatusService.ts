import type {
  PaymentIntentSnapshot,
  PaymentMethodFlow,
} from '../../types';
import { isPaymentCancellable } from '../../utils/commerce';
import { defaultPeyProvider } from './PeyPaymentProvider';
import { defaultPaymentRepository, PaymentRepository } from './PaymentRepository';
import type { PaymentProvider } from './types';

/**
 * Coordinates transaction status polling / server verification updates and
 * ensures duplicate webhook or check responses cannot corrupt confirmed payments.
 */
export class PaymentStatusService {
  private readonly provider: PaymentProvider;
  private readonly repository: PaymentRepository;

  constructor(
    provider: PaymentProvider = defaultPeyProvider,
    repository: PaymentRepository = defaultPaymentRepository
  ) {
    this.provider = provider;
    this.repository = repository;
  }

  async refreshStatus(params: {
    referenceId: string;
    flow: PaymentMethodFlow;
    externalReference?: string;
    fallbackSnapshot: PaymentIntentSnapshot;
  }): Promise<PaymentIntentSnapshot> {
    try {
      const response = await this.provider.getTransactionStatus(
        params.flow,
        params.externalReference
      );

      const updated = this.repository.transitionStatus(
        params.referenceId,
        response.status,
        response.uiState,
        response.message,
        {
          externalReference: response.externalReference,
          paymentReference: response.externalReference,
          paymentUrl: response.paymentUrl,
          qrPayload: response.qrPayload,
          qrImageUrl: response.qrImageUrl,
          expiresAt: response.expiresAt,
        }
      );

      if (updated) return updated;

      return {
        ...params.fallbackSnapshot,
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
        updatedAt: new Date().toISOString(),
      };
    } catch {
      const message = 'Error de comunicación al consultar el estado del pago con Pey.';
      const updated = this.repository.transitionStatus(
        params.referenceId,
        params.fallbackSnapshot.status,
        'provider_error',
        message
      );
      if (updated) return updated;

      return {
        ...params.fallbackSnapshot,
        uiState: 'provider_error',
        statusMessage: message,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  async cancelStatus(params: {
    referenceId: string;
    flow: PaymentMethodFlow;
    currentStatus: PaymentIntentSnapshot['status'];
    externalReference?: string;
    fallbackSnapshot: PaymentIntentSnapshot;
  }): Promise<PaymentIntentSnapshot> {
    if (!isPaymentCancellable(params.currentStatus)) {
      throw new Error('Esta solicitud de cobro ya no admite cancelación.');
    }

    const response = await this.provider.cancelTransaction(
      params.flow,
      params.externalReference
    );

    const updated = this.repository.transitionStatus(
      params.referenceId,
      'cancelled',
      'cancelled',
      response.message
    );

    if (updated) return updated;

    return {
      ...params.fallbackSnapshot,
      status: 'cancelled',
      uiState: 'cancelled',
      statusMessage: response.message,
      updatedAt: new Date().toISOString(),
    };
  }
}

export const defaultPaymentStatusService = new PaymentStatusService();
