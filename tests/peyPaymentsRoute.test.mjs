import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, generateKeyPairSync } from "node:crypto";
import {
  handlePeyWebhook,
  peyPayments,
} from "../backend/src/routes/peyPayments.ts";
import { posSales } from "../backend/src/routes/posSales.ts";
import {
  canTransitionPeyOperation,
  transitionPeyOperation,
} from "../backend/src/services/peyOperationState.ts";
import {
  canTransitionPeyPushOperation,
  transitionPeyPushOperation,
} from "../backend/src/services/peyPushOperationState.ts";

function encode(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number")
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value))
    return { arrayValue: { values: value.map(encode) } };
  return {
    mapValue: {
      fields: Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, encode(item)]),
      ),
    },
  };
}

function decode(value) {
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if (value.mapValue)
    return Object.fromEntries(
      Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [
        key,
        decode(item),
      ]),
    );
  if (value.arrayValue) return (value.arrayValue.values ?? []).map(decode);
  return undefined;
}

function fields(value) {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, encode(item)]),
  );
}

function harness({
  ownerId = "owner-a",
  account = true,
  accountTerms = true,
  providerOnboardingVerified = true,
  peyAccountOverride = {},
  failQrResultCommit = false,
  failAllPostQrCommits = false,
  failRegistrationResultCommit = false,
  secondBusiness = false,
  transactionAmount = 22.5,
  qrFailure = false,
  codiPushEnabled = false,
  pushFailure = false,
  pushTransactionAmount = 22.5,
  pushTransactionStatus = "PAID",
  pushTransactionFailures = 0,
  peyTestMode = false,
  singleTestMode = false,
  peyTestBankAccountId = "bank-1",
} = {}) {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });

  const docs = new Map([
    [
      "businesses/biz-a",
      { ownerId, status: "active", enabledSystems: ["pos"] },
    ],
    [
      "products/product-a",
      {
        businessId: "biz-a",
        name: "Café",
        sku: "CF-1",
        unitPrice: 12.5,
        stock: 3,
        available: true,
        active: true,
      },
    ],
  ]);

  if (secondBusiness) {
    docs.set("businesses/biz-b", {
      ownerId: "owner-b",
      status: "active",
      enabledSystems: ["pos"],
    });

    docs.set("products/product-b", {
      businessId: "biz-b",
      name: "Té",
      sku: "TE-1",
      unitPrice: 20,
      stock: 5,
      available: true,
      active: true,
    });

    docs.set("businessPaymentAccounts/biz-b", {
      businessId: "biz-b",
      ownerId: "owner-b",
      provider: "pey",
      bankAccountId: "bank-2",
      providerStatus: "ACTIVE",
      internalStatus: "linked",
      alias: "Cuenta B",
      accountName: "Titular negocio B",
      entity: "BUSINESS",
      peyConsent: {
        termsVersion: "2026-10-13",
        acceptedAt: new Date().toISOString(),
        acceptedByUid: "owner-b",
        accountOwnershipConfirmed: true,
      },
      providerOnboardingEvidence: {
        verified: true,
        verifiedAt: new Date().toISOString(),
        verifiedBy: "platform-reviewer-test",
        reference: "evidence-test-b",
      },
      enabledMethods: {
        codiQr: true,
        codiPush: codiPushEnabled,
      },
    });
  }

  if (account) {
    docs.set("businessPaymentAccounts/biz-a", {
      businessId: "biz-a",
      ownerId,
      provider: "pey",
      bankAccountId: "bank-1",
      providerStatus: "ACTIVE",
      internalStatus: "linked",
      alias: "Cuenta de prueba",
      accountName: "Titular negocio",
      entity: "BUSINESS",
      ...(accountTerms
        ? {
            peyConsent: {
              termsVersion: "2026-10-13",
              acceptedAt: new Date().toISOString(),
              acceptedByUid: ownerId,
              accountOwnershipConfirmed: true,
            },
          }
        : {}),
      ...(providerOnboardingVerified
        ? {
            providerOnboardingEvidence: {
              verified: true,
              verifiedAt: new Date().toISOString(),
              verifiedBy: "platform-reviewer-test",
              reference: "evidence-test",
            },
          }
        : {}),
      enabledMethods: {
        codiQr: true,
        codiPush: codiPushEnabled,
      },
      ...(singleTestMode
        ? {
            testAuthorization: {
              enabled: true,
              mode: "mvp",
              flows: ["pey_qr", "pey_push"],
              authorizedBy: "platform-operator-test",
              authorizedAt: new Date().toISOString(),
            },
          }
        : {}),
    });
  }

  let peyCalls = 0;
  let qrCalls = 0;
  let qrAccepted = false;
  let firestoreUnavailableAfterQr = failAllPostQrCommits;
  let qrBody;
  let txNumber = 0;
  const documentVersions = new Map(
    [...docs.keys()].map((key) => [key, 1]),
  );
  const transactionReadVersions = new Map();
  let pushCalls = 0;
  let pushBody;
  let pushTransactionFailuresRemaining = pushTransactionFailures;

  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));

    if (url.hostname === "oauth2.googleapis.com") {
      return Response.json({
        access_token: "test-token",
        expires_in: 3600,
      });
    }

    if (url.hostname === "api.pey.mx") {
      peyCalls++;

      if (url.pathname === "/bank-account/bank-1" && init.method !== "POST") {
        return Response.json({
          id: "bank-1",
          codiStatus: "ACTIVE",
          name: "Titular negocio",
          entity: "BUSINESS",
          clabe: "private-clabe-test",
          ...peyAccountOverride,
        });
      }

      if (url.pathname === "/bank-account/bank-2" && init.method !== "POST") {
        return Response.json({
          id: "bank-2",
          codiStatus: "ACTIVE",
          name: "Titular negocio B",
          entity: "BUSINESS",
          clabe: "private-clabe-test",
        });
      }

      if (
        url.pathname === "/bank-account/provider-bank" &&
        init.method !== "POST"
      ) {
        return Response.json({
          id: "provider-bank",
          codiStatus: "PENDING",
          name: "Titular negocio",
          entity: "BUSINESS",
          clabe: "private-clabe-test",
        });
      }

      if (url.pathname === "/codi/qr") {
        qrCalls++;
        qrBody = JSON.parse(String(init.body));

        if (qrFailure) {
          throw new TypeError("test-only simulated network timeout");
        }

        qrAccepted = true;

        return Response.json(
          {
            id: "qr-provider-1",
            qrString: "pey-exact-payload",
          },
          { status: 201 },
        );
      }

      if (url.pathname === "/codi/pn") {
        pushCalls++;
        pushBody = JSON.parse(String(init.body));

        if (pushFailure) {
          throw new TypeError("test-only simulated Push network timeout");
        }

        return Response.json(
          {
            transactionId: "tx-push-1",
            codiId: "12345678901234567890",
          },
          { status: 200 },
        );
      }

      if (url.pathname === "/transaction/codi/qr/qr-provider-1") {
        return Response.json({
          items: [
            {
              id: "tx-1",
              status: "PAID",
              amount: 22.5,
              currency: "MXN",
              paymentMethod: "CODI",
              payableType: "API_CODI_QR",
              payableId: "qr-provider-1",
              datePaid: Math.floor(Date.now() / 1000),
            },
          ],
        });
      }

      if (url.pathname === "/transaction/tx-1") {
        return Response.json({
          id: "tx-1",
          status: "PAID",
          amount: transactionAmount,
          currency: "MXN",
          paymentMethod: "CODI",
          payableType: "API_CODI_QR",
          payableId: "qr-provider-1",
          datePaid: Math.floor(Date.now() / 1000),
        });
      }

      if (url.pathname === "/transaction/tx-2") {
        return Response.json({
          id: "tx-2",
          status: "PAID",
          amount: 12.5,
          currency: "MXN",
          paymentMethod: "CODI",
          payableType: "API_CODI_QR",
          payableId: "qr-provider-1",
          datePaid: Math.floor(Date.now() / 1000) + 1,
        });
      }

      if (url.pathname === "/transaction/tx-push-1") {
        if (pushTransactionFailuresRemaining > 0) {
          pushTransactionFailuresRemaining--;

          return Response.json(
            {
              error: {
                type: "TEMPORARY_UNAVAILABLE",
                message: "Simulated temporary Pey failure",
              },
            },
            { status: 503 },
          );
        }
        return Response.json({
          id: "tx-push-1",
          status: pushTransactionStatus,
          amount: pushTransactionAmount,
          currency: "MXN",
          paymentMethod: "CODI",
          payableType: "API_CODI_PN",
          datePaid: Math.floor(Date.now() / 1000),
        });
      }

      return Response.json({
        id: "provider-bank",
        codiStatus: "PENDING",
      });
    }

    const path = decodeURIComponent(
      url.pathname.split("/documents")[1] ?? "",
    ).replace(/^\//, "");

    if (path === ":beginTransaction") {
      const transaction = `tx-${++txNumber}`;
      transactionReadVersions.set(transaction, new Map());
      return Response.json({ transaction });
    }

    if (path === ":rollback") {
      const body = JSON.parse(String(init.body));
      transactionReadVersions.delete(body.transaction);
      return Response.json({});
    }

    if (path === ":runQuery") {
      const query = JSON.parse(String(init.body)).structuredQuery;
      const filter = query.where?.fieldFilter;
      const expected = filter ? decode(filter.value) : undefined;

      const rows = [...docs.entries()]
        .filter(
          ([key, entry]) =>
            key.startsWith(`${query.from[0].collectionId}/`) &&
            filter &&
            entry[filter.field.fieldPath] === expected,
        )
        .slice(0, query.limit)
        .map(([key, entry]) => ({
          document: {
            name: `projects/pey-test/databases/(default)/documents/${key}`,
            fields: fields(entry),
          },
        }));

      return Response.json(rows);
    }

    if (path === ":batchGet") {
      const body = JSON.parse(String(init.body));
      const readVersions = transactionReadVersions.get(body.transaction);

      if (!readVersions) {
        throw new Error("Unknown transaction in test Firestore batchGet.");
      }

      const rows = body.documents.map((name) => {
        const resourcePrefix =
          "projects/pey-test/databases/(default)/documents/";
        const documentPath = name.slice(resourcePrefix.length);
        const entry = docs.get(documentPath);

        if (!readVersions.has(documentPath)) {
          readVersions.set(
            documentPath,
            documentVersions.get(documentPath) ?? 0,
          );
        }

        return entry
          ? { found: { name, fields: fields(entry) } }
          : { missing: name };
      });

      return new Response(
        rows.map((row) => JSON.stringify(row)).join("\n") + "\n",
      );
    }

    if (path === ":commit") {
      const body = JSON.parse(String(init.body));

      if (firestoreUnavailableAfterQr && qrAccepted) {
        return Response.json(
          {
            error: {
              message: "test-only Firestore outage after provider accepted QR",
            },
          },
          { status: 503 },
        );
      }

      if (
        failQrResultCommit &&
        body.writes.some((write) => write.update.fields?.qrPayload)
      ) {
        return Response.json(
          { error: { message: "test-only persistence error" } },
          { status: 503 },
        );
      }

      if (
        failRegistrationResultCommit &&
        body.writes.some((write) => write.update.fields?.bankAccountId)
      ) {
        return Response.json(
          { error: { message: "test-only persistence error" } },
          { status: 503 },
        );
      }

      const prefix = "projects/pey-test/databases/(default)/documents/";

      // Reject a transaction if any document it read changed before commit.
      const transactionId = body.transaction;
      const readVersions = transactionId
        ? transactionReadVersions.get(transactionId)
        : undefined;

      if (transactionId && !readVersions) {
        throw new Error("Unknown transaction in test Firestore commit.");
      }

      if (readVersions) {
        for (const [documentPath, expectedVersion] of readVersions) {
          const currentVersion = documentVersions.get(documentPath) ?? 0;

          if (currentVersion !== expectedVersion) {
            transactionReadVersions.delete(transactionId);
            return Response.json(
              {
                error: {
                  code: 409,
                  status: "ABORTED",
                  message: "A document read by this transaction changed.",
                },
              },
              { status: 409 },
            );
          }
        }
      }

      // Validate every write precondition before applying any write.
      // This keeps the mock commit atomic when a single-use claim
      // is already reserved by another operation.
      for (const write of body.writes) {
        const documentName = write.update?.name;

        if (
          typeof documentName !== "string" ||
          !documentName.startsWith(prefix)
        ) {
          throw new Error("Invalid Firestore document name in test harness.");
        }

        const [collection, id] = documentName
          .slice(prefix.length)
          .split("/");

        const precondition = write.currentDocument;

        if (!precondition) continue;

        if (typeof precondition.exists === "boolean") {
          const exists = docs.has(`${collection}/${id}`);

          if (exists !== precondition.exists) {
            return Response.json(
              {
                error: {
                  code: 400,
                  status: "FAILED_PRECONDITION",
                  message: "The document existence precondition failed.",
                },
              },
              { status: 400 },
            );
          }
        } else {
          throw new Error(
            "Test Firestore harness does not support this precondition.",
          );
        }
      }

      // Only apply writes after every precondition has passed.
      for (const write of body.writes) {
        const [collection, id] = write.update.name
          .slice(prefix.length)
          .split("/");

        const old = docs.get(`${collection}/${id}`) ?? {};
        const next = { ...old };

        for (const [key, value] of Object.entries(write.update.fields)) {
          if (
            !write.updateMask?.fieldPaths ||
            write.updateMask.fieldPaths.includes(key)
          ) {
            next[key] = decode(value);
          }
        }

        const documentPath = `${collection}/${id}`;
        docs.set(documentPath, next);
        documentVersions.set(
          documentPath,
          (documentVersions.get(documentPath) ?? 0) + 1,
        );
      }

      if (transactionId) {
        transactionReadVersions.delete(transactionId);
      }

      return Response.json({ writeResults: [] });
    }

    const entry = docs.get(path);

    return entry
      ? Response.json({
          name: `projects/pey-test/databases/(default)/documents/${path}`,
          fields: fields(entry),
        })
      : new Response("", { status: 404 });
  };

  return {
    env: {
      APP_ENV: "development",
      FIREBASE_PROJECT_ID: "pey-test",
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
        client_email: "worker@pey-test.iam.gserviceaccount.com",
        private_key: privateKey,
      }),
      PEY_API_KEY: "test-only-key",
      PEY_API_KEY_ID: "key-id",
      PEY_WEBHOOK_SECRET: `whsec_${Buffer.from("test-only-webhook-secret").toString("base64")}`,
      PEY_ENABLED: singleTestMode ? "false" : "true",
      PEY_TEST_MODE: (peyTestMode || singleTestMode) ? "true" : "false",
      PEY_TEST_BANK_ACCOUNT_ID: peyTestBankAccountId,
      PEY_MVP_TEST_ENABLED: singleTestMode ? "true" : "false",
      PEY_MVP_TEST_PROVIDER_APPROVED: singleTestMode ? "true" : "false",
      PEY_MVP_TEST_ALLOWED_BUSINESSES_JSON: singleTestMode
        ? JSON.stringify([{ businessId: "biz-a", ownerId }])
        : "",
      PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED: singleTestMode ? "false" : "true",
      PEY_SINGLE_TEST_ENABLED: singleTestMode ? "true" : "false",
      PEY_SINGLE_TEST_PROVIDER_APPROVED: singleTestMode ? "true" : "false",
      PEY_TEST_ALLOWED_BUSINESS_ID: singleTestMode ? "biz-a" : "",
      PEY_TEST_ALLOWED_OWNER_UID: singleTestMode ? ownerId : "",
      PEY_TEST_ALLOWED_FLOW: singleTestMode ? "pey_qr" : "",
    },
    docs,
    get peyCalls() {
      return peyCalls;
    },
    get qrCalls() {
      return qrCalls;
    },
    get qrBody() {
      return qrBody;
    },
    get pushCalls() {
      return pushCalls;
    },
    get pushBody() {
      return pushBody;
    },
    setFirestoreUnavailable(value) {
      firestoreUnavailableAfterQr = value;
    },
    restore() {
      globalThis.fetch = originalFetch;
    },
  };
}

function signedWebhook(
  body,
  webhookId = "evt-test-payment-1",
  signatureSecret = "test-only-webhook-secret",
) {
  const timestamp = String(Math.floor(Date.now() / 1000));

  const signature = createHmac("sha256", Buffer.from(signatureSecret))
    .update(`${webhookId}.${timestamp}.`)
    .update(body)
    .digest("base64");

  return new Request("https://worker.test/api/webhooks/pey", {
    method: "POST",
    headers: {
      "webhook-id": webhookId,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    },
    body,
  });
}

function qrRequest(body = {}, businessId = "biz-a") {
  const items =
    businessId === "biz-a"
      ? [{ productId: "product-a", quantity: 2 }]
      : [{ productId: "product-b", quantity: 1 }];

  return new Request(
    `https://worker.test/api/businesses/${businessId}/pos/payments/qr`,
    {
      method: "POST",
      headers: {
        "Idempotency-Key": `test-idempotency-${businessId}-0001`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items,
        discountPercent: 10,
        amount: 0.01,
        ownerId: "attacker",
        bankAccountId: "attacker-bank",
        ...body,
      }),
    },
  );
}

function pushRequest(body = {}, businessId = "biz-a") {
  const items =
    businessId === "biz-a"
      ? [{ productId: "product-a", quantity: 2 }]
      : [{ productId: "product-b", quantity: 1 }];

  return new Request(
    `https://worker.test/api/businesses/${businessId}/pos/payments/push`,
    {
      method: "POST",
      headers: {
        "Idempotency-Key": `test-push-${businessId}-0001`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items,
        discountPercent: 10,
        phoneNumber: "5512345678",
        amount: 0.01,
        ownerId: "attacker",
        bankAccountId: "attacker-bank",
        ...body,
      }),
    },
  );
}

test("la máquina de estados de QR permite recuperación y rechaza saltos financieros arbitrarios", () => {
  assert.equal(
    transitionPeyOperation("prepared", "request_sent"),
    "request_sent",
  );
  assert.equal(
    transitionPeyOperation("request_sent", "result_unknown"),
    "result_unknown",
  );
  assert.equal(
    canTransitionPeyOperation("result_unknown", "reconciliation_pending"),
    true,
  );
  assert.equal(canTransitionPeyOperation("prepared", "resolved"), false);
  assert.throws(
    () => transitionPeyOperation("prepared", "resolved"),
    /Invalid Pey operation transition/,
  );
});

test("la máquina de estados de Push impide saltos financieros y reenvíos tras resolver", () => {
  assert.equal(
    transitionPeyPushOperation("prepared", "request_sent"),
    "request_sent",
  );
  assert.equal(
    transitionPeyPushOperation("request_sent", "push_confirmed"),
    "push_confirmed",
  );
  assert.equal(
    canTransitionPeyPushOperation("push_confirmed", "reconciliation_pending"),
    true,
  );
  assert.equal(
    canTransitionPeyPushOperation("resolved", "request_sent"),
    false,
  );
assert.throws(
  () => transitionPeyPushOperation("prepared", "payment_received"),
  /Invalid Pey Push operation transition/,
);
});

test("autoriza y crea CoDi Push con precio y cuenta calculados en servidor", async () => {
  const db = harness({ codiPushEnabled: true });

  try {
    const response = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );
    const result = await response.json();

    assert.equal(response.status, 201, JSON.stringify(result));
    assert.equal(db.pushCalls, 1);
    assert.equal(db.pushBody.amount, 22.5);
    assert.equal(db.pushBody.phoneNumber, "5512345678");
    assert.equal(db.pushBody.bankAccountId, "bank-1");
    assert.equal(db.pushBody.metadata.businessId, "biz-a");

    const paymentId = result.data.paymentId;
    const payment = db.docs.get(`payments/${paymentId}`);
    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);

    assert.equal(payment.flow, "pey_push");
    assert.equal(payment.paymentMethod, "codi_push");
    assert.equal(payment.pushTransactionId, "tx-push-1");
    assert.equal(payment.pushCodiId, "12345678901234567890");
    assert.equal(payment.pushOperationState, "push_confirmed");
    assert.equal(payment.status, "pending");
    assert.equal(reservation.status, "active");
    assert.equal(db.docs.get("products/product-a").stock, 3);
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);
    assert.equal("bankAccountId" in result.data, false);
    assert.equal("phoneNumber" in payment, false);
  } finally {
    db.restore();
  }
});

test("CoDi Push exige propietario autorizado y método habilitado", async () => {
  const unauthorized = harness({ codiPushEnabled: true });

  try {
    const response = await peyPayments(
      pushRequest(),
      unauthorized.env,
      { sub: "owner-b" },
      "biz-a",
      "push",
    );

    assert.equal(response.status, 403);
    assert.equal(unauthorized.pushCalls, 0);
  } finally {
    unauthorized.restore();
  }

  const disabled = harness({ codiPushEnabled: false });

  try {
    const response = await peyPayments(
      pushRequest(),
      disabled.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    assert.equal(response.status, 409);
    assert.equal(disabled.pushCalls, 0);
    assert.equal(disabled.docs.get("products/product-a").reservedStock ?? 0, 0);
  } finally {
    disabled.restore();
  }
});

test("CoDi Push no reenvía una solicitud idempotente", async () => {
  const db = harness({ codiPushEnabled: true });

  try {
    const first = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );
    const second = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal((await second.json()).duplicate, true);
    assert.equal(db.pushCalls, 1);
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);
  } finally {
    db.restore();
  }
});

test("un timeout de CoDi Push conserva la reserva y no declara el pago fallido", async () => {
  const db = harness({
    codiPushEnabled: true,
    pushFailure: true,
  });

  try {
    const response = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await response.json();
    const paymentId = result.data.paymentId;
    const payment = db.docs.get(`payments/${paymentId}`);
    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);

    assert.equal(response.status, 502);
    assert.equal(result.error.code, "PEY_PUSH_RESULT_UNKNOWN");
    assert.equal(payment.status, "processing");
    assert.equal(payment.providerCreationState, "result_unknown");
    assert.equal(payment.pushOperationState, "result_unknown");
    assert.equal(reservation.status, "provider_result_unknown");
    assert.equal(db.docs.get("products/product-a").stock, 3);
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);
    assert.equal(db.pushCalls, 1);
  } finally {
    db.restore();
  }
});

test("autoriza al propietario y calcula el QR con el precio y stock leídos en servidor", async () => {
  const db = harness();

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const result = await response.json();

    assert.equal(response.status, 201);
    assert.equal(result.data.qrPayload, "pey-exact-payload");
    assert.equal(
      "bankAccountId" in result.data,
      false,
      "el id de la cuenta Pey permanece server-only",
    );
    assert.equal(db.qrBody.amount, 22.5);
    assert.equal(db.qrBody.bankAccountId, "bank-1");
    assert.equal(db.qrBody.metadata.businessId, "biz-a");
    assert.equal(
      db.docs.get(`payments/${result.data.paymentId}`).expectedAmountMinor,
      2250,
    );
    assert.equal(
      db.docs.get("products/product-a").stock,
      3,
      "existencias no se descuentan antes de confirmación firmada",
    );
    assert.equal(
      db.docs.get("products/product-a").reservedStock,
      2,
      "el QR aparta las unidades hasta pago o expiración",
    );
    assert.equal(
      db.docs.get(`inventoryReservations/${result.data.paymentId}`).status,
      "active",
    );
  } finally {
    db.restore();
  }
});

test("el POS comparte inventario disponible con una reserva QR pendiente", async () => {
  const db = harness();

  try {
    const qr = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(qr.status, 201);

    const denied = await posSales(
      new Request("https://worker.test/api/businesses/biz-a/pos/sales", {
        method: "POST",
        headers: { "Idempotency-Key": "pos-reserved-stock-0001" },
        body: JSON.stringify({
          items: [{ productId: "product-a", quantity: 2 }],
          paymentMethod: "cash",
          discountPercent: 0,
        }),
      }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
    );

    assert.equal(
      denied.status,
      409,
      "el POS no vende las unidades ya reservadas",
    );

    const allowed = await posSales(
      new Request("https://worker.test/api/businesses/biz-a/pos/sales", {
        method: "POST",
        headers: { "Idempotency-Key": "pos-available-stock-0001" },
        body: JSON.stringify({
          items: [{ productId: "product-a", quantity: 1 }],
          paymentMethod: "cash",
          discountPercent: 0,
        }),
      }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
    );

    assert.equal(allowed.status, 201);
    assert.equal(db.docs.get("products/product-a").stock, 2);
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);
  } finally {
    db.restore();
  }
});

test("consulta de pago expirado libera una reserva de inventario exactamente una vez", async () => {
  const db = harness();

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const { paymentId } = (await created.json()).data;
    const payment = db.docs.get(`payments/${paymentId}`);

    payment.expiresAt = new Date(Date.now() - 1000).toISOString();
    db.docs.set(`payments/${paymentId}`, payment);

    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);
    reservation.expiresAt = payment.expiresAt;
    db.docs.set(`inventoryReservations/${paymentId}`, reservation);

    const read = () =>
      peyPayments(
        new Request(
          `https://worker.test/api/businesses/biz-a/payments/${paymentId}`,
        ),
        db.env,
        { sub: "owner-a" },
        "biz-a",
        "payment",
        paymentId,
      );

    const first = await read();

    assert.equal((await first.json()).data.status, "expired");
    assert.equal(
      db.docs.get(`inventoryReservations/${paymentId}`).status,
      "expired",
    );
    assert.equal(db.docs.get("products/product-a").reservedStock, 0);

    await read();

    assert.equal(
      db.docs.get("products/product-a").reservedStock,
      0,
      "la reserva no se libera dos veces",
    );
  } finally {
    db.restore();
  }
});

test("un pago recibido después de expirar queda conciliable y no completa ni descuenta inventario", async () => {
  const db = harness();

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const { paymentId } = (await created.json()).data;
    const payment = db.docs.get(`payments/${paymentId}`);

    payment.expiresAt = new Date(Date.now() - 1000).toISOString();
    db.docs.set(`payments/${paymentId}`, payment);

    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);
    reservation.expiresAt = payment.expiresAt;
    db.docs.set(`inventoryReservations/${paymentId}`, reservation);

    await peyPayments(
      new Request(
        `https://worker.test/api/businesses/biz-a/payments/${paymentId}`,
      ),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "payment",
      paymentId,
    );

    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-1",
      amount: 22.5,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-late-payment"),
      db.env,
    );

    assert.equal(response.status, 200);

    const updated = db.docs.get(`payments/${paymentId}`);

    assert.equal(
      updated.status,
      "paid",
      "se conserva el hecho financiero confirmado por el proveedor",
    );
    assert.equal(updated.fulfillmentStatus, "late_payment_review");
    assert.equal(db.docs.get("products/product-a").stock, 3);
    assert.equal(db.docs.get("products/product-a").reservedStock, 0);
    assert.equal(db.docs.has(`posSales/pey_${paymentId}`), false);
  } finally {
    db.restore();
  }
});

test("rechaza a otro propietario antes de llamar a Pey", async () => {
  const db = harness();

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-b" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 403);
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("bloquea una cuenta Pey cuyo ownerId o businessId no coincide con el documento autorizado", async () => {
  const db = harness();

  db.docs.set("businessPaymentAccounts/biz-a", {
    ...db.docs.get("businessPaymentAccounts/biz-a"),
    ownerId: "owner-b",
  });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 409);
    assert.equal(
      (await response.json()).error.code,
      "PEY_ACCOUNT_MAPPING_INVALID",
    );
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("cada negocio enruta automáticamente a su propia cuenta aunque el cliente inyecte otra", async () => {
  const db = harness({ secondBusiness: true });

  try {
    const a = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const accountA = db.qrBody.bankAccountId;

    const b = await peyPayments(
      qrRequest({}, "biz-b"),
      db.env,
      { sub: "owner-b" },
      "biz-b",
      "qr",
    );

    const accountB = db.qrBody.bankAccountId;

    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.equal(accountA, "bank-1");
    assert.equal(accountB, "bank-2");
    assert.notEqual(accountA, accountB);
    assert.notEqual(accountB, "attacker-bank");
  } finally {
    db.restore();
  }
});

test("la repetición con la misma clave no crea un segundo QR", async () => {
  const db = harness();

  try {
    const first = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const second = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal((await second.json()).duplicate, true);
    assert.equal(db.qrCalls, 1);
  } finally {
    db.restore();
  }
});

test("rechaza cantidades mayores al stock sin solicitar el QR", async () => {
  const db = harness();

  try {
    const response = await peyPayments(
      qrRequest({
        items: [{ productId: "product-a", quantity: 4 }],
      }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 409);
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("no genera QR si la cuenta no está activa o no está habilitada", async () => {
  const db = harness({ account: false });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 409);
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("el gate PEY_ENABLED bloquea cobros aunque exista una cuenta activa", async () => {
  const db = harness();

  db.env.PEY_ENABLED = "false";

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 503);
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("sin secreto de webhook no habilita ni registra operaciones Pey", async () => {
  const db = harness();

  db.env.PEY_WEBHOOK_SECRET = "";

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 503);
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("una cuenta activa no puede cobrar sin aceptación del propietario", async () => {
  const db = harness({ accountTerms: false });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 409);
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("una cuenta activa con consentimiento local no cobra sin evidencia separada del alta Pey del comercio", async () => {
  const db = harness({ providerOnboardingVerified: false });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, "CODI_NOT_AVAILABLE");
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});

test("la consulta de cuenta de Pey debe coincidir con el titular guardado antes del QR", async () => {
  const db = harness({
    peyAccountOverride: { name: "Otro titular" },
  });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 409);
    assert.equal(db.qrCalls, 0);
    assert.equal(
      db.docs.get("businessPaymentAccounts/biz-a").enabledMethods.codiQr,
      false,
    );
  } finally {
    db.restore();
  }
});

test("el estado oficial de Pey se vuelve a comprobar y un estado pendiente bloquea el QR", async () => {
  const db = harness({
    peyAccountOverride: { codiStatus: "PROCESSING" },
  });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 409);
    assert.equal(db.qrCalls, 0);
    assert.equal(
      db.docs.get("businessPaymentAccounts/biz-a").providerStatus,
      "PROCESSING",
    );
    assert.equal(
      db.docs.get("businessPaymentAccounts/biz-a").enabledMethods.codiQr,
      false,
    );
  } finally {
    db.restore();
  }
});

test("estados internos antiguos no se exponen como estados Pey ni como bankAccountId", async () => {
  const db = harness({ account: false });

  db.docs.set("businessPaymentAccounts/biz-a", {
    businessId: "biz-a",
    ownerId: "owner-a",
    provider: "pey",
    codiStatus: "REGISTERING",
    enabledMethods: { codiQr: false },
  });

  try {
    const response = await peyPayments(
      new Request("https://worker.test/", { method: "GET" }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "account",
    );

    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.codiStatus, null);
    assert.equal(result.data.internalStatus, "registration_pending");
    assert.equal("bankAccountId" in result.data, false);
  } finally {
    db.restore();
  }
});

test("el panel recibe el estado real de Pey pero no el identificador interno de cuenta", async () => {
  const db = harness();

  try {
    const response = await peyPayments(
      new Request("https://worker.test/", { method: "GET" }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "account",
    );

    const result = await response.json();

    assert.equal(result.data.codiStatus, "ACTIVE");
    assert.equal(result.data.localConsentRecorded, true);
    assert.equal(result.data.providerOnboardingVerified, true);
    assert.equal(result.data.merchantAuthorized, true);
    assert.equal(result.data.canCharge, true);
    assert.equal(result.data.methodAvailable, true);
    assert.equal("bankAccountId" in result.data, false);
  } finally {
    db.restore();
  }
});

test("canCharge requiere cuenta activa, autorización, asociación, gates y método CoDi habilitado", async () => {
  for (const scenario of [
    {
      name: "inactiva",
      mutate: (account) => {
        account.providerStatus = "PENDING";
      },
      expected: false,
    },
    {
      name: "sin evidencia de alta autorizada",
      mutate: (account) => {
        delete account.providerOnboardingEvidence;
      },
      expected: false,
    },
    {
      name: "CoDi deshabilitado",
      mutate: (account) => {
        account.enabledMethods.codiQr = false;
      },
      expected: false,
    },
    {
      name: "asociación a otro propietario",
      mutate: (account) => {
        account.ownerId = "owner-b";
      },
      expected: false,
    },
  ]) {
    const db = harness();

    try {
      scenario.mutate(db.docs.get("businessPaymentAccounts/biz-a"));

      const response = await peyPayments(
        new Request("https://worker.test/", { method: "GET" }),
        db.env,
        { sub: "owner-a" },
        "biz-a",
        "account",
      );

      const { data } = await response.json();

      if (scenario.name === "asociación a otro propietario") {
        assert.equal(response.status, 409);
        continue;
      }

      assert.equal(response.status, 200, scenario.name);
      assert.equal(data.canCharge, scenario.expected, scenario.name);

      if (scenario.name === "CoDi deshabilitado") {
        assert.equal(
          data.canManageCodi,
          true,
          "permite administrar el método sin afirmar que puede cobrar",
        );
      } else {
        assert.equal(data.canCharge, false, scenario.name);
      }
    } finally {
      db.restore();
    }
  }

  const gatesOff = harness();

  try {
    gatesOff.env.PEY_ENABLED = "false";

    const response = await peyPayments(
      new Request("https://worker.test/", { method: "GET" }),
      gatesOff.env,
      { sub: "owner-a" },
      "biz-a",
      "account",
    );

    const { data } = await response.json();

    assert.equal(data.canCharge, false);
    assert.equal(data.canOperate, false);
  } finally {
    gatesOff.restore();
  }
});

test("si Pey pudo crear el QR pero falla guardar su respuesta, el pago queda desconocido y no se declara fallido", async () => {
  const db = harness({ failQrResultCommit: true });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const result = await response.json();

    const payment = [...db.docs.entries()].find(([key]) =>
      key.startsWith("payments/"),
    )?.[1];

    assert.equal(response.status, 502);
    assert.equal(result.error.code, "PEY_RESULT_UNKNOWN");
    assert.equal(payment.status, "processing");
    assert.equal(payment.fulfillmentStatus, "provider_result_unknown");
    assert.equal(payment.providerCreationState, "result_unknown");
    assert.equal(
      payment.providerReference,
      "qr-provider-1",
      "el fallback conserva la referencia conocida",
    );
    assert.equal(
      db.docs.get(
        `peyPaymentRefs/qr_${createHash("sha256").update("qr-provider-1").digest("hex")}`,
      ).paymentId,
      payment.paymentId,
    );
    assert.equal(
      db.docs.get(`inventoryReservations/${payment.paymentId}`).status,
      "provider_result_unknown",
    );
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);
    assert.equal(db.qrCalls, 1);
  } finally {
    db.restore();
  }
});

test("una falla total de persistencia después de aceptar QR conserva un hold no expirable", async () => {
  const db = harness({ failAllPostQrCommits: true });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(response.status, 502);
    assert.equal((await response.json()).error.code, "PEY_RESULT_UNKNOWN");

    const payment = [...db.docs.entries()].find(([key]) =>
      key.startsWith("payments/"),
    )?.[1];

    const paymentId = payment.paymentId;

    assert.equal(
      db.docs.get(`inventoryReservations/${paymentId}`).status,
      "provider_creation_in_flight",
    );
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);

    payment.expiresAt = new Date(Date.now() - 1000).toISOString();
    payment.providerRequestStartedAt = new Date(
      Date.now() - 20 * 60_000,
    ).toISOString();

    db.docs.set(`payments/${paymentId}`, payment);

    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);

    reservation.expiresAt = payment.expiresAt;
    db.docs.set(`inventoryReservations/${paymentId}`, reservation);

    const checked = await peyPayments(
      new Request(
        `https://worker.test/api/businesses/biz-a/payments/${paymentId}`,
      ),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "payment",
      paymentId,
    );

    assert.equal((await checked.json()).data.status, "processing");
    assert.equal(
      db.docs.get(`inventoryReservations/${paymentId}`).status,
      "provider_creation_in_flight",
    );
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);
    assert.equal(db.qrCalls, 1);

    const visible = await peyPayments(
      new Request(
        `https://worker.test/api/businesses/biz-a/payments/${paymentId}`,
      ),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "payment",
      paymentId,
    );

    assert.equal(
      (await visible.json()).data.manualReviewRequired,
      true,
      "un request stale tras una caída total queda visible para el propietario",
    );

    db.setFirestoreUnavailable(false);

    const review = await peyPayments(
      new Request("https://worker.test/", { method: "POST" }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "reconcile",
      paymentId,
    );

    assert.equal(review.status, 202);
    assert.equal(
      (await review.json()).reconciliation,
      "manual_review_required",
    );
    assert.equal(
      db.qrCalls,
      1,
      "la solicitud de revisión no vuelve a crear QR",
    );
  } finally {
    db.restore();
  }
});

test("un timeout con resultado desconocido no libera reserva al consultar ni al pedir reconciliación manual", async () => {
  const db = harness({ qrFailure: true });

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(created.status, 502);

    const body = await created.json();
    const paymentId = body.data.paymentId;

    assert.ok(paymentId);
    assert.equal(
      db.docs.get(`payments/${paymentId}`).providerCreationState,
      "result_unknown",
    );
    assert.equal(
      db.docs.get(`inventoryReservations/${paymentId}`).status,
      "provider_result_unknown",
    );
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);

    const unauthorizedReview = await peyPayments(
      new Request("https://worker.test/", { method: "POST" }),
      db.env,
      { sub: "owner-b" },
      "biz-a",
      "reconcile",
      paymentId,
    );

    assert.equal(
      unauthorizedReview.status,
      403,
      "otro propietario no puede abrir ni resolver el caso incierto",
    );

    const payment = db.docs.get(`payments/${paymentId}`);

    payment.expiresAt = new Date(Date.now() - 1000).toISOString();
    db.docs.set(`payments/${paymentId}`, payment);

    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);

    reservation.expiresAt = payment.expiresAt;
    db.docs.set(`inventoryReservations/${paymentId}`, reservation);

    const polled = await peyPayments(
      new Request(
        `https://worker.test/api/businesses/biz-a/payments/${paymentId}`,
      ),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "payment",
      paymentId,
    );

    assert.equal((await polled.json()).data.status, "processing");
    assert.equal(
      db.docs.get("products/product-a").reservedStock,
      2,
      "la reserva no se libera por un vencimiento local mientras el proveedor es incierto",
    );

    const peyCallsBeforeManual = db.peyCalls;

    const reviewed = await peyPayments(
      new Request("https://worker.test/", { method: "POST" }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "reconcile",
      paymentId,
    );

    assert.equal(reviewed.status, 202);
    assert.equal(
      (await reviewed.json()).reconciliation,
      "manual_review_required",
    );
    assert.equal(
      db.peyCalls,
      peyCallsBeforeManual,
      "la revisión manual no inventa una búsqueda remota de QR",
    );

    const repeatedReview = await peyPayments(
      new Request("https://worker.test/", { method: "POST" }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "reconcile",
      paymentId,
    );

    assert.equal(repeatedReview.status, 202);
    assert.equal(
      [...db.docs.keys()].filter(
        (key) => key === `paymentEvents/pey_manual_review_${paymentId}`,
      ).length,
      1,
    );

    const retry = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(retry.status, 409);
    assert.equal(
      db.qrCalls,
      1,
      "el mismo Idempotency-Key no vuelve a crear el QR",
    );
  } finally {
    db.restore();
  }
});

test("si Pey pudo registrar una cuenta pero Firestore falla, el intento queda incierto y no puede reenviarse", async () => {
  const db = harness({
    account: false,
    failRegistrationResultCommit: true,
  });

  const request = () =>
    new Request("https://worker.test/api/businesses/biz-a/payments/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        alias: "Cuenta de prueba",
        name: "Titular negocio",
        clabe: "000000000000000000",
        entity: "BUSINESS",
        acknowledgedPeyTermsRead: true,
        accountOwnershipConfirmed: true,
      }),
    });

  try {
    const first = await peyPayments(
      request(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "account",
    );

    const callsAfterFirst = db.peyCalls;

    assert.equal(first.status, 502);
    assert.equal((await first.json()).error.code, "PEY_REGISTRATION_UNKNOWN");
    assert.equal(
      db.docs.get("businessPaymentAccounts/biz-a").internalStatus,
      "registration_unknown",
    );

    const second = await peyPayments(
      request(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "account",
    );

    assert.equal(second.status, 409);
    assert.equal(
      db.peyCalls,
      callsAfterFirst,
      "no se reenvía un registro posiblemente aceptado",
    );
  } finally {
    db.restore();
  }
});

test("un webhook firmado se concilia contra la transacción consultada y duplica sin repetir inventario", async () => {
  const db = harness();

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    assert.equal(created.status, 201);

    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-1",
      amount: 22.5,
    });

    const first = await handlePeyWebhook(signedWebhook(payload), db.env);

    const firstBody = await first.json();

    assert.equal(first.status, 200, JSON.stringify(firstBody));
    assert.equal(firstBody.paymentStatus, "paid");
    assert.equal(db.docs.get("products/product-a").stock, 1);
    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      1,
    );
    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );

    const duplicate = await handlePeyWebhook(signedWebhook(payload), db.env);

    assert.equal((await duplicate.json()).duplicate, true);

    const redeliveredTransaction = await handlePeyWebhook(
      signedWebhook(payload, "evt-test-payment-redelivery"),
      db.env,
    );

    assert.equal((await redeliveredTransaction.json()).duplicate, true);
    assert.equal(db.docs.get("products/product-a").stock, 1);
    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );
  } finally {
    db.restore();
  }
});


test("pago QR de prueba confirmado registra el centavo, libera la reserva y no crea una venta", async () => {
  const db = harness({
    singleTestMode: true,
    transactionAmount: 0.01,
  });

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const result = await created.json();

    assert.equal(created.status, 201, JSON.stringify(result));

    const paymentId = result.data.paymentId;

    assert.equal(db.qrBody.amount, 0.01);

    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-1",
      amount: 0.01,
    });

    const first = await handlePeyWebhook(
      signedWebhook(payload, "evt-test-qr-centavo"),
      db.env,
    );

    const firstBody = await first.json();

    assert.equal(first.status, 200, JSON.stringify(firstBody));
    assert.equal(firstBody.paymentStatus, "paid");

    const payment = db.docs.get(`payments/${paymentId}`);
    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);
    const product = db.docs.get("products/product-a");

    assert.equal(payment.testMode, true);
    assert.equal(payment.expectedAmountMinor, 1);
    assert.equal(payment.receivedAmountMinor, 1);
    assert.equal(payment.status, "paid");
    assert.equal(payment.fulfillmentStatus, "test_payment_completed");
    assert.equal(payment.saleId, null);

    assert.equal(product.stock, 3);
    assert.equal(product.reservedStock, 0);

    assert.equal(reservation.status, "released_test_payment");

    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      0,
    );

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );

    const duplicate = await handlePeyWebhook(
      signedWebhook(payload, "evt-test-qr-centavo-redelivery"),
      db.env,
    );

    const duplicateBody = await duplicate.json();

    assert.equal(duplicateBody.duplicate, true);
    assert.equal(db.docs.get("products/product-a").stock, 3);
    assert.equal(db.docs.get("products/product-a").reservedStock, 0);

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );
  } finally {
    db.restore();
  }
});

test("pago CoDi Push de prueba confirmado registra el centavo, libera la reserva y no crea una venta", async () => {
  const db = harness({
    codiPushEnabled: true,
    singleTestMode: true,
    pushTransactionAmount: 0.01,
  });

  try {
    const created = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await created.json();

    assert.equal(created.status, 201, JSON.stringify(result));

    const paymentId = result.data.paymentId;

    assert.equal(db.pushCalls, 1);
    assert.equal(db.pushBody.amount, 0.01);
    assert.equal(db.pushBody.bankAccountId, "bank-1");

    const payload = JSON.stringify({
      type: "codi.pn.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-push-1",
      bankAccountId: "bank-1",
      amount: 0.01,
    });

    const first = await handlePeyWebhook(
      signedWebhook(payload, "evt-test-push-centavo"),
      db.env,
    );

    const firstBody = await first.json();

    assert.equal(first.status, 200, JSON.stringify(firstBody));
    assert.equal(firstBody.paymentStatus, "paid");

    const payment = db.docs.get(`payments/${paymentId}`);
    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);
    const product = db.docs.get("products/product-a");

    assert.equal(payment.flow, "pey_push");
    assert.equal(payment.testMode, true);
    assert.equal(payment.expectedAmountMinor, 1);
    assert.equal(payment.receivedAmountMinor, 1);
    assert.equal(payment.status, "paid");
    assert.equal(payment.fulfillmentStatus, "test_payment_completed");
    assert.equal(payment.pushOperationState, "resolved");
    assert.equal(payment.saleId, null);

    assert.equal(product.stock, 3);
    assert.equal(product.reservedStock, 0);
    assert.equal(reservation.status, "released_test_payment");

    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      0,
    );

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );

    const duplicate = await handlePeyWebhook(
      signedWebhook(payload, "evt-test-push-centavo-redelivery"),
      db.env,
    );

    const duplicateBody = await duplicate.json();

    assert.equal(duplicate.status, 200, JSON.stringify(duplicateBody));
    assert.equal(duplicateBody.duplicate, true);

    assert.equal(db.docs.get("products/product-a").stock, 3);
    assert.equal(db.docs.get("products/product-a").reservedStock, 0);

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );
  } finally {
    db.restore();
  }
});

test("webhook CoDi Push sin referencia queda pendiente y se concilia al recuperarla", async () => {
  const db = harness({
    codiPushEnabled: true,
  });

  try {
    const created = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await created.json();

    assert.equal(created.status, 201, JSON.stringify(result));

    const { paymentId } = result.data;

    const refPath = `peyPaymentRefs/pn_${createHash("sha256").update("tx-push-1").digest("hex")}`;

    const reference = db.docs.get(refPath);

    assert.ok(reference, "debe existir la referencia Push");

    db.docs.delete(refPath);

    const payload = JSON.stringify({
      type: "codi.pn.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-push-1",
      bankAccountId: "bank-1",
      amount: 22.5,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-unmatched-push"),
      db.env,
    );

    assert.equal(response.status, 202);

    const paymentBeforeRecovery = db.docs.get(`payments/${paymentId}`);

    assert.notEqual(paymentBeforeRecovery.status, "paid");

    const event = [...db.docs.entries()].find(
      ([path, value]) =>
        path.startsWith("paymentEvents/unmatched_") &&
        value.transactionId === "tx-push-1",
    )?.[1];

    assert.ok(event);
    assert.equal(event.type, "unmatched_codi_push_webhook");
    assert.equal(event.reconciliationStatus, "unmatched_reference");
    assert.equal("payload" in event, false);

    const duplicate = await handlePeyWebhook(
      signedWebhook(payload, "evt-unmatched-push"),
      db.env,
    );

    const duplicateBody = await duplicate.json();

    assert.equal(duplicate.status, 202);
    assert.equal(duplicateBody.duplicate, true);

    db.docs.set(refPath, reference);

    const recovered = await handlePeyWebhook(
      signedWebhook(payload, "evt-push-reference-restored"),
      db.env,
    );

    const recoveredBody = await recovered.json();

    assert.equal(recovered.status, 200, JSON.stringify(recoveredBody));
    assert.equal(recoveredBody.paymentStatus, "paid");

    const persistedOrphan = [...db.docs.entries()].find(
      ([path, value]) =>
        path.startsWith("paymentEvents/unmatched_") &&
        value.transactionId === "tx-push-1",
    )?.[1];

    assert.equal(
      persistedOrphan.reconciliationStatus,
      "matched_after_provider_verification",
    );

    assert.equal(persistedOrphan.paymentId, paymentId);

    const recoveredPayment = db.docs.get(`payments/${paymentId}`);

    assert.equal(recoveredPayment.status, "paid");
    assert.equal(recoveredPayment.pushOperationState, "resolved");
    assert.equal(db.docs.get("products/product-a").stock, 1);
  } finally {
    db.restore();
  }
});

test("webhook CoDi Push rechaza una cuenta bancaria distinta de la asociada al pago", async () => {
  const db = harness({
    codiPushEnabled: true,
  });

  try {
    const created = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await created.json();

    assert.equal(created.status, 201, JSON.stringify(result));

    const paymentId = result.data.paymentId;
    const paymentBefore = {
      ...db.docs.get(`payments/${paymentId}`),
    };

    const productBefore = {
      ...db.docs.get("products/product-a"),
    };

    const reservationBefore = {
      ...db.docs.get(`inventoryReservations/${paymentId}`),
    };

    const payload = JSON.stringify({
      type: "codi.pn.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-push-1",
      bankAccountId: "bank-2",
      amount: 22.5,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-push-wrong-bank"),
      db.env,
    );

    const responseBody = await response.json();

    assert.equal(response.status, 409, JSON.stringify(responseBody));

    const paymentAfter = db.docs.get(`payments/${paymentId}`);

    assert.equal(paymentAfter.status, paymentBefore.status);
    assert.equal(
      paymentAfter.pushOperationState,
      paymentBefore.pushOperationState,
    );

    assert.deepEqual(db.docs.get("products/product-a"), productBefore);

    assert.deepEqual(
      db.docs.get(`inventoryReservations/${paymentId}`),
      reservationBefore,
    );

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      0,
    );

    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      0,
    );
  } finally {
    db.restore();
  }
});

test("un webhook recibido durante resultado incierto con referencia conocida consume una sola reserva", async () => {
  const db = harness();

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const { paymentId } = (await created.json()).data;
    const payment = db.docs.get(`payments/${paymentId}`);

    payment.providerCreationState = "result_unknown";
    payment.qrOperationState = "result_unknown";
    payment.status = "processing";
    payment.fulfillmentStatus = "provider_result_unknown";

    db.docs.set(`payments/${paymentId}`, payment);

    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);

    reservation.status = "provider_result_unknown";

    db.docs.set(`inventoryReservations/${paymentId}`, reservation);

    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-1",
      amount: 22.5,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-uncertain-recovery"),
      db.env,
    );

    assert.equal(response.status, 200);
    assert.equal(
      db.docs.get(`payments/${paymentId}`).qrOperationState,
      "resolved",
    );
    assert.equal(
      db.docs.get(`inventoryReservations/${paymentId}`).status,
      "consumed",
    );
    assert.equal(db.docs.get("products/product-a").stock, 1);

    await handlePeyWebhook(
      signedWebhook(payload, "evt-uncertain-recovery"),
      db.env,
    );

    assert.equal(
      db.docs.get("products/product-a").stock,
      1,
      "la redelivery no descuenta stock de nuevo",
    );
  } finally {
    db.restore();
  }
});

test("conciliación con referencia persistida registra intentos antes de consultar y no recrea el QR", async () => {
  const db = harness();

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const { paymentId } = (await created.json()).data;

    const reconcile = () =>
      peyPayments(
        new Request("https://worker.test/", { method: "POST" }),
        db.env,
        { sub: "owner-a" },
        "biz-a",
        "reconcile",
        paymentId,
      );

    const first = await reconcile();

    assert.equal(first.status, 200);

    const saved = db.docs.get(`payments/${paymentId}`);

    assert.equal(saved.reconciliationAttemptCount, 1);
    assert.ok(saved.lastReconciliationRequestedAt);
    assert.ok(saved.lastReconciledAt);
    assert.equal(saved.qrOperationState, "resolved");
    assert.equal(db.docs.get("products/product-a").stock, 1);
    assert.equal(db.qrCalls, 1);

    const second = await reconcile();

    assert.equal(second.status, 200);
    assert.equal((await second.json()).reconciliation, "already_final");
    assert.equal(db.qrCalls, 1);
  } finally {
    db.restore();
  }
});

test("conciliación manual CoDi Push consulta la transacción existente y no recrea la notificación", async () => {
  const db = harness({
    codiPushEnabled: true,
    singleTestMode: true,
    pushTransactionAmount: 0.01,
  });

  try {
    const created = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await created.json();

    assert.equal(created.status, 201, JSON.stringify(result));

    const { paymentId } = result.data;

    assert.equal(db.pushCalls, 1);
    assert.equal(db.pushBody.amount, 0.01);

    const reconcile = () =>
      peyPayments(
        new Request("https://worker.test/", { method: "POST" }),
        db.env,
        { sub: "owner-a" },
        "biz-a",
        "reconcile",
        paymentId,
      );

    const first = await reconcile();
    const firstBody = await first.json();

    assert.equal(first.status, 200, JSON.stringify(firstBody));
    assert.equal(firstBody.processedTransactions, 1);

    const payment = db.docs.get(`payments/${paymentId}`);
    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);
    const product = db.docs.get("products/product-a");

    assert.equal(payment.status, "paid");
    assert.equal(payment.flow, "pey_push");
    assert.equal(payment.testMode, true);
    assert.equal(payment.expectedAmountMinor, 1);
    assert.equal(payment.receivedAmountMinor, 1);
    assert.equal(payment.fulfillmentStatus, "test_payment_completed");
    assert.equal(payment.pushOperationState, "resolved");
    assert.equal(payment.saleId, null);

    assert.equal(reservation.status, "released_test_payment");
    assert.equal(product.stock, 3);
    assert.equal(product.reservedStock, 0);

    assert.equal(db.pushCalls, 1);

    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      0,
    );

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );

    const second = await reconcile();
    const secondBody = await second.json();

    assert.equal(second.status, 200, JSON.stringify(secondBody));
    assert.equal(secondBody.reconciliation, "already_final");

    assert.equal(db.pushCalls, 1);
    assert.equal(db.docs.get("products/product-a").stock, 3);
  } finally {
    db.restore();
  }
});

test("conciliación CoDi Push pendiente conserva el pago y la reserva de inventario", async () => {
  const db = harness({
    codiPushEnabled: true,
    singleTestMode: true,
    pushTransactionAmount: 0.01,
    pushTransactionStatus: "PENDING",
  });

  try {
    const created = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await created.json();

    assert.equal(created.status, 201, JSON.stringify(result));

    const { paymentId } = result.data;

    const reconcile = () =>
      peyPayments(
        new Request("https://worker.test/", { method: "POST" }),
        db.env,
        { sub: "owner-a" },
        "biz-a",
        "reconcile",
        paymentId,
      );

    const response = await reconcile();
    const body = await response.json();

    assert.equal(response.status, 200, JSON.stringify(body));
    assert.equal(body.processedTransactions, 0);

    const payment = db.docs.get(`payments/${paymentId}`);
    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);
    const product = db.docs.get("products/product-a");

    assert.equal(payment.status, "pending");
    assert.equal(payment.fulfillmentStatus, "awaiting_payment");
    assert.equal(payment.receivedAmountMinor, 0);
    assert.equal(payment.pushOperationState, "reconciliation_pending");

    assert.equal(reservation.status, "active");
    assert.equal(product.stock, 3);
    assert.equal(product.reservedStock, 2);

    assert.equal(db.pushCalls, 1);

    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      0,
    );

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      0,
    );
  } finally {
    db.restore();
  }
});

test("conciliación CoDi Push recupera un error temporal de Pey sin recrear la notificación", async () => {
  const db = harness({
    codiPushEnabled: true,
    singleTestMode: true,
    pushTransactionAmount: 0.01,
    pushTransactionFailures: 1,
  });

  try {
    const created = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await created.json();

    assert.equal(created.status, 201, JSON.stringify(result));

    const { paymentId } = result.data;

    const reconcile = () =>
      peyPayments(
        new Request("https://worker.test/", { method: "POST" }),
        db.env,
        { sub: "owner-a" },
        "biz-a",
        "reconcile",
        paymentId,
      );

    // Primera consulta: Pey devuelve HTTP 503.
    const first = await reconcile();
    const firstBody = await first.json();

    assert.equal(first.status, 503, JSON.stringify(firstBody));

    const failedPayment = db.docs.get(`payments/${paymentId}`);
    const failedReservation = db.docs.get(`inventoryReservations/${paymentId}`);

    assert.equal(failedPayment.status, "pending");
    assert.equal(failedPayment.pushOperationState, "reconciliation_pending");
    assert.equal(
      failedPayment.reconciliationStatus,
      "provider_query_failed_retryable",
    );
    assert.equal(failedPayment.lastReconciliationErrorCode, "PEY_QUERY_FAILED");

    assert.equal(failedReservation.status, "active");
    assert.equal(db.docs.get("products/product-a").stock, 3);
    assert.equal(db.docs.get("products/product-a").reservedStock, 2);

    // Segunda consulta: Pey vuelve a responder y confirma el pago.
    const second = await reconcile();
    const secondBody = await second.json();

    assert.equal(second.status, 200, JSON.stringify(secondBody));
    assert.equal(secondBody.processedTransactions, 1);

    const payment = db.docs.get(`payments/${paymentId}`);
    const reservation = db.docs.get(`inventoryReservations/${paymentId}`);

    assert.equal(payment.status, "paid");
    assert.equal(payment.receivedAmountMinor, 1);
    assert.equal(payment.fulfillmentStatus, "test_payment_completed");
    assert.equal(payment.pushOperationState, "resolved");
    assert.equal(payment.reconciliationAttemptCount, 2);
    assert.equal(payment.reconciliationStatus, "reconciled");

    assert.equal(reservation.status, "released_test_payment");

    assert.equal(db.docs.get("products/product-a").stock, 3);
    assert.equal(db.docs.get("products/product-a").reservedStock, 0);

    assert.equal(db.pushCalls, 1);

    assert.equal(
      [...db.docs.keys()].filter((key) =>
        key.startsWith("paymentTransactions/"),
      ).length,
      1,
    );

    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      0,
    );
  } finally {
    db.restore();
  }
});

test("webhook autoritativo sin mapeo queda en bandeja de conciliación y nunca marca pago", async () => {
  const db = harness();

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const { paymentId } = (await created.json()).data;

    const refPath = `peyPaymentRefs/qr_${createHash("sha256").update("qr-provider-1").digest("hex")}`;
    const reference = db.docs.get(refPath);

    db.docs.delete(refPath);

    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-1",
      amount: 22.5,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-unmatched-qr"),
      db.env,
    );

    assert.equal(response.status, 202);
    assert.equal(db.docs.get(`payments/${paymentId}`).status, "pending");

    const event = [...db.docs.entries()].find(
      ([path, value]) =>
        path.startsWith("paymentEvents/unmatched_") &&
        value.transactionId === "tx-1",
    )?.[1];

    assert.equal(event.reconciliationStatus, "unmatched_reference");
    assert.equal("payload" in event, false);

    const duplicate = await handlePeyWebhook(
      signedWebhook(payload, "evt-unmatched-qr"),
      db.env,
    );

    assert.equal((await duplicate.json()).duplicate, true);

    db.docs.set(refPath, reference);

    const recovered = await handlePeyWebhook(
      signedWebhook(payload, "evt-qr-reference-restored"),
      db.env,
    );

    assert.equal(recovered.status, 200);

    const persistedOrphan = [...db.docs.entries()].find(
      ([path, value]) =>
        path.startsWith("paymentEvents/unmatched_") &&
        value.transactionId === "tx-1",
    )?.[1];

    assert.equal(
      persistedOrphan.reconciliationStatus,
      "matched_after_provider_verification",
    );
    assert.equal(persistedOrphan.paymentId, paymentId);
    assert.equal(db.docs.get(`payments/${paymentId}`).status, "paid");
  } finally {
    db.restore();
  }
});

test("rechaza firma inválida y no consulta ni modifica pagos", async () => {
  const db = harness();

  try {
    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-1",
      amount: 22.5,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-bad-signature", "wrong-test-secret"),
      db.env,
    );

    assert.equal(response.status, 401);
    assert.equal(db.peyCalls, 0);
    assert.equal(db.docs.get("products/product-a").stock, 3);
  } finally {
    db.restore();
  }
});

test("concilia pagos parciales individuales y completa inventario una sola vez al llegar al total", async () => {
  const db = harness({ transactionAmount: 10 });

  try {
    await peyPayments(qrRequest(), db.env, { sub: "owner-a" }, "biz-a", "qr");

    const event = (id, amount) =>
      JSON.stringify({
        type: "codi.qr.payment_received",
        apiKeyId: "key-id",
        transactionId: id,
        codiQrId: "qr-provider-1",
        bankAccountId: "bank-1",
        amount,
      });

    const partial = await handlePeyWebhook(
      signedWebhook(event("tx-1", 10), "evt-partial-1"),
      db.env,
    );

    assert.equal((await partial.json()).paymentStatus, "partially_paid");
    assert.equal(db.docs.get("products/product-a").stock, 3);

    const completed = await handlePeyWebhook(
      signedWebhook(event("tx-2", 12.5), "evt-partial-2"),
      db.env,
    );

    assert.equal((await completed.json()).paymentStatus, "paid");
    assert.equal(db.docs.get("products/product-a").stock, 1);
    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      1,
    );
  } finally {
    db.restore();
  }
});

test("registra un pago excedente como incidencia y conserva una sola venta/inventario", async () => {
  const db = harness({ transactionAmount: 25 });

  try {
    await peyPayments(qrRequest(), db.env, { sub: "owner-a" }, "biz-a", "qr");

    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-1",
      amount: 25,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-overpaid-1"),
      db.env,
    );

    const result = await response.json();

    const payment = [...db.docs.entries()].find(([key]) =>
      key.startsWith("payments/"),
    )?.[1];

    assert.equal(result.paymentStatus, "overpaid");
    assert.equal(payment.overpaidAmountMinor, 250);
    assert.equal(payment.reconciliationStatus, "overpayment_review");
    assert.equal(db.docs.get("products/product-a").stock, 1);
    assert.equal(
      [...db.docs.keys()].filter((key) => key.startsWith("posSales/")).length,
      1,
    );
  } finally {
    db.restore();
  }
});

test("un evento firmado con referencia de la cuenta de otro negocio no confirma el pago", async () => {
  const db = harness({ secondBusiness: true });

  try {
    await peyPayments(qrRequest(), db.env, { sub: "owner-a" }, "biz-a", "qr");

    const payload = JSON.stringify({
      type: "codi.qr.payment_received",
      apiKeyId: "key-id",
      transactionId: "tx-1",
      codiQrId: "qr-provider-1",
      bankAccountId: "bank-2",
      amount: 22.5,
    });

    const response = await handlePeyWebhook(
      signedWebhook(payload, "evt-cross-business-1"),
      db.env,
    );

    assert.equal(response.status, 409);
    assert.equal(db.docs.get("products/product-a").stock, 3);

    const payment = [...db.docs.entries()].find(([key]) =>
      key.startsWith("payments/"),
    )?.[1];

    assert.equal(payment.status, "pending");
  } finally {
    db.restore();
  }
});

test("los gates cierran cobros nuevos pero permiten conciliar un pago ya creado", async () => {
  const db = harness();

  try {
    const created = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const { data } = await created.json();

    db.env.PEY_ENABLED = "false";
    db.env.PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED = "false";

    const response = await peyPayments(
      new Request("https://worker.test/", { method: "POST" }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "reconcile",
      data.paymentId,
    );

    assert.equal(
      response.status,
      200,
      JSON.stringify(await response.clone().json()),
    );
    assert.equal(db.docs.get("products/product-a").stock, 1);
  } finally {
    db.restore();
  }
});

test("el propietario puede registrar consentimiento para la cuenta de su negocio", async () => {
  const db = harness({
    account: true,
    accountTerms: false,
  });

  try {
    const response = await peyPayments(
      new Request("https://worker.test/", {
        method: "POST",
        body: JSON.stringify({
          acknowledgedPeyTermsRead: true,
          accountOwnershipConfirmed: true,
        }),
      }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "consent",
    );

    const result = await response.json();
    const account = db.docs.get("businessPaymentAccounts/biz-a");

    assert.equal(response.status, 200);
    assert.equal(account.peyConsent.acknowledgedByUid, "owner-a");
    assert.equal(account.peyConsent.termsVersion, "2026-10-13");
    assert.equal(account.peyConsent.providerAcceptanceVerified, false);
  } finally {
    db.restore();
  }
});

test("el consentimiento no permite que otro UID actúe sobre la cuenta", async () => {
  const db = harness({
    account: true,
    accountTerms: false,
  });

  try {
    const response = await peyPayments(
      new Request("https://worker.test/", {
        method: "POST",
        body: JSON.stringify({
          acknowledgedPeyTermsRead: true,
          accountOwnershipConfirmed: true,
        }),
      }),
      db.env,
      { sub: "owner-b" },
      "biz-a",
      "consent",
    );

    assert.equal(response.status, 403);
    assert.equal(
      db.docs.get("businessPaymentAccounts/biz-a").peyConsent,
      undefined,
    );
  } finally {
    db.restore();
  }
});

test("el registro aceptado guarda solo referencia y estado de Pey, nunca la CLABE", async () => {
  const db = harness({ account: false });

  try {
    const response = await peyPayments(
      new Request("https://worker.test/api/businesses/biz-a/payments/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alias: "Cuenta de prueba",
          name: "Titular negocio",
          clabe: "000000000000000000",
          entity: "BUSINESS",
          acknowledgedPeyTermsRead: true,
          accountOwnershipConfirmed: true,
        }),
      }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "account",
    );

    const result = await response.json();
    const account = db.docs.get("businessPaymentAccounts/biz-a");

    assert.equal(response.status, 201);
    assert.equal(account.bankAccountId, "provider-bank");
    assert.equal(account.providerStatus, "PENDING");
    assert.equal(account.internalStatus, "linked");
    assert.equal("clabe" in account, false);
    assert.equal("bankAccountId" in result.data, false);
    assert.equal(account.enabledMethods.codiQr, false);
  } finally {
    db.restore();
  }
});

test("registro de cuentas y links quedan cerrados por los bloqueos operativos", async () => {
  const db = harness({ account: false });

  db.env.PEY_ENABLED = "false";
  db.env.PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED = "false";

  try {
    const register = await peyPayments(
      new Request("https://worker.test/", {
        method: "POST",
        body: JSON.stringify({
          alias: "A",
          name: "B",
          clabe: "000000000000000000",
          entity: "BUSINESS",
        }),
      }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "account",
    );

    assert.equal(register.status, 503);

    const link = await peyPayments(
      new Request("https://worker.test/", { method: "POST" }),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "links",
    );

    assert.equal(link.status, 503);
    assert.equal(db.peyCalls, 0);
  } finally {
    db.restore();
  }
});


test("modo de prueba QR solicita exactamente 0.01 MXN y conserva el importe original", async () => {
  const db = harness({ singleTestMode: true });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const result = await response.json();
    assert.equal(response.status, 201, JSON.stringify(result));

    const payment = db.docs.get(`payments/${result.data.paymentId}`);

    assert.equal(db.qrBody.amount, 0.01);
    assert.equal(db.qrBody.bankAccountId, "bank-1");
    assert.equal(payment.testMode, true);
    assert.equal(payment.expectedAmountMinor, 1);
    assert.equal(payment.saleSnapshot.total, 22.5);
  } finally {
    db.restore();
  }
});

test("modo de prueba Push solicita exactamente 0.01 MXN y conserva el importe original", async () => {
  const db = harness({
    singleTestMode: true,
    codiPushEnabled: true,
  });

  try {
    const response = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await response.json();
    assert.equal(response.status, 201, JSON.stringify(result));

    const payment = db.docs.get(`payments/${result.data.paymentId}`);

    assert.equal(db.pushBody.amount, 0.01);
    assert.equal(db.pushBody.bankAccountId, "bank-1");
    assert.equal(payment.testMode, true);
    assert.equal(payment.expectedAmountMinor, 1);
    assert.equal(payment.saleSnapshot.total, 22.5);
  } finally {
    db.restore();
  }
});

test("modo de prueba QR bloquea una cuenta bancaria diferente", async () => {
  const db = harness({
    singleTestMode: true,
    peyTestBankAccountId: "bank-2",
  });

  try {
    const response = await peyPayments(
      qrRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "qr",
    );

    const result = await response.json();

    assert.equal(response.status, 503);
    assert.equal(result.error.code, "PEY_TEST_BANK_ACCOUNT_MISMATCH");
    assert.equal(db.qrCalls, 0);
    assert.equal(db.docs.get("products/product-a").reservedStock ?? 0, 0);
  } finally {
    db.restore();
  }
});

test("modo de prueba Push bloquea una cuenta bancaria diferente", async () => {
  const db = harness({
    singleTestMode: true,
    peyTestBankAccountId: "bank-2",
    codiPushEnabled: true,
  });

  try {
    const response = await peyPayments(
      pushRequest(),
      db.env,
      { sub: "owner-a" },
      "biz-a",
      "push",
    );

    const result = await response.json();

    assert.equal(response.status, 503);
    assert.equal(result.error.code, "PEY_TEST_BANK_ACCOUNT_MISMATCH");
    assert.equal(db.pushCalls, 0);
    assert.equal(db.docs.get("products/product-a").reservedStock ?? 0, 0);
  } finally {
    db.restore();
  }
});
