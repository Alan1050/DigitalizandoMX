import type { Env } from '../types.ts';

const PEY_API_ORIGIN = 'https://api.pey.mx';

export class PeyApiError extends Error {
  readonly status: number;
  readonly providerCode: string;
  constructor(status: number, providerCode: string, message: string) {
    super(message);
    this.status = status;
    this.providerCode = providerCode;
    this.name = 'PeyApiError';
  }
}

export interface PeyBankAccountInput {
  alias: string;
  name: string;
  clabe: string;
  entity: 'BUSINESS' | 'PERSON';
  taxId?: string;
}

export interface PeyCodiPushInput {
  amount: number;
  phoneNumber: string;
  concept: string;
  expiration: number;
  numRef: string;
  bankAccountId: string;
  metadata: Record<string, string>;
}

export interface PeyCodiPushResponse {
  transactionId: string;
  codiId: string;
}

export interface PeyBankAccount {
  id: string;
  alias?: string;
  name?: string;
  entity?: 'BUSINESS' | 'PERSON';
  codiStatus: 'PENDING' | 'PROCESSING' | 'ACTIVE' | 'ERROR';
  errorMessage?: string;
}

export interface PeyQrInput {
  amount: number;
  concept: string;
  expiration: number;
  numRef: string;
  bankAccountId?: string;
  metadata: Record<string, string>;
}

export interface PeyQrResponse { id: string; qrString: string; qrImage?: string | null }
export interface PeyQrTransaction {
  id?: string;
  transactionId?: string;
  status: 'PENDING' | 'PAID' | string;
  amount: number;
  currency: string;
  paymentMethod?: string;
  payableType?: string;
  payableId?: string;
  datePaid?: number;
}

/** Server-only Pey client. It never returns request headers or credentials in errors. */
export class PeyClient {
  private readonly apiKey: string;
  private readonly fetcher: typeof fetch;
  private readonly origin: string;
  constructor(
    apiKey: string,
    fetcher: typeof fetch = fetch,
    origin = PEY_API_ORIGIN,
  ) {
    this.apiKey = apiKey;
    this.fetcher = fetcher.bind(globalThis);  
    this.origin = origin;
  }

  static fromEnv(env: Env) {
    if (!env.PEY_API_KEY)
      throw new PeyApiError(
        503,
        "PEY_NOT_CONFIGURED",
        "Pey no está configurado en el Worker.",
      );
    return new PeyClient(env.PEY_API_KEY);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const controller = new AbortController();
    const startedAt = Date.now();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await this.fetcher(`${this.origin}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${this.apiKey}`,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
      });
      const body = (await response.json().catch(() => undefined)) as unknown;
      if (!response.ok) {
        const detail =
          body && typeof body === "object" && "error" in body
            ? (body as { error?: { type?: unknown; message?: unknown } }).error
            : undefined;
        console.error("Pey API response error", {
          status: response.status,
          providerCode: typeof detail?.type === "string" ? detail.type : "PEY_REQUEST_FAILED",
          providerMessage: typeof detail?.message === "string" ? detail.message.slice(0, 200) : "Sin mensaje del proveedor",
        });
        throw new PeyApiError(
          response.status,
          typeof detail?.type === "string" ? detail.type : "PEY_REQUEST_FAILED",
          typeof detail?.message === "string"
            ? detail.message.slice(0, 240)
            : `Pey respondió HTTP ${response.status}.`,
        );
      }
      return body as T;
    } catch (error) {
      if (error instanceof PeyApiError) throw error;

      const operation =
        path === "/codi/qr"
          ? "create_codi_qr"
          : path.startsWith("/bank-account/")
            ? "get_bank_account"
            : "pey_api_request";
      const cause =
        error instanceof Error
          ? (error as Error & { cause?: unknown }).cause
          : undefined;
      const causeCode =
        cause && typeof cause === "object" && "code" in cause
          ? String((cause as { code: unknown }).code).slice(0, 80)
          : undefined;

      console.error("Pey API transport failure", {
        operation,
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage:
          error instanceof Error
            ? error.message.slice(0, 200)
            : "Unknown error",
        causeCode,
        timedOut: error instanceof Error && error.name === "AbortError",
        elapsedMs: Date.now() - startedAt,
      });

      throw new PeyApiError(
        502,
        "PEY_CONNECTION_FAILED",
        error instanceof Error && error.name === "AbortError"
          ? "Pey no respondió dentro del tiempo permitido."
          : "No fue posible conectar con Pey.",
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  registerBankAccount(input: PeyBankAccountInput) {
    return this.request<PeyBankAccount>("/bank-account", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  getBankAccount(id: string) {
    return this.request<PeyBankAccount>(
      `/bank-account/${encodeURIComponent(id)}`,
    );
  }

  createCodiQr(input: PeyQrInput) {
    return this.request<PeyQrResponse>("/codi/qr", {
      method: "POST",
      body: JSON.stringify({ ...input, generateImage: false }),
    });
  }
  
  createCodiPush(input: PeyCodiPushInput) {
    return this.request<PeyCodiPushResponse>("/codi/pn", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  getCodiQrTransactions(id: string, nextToken?: string) {
    const query = nextToken
      ? `?nextToken=${encodeURIComponent(nextToken)}`
      : "";
    return this.request<{
      items: PeyQrTransaction[];
      nextToken?: string | null;
    }>(`/transaction/codi/qr/${encodeURIComponent(id)}${query}`);
  }

  /** Contract is implemented for future use, but routing to a merchant account is unresolved. */
  createPaymentLink(input: {
    amount: number;
    successUrl: string;
    backUrl: string;
    hasTip?: boolean;
    clientReferenceId?: string;
    metadata?: Record<string, string | number | boolean | null>;
  }) {
    return this.request<{ id: string; url: string }>("/payment-link/create", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  getPaymentLink(id: string) {
    return this.request<Record<string, unknown>>(
      `/payment-link/${encodeURIComponent(id)}`,
    );
  }

  getTransaction(id: string) {
    return this.request<Record<string, unknown>>(
      `/transaction/${encodeURIComponent(id)}`,
    );
  }
}

export class PeyNotConfiguredError extends Error {
  constructor() { super('Pey no está configurado en el Worker.'); }
}
