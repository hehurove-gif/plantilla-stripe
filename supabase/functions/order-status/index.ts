/**
 * GET /functions/v1/order-status?session_id=cs_...
 * Para la página de "Gracias". No devuelve datos personales.
 */
import { admin, corsHeaders, json } from "../_shared/clients.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const sessionId = new URL(req.url).searchParams.get("session_id") ?? "";
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    return json({ error: "session_id inválido" }, 400);
  }

  const { data, error } = await admin
    .from("orders")
    .select("kind, status, quantity, total_cents, foundation_cents")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (error) return json({ error: "Error" }, 500);
  if (!data) return json({ error: "No encontrada" }, 404);
  return json(data);
});
