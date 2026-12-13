/** Internal lifecycle for a Pey QR creation/reconciliation attempt. Provider
 * states remain in providerCreationState/status; this field records our durable
 * knowledge and must never be used as evidence of payment by itself. */
export type PeyOperationState =
  | 'prepared'
  | 'request_sent'
  | 'result_unknown'
  | 'provider_reference_recovered'
  | 'reconciliation_pending'
  | 'qr_confirmed'
  | 'payment_received'
  | 'resolved'
  | 'manual_intervention_required';

const transitions: Record<PeyOperationState, readonly PeyOperationState[]> = {
  prepared: ['request_sent', 'manual_intervention_required'],
  request_sent: ['result_unknown', 'provider_reference_recovered', 'qr_confirmed', 'manual_intervention_required'],
  result_unknown: ['provider_reference_recovered', 'reconciliation_pending', 'payment_received', 'resolved', 'manual_intervention_required'],
  provider_reference_recovered: ['reconciliation_pending', 'qr_confirmed', 'payment_received', 'resolved', 'manual_intervention_required'],
  reconciliation_pending: ['reconciliation_pending', 'qr_confirmed', 'payment_received', 'resolved', 'manual_intervention_required'],
  qr_confirmed: ['reconciliation_pending', 'payment_received', 'resolved', 'manual_intervention_required'],
  payment_received: ['payment_received', 'resolved', 'manual_intervention_required'],
  resolved: ['resolved'],
  manual_intervention_required: ['reconciliation_pending', 'payment_received', 'resolved', 'manual_intervention_required'],
};

export function normalizePeyOperationState(value: unknown, payment?: Record<string, unknown>): PeyOperationState {
  if (typeof value === 'string' && value in transitions) return value as PeyOperationState;
  if (payment?.saleId || payment?.fulfillmentStatus === 'completed') return 'resolved';
  if (payment?.fulfillmentStatus === 'provider_result_unknown' || payment?.providerCreationState === 'result_unknown') return 'result_unknown';
  if (payment?.providerReference && payment?.qrPayload) return 'qr_confirmed';
  if (payment?.providerReference) return 'provider_reference_recovered';
  if (payment?.providerRequestStartedAt) return 'request_sent';
  return 'prepared';
}

export function canTransitionPeyOperation(from: unknown, to: PeyOperationState, payment?: Record<string, unknown>): boolean {
  const current = normalizePeyOperationState(from, payment);
  return transitions[current].includes(to);
}

export function transitionPeyOperation(from: unknown, to: PeyOperationState, payment?: Record<string, unknown>): PeyOperationState {
  const current = normalizePeyOperationState(from, payment);
  if (!transitions[current].includes(to)) throw new Error(`Invalid Pey operation transition: ${current} -> ${to}`);
  return to;
}
