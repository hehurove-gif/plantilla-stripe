import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { DEFAULT_FEE, type FeeConfig, type FoundationBasis, parseBasis, parseBps } from "./foundation.ts";

export const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  httpClient: Stripe.createFetchHttpClient(),
});

/**
 * Llave con permisos de servidor (salta RLS). Supabase la inyecta sola en
 * las Edge Functions; el nombre depende del sistema de llaves del proyecto:
 * - llaves legacy:  SUPABASE_SERVICE_ROLE_KEY
 * - llaves nuevas:  SUPABASE_SECRET_KEYS (JSON) o SUPABASE_SECRET_KEY
 */
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const single = Deno.env.get("SUPABASE_SECRET_KEY");
  if (single) return single;
  const many = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (many) {
    try {
      const keys = JSON.parse(many) as Record<string, string>;
      const key = keys.default ?? Object.values(keys)[0];
      if (key) return key;
    } catch { /* formato inesperado */ }
  }
  throw new Error("No se encontró la llave de servidor de Supabase en el entorno");
}

/** Cliente con permisos de servidor: salta RLS. Úsalo SOLO en Edge Functions. */
export const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  serverKey(),
  { auth: { persistSession: false } },
);

/** % de cada boleto para la fundación en puntos base. 1000 = 10%. */
export function foundationBps(): number {
  const raw = Deno.env.get("FOUNDATION_TICKET_BPS");
  const n = raw ? Number(raw) : 1000;
  if (!Number.isInteger(n) || n < 0 || n > 10_000) {
    throw new Error("FOUNDATION_TICKET_BPS inválido");
  }
  return n;
}

/** Solo donaciones: "net" (descuenta comisión de Stripe) o "gross". */
export function foundationBasis(): FoundationBasis {
  return parseBasis(Deno.env.get("FOUNDATION_BASIS"));
}

/** % de comisión sobre lo que queda del precio del boleto tras la fundación. 0 = sin comisión. */
export function commissionBps(): number {
  return parseBps(Deno.env.get("COMMISSION_BPS"), 0, "COMMISSION_BPS");
}

/** true (default): el comprador paga un "cargo por servicio" que cubre la comisión de Stripe. */
export function passFeesToBuyer(): boolean {
  return (Deno.env.get("PASS_FEES_TO_BUYER") ?? "true").toLowerCase() !== "false";
}

/** Tarifa de Stripe con la que se calcula el cargo por servicio. */
export function feeConfig(): FeeConfig {
  return {
    pctBps: parseBps(Deno.env.get("STRIPE_FEE_PCT_BPS"), DEFAULT_FEE.pctBps, "STRIPE_FEE_PCT_BPS"),
    fixedCents: Number(Deno.env.get("STRIPE_FEE_FIXED_CENTS") ?? DEFAULT_FEE.fixedCents),
    ivaBps: parseBps(Deno.env.get("STRIPE_FEE_IVA_BPS"), DEFAULT_FEE.ivaBps, "STRIPE_FEE_IVA_BPS"),
  };
}

/**
 * CORS. ALLOWED_ORIGIN acepta una lista separada por comas, p. ej.
 *   https://boletos.ejemplo.com,https://plantilla-stripe.tu-cuenta.workers.dev
 * También acepta comodines de subdominio para las previews de Cloudflare:
 *   https://*-plantilla-stripe.tu-cuenta.workers.dev
 * "*" (default) permite cualquier origen: úsalo solo en desarrollo.
 */
const ALLOWED = (Deno.env.get("ALLOWED_ORIGIN") ?? "*")
  .split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);

function originAllowed(origin: string): boolean {
  return ALLOWED.some((rule) => {
    if (rule === "*") return true;
    if (!rule.includes("*")) return rule === origin;
    const re = new RegExp("^" + rule.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[a-z0-9-]+") + "$");
    return re.test(origin);
  });
}

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allow = ALLOWED.includes("*") ? "*" : originAllowed(origin) ? origin : "";
  return {
    ...(allow ? { "Access-Control-Allow-Origin": allow } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}

/** Deno.serve + preflight OPTIONS + headers CORS en todas las respuestas. */
export function serveWithCors(handler: (req: Request) => Promise<Response> | Response) {
  Deno.serve(async (req) => {
    const cors = corsHeadersFor(req);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    let res: Response;
    try {
      res = await handler(req);
    } catch (err) {
      // Sin esto, un error devolvería 500 SIN headers CORS y el navegador
      // mostraría un "CORS error" engañoso en lugar del error real.
      console.error(err);
      res = json({ error: "Error interno" }, 500);
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  });
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
