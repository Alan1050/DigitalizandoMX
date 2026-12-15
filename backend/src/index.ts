import type { AuthClaims, Env } from "./types.ts";
import { verifyFirebaseToken } from "./middleware/auth.ts";
import { health } from "./routes/health.ts";
import { businessMedia } from "./routes/businessMedia.ts";
import { locations } from "./routes/locations.ts";
import { posSales } from "./routes/posSales.ts";
import {
  expireDueInventoryReservations,
  handlePeyWebhook,
  peyPayments,
} from "./routes/peyPayments.ts";
import { orders } from "./routes/orders.ts";
import { registrationConsents } from "./routes/registrationConsents.ts";
import { publicDirectory } from "./routes/publicDirectory.ts";

function jsonError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function cors(request: Request, env: Env): Headers {
  const headers = new Headers({
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Authorization, Content-Type, Idempotency-Key, X-Image-Type",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy":
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  });

  const origin = request.headers.get("Origin");

  const allowed = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  if (origin && allowed.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }

  return headers;
}

function withHeaders(response: Response, headers: Headers) {
  const merged = new Headers(response.headers);

  headers.forEach((value, key) => merged.set(key, value));

  if (!merged.has("Cache-Control")) {
    merged.set("Cache-Control", "no-store");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = cors(request, env);
    const origin = request.headers.get("Origin");

    const allowedOrigins = (env.CORS_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    if (origin && !allowedOrigins.includes(origin)) {
      return withHeaders(
        jsonError(403, "ORIGIN_NOT_ALLOWED", "Origen no permitido."),
        headers,
      );
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return withHeaders(health(), headers);
    }

    if (url.pathname.startsWith("/api/locations/")) {
      return withHeaders(await locations(request, url), headers);
    }

    if (url.pathname === "/api/directory") {
      return withHeaders(await publicDirectory(request, env), headers);
    }

    // Pey authenticates this public route with Standard Webhooks, not Firebase Auth.
    if (url.pathname === "/api/webhooks/pey") {
      return withHeaders(await handlePeyWebhook(request, env), headers);
    }

    if (url.pathname.startsWith("/api/")) {
      let claims: AuthClaims;

      try {
        claims = await verifyFirebaseToken(request, env);
      } catch {
        return withHeaders(
          jsonError(
            401,
            "UNAUTHORIZED",
            "La sesión no es válida o expiró. Inicia sesión nuevamente.",
          ),
          headers,
        );
      }

      // Registration acknowledgments are the only authenticated API action
      // allowed before email verification.
      if (
        claims.email_verified !== true &&
        url.pathname !== "/api/account/consents"
      ) {
        return withHeaders(
          jsonError(
            403,
            "EMAIL_NOT_VERIFIED",
            "Verifica el correo de tu cuenta antes de utilizar esta función.",
          ),
          headers,
        );
      }

      if (url.pathname === "/api/account/consents") {
        return withHeaders(
          await registrationConsents(request, env, claims),
          headers,
        );
      }

      const mediaRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/media$/,
      );

      if (mediaRoute) {
        try {
          return withHeaders(
            await businessMedia(
              request,
              env,
              claims,
              decodeURIComponent(mediaRoute[1]),
            ),
            headers,
          );
        } catch {
          return withHeaders(
            jsonError(
              502,
              "UPSTREAM_ERROR",
              "No fue posible validar el negocio con Firestore.",
            ),
            headers,
          );
        }
      }

      const salesRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/pos\/sales(?:\/([^/]+)(?:\/(cancel|refund|refund-evidence))?)?$/,
      );

      if (salesRoute) {
        let businessId: string;
        let saleId: string | undefined;

        try {
          businessId = decodeURIComponent(salesRoute[1]);
          saleId = salesRoute[2]
            ? decodeURIComponent(salesRoute[2])
            : undefined;
        } catch {
          return withHeaders(
            jsonError(
              400,
              "INVALID_PATH",
              "La ruta contiene un identificador no válido.",
            ),
            headers,
          );
        }

        return withHeaders(
          await posSales(
            request,
            env,
            claims,
            businessId,
            saleId,
            salesRoute[3] as
              | "cancel"
              | "refund"
              | "refund-evidence"
              | undefined,
          ),
          headers,
        );
      }

      if (url.pathname === "/api/orders") {
        return withHeaders(await orders(request, env, claims), headers);
      }

      const orderRoute = url.pathname.match(/^\/api\/orders\/([^/]+)$/);

      if (orderRoute) {
        let orderId: string;

        try {
          orderId = decodeURIComponent(orderRoute[1]);
        } catch {
          return withHeaders(
            jsonError(
              400,
              "INVALID_PATH",
              "La ruta contiene un identificador no válido.",
            ),
            headers,
          );
        }

        return withHeaders(
          await orders(request, env, claims, orderId),
          headers,
        );
      }

      const businessOrdersRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/orders(?:\/([^/]+))?$/,
      );

      if (businessOrdersRoute) {
        let businessId: string;
        let orderId: string | undefined;

        try {
          businessId = decodeURIComponent(businessOrdersRoute[1]);
          orderId = businessOrdersRoute[2]
            ? decodeURIComponent(businessOrdersRoute[2])
            : undefined;
        } catch {
          return withHeaders(
            jsonError(
              400,
              "INVALID_PATH",
              "La ruta contiene un identificador no válido.",
            ),
            headers,
          );
        }

        return withHeaders(
          await orders(request, env, claims, undefined, businessId, orderId),
          headers,
        );
      }

      // Pey payment routes
      const accountRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/payments\/account(?:\/(refresh|methods|consent))?$/,
      );

      const qrRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/pos\/payments\/qr$/,
      );

      const pushRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/pos\/payments\/push$/,
      );

      const reconcileRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/payments\/([^/]+)\/reconcile$/,
      );

      const paymentEventsRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/payments\/([^/]+)\/events$/,
      );

      const linkRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/payments\/link$/,
      );

      const paymentRoute = url.pathname.match(
        /^\/api\/businesses\/([^/]+)\/payments(?:\/([^/]+))?$/,
      );

      const matched =
        accountRoute ??
        qrRoute ??
        pushRoute ??
        reconcileRoute ??
        paymentEventsRoute ??
        linkRoute ??
        paymentRoute;

      if (matched) {
        let businessId: string;

        try {
          businessId = decodeURIComponent(matched[1]);
        } catch {
          return withHeaders(
            jsonError(
              400,
              "INVALID_PATH",
              "La ruta contiene un identificador no válido.",
            ),
            headers,
          );
        }

        const route = accountRoute
          ? accountRoute[2] === "refresh"
            ? "refresh-account"
            : accountRoute[2] === "methods"
              ? "methods"
              : accountRoute[2] === "consent"
                ? "consent"
                : "account"
          : pushRoute
            ? "push"
            : qrRoute
              ? "qr"
              : reconcileRoute
                ? "reconcile"
                : paymentEventsRoute
                  ? "payment-events"
                  : linkRoute
                    ? "links"
                    : paymentRoute?.[2]
                      ? "payment"
                      : "payments";

        return withHeaders(
          await peyPayments(
            request,
            env,
            claims,
            businessId,
            route,
            reconcileRoute?.[2] ?? paymentEventsRoute?.[2] ?? paymentRoute?.[2],
          ),
          headers,
        );
      }

      return withHeaders(
        jsonError(
          501,
          "NOT_IMPLEMENTED",
          "Esta operación requiere la implementación de dominio y persistencia.",
        ),
        headers,
      );
    }

    return withHeaders(
      jsonError(404, "NOT_FOUND", "Ruta no encontrada."),
      headers,
    );
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      expireDueInventoryReservations(env).catch((error: unknown) => {
        const code =
          typeof error === "object" && error !== null && "code" in error
            ? String(error.code)
            : "RESERVATION_SWEEP_FAILED";

        console.error("Inventory reservation sweep failed", { code });
      }),
    );
  },
} satisfies ExportedHandler<Env>;
