import type {
  PaymentContext,
  PaymentMethodFlow,
} from '../../types';

/**
 * Resolves the required Pey payment flow automatically from business context.
 * The caller should not ask the user to manually choose between Link and QR when
 * context already dictates the operational channel.
 */
export function resolvePaymentFlowForContext(context: PaymentContext): PaymentMethodFlow {
  switch (context) {
    case 'web_checkout':
    case 'mobile_app_checkout':
    case 'digital_cart_checkout':
      return 'pey_payment_link';
    case 'pos_in_person':
      return 'pey_qr';
  }
}

export function getPaymentFlowLabel(flow: PaymentMethodFlow): string {
  return flow === 'pey_payment_link'
    ? 'Enlace de pago Pey'
    : 'Código QR de Pey (Mostrador POS)';
}
