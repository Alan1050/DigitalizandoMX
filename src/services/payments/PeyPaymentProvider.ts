import { PUBLIC_ENV } from '../../config/env';
import type { PaymentMethodFlow } from '../../types';
import type {
  PaymentProvider,
  PaymentProviderResponse,
  PaymentRequestPayload,
} from './types';

/**
 * Official Pey Payment Provider Adapter (Skeleton).
 *
 * SECURITY & ARCHITECTURE BOUNDARY:
 * - Never embed Pey secret API keys, client secrets, or webhook signing keys here.
 * - Live requests to Pey must be proxied through a trusted DigitalizandoMX backend
 *   endpoint that recalculates amounts from the database and validates permissions.
 *
 * PENDING OFFICIAL PEY API SPECIFICATION:
 * - Base URL & sandbox/production environments
 * - Authentication header scheme (Bearer / OAuth / HMAC)
 * - Endpoint & schema for Payment Link creation (Web/App checkout)
 * - Endpoint & schema for QR charge creation (POS in-person counter)
 * - Transaction status query contract & status enum mapping
 * - Webhook payload schema & cryptographic signature verification
 */
export class PeyPaymentProvider implements PaymentProvider {
  readonly providerKey = 'pey' as const;

  isConfigured(): boolean {
    // Enable only when safe public flag AND backend Pey integration are genuinely active.
    return PUBLIC_ENV.peyPublicEnabled && false;
  }

  async createPaymentLink(
    _payload: PaymentRequestPayload
  ): Promise<PaymentProviderResponse> {
    void _payload;
    return {
      integrationConfigured: false,
      flow: 'pey_payment_link',
      status: 'pending',
      uiState: 'not_enabled',
      message:
        'El servicio de pagos por enlace con Pey todavía no está habilitado. El pedido quedó guardado como pendiente.',
    };
  }

  async createQrCharge(
    _payload: PaymentRequestPayload
  ): Promise<PaymentProviderResponse> {
    void _payload;
    return {
      integrationConfigured: false,
      flow: 'pey_qr',
      status: 'pending',
      uiState: 'not_enabled',
      message:
        'El cobro presencial mediante QR de Pey está pendiente de habilitación.',
    };
  }

  async getTransactionStatus(
    flow: PaymentMethodFlow,
    externalReference?: string
  ): Promise<PaymentProviderResponse> {
    return {
      integrationConfigured: false,
      flow,
      status: externalReference ? 'processing' : 'pending',
      uiState: 'not_enabled',
      externalReference,
      message:
        'No existe conexión activa con la API oficial de Pey. El estado solo se confirmará cuando el proveedor responda desde el servidor.',
    };
  }

  async cancelTransaction(
    flow: PaymentMethodFlow,
    externalReference?: string
  ): Promise<PaymentProviderResponse> {
    return {
      integrationConfigured: false,
      flow,
      status: 'cancelled',
      uiState: 'cancelled',
      externalReference,
      message: 'Solicitud de cobro cancelada antes de confirmarse con Pey.',
    };
  }
}

export const defaultPeyProvider = new PeyPaymentProvider();
