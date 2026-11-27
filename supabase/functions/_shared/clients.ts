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

export const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
