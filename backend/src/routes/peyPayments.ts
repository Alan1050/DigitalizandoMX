// peyPayments.ts
import type { AuthClaims, Env } from "../types.ts";
import {
  FirestoreAdmin,
  FirestoreAdminError,
} from "../services/firestoreAdmin.ts";
import {
  calculateSale,
  normalizeSaleLines,
  PosError,
} from "../services/posDomain.ts";
import {
  PeyApiError,
  PeyClient,
  type PeyQrTransaction,
} from "../services/pey.ts";
import {
  sha256Hex,
  verifyStandardWebhookSignature,
} from "../services/standardWebhook.ts";
import { expireDueMarketplaceOrders } from "./orders.ts";
import {
  transitionPeyOperation,
  type PeyOperationState,
} from "../services/peyOperationState.ts";
import { transitionPeyPushOperation } from "../services/peyPushOperationState.ts";

const BUSINESSES = "businesses";
const ACCOUNTS = "businessPaymentAccounts";
const PAYMENTS = "payments";
const INVENTORY_RESERVATIONS = "inventoryReservations";
const SALES = "posSales";
const SALE_EVENTS = "posSaleEvents";
const MOVEMENTS = "inventoryMovements";
const PAYMENT_EVENTS = "paymentEvents";
const PAYMENT_TRANSACTIONS = "paymentTransactions";
const PEY_REFS = "peyPaymentRefs";

type PeyAccountStatus = "PENDING" | "PROCESSING" | "ACTIVE" | "ERROR";
type AccountInternalStatus =
  | "registration_pending"
  | "registration_unknown"
  | "registration_failed"
  | "linked";
type PaymentStatus =
  | "pending"
  | "processing"
  | "paid"
  | "partially_paid"
  | "overpaid"
  | "failed"
  | "expired"
  | "cancelled"
  | "refunded";
const PEY_TERMS_VERSION = "2026-10-13";
const PEY_TERMS_URL = "https://pey.mx/legal/terminos-api";

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}
function fail(status: number, code: string, message: string) {
  return json(status, { error: { code, message } });
}
function nowIso() {
  return new Date().toISOString();
}
function isId(value: string) {
  return /^[A-Za-z0-9_-]{1,150}$/.test(value);
}
function clean(value: unknown, max = 255) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function documentFields(record: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(record).filter(
      ([key]) => key !== "id" && key !== "updateTime" && key !== "createTime",
    ),
  );
}
function minor(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return undefined;
  return Math.round((number + Number.EPSILON) * 100);
}
async function readBody(
  request: Request,
  maxBytes = 64 * 1024,
): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes)
    throw new PosError(
      413,
      "REQUEST_TOO_LARGE",
      "La solicitud excede el tamaño permitido.",
    );
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new PosError(400, "INVALID_JSON", "Envía un objeto JSON válido.");
  }
}
async function readJsonResponse(request: Request, maxBytes = 64 * 1024) {
  const body = await readBody(request, maxBytes);
  return body;
}
async function readBoundedBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array | undefined> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes)
    return undefined;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
async function authorizeBusiness(
  store: FirestoreAdmin,
  businessId: string,
  uid: string,
  requirePos = false,
) {
  const business = await store.get(BUSINESSES, businessId);
  if (!business)
    throw new PosError(404, "BUSINESS_NOT_FOUND", "El negocio no existe.");
  if (business.ownerId !== uid)
    throw new PosError(
      403,
      "BUSINESS_FORBIDDEN",
      "No tienes permiso para operar este negocio.",
    );
  if (business.status === "suspended" || business.status === "deleted")
    throw new PosError(
      409,
      "BUSINESS_INACTIVE",
      "El negocio no permite esta operación.",
    );
  if (
    requirePos &&
    !(
      Array.isArray(business.enabledSystems) &&
      business.enabledSystems.includes("pos")
    )
  )
    throw new PosError(
      403,
      "POS_NOT_ENABLED",
      "El Punto de Venta no está habilitado para este negocio.",
    );
  return business;
}
async function commitWrites(
  store: FirestoreAdmin,
  writes: Record<string, unknown>[],
) {
  const transaction = await store.beginTransaction();
  try {
    await store.commit(transaction, writes);
  } catch (error) {
    await store.rollback(transaction);
    throw error;
  }
}

function normalizeClabe(value: unknown) {
  if (typeof value !== "string" || !/^\d{18}$/.test(value)) return false;
  const weights = [3, 7, 1];
  const sum = [...value.slice(0, 17)].reduce(
    (total, digit, index) =>
      total + ((Number(digit) * weights[index % weights.length]) % 10),
    0,
  );
  return (10 - (sum % 10)) % 10 === Number(value[17]);
}

function actualAccountStatus(value: unknown): value is PeyAccountStatus {
  return (
    value === "PENDING" ||
    value === "PROCESSING" ||
    value === "ACTIVE" ||
    value === "ERROR"
  );
}

function providerStatus(account?: Record<string, unknown>) {
  const value = account?.providerStatus ?? account?.codiStatus;
  return actualAccountStatus(value) ? value : null;
}

function internalAccountStatus(
  account?: Record<string, unknown>,
): AccountInternalStatus | null {
  const value = account?.internalStatus;
  if (
    value === "registration_pending" ||
    value === "registration_unknown" ||
    value === "registration_failed" ||
    value === "linked"
  )
    return value;
  // Read old records without exposing internal reservation markers as Pey states.
  if (account?.codiStatus === "REGISTERING") return "registration_pending";
  if (account?.codiStatus === "REGISTRATION_UNKNOWN")
    return "registration_unknown";
  return account ? "linked" : null;
}

function peyOperationsEnabled(env: Env) {
  return (
    env.PEY_ENABLED === "true" &&
    env.PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED === "true" &&
    Boolean(env.PEY_API_KEY && env.PEY_API_KEY_ID && env.PEY_WEBHOOK_SECRET)
  );
}

function peyTestModeEnabled(env: Env): boolean {
  return env.PEY_TEST_MODE === "true";
}

function peyTestBankAccountMatches(
  env: Env,
  account: Record<string, unknown>,
): boolean {
  if (!peyTestModeEnabled(env)) return true;

  const configuredBankAccountId = clean(env.PEY_TEST_BANK_ACCOUNT_ID, 100);

  const linkedBankAccountId = clean(account.bankAccountId, 100);

  return Boolean(
    configuredBankAccountId &&
    linkedBankAccountId &&
    configuredBankAccountId === linkedBankAccountId,
  );
}

type PeyMvpTestFlow = "pey_qr" | "pey_push";

async function peyMvpTestAuthorized(
  store: FirestoreAdmin,
  env: Env,
  businessId: string,
  ownerId: string,
  flow: PeyMvpTestFlow,
): Promise<boolean> {
  if (
    env.PEY_MVP_TEST_ENABLED !== "true" ||
    env.PEY_MVP_TEST_PROVIDER_APPROVED !== "true" ||
    env.PEY_ENABLED !== "false" ||
    env.PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED !== "false" ||
    env.PEY_TEST_MODE !== "true" ||
    (flow !== "pey_qr" && flow !== "pey_push") ||
    !isId(businessId) ||
    !clean(ownerId, 128) ||
    !env.PEY_API_KEY ||
    !env.PEY_API_KEY_ID ||
    !env.PEY_WEBHOOK_SECRET ||
    !clean(env.PEY_TEST_BANK_ACCOUNT_ID, 100)
  ) {
    return false;
  }

  const account = await store.get(ACCOUNTS, businessId);

  if (!account || !accountMatchesBusiness(account, businessId, ownerId)) {
    return false;
  }

  const authorization = account?.testAuthorization as
    | Record<string, unknown>
    | undefined;

  const flows = authorization?.flows;

  return Boolean(
    authorization?.enabled === true &&
    authorization?.mode === "mvp" &&
    Array.isArray(flows) &&
    flows.includes(flow) &&
    typeof authorization.authorizedBy === "string" &&
    authorization.authorizedBy.trim().length > 0 &&
    typeof authorization.authorizedAt === "string" &&
    authorization.authorizedAt.trim().length > 0,
  );
}

function hasLocalConsent(account?: Record<string, unknown>) {
  const consent = account?.peyConsent as Record<string, unknown> | undefined;
  const acknowledgedAt = consent?.acknowledgedAt ?? consent?.acceptedAt;
  const acknowledgedByUid =
    consent?.acknowledgedByUid ?? consent?.acceptedByUid;
  return (
    consent?.termsVersion === PEY_TERMS_VERSION &&
    typeof acknowledgedAt === "string" &&
    typeof acknowledgedByUid === "string" &&
    acknowledgedByUid === account?.ownerId &&
    consent.accountOwnershipConfirmed === true
  );
}

/** This is a DigitalizandoMX internal evidence gate, not a Pey-provided status. */
function hasProviderOnboardingEvidence(account?: Record<string, unknown>) {
  const evidence = account?.providerOnboardingEvidence as
    | Record<string, unknown>
    | undefined;
  return (
    evidence?.verified === true &&
    typeof evidence.verifiedAt === "string" &&
    typeof evidence.verifiedBy === "string" &&
    evidence.verifiedBy.length > 0 &&
    typeof evidence.reference === "string" &&
    evidence.reference.length > 0
  );
}

function accountMatchesBusiness(
  account: Record<string, unknown> | undefined,
  businessId: string,
  ownerId: string,
) {
  return Boolean(
    account &&
    account.provider === "pey" &&
    account.businessId === businessId &&
    account.ownerId === ownerId,
  );
}

function definitivePeyRejection(error: unknown) {
  // Timeouts, 408, 5xx, malformed success responses, and local persistence
  // failures can all occur after Pey accepted the operation. Fail closed.
  return (
    error instanceof PeyApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408
  );
}

function accountData(
  account: Record<string, unknown> | undefined,
  env: Env,
  businessId: string,
  ownerId: string,
) {
  const codiStatus = providerStatus(account);
  const internalStatus = internalAccountStatus(account);
  const canOperate = peyOperationsEnabled(env);
  const localConsentRecorded = hasLocalConsent(account);
  const providerOnboardingVerified = hasProviderOnboardingEvidence(account);
  const accountRegistered = Boolean(account?.bankAccountId);
  const accountActive = codiStatus === "ACTIVE";
  const businessAssociationValid = accountMatchesBusiness(
    account,
    businessId,
    ownerId,
  );
  const methods = account?.enabledMethods as
    | {
        codiQr?: boolean;
        codiPush?: boolean;
      }
    | undefined;

  const codiEnabled = methods?.codiQr === true;
  const codiPushEnabled = methods?.codiPush === true;

  const testAuthorization = account?.testAuthorization as
    | Record<string, unknown>
    | undefined;
  const testFlows = Array.isArray(testAuthorization?.flows)
    ? testAuthorization.flows
    : [];

  const testModeAvailable =
    env.PEY_MVP_TEST_ENABLED === "true" &&
    env.PEY_MVP_TEST_PROVIDER_APPROVED === "true" &&
    env.PEY_ENABLED === "false" &&
    env.PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED === "false" &&
    env.PEY_TEST_MODE === "true" &&
    Boolean(env.PEY_API_KEY && env.PEY_API_KEY_ID && env.PEY_WEBHOOK_SECRET);

  const testAuthorizationValid = Boolean(
    testModeAvailable &&
    account &&
    accountMatchesBusiness(account, businessId, ownerId) &&
    testAuthorization?.enabled === true &&
    testAuthorization?.mode === "mvp" &&
    typeof testAuthorization.authorizedBy === "string" &&
    testAuthorization.authorizedBy.trim() &&
    typeof testAuthorization.authorizedAt === "string" &&
    testAuthorization.authorizedAt.trim() &&
    peyTestBankAccountMatches(env, account)
  );

  const testQrEnabled =
    testAuthorizationValid && testFlows.includes("pey_qr") &&
    accountActive && codiEnabled;

  const testPushEnabled =
    testAuthorizationValid && testFlows.includes("pey_push") &&
    accountActive && codiPushEnabled;

  // Consent collected by DigitalizandoMX is not Pey approval. Keep these facts
  // separate so UI state cannot imply authorization from a local checkbox.
  const merchantAuthorized = providerOnboardingVerified;
  const canManageCodi =
    canOperate &&
    accountRegistered &&
    accountActive &&
    merchantAuthorized &&
    localConsentRecorded &&
    businessAssociationValid;
  const canCharge = canManageCodi && (codiEnabled || codiPushEnabled);
  if (!account)
    return {
      configured: false,
      accountRegistered: false,
      accountActive: false,
      merchantAuthorized: false,
      methodAvailable: false,
      methodSupported: true,
      codiEnabled: false,
      businessAssociationValid: false,
      canManageCodi: false,
      codiStatus: null,
      internalStatus: null,
      localConsentRecorded: false,
      providerOnboardingVerified: false,
      testAuthorization: {
        enabled: false,
        qr: false,
        push: false,
      },
      enabledMethods: {
        codiQr: methods?.codiQr === true,
        codiPush: methods?.codiPush === true,
        paymentLink: false,
      },
      canRegister: canOperate,
      canOperate,
      codiPushEnabled: false,
      canCharge,
      paymentLinkAvailable: false,
      paymentLinkBlocker:
        "La API de Payment Links no documenta bankAccountId ni una selección de beneficiario por negocio. El método queda bloqueado para evitar cobrar en la cuenta vinculada a la API Key.",
    };
  return {
    configured: Boolean(account.bankAccountId),
    accountRegistered,
    accountActive,
    merchantAuthorized,
    methodAvailable: canManageCodi,
    methodSupported: true,
    codiEnabled,
    businessAssociationValid,
    canManageCodi,
    codiStatus,
    internalStatus,
    codiPushEnabled,
    localConsentRecorded,
    providerOnboardingVerified,
    testAuthorization: {
      enabled: testAuthorizationValid,
      qr: testQrEnabled,
      push: testPushEnabled,
    },
    statusMessage: account.statusMessage,
    alias: account.alias,
    accountName: account.accountName,
    entity: account.entity,
    enabledMethods: {
      codiQr: methods?.codiQr === true,
      codiPush: methods?.codiPush === true,
      paymentLink: false,
    },
    canRegister:
      canOperate &&
      !account.bankAccountId &&
      internalStatus !== "registration_pending" &&
      internalStatus !== "registration_unknown",
    canOperate,
    canCharge,
    paymentLinkAvailable: false,
    paymentLinkBlocker:
      "La API de Payment Links no documenta bankAccountId ni una selección de beneficiario por negocio. El método queda bloqueado para evitar cobrar en la cuenta vinculada a la API Key.",
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    lastValidatedAt: account.lastValidatedAt,
  };
}

async function accountRoute(
  request: Request,
  env: Env,
  claims: AuthClaims,
  businessId: string,
  action?: "methods" | "refresh" | "consent",
) {
  const store = new FirestoreAdmin(env);
  try {
    if (!isId(businessId))
      throw new PosError(
        400,
        "INVALID_BUSINESS_ID",
        "El identificador del negocio no es válido.",
      );
    await authorizeBusiness(store, businessId, claims.sub);
    const current = await store.get(ACCOUNTS, businessId);
    if (current && !accountMatchesBusiness(current, businessId, claims.sub))
      return fail(
        409,
        "PEY_ACCOUNT_MAPPING_INVALID",
        "La cuenta de cobro no coincide con el negocio y propietario autenticados.",
      );

    if (request.method === "GET" && !action)
      return json(200, {
        data: accountData(current, env, businessId, claims.sub),
      });

    if (request.method === "POST" && !action) {
      if (!peyOperationsEnabled(env))
        return fail(
          503,
          "PEY_OPERATIONS_DISABLED",
          "El registro está bloqueado hasta completar la configuración del Worker y verificar los requisitos del modelo multi-comercio de Pey.",
        );
      if (
        current?.bankAccountId ||
        ["registration_pending", "registration_unknown"].includes(
          String(internalAccountStatus(current)),
        )
      )
        return fail(
          409,
          "BANK_ACCOUNT_ALREADY_REGISTERED",
          "La cuenta ya está registrada o la solicitud anterior requiere conciliación con Pey.",
        );
      const body = await readJsonResponse(request, 8 * 1024);
      const alias = clean(body.alias);
      const accountName = clean(body.name);
      const clabe = typeof body.clabe === "string" ? body.clabe.trim() : "";
      const entity = body.entity;
      const taxId = clean(body.taxId, 13).toUpperCase();
      if (
        body.acknowledgedPeyTermsRead !== true ||
        body.accountOwnershipConfirmed !== true
      )
        throw new PosError(
          400,
          "PEY_CONSENT_REQUIRED",
          "Confirma la lectura de la información y que tienes autorización sobre la cuenta destino.",
        );
      if (
        !alias ||
        !accountName ||
        !normalizeClabe(clabe) ||
        (entity !== "BUSINESS" && entity !== "PERSON") ||
        (taxId && !/^.{12,13}$/.test(taxId))
      ) {
        throw new PosError(
          400,
          "INVALID_BANK_ACCOUNT_INPUT",
          "Revisa alias, titular, CLABE, tipo de titular y RFC.",
        );
      }
      const attemptId = crypto.randomUUID();
      const startedAt = nowIso();
      const consent = {
        scope: "digitalizandomx_local_acknowledgment",
        termsVersion: PEY_TERMS_VERSION,
        termsUrl: PEY_TERMS_URL,
        acknowledgedAt: startedAt,
        acknowledgedByUid: claims.sub,
        accountOwnershipConfirmed: true,
        providerAcceptanceVerified: false,
      };
      const reservation = {
        businessId,
        ownerId: claims.sub,
        provider: "pey",
        internalStatus: "registration_pending" as AccountInternalStatus,
        enabledMethods: {
          codiQr: false,
          codiPush: false,
          paymentLink: false,
        },
        registrationAttemptId: attemptId,
        alias,
        accountName,
        entity,
        peyConsent: consent,
        createdAt: current?.createdAt ?? startedAt,
        updatedAt: startedAt,
      };
      const transaction = await store.beginTransaction();
      try {
        const latest = await store.get(ACCOUNTS, businessId, transaction);
        if (
          latest?.bankAccountId ||
          ["registration_pending", "registration_unknown"].includes(
            String(internalAccountStatus(latest)),
          )
        )
          throw new PosError(
            409,
            "BANK_ACCOUNT_ALREADY_REGISTERED",
            "La cuenta ya está registrada o la solicitud anterior requiere conciliación con Pey.",
          );
        await store.commit(transaction, [
          store.writeDocument(
            ACCOUNTS,
            businessId,
            reservation,
            latest ? undefined : { exists: false },
          ),
          store.writeDocument(
            "auditLogs",
            `pey_bank_${attemptId}`,
            {
              actorId: claims.sub,
              businessId,
              action: "pey_bank_account_registration_started",
              targetId: businessId,
              provider: "pey",
              createdAt: startedAt,
            },
            { exists: false },
          ),
        ]);
      } catch (cause) {
        await store.rollback(transaction);
        throw cause;
      }

      let providerAcceptedRegistration = false;
      try {
        const provider = PeyClient.fromEnv(env);
        const created = await provider.registerBankAccount({
          alias,
          name: accountName,
          clabe,
          entity,
          ...(taxId ? { taxId } : {}),
        });
        providerAcceptedRegistration = true;
        if (!created.id)
          throw new Error(
            "Pey no devolvió el identificador de cuenta requerido para su verificación.",
          );
        const verified = await provider.getBankAccount(created.id);
        if (
          verified.id !== created.id ||
          verified.name !== accountName ||
          verified.entity !== entity ||
          !actualAccountStatus(verified.codiStatus)
        ) {
          throw new Error(
            "La consulta de Pey no confirmó la identidad y estado de la cuenta recién registrada.",
          );
        }
        const saved = {
          ...reservation,
          bankAccountId: created.id,
          providerStatus: verified.codiStatus,
          internalStatus: "linked" as AccountInternalStatus,
          statusMessage: null,
          lastValidatedAt: nowIso(),
          registrationAttemptId: attemptId,
          updatedAt: nowIso(),
        };
        await commitWrites(store, [
          store.writeDocument(ACCOUNTS, businessId, saved),
        ]);
        return json(201, {
          data: accountData(saved, env, businessId, claims.sub),
        });
      } catch (cause) {
        const rejected =
          !providerAcceptedRegistration && definitivePeyRejection(cause);
        const failed = {
          ...reservation,
          internalStatus: rejected
            ? "registration_failed"
            : "registration_unknown",
          statusMessage: rejected
            ? "Pey rechazó la solicitud. Revisa los datos antes de volver a intentarlo."
            : "No se pudo confirmar si Pey registró la cuenta. No vuelvas a enviarla hasta conciliar el estado con Pey.",
          updatedAt: nowIso(),
        };
        await commitWrites(store, [
          store.writeDocument(ACCOUNTS, businessId, failed),
        ]).catch(() => undefined);
        return fail(
          rejected ? 422 : 502,
          rejected ? "PEY_BANK_ACCOUNT_REJECTED" : "PEY_REGISTRATION_UNKNOWN",
          failed.statusMessage,
        );
      }
    }

    if (request.method === "POST" && action === "consent") {
      const body = await readJsonResponse(request, 2 * 1024);
      if (
        body.acknowledgedPeyTermsRead !== true ||
        body.accountOwnershipConfirmed !== true
      )
        throw new PosError(
          400,
          "PEY_CONSENT_REQUIRED",
          "Confirma la lectura de la información y la titularidad autorizada de la cuenta.",
        );
      if (!current?.bankAccountId)
        return fail(
          404,
          "BANK_ACCOUNT_NOT_FOUND",
          "Registra primero una cuenta con Pey.",
        );
      const acceptedAt = nowIso();
      const peyConsent = {
        scope: "digitalizandomx_local_acknowledgment",
        termsVersion: PEY_TERMS_VERSION,
        termsUrl: PEY_TERMS_URL,
        acknowledgedAt: acceptedAt,
        acknowledgedByUid: claims.sub,
        accountOwnershipConfirmed: true,
        providerAcceptanceVerified: false,
      };
      const auditId = `pey_consent_${crypto.randomUUID()}`;
      await commitWrites(store, [
        store.writeDocument(
          ACCOUNTS,
          businessId,
          { peyConsent, updatedAt: acceptedAt },
          undefined,
          ["peyConsent", "updatedAt"],
        ),
        store.writeDocument(
          "auditLogs",
          auditId,
          {
            actorId: claims.sub,
            businessId,
            action: "digitalizandomx_local_pey_requirements_acknowledged",
            targetId: businessId,
            termsVersion: PEY_TERMS_VERSION,
            createdAt: acceptedAt,
          },
          { exists: false },
        ),
      ]);
      return json(200, {
        data: accountData(
          { ...current, peyConsent, updatedAt: acceptedAt },
          env,
          businessId,
          claims.sub,
        ),
      });
    }

    if (request.method === "POST" && action === "methods") {
      if (!peyOperationsEnabled(env))
        return fail(
          503,
          "PEY_OPERATIONS_DISABLED",
          "Los métodos de cobro están bloqueados por configuración operativa.",
        );
      if (
        !current ||
        providerStatus(current) !== "ACTIVE" ||
        !hasLocalConsent(current)
      )
        return fail(
          409,
          "PEY_ACCOUNT_NOT_ACTIVE",
          "La cuenta debe estar activa en Pey y el propietario debe registrar su confirmación local antes de habilitar CoDi.",
        );
      if (!hasProviderOnboardingEvidence(current))
        return fail(
          409,
          "PEY_MERCHANT_ONBOARDING_UNVERIFIED",
          "No existe evidencia verificada del proceso de alta y aceptación de Pey para este comercio. CoDi permanece bloqueado.",
        );
      const body = await readJsonResponse(request, 2 * 1024);
if (
  (body.codiQr !== undefined && typeof body.codiQr !== "boolean") ||
  (body.codiPush !== undefined && typeof body.codiPush !== "boolean") ||
  (body.codiQr === undefined && body.codiPush === undefined)
) {
  throw new PosError(
    400,
    "INVALID_PAYMENT_METHODS",
    "Envía codiQr o codiPush como valores booleanos.",
  );
}

const currentMethods = current.enabledMethods as
  | {
      codiQr?: boolean;
      codiPush?: boolean;
    }
  | undefined;

const enabledMethods = {
  codiQr:
    typeof body.codiQr === "boolean"
      ? body.codiQr
      : currentMethods?.codiQr === true,

  codiPush:
    typeof body.codiPush === "boolean"
      ? body.codiPush
      : currentMethods?.codiPush === true,

  paymentLink: false,
};
      const changedAt = nowIso();
      const auditId = `pey_methods_${crypto.randomUUID()}`;
      await commitWrites(store, [
        store.writeDocument(
          ACCOUNTS,
          businessId,
          { enabledMethods, updatedAt: changedAt },
          undefined,
          ["enabledMethods", "updatedAt"],
        ),
        store.writeDocument(
          "auditLogs",
          auditId,
          {
            actorId: claims.sub,
            businessId,
            action: "pey_payment_methods_updated",
            targetId: businessId,
            methods: enabledMethods,
            createdAt: changedAt,
          },
          { exists: false },
        ),
      ]);
      return json(200, {
        data: {
          ...accountData(
            { ...current, enabledMethods, updatedAt: nowIso() },
            env,
            businessId,
            claims.sub,
          ),
        },
      });
    }

    if (request.method === "POST" && action === "refresh") {
      if (!env.PEY_API_KEY)
        return fail(
          503,
          "PEY_NOT_CONFIGURED",
          "No está configurada la API Key del Worker para consultar Pey.",
        );
      if (!current?.bankAccountId)
        return fail(
          404,
          "BANK_ACCOUNT_NOT_FOUND",
          "El negocio no tiene una cuenta Pey registrada.",
        );
      console.log("Pey account ID diagnostic", {
        matchesTestAccount:
          String(current.bankAccountId) === String(env.PEY_TEST_BANK_ACCOUNT_ID ?? ""),
        storedIdLength: String(current.bankAccountId).length,
        configuredIdLength: String(env.PEY_TEST_BANK_ACCOUNT_ID ?? "").length,
      });
      const provider = PeyClient.fromEnv(env);
      const latest = await provider.getBankAccount(
        String(current.bankAccountId),
      );
      // Pey's GET response includes the complete CLABE. Deliberately discard it.
      if (
        latest.id !== current.bankAccountId ||
        latest.name !== current.accountName ||
        latest.entity !== current.entity
      ) {
        const statusMessage =
          "La cuenta reportada por Pey no coincide con la cuenta vinculada. CoDi se deshabilitó para revisar la asociación.";
        const updated = {
          ...documentFields(current),
          enabledMethods: {
            codiQr: false,
            codiPush: false,
            paymentLink: false,
          },
          statusMessage,
          lastValidatedAt: nowIso(),
          updatedAt: nowIso(),
        };
        await commitWrites(store, [
          store.writeDocument(ACCOUNTS, businessId, updated),
        ]);
        return json(409, {
          error: {
            code: "PEY_ACCOUNT_IDENTITY_MISMATCH",
            message: statusMessage,
          },
          data: accountData(updated, env, businessId, claims.sub),
        });
      }
      const verifiedStatus = actualAccountStatus(latest.codiStatus)
        ? latest.codiStatus
        : null;
      const updated = {
        ...documentFields(current),
        providerStatus: verifiedStatus,
        enabledMethods:
          verifiedStatus === "ACTIVE"
            ? current.enabledMethods
            : {
                codiQr: false,
                codiPush: false,
                paymentLink: false,
              },
        internalStatus: "linked" as AccountInternalStatus,
        statusMessage: !verifiedStatus
          ? "Pey no devolvió un estado reconocido; CoDi se deshabilitó hasta verificar la cuenta."
          : latest.errorMessage
            ? "Pey reportó un error de validación para esta cuenta."
            : null,
        lastValidatedAt: new Date(),
        updatedAt: nowIso(),
      };
      await commitWrites(store, [
        store.writeDocument(ACCOUNTS, businessId, updated),
      ]);
      return json(200, {
        data: accountData(updated, env, businessId, claims.sub),
      });
    }

    return fail(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
  } catch (cause) {
    return routeError(cause);
  }
}

function routeError(cause: unknown) {
  if (cause instanceof PosError)
    return fail(cause.status, cause.code, cause.message);

  if (cause instanceof FirestoreAdminError) {
    return fail(
      cause.status === 409 ? 409 : 503,
      cause.code,
      cause.status === 409
        ? "La operación entra en conflicto con un cambio previo. Consulta su estado antes de continuar."
        : "No fue posible completar la operación de forma segura en Firestore.",
    );
  }

  if (cause instanceof PeyApiError)
    return fail(
      cause.status,
      cause.providerCode,
      "Pey no pudo completar la operación. Revisa el estado antes de reintentar.",
    );

  return fail(
    503,
    "PAYMENT_SERVICE_ERROR",
    "No fue posible procesar la operación de pago.",
  );
}

const PEY_MVP_MAX_OPERATIONS = 200;

async function reservePeyMvpOperation(
  store: FirestoreAdmin,
  transaction: string,
  createdAt: string,
): Promise<Record<string, unknown>> {
  const current = await store.get("peyMvpUsage", "global", transaction);
  const currentCount: unknown = current?.operationCount ?? 0;

  if (
    typeof currentCount !== "number" ||
    !Number.isSafeInteger(currentCount) ||
    currentCount < 0 ||
    currentCount > PEY_MVP_MAX_OPERATIONS ||
    (current && current.maxOperations !== PEY_MVP_MAX_OPERATIONS)
  ) {
    throw new PosError(
      503,
      "PEY_MVP_COUNTER_INVALID",
      "No fue posible validar el límite operativo del entorno de pruebas.",
    );
  }

  if (currentCount >= PEY_MVP_MAX_OPERATIONS) {
    throw new PosError(
      429,
      "PEY_MVP_OPERATION_LIMIT_REACHED",
      "Se alcanzó el límite operativo del entorno de pruebas.",
    );
  }

  return store.writeDocument(
    "peyMvpUsage",
    "global",
    {
      operationCount: currentCount + 1,
      maxOperations: PEY_MVP_MAX_OPERATIONS,
      createdAt: current?.createdAt ?? createdAt,
      updatedAt: createdAt,
    },
    { exists: current !== undefined },
    ["operationCount", "maxOperations", "createdAt", "updatedAt"],
  );
}

async function createQrPayment(
  request: Request,
  env: Env,
  claims: AuthClaims,
  businessId: string,
) {
  const store = new FirestoreAdmin(env);
  try {
    const singleTestAuthorized = await peyMvpTestAuthorized(
      store,
      env,
      businessId,
      claims.sub,
      "pey_qr",
    );

    if (!peyOperationsEnabled(env) && !singleTestAuthorized)
      return fail(
        503,
        "PEY_OPERATIONS_DISABLED",
        "Los cobros CoDi están deshabilitados y la prueba individual no está autorizada.",
      );
    if (!isId(businessId))
      throw new PosError(
        400,
        "INVALID_BUSINESS_ID",
        "El identificador del negocio no es válido.",
      );
    await authorizeBusiness(store, businessId, claims.sub, true);
    const account = await store.get(ACCOUNTS, businessId);
    if (account && !accountMatchesBusiness(account, businessId, claims.sub))
      return fail(
        409,
        "PEY_ACCOUNT_MAPPING_INVALID",
        "La cuenta de cobro no coincide con el negocio y propietario autenticados.",
      );
    const enabledMethods = account?.enabledMethods as
      | { codiQr?: boolean }
      | undefined;
    if (
      !account ||
      providerStatus(account) !== "ACTIVE" ||
      (!singleTestAuthorized &&
        (!hasLocalConsent(account) ||
          !hasProviderOnboardingEvidence(account))) ||
      enabledMethods?.codiQr !== true ||
      !account.bankAccountId
    ) {
      return fail(
        409,
        "CODI_NOT_AVAILABLE",
        "El negocio no tiene una cuenta Pey activa y habilitada para cobros CoDi.",
      );
    }
    if (singleTestAuthorized && !peyTestBankAccountMatches(env, account)) {
      return fail(
        503,
        "PEY_TEST_BANK_ACCOUNT_MISMATCH",
        "El modo de pruebas exige utilizar exclusivamente la cuenta bancaria de pruebas configurada.",
      );
    }
    const idempotencyKey = request.headers.get("Idempotency-Key")?.trim() ?? "";
    if (idempotencyKey.length < 12 || idempotencyKey.length > 128)
      throw new PosError(
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Envía una clave de idempotencia de 12 a 128 caracteres.",
      );
    const body = await readJsonResponse(request);
    const requested = normalizeSaleLines(body.items);
    const discountPercent = Number(body.discountPercent ?? 0);
    const fingerprint = await sha256Hex(
      JSON.stringify({
        items: [...requested].sort((a, b) =>
          a.productId.localeCompare(b.productId),
        ),
        discountPercent,
      }),
    );
    const paymentId = await sha256Hex(`${businessId}:${idempotencyKey}`);
    const existing = await store.get(PAYMENTS, paymentId);
    if (existing) {
      if (
        existing.requestFingerprint !== fingerprint ||
        existing.ownerId !== claims.sub
      )
        return fail(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "La clave de idempotencia ya se usó para otra solicitud.",
        );
      if (existing.qrPayload)
        return json(200, { data: publicPayment(existing), duplicate: true });
      if (existing.status === "failed")
        return fail(
          422,
          "PAYMENT_FAILED",
          "Pey confirmó que el QR no se creó. Inicia un nuevo intento con una nueva clave de idempotencia.",
        );
      return fail(
        409,
        "PAYMENT_CREATION_IN_PROGRESS",
        "La solicitud ya se está procesando. Consulta su estado antes de reintentar.",
      );
    }
    const productDocs = await Promise.all(
      requested.map((line) => store.get("products", line.productId)),
    );
    const priced = requested.map((line, index) => {
      const product = productDocs[index];
      if (
        !product ||
        product.businessId !== businessId ||
        product.archived === true ||
        product.available === false ||
        product.active === false
      )
        throw new PosError(
          409,
          "PRODUCT_UNAVAILABLE",
          "Un producto ya no está disponible en este negocio.",
        );
      const stock = Number(product.stock ?? 0);
      const reservedStock = Number(product.reservedStock ?? 0);
      if (
        !Number.isInteger(stock) ||
        !Number.isInteger(reservedStock) ||
        reservedStock < 0 ||
        stock - reservedStock < line.quantity
      )
        throw new PosError(
          409,
          "INSUFFICIENT_STOCK",
          "Las existencias disponibles no alcanzan para esta solicitud de cobro.",
        );
      const unitPrice = Number(product.unitPrice ?? product.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0)
        throw new PosError(
          409,
          "INVALID_CATALOG_PRICE",
          "Un producto tiene un precio no válido.",
        );
      return {
        ...line,
        sku: clean(product.sku, 80),
        name: clean(product.name, 180),
        unitPrice,
        stock,
      };
    });
    const totals = calculateSale(priced, discountPercent);
    const testMode = singleTestAuthorized;
    const chargeAmount = testMode ? 0.01 : totals.total;
    if (!singleTestAuthorized) {
    // Do not rely solely on an old ACTIVE status cached in Firestore. Pey's GET
    // response includes bank data; only compare the expected identifiers/name
    // and discard the full response (especially CLABE/RFC) immediately.
    const latestAccount = await PeyClient.fromEnv(env).getBankAccount(
      String(account.bankAccountId),
    );
    if (
      latestAccount.id !== account.bankAccountId ||
      latestAccount.name !== account.accountName ||
      latestAccount.entity !== account.entity
    ) {
      await commitWrites(store, [
        store.writeDocument(
          ACCOUNTS,
          businessId,
          {
            enabledMethods: {
              codiQr: false,
              codiPush: false,
              paymentLink: false,
            },
            statusMessage:
              "La cuenta reportada por Pey no coincide con la cuenta vinculada. Revisa la configuración antes de cobrar.",
            updatedAt: nowIso(),
          },
          undefined,
          ["enabledMethods", "statusMessage", "updatedAt"],
        ),
        store.writeDocument(
          "auditLogs",
          `pey_account_mismatch_${crypto.randomUUID()}`,
          {
            actorId: claims.sub,
            businessId,
            action: "pey_bank_account_identity_mismatch",
            targetId: businessId,
            createdAt: nowIso(),
          },
          { exists: false },
        ),
      ]);
      return fail(
        409,
        "PEY_ACCOUNT_IDENTITY_MISMATCH",
        "Pey devolvió una cuenta o titular distinto al vinculado. Se deshabilitaron los cobros para este negocio.",
      );
    }
    if (!actualAccountStatus(latestAccount.codiStatus)) {
      await commitWrites(store, [
        store.writeDocument(
          ACCOUNTS,
          businessId,
          {
            enabledMethods: {
              codiQr: false,
              codiPush: false,
              paymentLink: false,
            },
            statusMessage:
              "Pey no devolvió un estado de cuenta reconocido. Se requiere revisar la integración.",
            lastValidatedAt: new Date(),
            updatedAt: new Date(),
          },
          undefined,
          ["enabledMethods", "statusMessage", "lastValidatedAt", "updatedAt"],
        ),
      ]);
      return fail(
        502,
        "PEY_ACCOUNT_STATUS_INVALID",
        "No fue posible verificar un estado oficial de cuenta con Pey. No se creó el cobro.",
      );
    }
    if (latestAccount.codiStatus !== "ACTIVE") {
      await commitWrites(store, [
        store.writeDocument(
          ACCOUNTS,
          businessId,
          {
            providerStatus: latestAccount.codiStatus,
            enabledMethods: {
              codiQr: false,
              codiPush: false,
              paymentLink: false,
            },
            statusMessage:
              "Pey informa que la cuenta ya no está activa para CoDi.",
            lastValidatedAt: new Date(),
            updatedAt: new Date(),
          },
          undefined,
          [
            "providerStatus",
            "enabledMethods",
            "statusMessage",
            "lastValidatedAt",
            "updatedAt",
          ],
        ),
      ]);
      return fail(
        409,
        "PEY_ACCOUNT_NOT_ACTIVE",
        "Pey confirmó que la cuenta no está activa para recibir cobros CoDi.",
      );
    }
    await commitWrites(store, [
      store.writeDocument(
        ACCOUNTS,
        businessId,
        {
          providerStatus: latestAccount.codiStatus,
          lastValidatedAt: new Date(),
          statusMessage: null,
          updatedAt: new Date(),
        },
        undefined,
        ["providerStatus", "lastValidatedAt", "statusMessage", "updatedAt"],
      ),
    ]);

    }
    const createdAt = nowIso();
    const reservationExpiresAt = new Date(Date.now() + 600_000);
    const folio = `POS-${createdAt.slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const payment = {
      paymentId,
      businessId,
      ownerId: claims.sub,
      createdBy: claims.sub,
      provider: "pey",
      flow: "pey_qr",
      paymentMethod: "codi_qr",
      testMode,
      expectedAmountMinor: testMode ? 1 : Math.round(totals.total * 100),
      receivedAmountMinor: 0,
      currency: "MXN",
      status: "processing" as PaymentStatus,
      fulfillmentStatus: "awaiting_payment",
      providerCreationState: "prepared",
      providerCorrelationId: paymentId,
      qrOperationState: "prepared" as PeyOperationState,
      qrOperationCreatedAt: createdAt,
      bankAccountId: account.bankAccountId,
      accountStatus: providerStatus(account),
      requestFingerprint: fingerprint,
      idempotencyKeyHash: paymentId,
      inventoryReservationId: paymentId,
      expiresAt: reservationExpiresAt.toISOString(),
      saleSnapshot: {
        folio,
        items: totals.items.map(
          ({
            productId,
            sku,
            name,
            quantity,
            unitPrice,
            lineSubtotal,
            lineDiscount,
            lineTotal,
          }) => ({
            productId,
            sku,
            name,
            quantity,
            unitPrice,
            lineSubtotal,
            lineDiscount,
            lineTotal,
          }),
        ),
        subtotal: totals.subtotal,
        discountPercent: totals.discountPercent,
        discount: totals.discount,
        tax: totals.tax,
        taxRate: totals.taxRate,
        total: totals.total,
        currency: totals.currency,
      },
      createdAt,
      updatedAt: createdAt,
    };
    const reservation = {
      reservationId: paymentId,
      paymentId,
      businessId,
      ownerId: claims.sub,
      provider: "pey",
      status: "provider_creation_in_flight",
      expiresAt: reservationExpiresAt,
      items: priced.map(({ productId, quantity }) => ({ productId, quantity })),
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt),
    };
    const transaction = await store.beginTransaction();
    try {
      const collision = await store.get(PAYMENTS, paymentId, transaction);
      if (collision) {
        await store.rollback(transaction);
        return fail(
          409,
          "PAYMENT_CREATION_IN_PROGRESS",
          "La solicitud ya existe; consulta su estado.",
        );
      }
      const mvpUsageWrite = singleTestAuthorized
        ? await reservePeyMvpOperation(store, transaction, createdAt)
        : undefined;

      const freshProducts = await Promise.all(
        requested.map((line) =>
          store.get("products", line.productId, transaction),
        ),
      );
      for (let index = 0; index < requested.length; index++) {
        const product = freshProducts[index];
        const line = requested[index];
        if (
          !product ||
          product.businessId !== businessId ||
          product.archived === true ||
          product.available === false ||
          product.active === false
        )
          throw new PosError(
            409,
            "PRODUCT_UNAVAILABLE",
            "Un producto ya no está disponible en este negocio.",
          );
        const stock = Number(product.stock ?? 0);
        const reservedStock = Number(product.reservedStock ?? 0);
        if (
          !Number.isInteger(stock) ||
          !Number.isInteger(reservedStock) ||
          reservedStock < 0 ||
          stock - reservedStock < line.quantity
        )
          throw new PosError(
            409,
            "INSUFFICIENT_STOCK",
            "Las existencias disponibles cambiaron antes de reservar el cobro.",
          );
        const unitPrice = Number(product.unitPrice ?? product.price);
        if (
          !Number.isFinite(unitPrice) ||
          unitPrice !== priced[index].unitPrice
        )
          throw new PosError(
            409,
            "CATALOG_CHANGED",
            "El catálogo cambió durante la solicitud. Actualiza la venta antes de cobrar.",
          );
      }
      const writes: Record<string, unknown>[] = [
        ...(mvpUsageWrite ? [mvpUsageWrite] : []),
        store.writeDocument(PAYMENTS, paymentId, payment, { exists: false }),
        store.writeDocument(INVENTORY_RESERVATIONS, paymentId, reservation, {
          exists: false,
        }),
        store.writeDocument(
          "auditLogs",
          `pey_qr_${paymentId}`,
          {
            actorId: claims.sub,
            businessId,
            action: "pey_qr_payment_requested",
            targetId: paymentId,
            expectedAmountMinor: payment.expectedAmountMinor,
            currency: "MXN",
            createdAt,
          },
          { exists: false },
        ),
        store.writeDocument(
          PAYMENT_EVENTS,
          `pey_create_started_${paymentId}`,
          {
            eventId: `pey_create_started_${paymentId}`,
            businessId,
            paymentId,
            provider: "pey",
            type: "qr_creation_prepared",
            correlationId: paymentId,
            createdAt,
          },
          { exists: false },
        ),
      ];
      for (const [index, line] of requested.entries()) {
        const product = freshProducts[index]!;
        writes.push(
          store.writeDocument(
            "products",
            line.productId,
            {
              reservedStock: Number(product.reservedStock ?? 0) + line.quantity,
              updatedAt: new Date(createdAt),
            },
            undefined,
            ["reservedStock", "updatedAt"],
          ),
        );
      }
      await store.commit(transaction, [...writes]);
    } catch (cause) {
      await store.rollback(transaction);
      throw cause;
    }

    const digits = new Uint32Array(1);
    crypto.getRandomValues(digits);
    const requestStartedAt = nowIso();
    await commitWrites(store, [
      store.writeDocument(
        PAYMENTS,
        paymentId,
        {
          providerCreationState: "requesting",
          qrOperationState: transitionPeyOperation(
            payment.qrOperationState,
            "request_sent",
            payment,
          ),
          providerRequestStartedAt: requestStartedAt,
          updatedAt: requestStartedAt,
        },
        undefined,
        [
          "providerCreationState",
          "qrOperationState",
          "providerRequestStartedAt",
          "updatedAt",
        ],
      ),
      store.writeDocument(
        INVENTORY_RESERVATIONS,
        paymentId,
        { status: "provider_creation_in_flight", updatedAt: requestStartedAt },
        undefined,
        ["status", "updatedAt"],
      ),
      store.writeDocument(
        PAYMENT_EVENTS,
        `pey_create_requesting_${paymentId}`,
        {
          eventId: `pey_create_requesting_${paymentId}`,
          businessId,
          paymentId,
          provider: "pey",
          type: "qr_creation_request_started",
          correlationId: paymentId,
          createdAt: requestStartedAt,
        },
        { exists: false },
      ),
    ]);
    let providerAcceptedQr = false;
    let providerCreated:
      | { id?: string; qrString?: string; qrImage?: string | null }
      | undefined;
    try {
      const created = await PeyClient.fromEnv(env).createCodiQr({
        amount: chargeAmount,
        concept: `DMX ${paymentId.slice(0, 32)}`,
        expiration: 600,
        numRef: String((digits[0] % 9_999_999) + 1),
        ...(singleTestAuthorized
          ? {}
          : { bankAccountId: String(account.bankAccountId) }),
        metadata: { digitalizandoPaymentId: paymentId, businessId },
      });
      providerCreated = created;
      providerAcceptedQr = true;
      if (!created.id || !created.qrString)
        throw new PeyApiError(
          502,
          "PEY_INVALID_RESPONSE",
          "Pey no devolvió los datos requeridos para mostrar el QR.",
        );
      const updated = {
        ...payment,
        providerReference: created.id,
        qrPayload: created.qrString,
        status: "pending" as PaymentStatus,
        expiresAt: reservationExpiresAt.toISOString(),
        providerCreationState: "accepted_persisted",
        qrOperationState: transitionPeyOperation(
          "request_sent",
          "qr_confirmed",
          payment,
        ),
        providerRequestStartedAt: requestStartedAt,
        updatedAt: nowIso(),
      };
      const refId = `qr_${await sha256Hex(created.id)}`;
      await commitWrites(store, [
        store.writeDocument(PAYMENTS, paymentId, updated),
        store.writeDocument(PEY_REFS, refId, {
          paymentId,
          businessId,
          ownerId: claims.sub,
          providerResourceType: "codi_qr",
          providerReference: created.id,
          bankAccountId: account.bankAccountId,
          createdAt,
        }),
        store.writeDocument(
          INVENTORY_RESERVATIONS,
          paymentId,
          {
            status: "active",
            providerReference: created.id,
            updatedAt: new Date(),
          },
          undefined,
          ["status", "providerReference", "updatedAt"],
        ),
        store.writeDocument(
          PAYMENT_EVENTS,
          `pey_create_accepted_${paymentId}`,
          {
            eventId: `pey_create_accepted_${paymentId}`,
            businessId,
            paymentId,
            provider: "pey",
            providerReference: created.id,
            type: "qr_creation_accepted",
            createdAt: new Date(),
          },
          { exists: false },
        ),
      ]);
      return json(201, { data: publicPayment(updated) });
    } catch (cause) {
      const rejected = !providerAcceptedQr && definitivePeyRejection(cause);
      if (providerCreated?.id) {
        const recovered = {
          ...payment,
          providerReference: providerCreated.id,
          qrOperationState: providerCreated.qrString
            ? ("qr_confirmed" as PeyOperationState)
            : transitionPeyOperation(
                "request_sent",
                "provider_reference_recovered",
                payment,
              ),
          ...(providerCreated.qrString
            ? { qrPayload: providerCreated.qrString }
            : {}),
          providerCreationState: "accepted_response_recovered",
          providerRequestStartedAt: requestStartedAt,
          status: providerCreated.qrString
            ? ("pending" as PaymentStatus)
            : ("processing" as PaymentStatus),
          fulfillmentStatus: providerCreated.qrString
            ? "awaiting_payment"
            : "provider_result_unknown",
          reconciliationStatus: providerCreated.qrString
            ? null
            : "provider_reference_recovered_qr_payload_missing",
          statusMessage: providerCreated.qrString
            ? null
            : "Pey devolvió una referencia, pero no un payload QR utilizable. La referencia se conservó para conciliación.",
          updatedAt: nowIso(),
        };
        const refId = `qr_${await sha256Hex(providerCreated.id)}`;
        try {
          await commitWrites(store, [
            store.writeDocument(PAYMENTS, paymentId, recovered),
            store.writeDocument(
              PEY_REFS,
              refId,
              {
                paymentId,
                businessId,
                ownerId: claims.sub,
                providerResourceType: "codi_qr",
                providerReference: providerCreated.id,
                bankAccountId: account.bankAccountId,
                createdAt,
              },
              { exists: false },
            ),
            store.writeDocument(
              INVENTORY_RESERVATIONS,
              paymentId,
              {
                status: providerCreated.qrString
                  ? "active"
                  : "provider_result_unknown",
                providerReference: providerCreated.id,
                updatedAt: new Date(),
              },
              undefined,
              ["status", "providerReference", "updatedAt"],
            ),
            store.writeDocument(
              PAYMENT_EVENTS,
              `pey_create_recovered_${paymentId}`,
              {
                eventId: `pey_create_recovered_${paymentId}`,
                businessId,
                paymentId,
                provider: "pey",
                providerReference: providerCreated.id,
                type: "qr_creation_response_recovered",
                createdAt: new Date(),
              },
              { exists: false },
            ),
          ]);
          if (providerCreated.qrString)
            return json(201, {
              data: publicPayment(recovered),
              recoveredAfterPersistenceError: true,
            });
          return json(502, {
            error: {
              code: "PEY_RESULT_UNKNOWN",
              message:
                recovered.statusMessage ??
                "La operación requiere conciliación.",
            },
            data: {
              paymentId,
              providerReference: providerCreated.id,
              status: recovered.status,
              manualReviewRequired: true,
            },
          });
        } catch {
          // Retry durable correlation without the optional QR payload. A narrow
          // failure in the payload write must not discard a known provider ID.
          const referenceOnly = {
            ...payment,
            providerReference: providerCreated.id,
            qrOperationState: transitionPeyOperation(
              "request_sent",
              "result_unknown",
              payment,
            ),
            providerCreationState: "result_unknown",
            status: "processing" as PaymentStatus,
            fulfillmentStatus: "provider_result_unknown",
            manualReviewRequired: true,
            reconciliationStatus:
              "provider_reference_recovered_payload_unavailable",
            statusMessage:
              "Pey devolvió una referencia, pero no se pudo guardar el QR. La reserva se mantiene mientras se concilia la referencia.",
            providerRequestStartedAt: requestStartedAt,
            updatedAt: nowIso(),
          };
          try {
            await commitWrites(store, [
              store.writeDocument(PAYMENTS, paymentId, referenceOnly),
              store.writeDocument(
                PEY_REFS,
                refId,
                {
                  paymentId,
                  businessId,
                  ownerId: claims.sub,
                  providerResourceType: "codi_qr",
                  providerReference: providerCreated.id,
                  bankAccountId: account.bankAccountId,
                  createdAt,
                },
                { exists: false },
              ),
              store.writeDocument(
                INVENTORY_RESERVATIONS,
                paymentId,
                {
                  status: "provider_result_unknown",
                  providerReference: providerCreated.id,
                  updatedAt: new Date(),
                },
                undefined,
                ["status", "providerReference", "updatedAt"],
              ),
              store.writeDocument(
                PAYMENT_EVENTS,
                `pey_create_recovered_${paymentId}`,
                {
                  eventId: `pey_create_recovered_${paymentId}`,
                  businessId,
                  paymentId,
                  provider: "pey",
                  providerReference: providerCreated.id,
                  type: "qr_creation_response_recovered_without_payload",
                  createdAt: new Date(),
                },
                { exists: false },
              ),
            ]);
          } catch {
            /* Original in-flight hold remains non-expiring by design. */
          }
        }
      }
      const uncertain = !rejected;
      const updated = {
        ...payment,
        ...(providerCreated?.id
          ? { providerReference: providerCreated.id }
          : {}),
        providerCreationState: rejected ? "rejected" : "result_unknown",
        qrOperationState: rejected
          ? ("resolved" as PeyOperationState)
          : transitionPeyOperation("request_sent", "result_unknown", payment),
        providerRequestStartedAt: requestStartedAt,
        status: rejected
          ? ("failed" as PaymentStatus)
          : ("processing" as PaymentStatus),
        fulfillmentStatus: rejected ? "not_created" : "provider_result_unknown",
        reconciliationStatus: uncertain
          ? "manual_provider_reconciliation_required"
          : null,
        manualReviewRequired: uncertain,
        statusMessage: rejected
          ? "Pey rechazó la solicitud de QR."
          : "No se pudo confirmar si Pey creó el QR ni persistir una referencia consultable. No reintentes esta solicitud; la reserva queda retenida hasta conciliarla con Pey.",
        updatedAt: nowIso(),
      };
      if (rejected)
        await releasePaymentReservation(
          store,
          paymentId,
          "failed",
          updated,
        ).catch(() => undefined);
      else
        await commitWrites(store, [
          store.writeDocument(PAYMENTS, paymentId, updated),
          store.writeDocument(
            INVENTORY_RESERVATIONS,
            paymentId,
            { status: "provider_result_unknown", updatedAt: new Date() },
            undefined,
            ["status", "updatedAt"],
          ),
          store.writeDocument(
            PAYMENT_EVENTS,
            `pey_create_unknown_${paymentId}`,
            {
              eventId: `pey_create_unknown_${paymentId}`,
              businessId,
              paymentId,
              provider: "pey",
              type: "qr_creation_result_unknown",
              correlationId: paymentId,
              manualReviewRequired: true,
              createdAt: new Date(),
            },
            { exists: false },
          ),
          store.writeDocument(
            "auditLogs",
            `pey_qr_unknown_${paymentId}`,
            {
              actorId: claims.sub,
              businessId,
              action: "pey_qr_creation_result_unknown",
              targetId: paymentId,
              correlationId: paymentId,
              createdAt: new Date(),
            },
            { exists: false },
          ),
        ]).catch(() => undefined);
      if (rejected)
        return fail(422, "PEY_QR_CREATE_FAILED", updated.statusMessage);
      return json(502, {
        error: { code: "PEY_RESULT_UNKNOWN", message: updated.statusMessage },
        data: {
          paymentId,
          status: updated.status,
          providerCreationState: updated.providerCreationState,
          manualReviewRequired: true,
        },
      });
    }
  } catch (cause) {
    return routeError(cause);
  }
}

async function createPushPayment(
  request: Request,
  env: Env,
  claims: AuthClaims,
  businessId: string,
) {
  const store = new FirestoreAdmin(env);

  try {
    const mvpTestAuthorized = await peyMvpTestAuthorized(
      store,
      env,
      businessId,
      claims.sub,
      "pey_push",
    );

    if (!peyOperationsEnabled(env) && !mvpTestAuthorized) {
      return fail(
        503,
        "PEY_OPERATIONS_DISABLED",
        "Los cobros Pey están deshabilitados.",
      );
    }

    if (!isId(businessId)) {
      throw new PosError(
        400,
        "INVALID_BUSINESS_ID",
        "El identificador del negocio no es válido.",
      );
    }

    await authorizeBusiness(store, businessId, claims.sub, true);

    const account = await store.get(ACCOUNTS, businessId);

    if (account && !accountMatchesBusiness(account, businessId, claims.sub)) {
      return fail(
        409,
        "PEY_ACCOUNT_MAPPING_INVALID",
        "La cuenta Pey no corresponde al negocio autenticado.",
      );
    }

    const enabledMethods = account?.enabledMethods as
      | {
          codiPush?: boolean;
        }
      | undefined;

    if (
      !account ||
      providerStatus(account) !== "ACTIVE" ||
      (!mvpTestAuthorized &&
        (!hasLocalConsent(account) ||
          !hasProviderOnboardingEvidence(account))) ||
      enabledMethods?.codiPush !== true ||
      !account.bankAccountId
    ) {
      return fail(
        409,
        "CODI_PUSH_NOT_AVAILABLE",
        "El negocio no tiene CoDi Push habilitado y una cuenta Pey activa.",
      );
    }
    if (mvpTestAuthorized && !peyTestBankAccountMatches(env, account)) {
      return fail(
        503,
        "PEY_TEST_BANK_ACCOUNT_MISMATCH",
        "El modo de pruebas exige utilizar exclusivamente la cuenta bancaria de pruebas configurada.",
      );
    }

    const idempotencyKey = request.headers.get("Idempotency-Key")?.trim() ?? "";

    if (idempotencyKey.length < 12 || idempotencyKey.length > 128) {
      throw new PosError(
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Envía una clave de idempotencia de 12 a 128 caracteres.",
      );
    }

    const body = await readJsonResponse(request);
    const phoneNumber = clean(body.phoneNumber, 20).replace(/\D/g, "");

    if (!/^\d{10}$/.test(phoneNumber)) {
      throw new PosError(
        400,
        "INVALID_PHONE_NUMBER",
        "El teléfono debe contener exactamente 10 dígitos de México.",
      );
    }

    const requested = normalizeSaleLines(body.items);
    const discountPercent = Number(body.discountPercent ?? 0);

    const fingerprint = await sha256Hex(
      JSON.stringify({
        items: [...requested].sort((a, b) =>
          a.productId.localeCompare(b.productId),
        ),
        discountPercent,
        phoneNumber,
      }),
    );

    const paymentId = await sha256Hex(`${businessId}:${idempotencyKey}`);
    const existing = await store.get(PAYMENTS, paymentId);

    if (existing) {
      if (
        existing.requestFingerprint !== fingerprint ||
        existing.ownerId !== claims.sub
      ) {
        return fail(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "La clave de idempotencia ya se utilizó para otra solicitud.",
        );
      }

      if (existing.flow === "pey_push" && existing.pushTransactionId) {
        return json(200, { data: publicPayment(existing), duplicate: true });
      }

      if (existing.status === "failed") {
        return fail(
          422,
          "PAYMENT_FAILED",
          "Pey rechazó la notificación. Inicia un nuevo intento con otra clave.",
        );
      }

      return fail(
        409,
        "PAYMENT_CREATION_IN_PROGRESS",
        "La solicitud ya está en proceso. Consulta su estado antes de reintentar.",
      );
    }

    const productDocs = await Promise.all(
      requested.map((line) => store.get("products", line.productId)),
    );

    const priced = requested.map((line, index) => {
      const product = productDocs[index];

      if (
        !product ||
        product.businessId !== businessId ||
        product.archived === true ||
        product.available === false ||
        product.active === false
      ) {
        throw new PosError(
          409,
          "PRODUCT_UNAVAILABLE",
          "Un producto ya no está disponible.",
        );
      }

      const stock = Number(product.stock ?? 0);
      const reservedStock = Number(product.reservedStock ?? 0);

      if (
        !Number.isInteger(stock) ||
        !Number.isInteger(reservedStock) ||
        reservedStock < 0 ||
        stock - reservedStock < line.quantity
      ) {
        throw new PosError(
          409,
          "INSUFFICIENT_STOCK",
          "No hay existencias suficientes.",
        );
      }

      const unitPrice = Number(product.unitPrice ?? product.price);

      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw new PosError(
          409,
          "INVALID_CATALOG_PRICE",
          "El precio del producto no es válido.",
        );
      }

      return {
        ...line,
        sku: clean(product.sku, 80),
        name: clean(product.name, 180),
        unitPrice,
      };
    });

    const totals = calculateSale(priced, discountPercent);
    const testMode = mvpTestAuthorized;
    const chargeAmount = testMode ? 0.01 : totals.total;

    // Revalidamos la cuenta directamente con Pey antes de solicitar el pago.
    const latestAccount = await PeyClient.fromEnv(env).getBankAccount(
      String(account.bankAccountId),
    );

    if (
      latestAccount.id !== account.bankAccountId ||
      latestAccount.name !== account.accountName ||
      latestAccount.entity !== account.entity
    ) {
      await commitWrites(store, [
        store.writeDocument(
          ACCOUNTS,
          businessId,
          {
            enabledMethods: {
              codiQr: false,
              codiPush: false,
              paymentLink: false,
            },
            statusMessage: "La cuenta Pey no coincide con la cuenta vinculada.",
            updatedAt: nowIso(),
          },
          undefined,
          ["enabledMethods", "statusMessage", "updatedAt"],
        ),
      ]);

      return fail(
        409,
        "PEY_ACCOUNT_IDENTITY_MISMATCH",
        "La identidad de la cuenta Pey no coincide.",
      );
    }

    if (latestAccount.codiStatus !== "ACTIVE") {
      await commitWrites(store, [
        store.writeDocument(
          ACCOUNTS,
          businessId,
          {
            providerStatus: latestAccount.codiStatus,
            enabledMethods: {
              codiQr: false,
              codiPush: false,
              paymentLink: false,
            },
            statusMessage: "Pey informa que la cuenta no está activa.",
            lastValidatedAt: new Date(),
            updatedAt: new Date(),
          },
          undefined,
          [
            "providerStatus",
            "enabledMethods",
            "statusMessage",
            "lastValidatedAt",
            "updatedAt",
          ],
        ),
      ]);

      return fail(
        409,
        "PEY_ACCOUNT_NOT_ACTIVE",
        "La cuenta bancaria no está activa en Pey.",
      );
    }

    const createdAt = nowIso();
    const reservationExpiresAt = new Date(Date.now() + 600_000);
    const folio = `POS-${createdAt.slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    const payment = {
      paymentId,
      businessId,
      ownerId: claims.sub,
      createdBy: claims.sub,
      provider: "pey",
      flow: "pey_push",
      paymentMethod: "codi_push",
      testMode,
      expectedAmountMinor: testMode ? 1 : Math.round(totals.total * 100),
      receivedAmountMinor: 0,
      currency: "MXN",
      status: "processing" as PaymentStatus,
      fulfillmentStatus: "awaiting_payment",
      providerCreationState: "prepared",
      pushOperationState: "prepared",
      providerCorrelationId: paymentId,
      bankAccountId: account.bankAccountId,
      requestFingerprint: fingerprint,
      idempotencyKeyHash: paymentId,
      inventoryReservationId: paymentId,
      expiresAt: reservationExpiresAt.toISOString(),
      saleSnapshot: {
        folio,
        items: totals.items.map(
          ({
            productId,
            sku,
            name,
            quantity,
            unitPrice,
            lineSubtotal,
            lineDiscount,
            lineTotal,
          }) => ({
            productId,
            sku,
            name,
            quantity,
            unitPrice,
            lineSubtotal,
            lineDiscount,
            lineTotal,
          }),
        ),
        subtotal: totals.subtotal,
        discountPercent: totals.discountPercent,
        discount: totals.discount,
        tax: totals.tax,
        taxRate: totals.taxRate,
        total: totals.total,
        currency: totals.currency,
      },
      createdAt,
      updatedAt: createdAt,
    };

    const reservation = {
      reservationId: paymentId,
      paymentId,
      businessId,
      ownerId: claims.sub,
      provider: "pey",
      status: "provider_creation_in_flight",
      expiresAt: reservationExpiresAt,
      items: priced.map(({ productId, quantity }) => ({ productId, quantity })),
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt),
    };

    // Reservamos el inventario antes de enviar la solicitud a Pey.
    const transaction = await store.beginTransaction();

    try {
      const collision = await store.get(PAYMENTS, paymentId, transaction);

      if (collision) {
        await store.rollback(transaction);
        return fail(
          409,
          "PAYMENT_CREATION_IN_PROGRESS",
          "La solicitud ya existe.",
        );
      }

      const mvpUsageWrite = mvpTestAuthorized
        ? await reservePeyMvpOperation(store, transaction, createdAt)
        : undefined;

      const freshProducts = await Promise.all(
        requested.map((line) =>
          store.get("products", line.productId, transaction),
        ),
      );

      for (let index = 0; index < requested.length; index++) {
        const product = freshProducts[index];
        const line = requested[index];

        if (
          !product ||
          product.businessId !== businessId ||
          product.archived === true ||
          product.available === false ||
          product.active === false
        ) {
          throw new PosError(
            409,
            "PRODUCT_UNAVAILABLE",
            "Un producto dejó de estar disponible.",
          );
        }

        const stock = Number(product.stock ?? 0);
        const reservedStock = Number(product.reservedStock ?? 0);
        const unitPrice = Number(product.unitPrice ?? product.price);

        if (
          !Number.isInteger(stock) ||
          !Number.isInteger(reservedStock) ||
          reservedStock < 0 ||
          stock - reservedStock < line.quantity ||
          unitPrice !== priced[index].unitPrice
        ) {
          throw new PosError(
            409,
            "CATALOG_CHANGED",
            "El inventario o el precio cambió. Actualiza la venta.",
          );
        }
      }

      const writes: Record<string, unknown>[] = [
        ...(mvpUsageWrite ? [mvpUsageWrite] : []),
        store.writeDocument(PAYMENTS, paymentId, payment, { exists: false }),
        store.writeDocument(INVENTORY_RESERVATIONS, paymentId, reservation, {
          exists: false,
        }),
        store.writeDocument(
          "auditLogs",
          `pey_push_${paymentId}`,
          {
            actorId: claims.sub,
            businessId,
            action: "pey_push_payment_requested",
            targetId: paymentId,
            expectedAmountMinor: payment.expectedAmountMinor,
            currency: "MXN",
            createdAt,
          },
          { exists: false },
        ),
        store.writeDocument(
          PAYMENT_EVENTS,
          `pey_push_started_${paymentId}`,
          {
            eventId: `pey_push_started_${paymentId}`,
            businessId,
            paymentId,
            provider: "pey",
            type: "push_creation_prepared",
            correlationId: paymentId,
            createdAt,
          },
          { exists: false },
        ),
      ];

      for (const [index, line] of requested.entries()) {
        const product = freshProducts[index]!;

        writes.push(
          store.writeDocument(
            "products",
            line.productId,
            {
              reservedStock: Number(product.reservedStock ?? 0) + line.quantity,
              updatedAt: new Date(createdAt),
            },
            undefined,
            ["reservedStock", "updatedAt"],
          ),
        );
      }

      await store.commit(transaction, writes);
    } catch (cause) {
      await store.rollback(transaction);
      throw cause;
    }

    const digits = new Uint32Array(1);
    crypto.getRandomValues(digits);

    const requestStartedAt = nowIso();

    await commitWrites(store, [
      store.writeDocument(
        PAYMENTS,
        paymentId,
        {
          providerCreationState: "requesting",
          pushOperationState: transitionPeyPushOperation(
            payment.pushOperationState,
            "request_sent",
            payment,
          ),
          providerRequestStartedAt: requestStartedAt,
          updatedAt: requestStartedAt,
        },
        undefined,
        [
          "providerCreationState",
          "pushOperationState",
          "providerRequestStartedAt",
          "updatedAt",
        ],
      ),
      store.writeDocument(
        INVENTORY_RESERVATIONS,
        paymentId,
        {
          status: "provider_creation_in_flight",
          updatedAt: requestStartedAt,
        },
        undefined,
        ["status", "updatedAt"],
      ),
    ]);

    let providerAccepted = false;
    let providerCreated:
      | { transactionId?: string; codiId?: string }
      | undefined;

    try {
      const created = await PeyClient.fromEnv(env).createCodiPush({
        amount: chargeAmount,
        phoneNumber,
        concept: `DMX ${paymentId.slice(0, 32)}`,
        expiration: 600,
        numRef: String((digits[0] % 9_999_999) + 1),
        bankAccountId: String(account.bankAccountId),
        metadata: {
          digitalizandoPaymentId: paymentId,
          businessId,
        },
      });

      providerCreated = created;
      providerAccepted = true;

      if (!created.transactionId || !created.codiId) {
        throw new PeyApiError(
          502,
          "PEY_INVALID_RESPONSE",
          "Pey no devolvió las referencias requeridas para CoDi Push.",
        );
      }

      const updated = {
        ...payment,
        providerReference: created.transactionId,
        pushTransactionId: created.transactionId,
        pushCodiId: created.codiId,
        status: "pending" as PaymentStatus,
        providerCreationState: "accepted_persisted",
        pushOperationState: transitionPeyPushOperation(
          "request_sent",
          "push_confirmed",
          payment,
        ),
        providerRequestStartedAt: requestStartedAt,
        updatedAt: nowIso(),
      };

      const refId = `pn_${await sha256Hex(created.transactionId)}`;

      await commitWrites(store, [
        store.writeDocument(PAYMENTS, paymentId, updated),
        store.writeDocument(
          PEY_REFS,
          refId,
          {
            paymentId,
            businessId,
            ownerId: claims.sub,
            providerResourceType: "codi_push",
            providerReference: created.transactionId,
            codiId: created.codiId,
            bankAccountId: account.bankAccountId,
            createdAt,
          },
          { exists: false },
        ),
        store.writeDocument(
          INVENTORY_RESERVATIONS,
          paymentId,
          {
            status: "active",
            providerReference: created.transactionId,
            updatedAt: new Date(),
          },
          undefined,
          ["status", "providerReference", "updatedAt"],
        ),
        store.writeDocument(
          PAYMENT_EVENTS,
          `pey_push_accepted_${paymentId}`,
          {
            eventId: `pey_push_accepted_${paymentId}`,
            businessId,
            paymentId,
            provider: "pey",
            providerReference: created.transactionId,
            type: "push_creation_accepted",
            createdAt: new Date(),
          },
          { exists: false },
        ),
      ]);

      return json(201, { data: publicPayment(updated) });
    } catch (cause) {
      const rejected = !providerAccepted && definitivePeyRejection(cause);

      const updated = {
        ...payment,
        ...(providerCreated?.transactionId
          ? {
              providerReference: providerCreated.transactionId,
              pushTransactionId: providerCreated.transactionId,
              pushCodiId: providerCreated.codiId ?? null,
            }
          : {}),
        providerCreationState: rejected ? "rejected" : "result_unknown",
        pushOperationState: rejected
          ? transitionPeyPushOperation("request_sent", "rejected", payment)
          : transitionPeyPushOperation(
              "request_sent",
              providerCreated?.transactionId
                ? "provider_reference_recovered"
                : "result_unknown",
              payment,
            ),
        status: rejected
          ? ("failed" as PaymentStatus)
          : ("processing" as PaymentStatus),
        fulfillmentStatus: rejected ? "not_created" : "provider_result_unknown",
        manualReviewRequired: !rejected,
        reconciliationStatus: rejected
          ? null
          : "manual_provider_reconciliation_required",
        statusMessage: rejected
          ? "Pey rechazó la notificación CoDi Push."
          : "No se pudo confirmar o guardar el resultado de CoDi Push. No vuelvas a enviar la solicitud; requiere conciliación con Pey.",
        providerRequestStartedAt: requestStartedAt,
        updatedAt: nowIso(),
      };

      if (rejected) {
        await releasePaymentReservation(
          store,
          paymentId,
          "failed",
          updated,
        ).catch(() => undefined);
        return fail(422, "PEY_PUSH_CREATE_FAILED", updated.statusMessage);
      }

      const recoveryWrites: Record<string, unknown>[] = [
        store.writeDocument(PAYMENTS, paymentId, updated),
        store.writeDocument(
          INVENTORY_RESERVATIONS,
          paymentId,
          {
            status: "provider_result_unknown",
            ...(providerCreated?.transactionId
              ? { providerReference: providerCreated.transactionId }
              : {}),
            updatedAt: new Date(),
          },
          undefined,
          [
            "status",
            ...(providerCreated?.transactionId ? ["providerReference"] : []),
            "updatedAt",
          ],
        ),
        store.writeDocument(
          PAYMENT_EVENTS,
          `pey_push_unknown_${paymentId}`,
          {
            eventId: `pey_push_unknown_${paymentId}`,
            businessId,
            paymentId,
            provider: "pey",
            type: "push_creation_result_unknown",
            manualReviewRequired: true,
            createdAt: new Date(),
          },
          { exists: false },
        ),
      ];

      if (providerCreated?.transactionId) {
        recoveryWrites.push(
          store.writeDocument(
            PEY_REFS,
            `pn_${await sha256Hex(providerCreated.transactionId)}`,
            {
              paymentId,
              businessId,
              ownerId: claims.sub,
              providerResourceType: "codi_push",
              providerReference: providerCreated.transactionId,
              codiId: providerCreated.codiId ?? null,
              bankAccountId: account.bankAccountId,
              createdAt,
            },
          ),
        );
      }

      await commitWrites(store, recoveryWrites).catch(() => undefined);

      return json(502, {
        error: {
          code: "PEY_PUSH_RESULT_UNKNOWN",
          message: updated.statusMessage,
        },
        data: {
          paymentId,
          providerReference: providerCreated?.transactionId ?? null,
          status: updated.status,
          manualReviewRequired: true,
        },
      });
    }
  } catch (cause) {
    return routeError(cause);
  }
}

function publicPayment(payment: Record<string, unknown>) {
  const {
    ownerId,
    idempotencyKeyHash,
    requestFingerprint,
    saleSnapshot,
    bankAccountId,
    ...visible
  } = payment;
  void ownerId;
  void idempotencyKeyHash;
  void requestFingerprint;
  void saleSnapshot;
  void bankAccountId;
  if (visible.flow === "pey_qr") {
    const requestStarted =
      typeof visible.providerRequestStartedAt === "string"
        ? Date.parse(visible.providerRequestStartedAt)
        : NaN;
    const oldRequestIsUncertain =
      ["requesting", "result_unknown"].includes(
        String(visible.providerCreationState),
      ) &&
      ["request_sent", "result_unknown", undefined].includes(
        visible.qrOperationState as string | undefined,
      ) &&
      Number.isFinite(requestStarted) &&
      Date.now() - requestStarted >= 15 * 60_000;
    if (oldRequestIsUncertain) {
      visible.qrOperationState = "manual_intervention_required";
      visible.manualReviewRequired = true;
      visible.reconciliationStatus = "manual_provider_reconciliation_required";
      visible.statusMessage =
        "La solicitud al proveedor sigue sin confirmación durable. La reserva se mantiene hasta verificar la operación con Pey.";
    }
  }
  return visible;
}

/** Releases an unfulfilled stock hold exactly once. Called by the authorized
 * payment poll after its expiry and after a definitive provider rejection. */
async function releasePaymentReservation(
  store: FirestoreAdmin,
  paymentId: string,
  finalStatus: "expired" | "failed",
  paymentPatch?: Record<string, unknown>,
) {
  const transaction = await store.beginTransaction();
  try {
    const payment = await store.get(PAYMENTS, paymentId, transaction);
    const reservation = await store.get(
      INVENTORY_RESERVATIONS,
      paymentId,
      transaction,
    );
    if (!payment)
      throw new PosError(
        404,
        "PAYMENT_NOT_FOUND",
        "No se encontró la solicitud de pago.",
      );
    // A timeout after a provider request is not proof that no QR exists. Keep
    // its reservation and financial state untouched until reconciliation.
    if (
      payment.providerCreationState === "result_unknown" ||
      payment.fulfillmentStatus === "provider_result_unknown" ||
      reservation?.status === "provider_result_unknown"
    ) {
      await store.rollback(transaction);
      return payment;
    }
    if (
      finalStatus === "expired" &&
      reservation &&
      Date.parse(String(reservation.expiresAt ?? "")) > Date.now()
    ) {
      await store.rollback(transaction);
      return payment;
    }
    if (
      ["paid", "overpaid"].includes(String(payment.status)) &&
      payment.saleId
    ) {
      await store.rollback(transaction);
      return payment;
    }
    const canRelease =
      reservation?.status === "active" ||
      (finalStatus === "failed" &&
        reservation?.status === "provider_creation_in_flight");
    if (
      !reservation ||
      !canRelease ||
      (finalStatus === "expired" && reservation.status !== "active")
    ) {
      await store.rollback(transaction);
      return payment;
    }
    const items = Array.isArray(reservation.items)
      ? (reservation.items as Record<string, unknown>[])
      : [];
    const products = await Promise.all(
      items.map((item) =>
        store.get("products", String(item.productId), transaction),
      ),
    );
    const now = new Date();
    const writes: Record<string, unknown>[] = [
      store.writeDocument(
        INVENTORY_RESERVATIONS,
        paymentId,
        { status: finalStatus, releasedAt: now, updatedAt: now },
        undefined,
        ["status", "releasedAt", "updatedAt"],
      ),
      store.writeDocument(
        PAYMENTS,
        paymentId,
        { ...documentFields(payment), ...(paymentPatch ?? {}), updatedAt: now },
        undefined,
      ),
    ];
    for (const [index, item] of items.entries()) {
      const product = products[index];
      const quantity = Number(item.quantity);
      const reservedStock = Number(product?.reservedStock ?? 0);
      if (
        !product ||
        product.businessId !== reservation.businessId ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        !Number.isInteger(reservedStock) ||
        reservedStock < quantity
      ) {
        throw new PosError(
          409,
          "RESERVATION_INTEGRITY_ERROR",
          "No se pudo liberar la reserva de inventario de forma segura.",
        );
      }
      writes.push(
        store.writeDocument(
          "products",
          String(item.productId),
          { reservedStock: reservedStock - quantity, updatedAt: now },
          undefined,
          ["reservedStock", "updatedAt"],
        ),
      );
    }
    await store.commit(transaction, writes);
    return {
      ...documentFields(payment),
      ...(paymentPatch ?? {}),
      updatedAt: now,
    };
  } catch (cause) {
    await store.rollback(transaction);
    throw cause;
  }
}

/** Cloudflare scheduled-event worker: bounded, idempotent release of expired
 * reservations. The payment remains financially auditable; no provider call is made. */
export async function expireDueInventoryReservations(env: Env) {
  const store = new FirestoreAdmin(env);
  const due = await store.queryExpiredReservations(
    new Date().toISOString(),
    200,
  );
  let released = 0;
  released += await expireDueMarketplaceOrders(env, due);
  for (const reservation of due) {
    if (reservation.reservationType === "marketplace_order") continue;
    const paymentId =
      typeof reservation.paymentId === "string" ? reservation.paymentId : "";
    if (!isId(paymentId)) continue;
    const payment = await store.get(PAYMENTS, paymentId);
    if (
      !payment ||
      payment.providerCreationState === "result_unknown" ||
      payment.fulfillmentStatus === "provider_result_unknown" ||
      !["pending", "processing", "partially_paid"].includes(
        String(payment.status),
      )
    )
      continue;
    const expired = {
      ...documentFields(payment),
      status: "expired" as PaymentStatus,
      fulfillmentStatus: "expired",
      updatedAt: nowIso(),
    };
    const before = await store.get(INVENTORY_RESERVATIONS, paymentId);
    if (
      before?.status !== "active" ||
      Date.parse(String(before.expiresAt ?? "")) > Date.now()
    )
      continue;
    await releasePaymentReservation(store, paymentId, "expired", expired);
    released++;
  }
  let uncertainty:
    | {
        staleCount: number;
        missingProviderReferenceCount: number;
        oldestPendingSeconds: number;
        unmatchedWebhookCount: number;
      }
    | undefined;
  try {
    const threshold = new Date(Date.now() - 15 * 60_000).toISOString();
    const stale = await store.queryStalePeyReservations(threshold, 100);
    let missingProviderReferenceCount = 0;
    let oldestPendingSeconds = 0;
    for (const reservation of stale) {
      const updatedAt = Date.parse(
        String(reservation.updatedAt ?? reservation.createdAt ?? ""),
      );
      if (Number.isFinite(updatedAt))
        oldestPendingSeconds = Math.max(
          oldestPendingSeconds,
          Math.floor((Date.now() - updatedAt) / 1000),
        );
      if (
        typeof reservation.providerReference !== "string" ||
        !reservation.providerReference
      )
        missingProviderReferenceCount++;
    }
    const unmatchedEvents = await store.findByField(
      PAYMENT_EVENTS,
      "type",
      "unmatched_codi_qr_webhook",
      { limit: 100 },
    );
    uncertainty = {
      staleCount: stale.length,
      missingProviderReferenceCount,
      oldestPendingSeconds,
      unmatchedWebhookCount: unmatchedEvents.filter(
        (event) => event.reconciliationStatus === "unmatched_reference",
      ).length,
    };
    if (uncertainty.staleCount || uncertainty.unmatchedWebhookCount) {
      // Aggregate-only telemetry. Never log business IDs, payment IDs, payloads,
      // account IDs, tokens, or provider secrets.
      console.warn("Pey QR reconciliation backlog", uncertainty);
    }
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "PEY_RECONCILIATION_MONITOR_FAILED";
    console.error("Pey reconciliation monitor failed", { code });
  }
  return { scanned: due.length, released, uncertainty };
}

async function listPayments(
  request: Request,
  env: Env,
  claims: AuthClaims,
  businessId: string,
  paymentId?: string,
) {
  const store = new FirestoreAdmin(env);
  try {
    await authorizeBusiness(store, businessId, claims.sub);
    if (request.method !== "GET")
      return fail(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    if (paymentId) {
      if (!isId(paymentId))
        throw new PosError(
          400,
          "INVALID_PAYMENT_ID",
          "El identificador del pago no es válido.",
        );
      const payment = await store.get(PAYMENTS, paymentId);
      if (!payment || payment.businessId !== businessId)
        return fail(
          404,
          "PAYMENT_NOT_FOUND",
          "No se encontró el pago en este negocio.",
        );
      if (
        payment.providerCreationState !== "result_unknown" &&
        payment.fulfillmentStatus !== "provider_result_unknown" &&
        ["pending", "processing", "partially_paid"].includes(
          String(payment.status),
        ) &&
        typeof payment.expiresAt === "string" &&
        Date.parse(payment.expiresAt) <= Date.now()
      ) {
        const expired = {
          ...documentFields(payment),
          status: "expired" as PaymentStatus,
          fulfillmentStatus: "expired",
          updatedAt: nowIso(),
        };
        const released = await releasePaymentReservation(
          store,
          paymentId,
          "expired",
          expired,
        );
        return json(200, { data: publicPayment(released) });
      }
      return json(200, { data: publicPayment(payment) });
    }
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? 50);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new PosError(
        400,
        "INVALID_LIMIT",
        "limit debe estar entre 1 y 100.",
      );
    const payments = await store.query(PAYMENTS, businessId, { limit });
    return json(200, { data: payments.map(publicPayment) });
  } catch (cause) {
    return routeError(cause);
  }
}

async function paymentEvents(
  request: Request,
  env: Env,
  claims: AuthClaims,
  businessId: string,
  paymentId: string | undefined,
) {
  const store = new FirestoreAdmin(env);
  try {
    if (request.method !== "GET")
      return fail(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    if (!isId(businessId) || !paymentId || !isId(paymentId))
      throw new PosError(
        400,
        "INVALID_PAYMENT_ID",
        "El identificador del pago no es válido.",
      );
    await authorizeBusiness(store, businessId, claims.sub);
    const payment = await store.get(PAYMENTS, paymentId);
    if (!payment || payment.businessId !== businessId)
      return fail(
        404,
        "PAYMENT_NOT_FOUND",
        "No se encontró el pago en este negocio.",
      );
    const [events, transactions] = await Promise.all([
      store.query(PAYMENT_EVENTS, businessId, { limit: 100, paymentId }),
      store.query(PAYMENT_TRANSACTIONS, businessId, { limit: 100, paymentId }),
    ]);
    const visibleEventFields = new Set([
      "eventId",
      "businessId",
      "paymentId",
      "provider",
      "providerType",
      "providerEventId",
      "transactionId",
      "type",
      "amountMinor",
      "currency",
      "status",
      "codiStatus",
      "createdAt",
      "providerReference",
      "resourceType",
      "providerStatus",
      "reconciliationStatus",
      "clientReferenceId",
    ]);
    const visibleTransactionFields = new Set([
      "transactionId",
      "paymentId",
      "businessId",
      "provider",
      "providerReference",
      "amountMinor",
      "currency",
      "status",
      "paymentMethod",
      "datePaid",
      "createdAt",
    ]);
    const safeRows = (rows: Record<string, unknown>[], allowed: Set<string>) =>
      rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).filter(([key]) => allowed.has(key)),
        ),
      );
    return json(200, {
      data: {
        events: safeRows(events, visibleEventFields),
        transactions: safeRows(transactions, visibleTransactionFields),
      },
    });
  } catch (cause) {
    return routeError(cause);
  }
}

async function reconcilePeyPayment(
  request: Request,
  env: Env,
  claims: AuthClaims,
  businessId: string,
  paymentId: string | undefined,
) {
  const store = new FirestoreAdmin(env);
  try {
    if (request.method !== "POST")
      return fail(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    if (!paymentId || !isId(paymentId))
      throw new PosError(
        400,
        "INVALID_PAYMENT_ID",
        "El identificador del pago no es válido.",
      );
    await authorizeBusiness(store, businessId, claims.sub);
    const payment = await store.get(PAYMENTS, paymentId);
    if (!payment || payment.businessId !== businessId)
      return fail(
        404,
        "PAYMENT_NOT_FOUND",
        "No se encontró el pago en este negocio.",
      );
const flow =
  payment.flow === "pey_qr" || payment.flow === "pey_push"
    ? payment.flow
    : undefined;

if (!flow) {
  return fail(
    409,
    "PAYMENT_RECONCILIATION_UNAVAILABLE",
    "Esta operación no corresponde a un pago Pey compatible.",
  );
}

const providerReference =
  flow === "pey_qr"
    ? payment.providerReference
    : (payment.pushTransactionId ?? payment.providerReference);

const operationState = String(
  (flow === "pey_qr" ? payment.qrOperationState : payment.pushOperationState) ??
    "",
);

if (typeof providerReference !== "string" || !providerReference) {
  const possiblySent =
    payment.providerCreationState === "result_unknown" ||
    payment.providerCreationState === "requesting" ||
    operationState === "request_sent" ||
    operationState === "result_unknown" ||
    (flow === "pey_push" && operationState === "provider_reference_recovered");

  if (!possiblySent) {
    return fail(
      409,
      "PAYMENT_RECONCILIATION_UNAVAILABLE",
      "Esta operación no tiene una referencia de Pey que pueda consultarse.",
    );
  }

  const reviewedAt = nowIso();
  const reviewEventId = `pey_manual_review_${paymentId}`;

  const operationUpdate =
    flow === "pey_qr"
      ? {
          qrOperationState: transitionPeyOperation(
            payment.qrOperationState,
            "manual_intervention_required",
            payment,
          ),
        }
      : {
          pushOperationState: transitionPeyPushOperation(
            payment.pushOperationState,
            "manual_intervention_required",
            payment,
          ),
        };

  const operationField =
    flow === "pey_qr" ? "qrOperationState" : "pushOperationState";

  const writes = [
    store.writeDocument(
      PAYMENTS,
      paymentId,
      {
        manualReviewRequired: true,
        ...operationUpdate,
        reconciliationStatus: "manual_provider_reconciliation_required",
        lastReconciliationRequestedAt: reviewedAt,
        updatedAt: reviewedAt,
      },
      undefined,
      [
        "manualReviewRequired",
        operationField,
        "reconciliationStatus",
        "lastReconciliationRequestedAt",
        "updatedAt",
      ],
    ),
  ];

  if (!(await store.get(PAYMENT_EVENTS, reviewEventId))) {
    writes.push(
      store.writeDocument(
        PAYMENT_EVENTS,
        reviewEventId,
        {
          eventId: reviewEventId,
          businessId,
          paymentId,
          provider: "pey",
          type: "manual_provider_reconciliation_requested",
          correlationId: payment.providerCorrelationId ?? paymentId,
          createdAt: reviewedAt,
        },
        { exists: false },
      ),
      store.writeDocument(
        "auditLogs",
        `pey_manual_review_${paymentId}`,
        {
          actorId: claims.sub,
          businessId,
          action:
            flow === "pey_qr"
              ? "pey_qr_manual_reconciliation_requested"
              : "pey_push_manual_reconciliation_requested",
          targetId: paymentId,
          correlationId: payment.providerCorrelationId ?? paymentId,
          createdAt: reviewedAt,
        },
        { exists: false },
      ),
    );
  }

  await commitWrites(store, writes);

  return json(202, {
    data: publicPayment({
      ...payment,
      ...operationUpdate,
      manualReviewRequired: true,
      reconciliationStatus: "manual_provider_reconciliation_required",
      lastReconciliationRequestedAt: reviewedAt,
    }),
    reconciliation: "manual_review_required",
  });
}
    // Persist the attempt before querying the provider. A crash here leaves an
    // observable pending reconciliation, never a second QR creation attempt.
    const requestedAt = nowIso();
    const attemptTx = await store.beginTransaction();
    try {
      const latest = await store.get(PAYMENTS, paymentId, attemptTx);
      if (!latest || latest.businessId !== businessId) {
        await store.rollback(attemptTx);
        return fail(
          404,
          "PAYMENT_NOT_FOUND",
          "No se encontró el pago en este negocio.",
        );
      }
      if (
        [
          "paid",
          "overpaid",
          "failed",
          "expired",
          "cancelled",
          "refunded",
        ].includes(String(latest.status))
      ) {
        await store.rollback(attemptTx);
        return json(200, {
          data: publicPayment(latest),
          reconciliation: "already_final",
        });
      }
const nextAttempt = Number(latest.reconciliationAttemptCount ?? 0) + 1;

const operationStateUpdate =
  flow === "pey_qr"
    ? {
        qrOperationState: transitionPeyOperation(
          latest.qrOperationState,
          "reconciliation_pending",
          latest,
        ),
      }
    : {
        pushOperationState: transitionPeyPushOperation(
          latest.pushOperationState,
          "reconciliation_pending",
          latest,
        ),
      };

const operationField =
  flow === "pey_qr" ? "qrOperationState" : "pushOperationState";

const latestProviderReference =
  flow === "pey_qr"
    ? latest.providerReference
    : (latest.pushTransactionId ?? latest.providerReference);
      await store.commit(attemptTx, [
        store.writeDocument(
          PAYMENTS,
          paymentId,
          {
            ...operationStateUpdate,
            manualReviewRequired: false,
            reconciliationStatus: "provider_query_pending",
            reconciliationAttemptCount: nextAttempt,
            lastReconciliationRequestedAt: requestedAt,
            updatedAt: requestedAt,
          },
          undefined,
          [
            operationField,
            "manualReviewRequired",
            "reconciliationStatus",
            "reconciliationAttemptCount",
            "lastReconciliationRequestedAt",
            "updatedAt",
          ],
        ),
        store.writeDocument(
          PAYMENT_EVENTS,
          `pey_reconcile_${paymentId}_${nextAttempt}`,
          {
            eventId: `pey_reconcile_${paymentId}_${nextAttempt}`,
            businessId,
            paymentId,
            provider: "pey",
            type: "provider_reconciliation_started",
            providerReference: latestProviderReference,
            attempt: nextAttempt,
            createdAt: requestedAt,
          },
          { exists: false },
        ),
      ]);
    } catch (error) {
      await store.rollback(attemptTx);
      throw error;
    }
const provider = PeyClient.fromEnv(env);

let nextToken =
  flow === "pey_qr" && typeof payment.reconciliationNextToken === "string"
    ? payment.reconciliationNextToken
    : undefined;

let pages = 0;
let processed = 0;

if (flow === "pey_qr") {
  do {
    const page = await provider.getCodiQrTransactions(
      String(providerReference),
      nextToken,
    );

    for (const transaction of page.items) {
      if (transaction.status !== "PAID" || typeof transaction.id !== "string") {
        continue;
      }

      const authoritative = (await provider.getTransaction(
        transaction.id,
      )) as unknown as PeyQrTransaction;

      await applyVerifiedPeyTransaction(
        store,
        transaction.id,
        {
          codiQrId: providerReference,
          bankAccountId: payment.bankAccountId,
          transactionId: transaction.id,
          amount: transaction.amount,
        },
        authoritative,
        "pey_qr",
        "poll",
        paymentId,
      );

      processed++;
    }

    nextToken = page.nextToken ?? undefined;
    pages++;
  } while (nextToken && pages < 5);
} else {
  // Push ya tiene una transacción creada: únicamente consultamos su estado.
  const authoritative = (await provider.getTransaction(
    String(providerReference),
  )) as unknown as PeyQrTransaction;

  if (authoritative.status === "PAID") {
    await applyVerifiedPeyTransaction(
      store,
      String(providerReference),
      {
        transactionId: String(providerReference),
        bankAccountId: payment.bankAccountId,
        amount: authoritative.amount,
      },
      authoritative,
      "pey_push",
      "poll",
      paymentId,
    );

    processed++;
  }
}
    const reconciledAt = nowIso();
    const finishTx = await store.beginTransaction();
    let latest: Record<string, unknown> | undefined;
    let durable: Record<string, unknown>;
    try {
      latest = await store.get(PAYMENTS, paymentId, finishTx);
      if (!latest || latest.businessId !== businessId) {
        await store.rollback(finishTx);
        return fail(
          404,
          "PAYMENT_NOT_FOUND",
          "No se encontró el pago después de consultar Pey.",
        );
      }
const requiresManualReview =
  [
    "late_payment_review",
    "inventory_conflict",
    "test_payment_inventory_review",
    "test_payment_overpaid_review",
  ].includes(String(latest.fulfillmentStatus)) || latest.status === "overpaid";

const fulfillmentCompleted =
  Boolean(latest.saleId) ||
  ["completed", "test_payment_completed"].includes(
    String(latest.fulfillmentStatus),
  );

const operationStateUpdate =
  flow === "pey_qr"
    ? {
        qrOperationState: transitionPeyOperation(
          latest.qrOperationState,
          requiresManualReview
            ? "manual_intervention_required"
            : fulfillmentCompleted
              ? "resolved"
              : Number(latest.receivedAmountMinor ?? 0) > 0
                ? "payment_received"
                : "qr_confirmed",
          latest,
        ),
      }
    : {
        pushOperationState: transitionPeyPushOperation(
          latest.pushOperationState,
          requiresManualReview
            ? "manual_intervention_required"
            : fulfillmentCompleted
              ? "resolved"
              : Number(latest.receivedAmountMinor ?? 0) > 0
                ? "payment_received"
                : "reconciliation_pending",
          latest,
        ),
      };

durable = {
  ...(flow === "pey_qr" ? { reconciliationNextToken: nextToken ?? null } : {}),
  lastReconciledAt: reconciledAt,
  ...operationStateUpdate,
  reconciliationStatus:
    latest.reconciliationStatus === "overpayment_review"
      ? "overpayment_review"
      : "reconciled",
  manualReviewRequired: requiresManualReview,
  updatedAt: reconciledAt,
};
      await store.commit(finishTx, [
        store.writeDocument(
          PAYMENTS,
          paymentId,
          durable,
          undefined,
          Object.keys(durable),
        ),
      ]);
    } catch (error) {
      await store.rollback(finishTx);
      throw error;
    }
    return json(200, {
      data: publicPayment({ ...latest, ...durable }),
      processedTransactions: processed,
      moreTransactions: Boolean(nextToken),
    });
  } catch (cause) {
    // Leave the durable pending state visible and record only a sanitized code.
    try {
      const current = await store.get(PAYMENTS, paymentId ?? "");
const currentOperationPending =
  current?.flow === "pey_qr"
    ? current.qrOperationState === "reconciliation_pending"
    : current?.flow === "pey_push"
      ? current.pushOperationState === "reconciliation_pending"
      : false;

if (
  current?.businessId === businessId &&
  currentOperationPending
)  {
        await commitWrites(store, [
          store.writeDocument(
            PAYMENTS,
            String(paymentId),
            {
              reconciliationStatus: "provider_query_failed_retryable",
              lastReconciliationErrorCode:
                cause instanceof PeyApiError
                  ? "PEY_QUERY_FAILED"
                  : "RECONCILIATION_FAILED",
              updatedAt: nowIso(),
            },
            undefined,
            [
              "reconciliationStatus",
              "lastReconciliationErrorCode",
              "updatedAt",
            ],
          ),
        ]);
      }
    } catch {
      /* Do not obscure the original reconciliation failure. */
    }
    return routeError(cause);
  }
}

function webhookStatus(
  payment: Record<string, unknown>,
  receivedAmountMinor: number,
): PaymentStatus {
  const expected = Number(payment.expectedAmountMinor ?? 0);
  if (receivedAmountMinor > expected) return "overpaid";
  if (receivedAmountMinor >= expected) return "paid";
  if (receivedAmountMinor > 0) return "partially_paid";
  return "pending";
}


async function applyVerifiedPeyTransaction(
  store: FirestoreAdmin,
  webhookId: string,
  payload: Record<string, unknown>,
  tx: PeyQrTransaction,
  flow: "pey_qr" | "pey_push",
  providerType: "webhook" | "poll",
  paymentIdHint?: string,
) {
  const transactionId = clean(payload.transactionId ?? tx.id, 100);
  const accountId = clean(payload.bankAccountId, 100);

  const resourceId =
    flow === "pey_qr"
      ? clean(payload.codiQrId ?? payload.payableId, 100)
      : transactionId;

  const qrId = flow === "pey_qr" ? resourceId : transactionId;

  const expectedResourceType = flow === "pey_qr" ? "codi_qr" : "codi_push";

  const expectedPayableType = flow === "pey_qr" ? "API_CODI_QR" : "API_CODI_PN";

  const eventType =
    flow === "pey_qr" ? "codi.qr.payment_received" : "codi.pn.payment_received";

  if (!resourceId || !transactionId || (flow === "pey_push" && !accountId)) {
    throw new PosError(
      400,
      "INVALID_PROVIDER_EVENT",
      "El evento de pago no contiene sus referencias requeridas.",
    );
  }

  const refId = `${flow === "pey_qr" ? "qr" : "pn"}_${await sha256Hex(resourceId)}`;

  const reference = await store.get(PEY_REFS, refId);

  if (!reference || (paymentIdHint && reference.paymentId !== paymentIdHint)) {
    throw new PosError(
      404,
      "PAYMENT_REFERENCE_NOT_FOUND",
      "El pago no corresponde a una solicitud registrada.",
    );
  }

  if (
    (accountId && reference.bankAccountId !== accountId) ||
    reference.providerResourceType !== expectedResourceType ||
    reference.providerReference !== qrId
  ) {
    throw new PosError(
      409,
      "PAYMENT_ACCOUNT_MISMATCH",
      "La referencia o cuenta destino no coincide con el pago registrado.",
    );
  }

  const paymentId = String(reference.paymentId);
  const payment = await store.get(PAYMENTS, paymentId);

  const paymentReferenceMatches =
    flow === "pey_qr"
      ? payment?.providerReference === resourceId
      : payment?.pushTransactionId === transactionId &&
        Boolean(clean(payment?.pushCodiId, 100));

  if (
    !payment ||
    payment.flow !== flow ||
    !paymentReferenceMatches ||
    payment.businessId !== reference.businessId ||
    (accountId && payment.bankAccountId !== accountId)
  ) {
    throw new PosError(
      409,
      "PAYMENT_MAPPING_MISMATCH",
      "Las referencias del proveedor no coinciden con el pago registrado.",
    );
  }

  const paidAmount = minor(tx.amount);
  const eventAmount = minor(payload.amount ?? tx.amount);

  if (
    tx.id !== transactionId ||
    tx.status !== "PAID" ||
    tx.paymentMethod !== "CODI" ||
    !paidAmount ||
    eventAmount === undefined ||
    paidAmount !== eventAmount ||
    tx.payableType !== expectedPayableType ||
    (flow === "pey_qr" && tx.payableId !== resourceId) ||
    tx.currency !== "MXN"
  ) {
    throw new PosError(
      409,
      "PROVIDER_TRANSACTION_MISMATCH",
      "La transacción consultada en Pey no coincide con el evento firmado.",
    );
  }

  const eventDocId =
    providerType === "webhook"
      ? `wh_${await sha256Hex(webhookId)}`
      : `poll_${await sha256Hex(transactionId)}`;
  const transactionDocId = `txn_${await sha256Hex(transactionId)}`;
  const transactionToken = await store.beginTransaction();
  try {
    const existingEvent = await store.get(
      PAYMENT_EVENTS,
      eventDocId,
      transactionToken,
    );
    const existingTransaction = await store.get(
      PAYMENT_TRANSACTIONS,
      transactionDocId,
      transactionToken,
    );
    const latestPayment = await store.get(
      PAYMENTS,
      paymentId,
      transactionToken,
    );
    if (!latestPayment)
      throw new PosError(
        404,
        "PAYMENT_NOT_FOUND",
        "El pago dejó de estar disponible.",
      );
    const reservationRequired =
      latestPayment.inventoryReservationId === paymentId;
    const reservation = reservationRequired
      ? await store.get(INVENTORY_RESERVATIONS, paymentId, transactionToken)
      : undefined;
    if (existingEvent) {
      await store.rollback(transactionToken);
      return { duplicate: true, payment: latestPayment };
    }
    if (existingTransaction) {
      await store.commit(transactionToken, [
        store.writeDocument(
          PAYMENT_EVENTS,
          eventDocId,
          {
            eventId: eventDocId,
            businessId: payment.businessId,
            paymentId,
            provider: "pey",
            providerType,
            providerEventId: providerType === "webhook" ? webhookId : null,
            type: "duplicate_transaction_delivery",
            createdAt: nowIso(),
          },
          { exists: false },
        ),
      ]);
      return { duplicate: true, payment: latestPayment };
    }

    const amount = paidAmount;
    const received = Number(latestPayment.receivedAmountMinor ?? 0) + amount;
    const status = webhookStatus(latestPayment, received);
    const saleSnapshot = latestPayment.saleSnapshot as
      | Record<string, unknown>
      | undefined;
    const itemRows = Array.isArray(saleSnapshot?.items)
      ? (saleSnapshot.items as Record<string, unknown>[])
      : [];
    const productRows =
      status === "paid" || status === "overpaid"
        ? await Promise.all(
            itemRows.map((item) =>
              store.get("products", String(item.productId), transactionToken),
            ),
          )
        : [];
    const writes: Record<string, unknown>[] = [
      store.writeDocument(
        PAYMENT_TRANSACTIONS,
        transactionDocId,
        {
          transactionId,
          paymentId,
          businessId: payment.businessId,
          provider: "pey",
          providerReference: resourceId,
          amountMinor: amount,
          currency: "MXN",
          status: "paid",
          paymentMethod: "CODI",
          datePaid:
            typeof tx.datePaid === "number"
              ? new Date(tx.datePaid * 1000)
              : new Date(),
          createdAt: new Date(),
        },
        { exists: false },
      ),
      store.writeDocument(
        PAYMENT_EVENTS,
        eventDocId,
        {
          eventId: eventDocId,
          businessId: payment.businessId,
          paymentId,
          provider: "pey",
          providerType,
          providerEventId: providerType === "webhook" ? webhookId : null,
          transactionId,
          type: eventType,
          amountMinor: amount,
          status,
          createdAt: new Date(),
        },
        { exists: false },
      ),
    ];
    let fulfillmentStatus = String(
      latestPayment.fulfillmentStatus ?? "awaiting_payment",
    );
    let saleId = latestPayment.saleId
      ? String(latestPayment.saleId)
      : undefined;
    if ((status === "paid" || status === "overpaid") && !saleId) {
      if (latestPayment.testMode === true) {
        const testPaidAt =
          typeof tx.datePaid === "number"
            ? new Date(tx.datePaid * 1000)
            : new Date();

        fulfillmentStatus =
          status === "overpaid"
            ? "test_payment_overpaid_review"
            : "test_payment_completed";

        if (reservationRequired) {
          const reservationStatus = String(reservation?.status ?? "");

          const releasableStatuses = [
            "active",
            "provider_result_unknown",
            "provider_creation_in_flight",
          ];

          if (!reservation) {
            fulfillmentStatus = "test_payment_inventory_review";
          } else if (releasableStatuses.includes(reservationStatus)) {
            const reservationItems = Array.isArray(reservation.items)
              ? (reservation.items as Record<string, unknown>[])
              : [];

            const reservedProducts = await Promise.all(
              reservationItems.map((item) =>
                store.get("products", String(item.productId), transactionToken),
              ),
            );

            const canRelease =
              reservationItems.length > 0 &&
              reservationItems.every((item, index) => {
                const product = reservedProducts[index];
                const quantity = Number(item.quantity);
                const reservedStock = Number(product?.reservedStock ?? 0);

                return (
                  product &&
                  product.businessId === latestPayment.businessId &&
                  Number.isInteger(quantity) &&
                  quantity > 0 &&
                  Number.isInteger(reservedStock) &&
                  reservedStock >= quantity
                );
              });

            if (!canRelease) {
              fulfillmentStatus = "test_payment_inventory_review";
            } else {
              for (const [index, item] of reservationItems.entries()) {
                const product = reservedProducts[index]!;
                const quantity = Number(item.quantity);
                const reservedStock = Number(product.reservedStock ?? 0);

                writes.push(
                  store.writeDocument(
                    "products",
                    String(item.productId),
                    {
                      reservedStock: reservedStock - quantity,
                      updatedAt: testPaidAt,
                    },
                    undefined,
                    ["reservedStock", "updatedAt"],
                  ),
                );
              }

              writes.push(
                store.writeDocument(
                  INVENTORY_RESERVATIONS,
                  paymentId,
                  {
                    status: "released_test_payment",
                    releasedAt: testPaidAt,
                    updatedAt: testPaidAt,
                  },
                  undefined,
                  ["status", "releasedAt", "updatedAt"],
                ),
              );
            }
          } else if (
            !["expired", "failed", "released_test_payment"].includes(
              reservationStatus,
            )
          ) {
            fulfillmentStatus = "test_payment_inventory_review";
          }
          // An expired or failed reservation was already released.
        }
      } else {
        const paidAt =
          typeof tx.datePaid === "number"
            ? new Date(tx.datePaid * 1000)
            : new Date();
        const reservationUsable =
          !reservationRequired ||
          ([
            "active",
            "provider_result_unknown",
            "provider_creation_in_flight",
          ].includes(String(reservation?.status)) &&
            typeof reservation?.expiresAt === "string" &&
            Date.parse(String(reservation?.expiresAt)) >= paidAt.getTime());
        const allProductsAvailable =
          reservationUsable &&
          itemRows.every((item, index) => {
            const product = productRows[index];
            const stock = Number(product?.stock);
            const reservedStock = Number(product?.reservedStock ?? 0);
            return (
              product &&
              product.businessId === payment.businessId &&
              product.archived !== true &&
              product.available !== false &&
              Number.isInteger(stock) &&
              Number.isInteger(reservedStock) &&
              stock >= Number(item.quantity) &&
              (!reservationRequired || reservedStock >= Number(item.quantity))
            );
          });
        if (!allProductsAvailable) {
          fulfillmentStatus = reservationUsable
            ? "inventory_conflict"
            : "late_payment_review";
        } else {
          fulfillmentStatus = "completed";
          saleId = `pey_${paymentId}`;
          const sale = {
            saleId,
            folio: saleSnapshot?.folio,
            businessId: payment.businessId,
            createdBy: payment.createdBy,
            createdAt: paidAt,
            updatedAt: new Date(),
            paymentConfirmedAt: paidAt,
            paymentConfirmedBy: "pey_webhook",
            status: "completed",
            paymentMethod: flow === "pey_qr" ? "pey_qr" : "pey_push",
            paymentStatus: "paid",
            paymentId,
            items: itemRows,
            subtotal: saleSnapshot?.subtotal,
            discountPercent: saleSnapshot?.discountPercent,
            discount: saleSnapshot?.discount,
            tax: saleSnapshot?.tax,
            taxRate: saleSnapshot?.taxRate,
            total: saleSnapshot?.total,
            currency: "MXN",
            inventoryApplied: true,
          };
          writes.push(
            store.writeDocument(SALES, saleId, sale, { exists: false }),
          );
          const saleEventId = `pey_sale_${paymentId}`;
          writes.push(
            store.writeDocument(
              SALE_EVENTS,
              saleEventId,
              {
                eventId: saleEventId,
                saleId,
                paymentId,
                businessId: payment.businessId,
                actorId: payment.createdBy,
                type: "sale_completed",
                reason: "Pago Pey CoDi confirmado",
                amount: saleSnapshot?.total,
                createdAt: paidAt,
              },
              { exists: false },
            ),
          );
          for (const [index, item] of itemRows.entries()) {
            const product = productRows[index]!;
            const quantity = Number(item.quantity);
            const oldStock = Number(product.stock);
            const oldReservedStock = Number(product.reservedStock ?? 0);
            const movementId = `pey_${paymentId.slice(0, 24)}_${(await sha256Hex(String(item.productId))).slice(0, 12)}`;
            writes.push(
              store.writeDocument(
                "products",
                String(item.productId),
                {
                  stock: oldStock - quantity,
                  ...(reservationRequired
                    ? { reservedStock: oldReservedStock - quantity }
                    : {}),
                  lastMovementId: movementId,
                  updatedAt: new Date(),
                },
                undefined,
                [
                  "stock",
                  ...(reservationRequired ? ["reservedStock"] : []),
                  "lastMovementId",
                  "updatedAt",
                ],
              ),
            );
            writes.push(
              store.writeDocument(
                MOVEMENTS,
                movementId,
                {
                  movementId,
                  businessId: payment.businessId,
                  productId: item.productId,
                  actorId: payment.createdBy,
                  type: "sale",
                  oldStock,
                  newStock: oldStock - quantity,
                  quantityDelta: -quantity,
                  reason: `Venta POS Pey ${String(saleSnapshot?.folio ?? "")}`,
                  saleId,
                  paymentId,
                  createdAt: paidAt,
                },
                { exists: false },
              ),
            );
          }
          if (reservationRequired)
            writes.push(
              store.writeDocument(
                INVENTORY_RESERVATIONS,
                paymentId,
                { status: "consumed", consumedAt: paidAt, updatedAt: paidAt },
                undefined,
                ["status", "consumedAt", "updatedAt"],
              ),
            );
        }
      }
    }
const requiresManualReview =
  [
    "inventory_conflict",
    "late_payment_review",
    "test_payment_inventory_review",
    "test_payment_overpaid_review",
  ].includes(fulfillmentStatus) || status === "overpaid";

const fulfillmentCompleted = ["completed", "test_payment_completed"].includes(
  fulfillmentStatus,
);

const operationStateUpdate =
  flow === "pey_qr"
    ? {
        qrOperationState: transitionPeyOperation(
          latestPayment.qrOperationState,
          requiresManualReview
            ? "manual_intervention_required"
            : fulfillmentCompleted
              ? "resolved"
              : "payment_received",
          latestPayment,
        ),
      }
    : {
        pushOperationState: transitionPeyPushOperation(
          latestPayment.pushOperationState,
          requiresManualReview
            ? "manual_intervention_required"
            : fulfillmentCompleted
              ? "resolved"
              : "payment_received",
          latestPayment,
        ),
      };

const updatedPayment = {
  ...documentFields(latestPayment),
  receivedAmountMinor: received,
  status,
  fulfillmentStatus,
  saleId: saleId ?? null,
  lastTransactionId: transactionId,
  ...operationStateUpdate,
  manualReviewRequired: requiresManualReview,
  lastPaidAt:
    typeof tx.datePaid === "number" ? new Date(tx.datePaid * 1000) : new Date(),
  updatedAt: new Date(),
  ...(status === "overpaid"
    ? {
        reconciliationStatus: "overpayment_review",
        overpaidAmountMinor:
          received - Number(latestPayment.expectedAmountMinor),
      }
    : {}),
};
    writes.push(store.writeDocument(PAYMENTS, paymentId, updatedPayment));
    await store.commit(transactionToken, writes);
    // A previously unmatched, signed callback becomes linkable only after this
    // transaction has been independently fetched and verified with Pey.
    try {
      const unmatchedEventType =
        flow === "pey_qr"
          ? "unmatched_codi_qr_webhook"
          : "unmatched_codi_push_webhook";

      const orphaned = await store.findByField(
        PAYMENT_EVENTS,
        "type",
        unmatchedEventType,
        { limit: 100 },
      );

      const linked = orphaned.filter(
        (event) =>
          event.providerReference === resourceId &&
          event.transactionId === transactionId &&
          event.reconciliationStatus === "unmatched_reference",
      );

      if (linked.length) {
        await commitWrites(
          store,
          linked.map((event) =>
            store.writeDocument(
              PAYMENT_EVENTS,
              String(event.id),
              {
                businessId: payment.businessId,
                paymentId,
                reconciliationStatus: "matched_after_provider_verification",
                matchedAt: nowIso(),
              },
              undefined,
              ["businessId", "paymentId", "reconciliationStatus", "matchedAt"],
            ),
          ),
        );
      }
    } catch {
      /* Financial transaction is committed; leave event visible for later reconciliation. */
    }
    return { duplicate: false, payment: updatedPayment };
  } catch (cause) {
    await store.rollback(transactionToken);
    throw cause;
  }
}

async function peyWebhook(request: Request, env: Env) {
  if (request.method !== "POST")
    return fail(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
  if (!env.PEY_WEBHOOK_SECRET || !env.PEY_API_KEY_ID || !env.PEY_API_KEY)
    return fail(
      503,
      "PEY_WEBHOOK_NOT_CONFIGURED",
      "El webhook de Pey todavía no está configurado.",
    );
  let rawBody: Uint8Array | undefined;
  try {
    rawBody = await readBoundedBytes(request, 64 * 1024);
  } catch {
    return fail(400, "INVALID_WEBHOOK_BODY", "No se pudo leer el evento.");
  }
  if (!rawBody)
    return fail(
      413,
      "WEBHOOK_TOO_LARGE",
      "El evento excede el tamaño permitido.",
    );
  const signature = await verifyStandardWebhookSignature(
    rawBody,
    request.headers,
    env.PEY_WEBHOOK_SECRET,
  );
  if (!signature.valid || !signature.webhookId)
    return fail(
      401,
      "INVALID_WEBHOOK_SIGNATURE",
      "La firma del evento no es válida o está fuera de tiempo.",
    );
  let payload: Record<string, unknown>;
  try {
    const decodedBody = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: false,
    }).decode(rawBody);
    const parsed = JSON.parse(decodedBody) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error();
    payload = parsed as Record<string, unknown>;
  } catch {
    return fail(
      400,
      "INVALID_WEBHOOK_BODY",
      "El evento debe contener un objeto JSON válido.",
    );
  }
  if (payload.type === "bank.account.updated") {
    if (
      payload.ownerType !== "API_KEY" ||
      payload.ownerId !== env.PEY_API_KEY_ID ||
      payload.codiStatus !== "ACTIVE" ||
      typeof payload.bankAccountId !== "string"
    )
      return fail(
        401,
        "WEBHOOK_ACCOUNT_MISMATCH",
        "El evento no coincide con la cuenta de API autorizada.",
      );
    const store = new FirestoreAdmin(env);
    try {
      const eventId = `wh_${await sha256Hex(signature.webhookId)}`;
      const transaction = await store.beginTransaction();
      try {
        if (await store.get(PAYMENT_EVENTS, eventId, transaction)) {
          await store.rollback(transaction);
          return json(200, { accepted: true, duplicate: true });
        }
        const matches = await store.findByField(
          ACCOUNTS,
          "bankAccountId",
          payload.bankAccountId,
          { limit: 2, transaction },
        );
        if (matches.length !== 1 || matches[0].provider !== "pey")
          throw new PosError(
            409,
            "BANK_ACCOUNT_MAPPING_INVALID",
            "No se encontró una asociación única para la cuenta Pey.",
          );
        const account = matches[0];
        const businessId = String(account.businessId ?? "");
        const business = await store.get(BUSINESSES, businessId, transaction);
        if (
          !business ||
          business.ownerId !== account.ownerId ||
          account.bankAccountId !== payload.bankAccountId ||
          payload.name !== account.accountName ||
          payload.entity !== account.entity
        )
          throw new PosError(
            409,
            "BANK_ACCOUNT_MAPPING_INVALID",
            "La cuenta Pey no coincide con el negocio y titular que autorizaron el registro.",
          );
        await store.commit(transaction, [
          store.writeDocument(
            ACCOUNTS,
            businessId,
            {
              providerStatus: "ACTIVE",
              internalStatus: "linked",
              statusMessage: null,
              lastValidatedAt: new Date(),
              updatedAt: new Date(),
            },
            undefined,
            [
              "providerStatus",
              "internalStatus",
              "statusMessage",
              "lastValidatedAt",
              "updatedAt",
            ],
          ),
          store.writeDocument(
            PAYMENT_EVENTS,
            eventId,
            {
              eventId,
              businessId,
              provider: "pey",
              providerType: "webhook",
              providerEventId: signature.webhookId,
              type: "bank.account.updated",
              codiStatus: "ACTIVE",
              createdAt: new Date(),
            },
            { exists: false },
          ),
        ]);
      } catch (cause) {
        await store.rollback(transaction);
        throw cause;
      }
      return json(200, { accepted: true, duplicate: false });
    } catch (cause) {
      return routeError(cause);
    }
  }
  if (payload.apiKeyId !== env.PEY_API_KEY_ID)
    return fail(
      401,
      "WEBHOOK_API_KEY_MISMATCH",
      "El evento no corresponde a la API Key configurada.",
    );
  const isQrPaymentEvent = payload.type === "codi.qr.payment_received";

  const isPushPaymentEvent = payload.type === "codi.pn.payment_received";

  if (!isQrPaymentEvent && !isPushPaymentEvent) {
    if (payload.type !== "payment_link.status_updated")
      return json(202, { accepted: true, ignored: true });
    const paymentLinkId = clean(payload.paymentLinkId, 100);
    const providerStatus = clean(payload.status, 40).toLowerCase();
    if (
      !paymentLinkId ||
      !["pending", "processing", "paid"].includes(providerStatus)
    )
      return fail(
        400,
        "INVALID_PAYMENT_LINK_EVENT",
        "El evento de Payment Link no contiene referencias o estado válidos.",
      );
    const store = new FirestoreAdmin(env);
    try {
      const eventId = `wh_${await sha256Hex(signature.webhookId)}`;
      const transaction = await store.beginTransaction();
      try {
        if (await store.get(PAYMENT_EVENTS, eventId, transaction)) {
          await store.rollback(transaction);
          return json(200, {
            accepted: true,
            duplicate: true,
            reconciled: false,
          });
        }
        await store.commit(transaction, [
          store.writeDocument(
            PAYMENT_EVENTS,
            eventId,
            {
              eventId,
              provider: "pey",
              providerType: "webhook",
              providerEventId: signature.webhookId,
              resourceType: "payment_link",
              providerReference: paymentLinkId,
              providerStatus,
              clientReferenceId: clean(payload.clientReferenceId, 255),
              type: "payment_link.status_updated",
              reconciliationStatus: "unmatched_beneficiary_routing_unconfirmed",
              createdAt: new Date(),
            },
            { exists: false },
          ),
        ]);
      } catch (cause) {
        await store.rollback(transaction);
        throw cause;
      }
      return json(202, {
        accepted: true,
        duplicate: false,
        reconciled: false,
        reason: "PAYMENT_LINK_BENEFICIARY_ROUTING_UNCONFIRMED",
      });
    } catch (cause) {
      return routeError(cause);
    }
  }
  const store = new FirestoreAdmin(env);

  try {
    const flow: "pey_qr" | "pey_push" = isQrPaymentEvent
      ? "pey_qr"
      : "pey_push";

    const transactionId = clean(payload.transactionId, 100);

    // QR usa codiQrId; Push usa transactionId.
    const resourceId =
      flow === "pey_qr"
        ? clean(payload.codiQrId ?? payload.payableId, 100)
        : transactionId;

    if (!transactionId || !resourceId) {
      throw new PosError(
        400,
        "INVALID_PROVIDER_EVENT",
        "Faltan referencias de la transacción.",
      );
    }

    const providerTransaction = (await PeyClient.fromEnv(env).getTransaction(
      transactionId,
    )) as unknown as PeyQrTransaction & {
      payableType?: string;
      payableId?: string;
    };

    const referencePrefix = flow === "pey_qr" ? "qr" : "pn";

    const paymentReference = await store.get(
      PEY_REFS,
      `${referencePrefix}_${await sha256Hex(resourceId)}`,
    );

    if (!paymentReference) {
      // La transacción puede llegar antes de que se persista la referencia.
      // Se verifica con Pey y se guarda como evento pendiente, nunca como pago.
      const amountMinor = minor(providerTransaction.amount);
      const eventAmountMinor = minor(
        payload.amount ?? providerTransaction.amount,
      );
      const accountId = clean(payload.bankAccountId, 100);

      const expectedPayableType =
        flow === "pey_qr" ? "API_CODI_QR" : "API_CODI_PN";

      if (
        providerTransaction.id !== transactionId ||
        providerTransaction.status !== "PAID" ||
        providerTransaction.paymentMethod !== "CODI" ||
        providerTransaction.payableType !== expectedPayableType ||
        (flow === "pey_qr" && providerTransaction.payableId !== resourceId) ||
        providerTransaction.currency !== "MXN" ||
        (!accountId && flow === "pey_push") ||
        !amountMinor ||
        amountMinor !== eventAmountMinor
      ) {
        throw new PosError(
          409,
          "PROVIDER_TRANSACTION_MISMATCH",
          "La transacción consultada en Pey no coincide con el evento firmado.",
        );
      }

      const orphanId = `unmatched_${await sha256Hex(signature.webhookId)}`;
      const transaction = await store.beginTransaction();

      try {
        if (await store.get(PAYMENT_EVENTS, orphanId, transaction)) {
          await store.rollback(transaction);
          return json(202, {
            accepted: true,
            duplicate: true,
            reconciliation: "unmatched_reference",
          });
        }

        await store.commit(transaction, [
          store.writeDocument(
            PAYMENT_EVENTS,
            orphanId,
            {
              eventId: orphanId,
              provider: "pey",
              providerType: "webhook",
              providerEventId: signature.webhookId,
              type:
                flow === "pey_qr"
                  ? "unmatched_codi_qr_webhook"
                  : "unmatched_codi_push_webhook",
              providerReference: resourceId,
              transactionId,
              amountMinor,
              currency: "MXN",
              providerStatus: "PAID",
              bankAccountIdHash: accountId ? await sha256Hex(accountId) : null,
              reconciliationStatus: "unmatched_reference",
              receivedAt: nowIso(),
            },
            { exists: false },
          ),
        ]);

        return json(202, {
          accepted: true,
          duplicate: false,
          reconciliation: "unmatched_reference",
        });
      } catch (cause) {
        await store.rollback(transaction);
        throw cause;
      }
    }

    const processed = await applyVerifiedPeyTransaction(
      store,
      signature.webhookId,
      payload,
      providerTransaction,
      flow,
      "webhook",
    );

    return json(200, {
      accepted: true,
      duplicate: processed.duplicate,
      paymentStatus: processed.payment.status,
    });
  } catch (cause) {
    return routeError(cause);
  }
}

export async function peyPayments(
  request: Request,
  env: Env,
  claims: AuthClaims,
  businessId: string,
  route:
    | "account"
    | "refresh-account"
    | "methods"
    | "consent"
    | "qr"
    | "payments"
    | "payment"
    | "payment-events"
    | "reconcile"
    | "links"
    | "push",
  paymentId?: string,
) {
  if (route === "account")
    return accountRoute(request, env, claims, businessId);
  if (route === "methods")
    return accountRoute(request, env, claims, businessId, "methods");
  if (route === "refresh-account")
    return accountRoute(request, env, claims, businessId, "refresh");
  if (route === "consent")
    return accountRoute(request, env, claims, businessId, "consent");
  if (route === "qr") return createQrPayment(request, env, claims, businessId);
  
  if (route === "push")
    return createPushPayment(request, env, claims, businessId);
  if (route === "payments")
    return listPayments(request, env, claims, businessId);
  if (route === "payment")
    return listPayments(request, env, claims, businessId, paymentId);
  if (route === "payment-events")
    return paymentEvents(request, env, claims, businessId, paymentId);
  if (route === "reconcile")
    return reconcilePeyPayment(request, env, claims, businessId, paymentId);
  if (route === "links")
    return fail(
      503,
      "PEY_BENEFICIARY_ROUTING_UNCONFIRMED",
      "Los Payment Links permanecen deshabilitados: la API documentada no permite seleccionar la cuenta destino de cada comercio.",
    );
  return fail(404, "NOT_FOUND", "Ruta de pagos no encontrada.");
}

export async function handlePeyWebhook(request: Request, env: Env) {
  return peyWebhook(request, env);
}
