/**
 * Internal lifecycle for Pey CoDi Push operations.
 * This state records our durable knowledge of the provider request.
 * It must never be used as evidence of payment by itself.
 */
export type PeyPushOperationState =
  | "prepared"
  | "request_sent"
  | "result_unknown"
  | "provider_reference_recovered"
  | "reconciliation_pending"
  | "push_confirmed"
  | "payment_received"
  | "resolved"
  | "rejected"
  | "manual_intervention_required";

const transitions: Record<
  PeyPushOperationState,
  readonly PeyPushOperationState[]
> = {
  prepared: ["request_sent", "manual_intervention_required"],

  request_sent: [
    "result_unknown",
    "push_confirmed",
    "rejected",
    "manual_intervention_required",
  ],

  result_unknown: [
    "provider_reference_recovered",
    "reconciliation_pending",
    "payment_received",
    "resolved",
    "manual_intervention_required",
  ],

  provider_reference_recovered: [
    "reconciliation_pending",
    "push_confirmed",
    "payment_received",
    "resolved",
    "manual_intervention_required",
  ],

  push_confirmed: [
    "reconciliation_pending",
    "payment_received",
    "resolved",
    "manual_intervention_required",
  ],

  reconciliation_pending: [
    "reconciliation_pending",
    "payment_received",
    "resolved",
    "manual_intervention_required",
  ],

  payment_received: [
    "payment_received",
    "resolved",
    "manual_intervention_required",
  ],

  resolved: ["resolved"],

  rejected: ["rejected"],

  manual_intervention_required: [
    "reconciliation_pending",
    "payment_received",
    "resolved",
    "manual_intervention_required",
  ],
};

export function normalizePeyPushOperationState(
  value: unknown,
  payment?: Record<string, unknown>,
): PeyPushOperationState {
  if (typeof value === "string" && value in transitions) {
    return value as PeyPushOperationState;
  }

  if (payment?.saleId || payment?.fulfillmentStatus === "completed") {
    return "resolved";
  }

  if (payment?.providerCreationState === "rejected") {
    return "rejected";
  }

  if (
    payment?.fulfillmentStatus === "provider_result_unknown" ||
    payment?.providerCreationState === "result_unknown"
  ) {
    return "result_unknown";
  }

  if (
    payment?.providerCreationState === "accepted_persisted" &&
    payment?.pushTransactionId
  ) {
    return "push_confirmed";
  }

  if (payment?.pushTransactionId || payment?.providerReference) {
    return "provider_reference_recovered";
  }

  if (payment?.providerRequestStartedAt) {
    return "request_sent";
  }

  return "prepared";
}

export function canTransitionPeyPushOperation(
  from: unknown,
  to: PeyPushOperationState,
  payment?: Record<string, unknown>,
): boolean {
  const current = normalizePeyPushOperationState(from, payment);
  return transitions[current].includes(to);
}

export function transitionPeyPushOperation(
  from: unknown,
  to: PeyPushOperationState,
  payment?: Record<string, unknown>,
): PeyPushOperationState {
  const current = normalizePeyPushOperationState(from, payment);

  if (!transitions[current].includes(to)) {
    throw new Error(
      `Invalid Pey Push operation transition: ${current} -> ${to}`,
    );
  }

  return to;
}
