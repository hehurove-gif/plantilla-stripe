import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { type FoundationBasis, parseBasis } from "./foundation.ts";

export const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  httpClient: Stripe.createFetchHttpClient(),
});

/** Cliente con service role: salta RLS. Úsalo SOLO en Edge Functions. */
export const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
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

/** "net" (descuenta comisión de Stripe) o "gross". Ver _shared/foundation.ts */
export function foundationBasis(): FoundationBasis {
  return parseBasis(Deno.env.get("FOUNDATION_BASIS"));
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
