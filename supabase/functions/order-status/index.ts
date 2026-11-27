/**
 * GET /functions/v1/order-status?session_id=cs_...
 *
 * Para la página de "Gracias". Si la orden sigue "pending", pregunta a
 * Stripe directamente y la confirma: así el usuario ve "pagado" aunque
 * el webhook tarde. No devuelve datos personales.
 */
import { admin, corsHeaders, json } from "../_shared/clients.ts";
import { FeeNotReadyError, reconcileSession } from "../_shared/orders.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const sessionId = new URL(req.url).searchParams.get("session_id") ?? "";
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    return json({ error: "session_id inválido" }, 400);
  }

  let verifying = false;
  try {
    await reconcileSession(sessionId);
  } catch (err) {
    if (err instanceof FeeNotReadyError) verifying = true; // Stripe ya cobró, falta la comisión
    else if (String(err).includes("Orden no encontrada")) return json({ error: "No encontrada" }, 404);
    else console.error(err);
  }

  const { data, error } = await admin
    .from("orders")
    .select("kind, status, quantity, total_cents, foundation_cents, paid_at, ticket_types(name)")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (error) return json({ error: "Error" }, 500);
  if (!data) return json({ error: "No encontrada" }, 404);

  const { ticket_types, ...order } = data as typeof data & { ticket_types: { name: string } | null };
  return json({
    ...order,
    ticket_type_name: ticket_types?.name ?? null,
    // true = Stripe confirmó el cobro pero aún se está registrando
    payment_confirmed_by_stripe: verifying,
  });
});
