import type { PaymentMethodFlow } from '../../types';
import type {
  PaymentProvider,
  PaymentProviderResponse,
  PaymentRequestPayload,
} from './types';

/**
 * The provider-backed marketplace checkout stays disabled until server-side
 * merchant routing and authoritative catalog/order persistence are available.
 *
 * SECURITY & ARCHITECTURE BOUNDARY:
 * - Never embed Pey secret API keys, client secrets, or webhook signing keys here.
 * - Live requests to Pey must be proxied through a trusted DigitalizandoMX backend
 *   endpoint that recalculates amounts from the database and validates permissions.
 *
 * The official API contract is implemented server-side for CoDi POS. Payment
 * Links remain disabled because Pey binds each API key to one account and the
 * marketplace has no approved per-merchant key routing or server catalog source.
 */
export class PeyPaymentProvider implements PaymentProvider {
  readonly providerKey = 'pey' as const;

  isConfigured(): boolean {
    return false;
  }

  async createPaymentLink(
    _payload: PaymentRequestPayload
  ): Promise<PaymentProviderResponse> {
    void _payload;
    throw new Error('Payment Links están bloqueados: falta confirmar con Pey el modelo de API keys por comercio y conectar el catálogo autoritativo en el Worker.');
  }

  async createQrCharge(
    _payload: PaymentRequestPayload
  ): Promise<PaymentProviderResponse> {
    void _payload;
    throw new Error('Los cobros QR deben iniciarse mediante el endpoint autenticado del Worker.');
  }

  async getTransactionStatus(
    flow: PaymentMethodFlow,
    externalReference?: string
  ): Promise<PaymentProviderResponse> {
    void externalReference;
    throw new Error(`La consulta de estado Pey (${flow}) requiere el endpoint del Worker.`);
  }

  async cancelTransaction(
    flow: PaymentMethodFlow,
    externalReference?: string
  ): Promise<PaymentProviderResponse> {
    void externalReference;
    throw new Error(`No se puede cancelar ${flow} localmente; primero se necesita una operación de cancelación oficial de Pey.`);
  }
}

export const defaultPeyProvider = new PeyPaymentProvider();
