import assert from "node:assert/strict";
import { test } from "node:test";

import {
  normalizePeyPushOperationState,
  canTransitionPeyPushOperation,
  transitionPeyPushOperation,
} from "../backend/src/services/peyPushOperationState.ts";

test("Push permite iniciar una solicitud", () => {
  assert.equal(
    transitionPeyPushOperation("prepared", "request_sent"),
    "request_sent",
  );
});

test("Push permite confirmar una solicitud aceptada", () => {
  assert.equal(
    transitionPeyPushOperation("request_sent", "push_confirmed"),
    "push_confirmed",
  );
});

test("Push permite conservar un resultado desconocido", () => {
  assert.equal(
    transitionPeyPushOperation("request_sent", "result_unknown"),
    "result_unknown",
  );
});

test("Push permite recuperar una referencia del proveedor", () => {
  assert.equal(
    transitionPeyPushOperation(
      "result_unknown",
      "provider_reference_recovered",
    ),
    "provider_reference_recovered",
  );
});

test("Push permite iniciar conciliación después de aceptar la solicitud", () => {
  assert.equal(
    canTransitionPeyPushOperation("push_confirmed", "reconciliation_pending"),
    true,
  );
});

test("Push permite recibir el pago y resolver la operación", () => {
  assert.equal(
    transitionPeyPushOperation("push_confirmed", "payment_received"),
    "payment_received",
  );

  assert.equal(
    transitionPeyPushOperation("payment_received", "resolved"),
    "resolved",
  );
});

test("Una operación resuelta no puede volver a enviarse", () => {
  assert.equal(
    canTransitionPeyPushOperation("resolved", "request_sent"),
    false,
  );
});

test("Una operación rechazada no puede volver a enviarse", () => {
  assert.equal(
    canTransitionPeyPushOperation("rejected", "request_sent"),
    false,
  );
});

test("Rechaza transiciones financieras arbitrarias", () => {
  assert.throws(
    () => transitionPeyPushOperation("prepared", "payment_received"),
    /Invalid Pey Push operation transition/,
  );
});

test("Normaliza operaciones ya completadas", () => {
  assert.equal(
    normalizePeyPushOperationState(undefined, {
      saleId: "sale_123",
    }),
    "resolved",
  );
});
