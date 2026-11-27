/**
 * POST /functions/v1/stripe-webhook   (configurar en Stripe → Developers → Webhooks)
 *
 * Eventos que hay que activar en Stripe:
 *   checkout.session.completed
 *   checkout.session.async_payment_succeeded   (OXXO / pagos diferidos)
 *   checkout.session.async_payment_failed
 *   checkout.session.expired
 *   charge.refunded
 *
 * Esta función es la ÚNICA que marca órdenes como pagadas, y por lo tanto
 * la única que hace crecer la alcancía. Es idempotente: si Stripe reenvía
 * un evento, el resultado es el mismo.
 *
 * Desplegar con:  supabase functions deploy stripe-webhook
 */
import Stripe from "npm:stripe@17.7.0";
import { admin, stripe } from "../_shared/clients.ts";
import { notifyPiggyBank, reconcileSession, splitColumns } from "../_shared/orders.ts";
import {
  orderSplit,
  type FoundationBasis,
  type OrderKind,
} from "../_shared/foundation.ts";

const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;
const cryptoProvider = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response("Falta firma", { status: 400 });

  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      raw, signature, WEBHOOK_SECRET, undefined, cryptoProvider,
    );
  } catch (err) {
    console.error("Firma inválida", err);
    return new Response("Firma inválida", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.payment_status === "paid") {
          await reconcileSession(s.id);
        } else {
          // OXXO: la ficha se emitió pero aún no se paga. Se guarda el payment
          // intent para que la orden siga apartando su lugar en el cupo.
          // El pago llega con async_payment_succeeded (o vence con _failed).
          const piId = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id;
          if (piId) {
            await admin.from("orders").update({ stripe_payment_intent_id: piId })
              .eq("stripe_session_id", s.id).eq("status", "pending");
          }
        }
        break;
      }
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired": {
        const s = event.data.object as Stripe.Checkout.Session;
        await admin.from("orders").update({ status: "expired" })
          .eq("stripe_session_id", s.id).eq("status", "pending");
        break;
      }
      case "charge.refunded": {
        await applyRefund(event.data.object as Stripe.Charge);
        break;
      }
      default:
        break; // ignorar otros eventos
    }
  } catch (err) {
    console.error(`Error procesando ${event.type}`, err);
    return new Response("Error interno", { status: 500 }); // Stripe reintentará
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { "Content-Type": "application/json" },
  });
});

async function applyRefund(charge: Stripe.Charge) {
  const piId = typeof charge.payment_intent === "string"
    ? charge.payment_intent : charge.payment_intent?.id;
  if (!piId) return;

  const { data: order, error } = await admin
    .from("orders")
    .select("id, kind, total_cents, ticket_subtotal_cents, foundation_bps, foundation_basis, commission_bps, stripe_fee_cents")
    .eq("stripe_payment_intent_id", piId)
    .maybeSingle();
  if (error) throw error;
  if (!order) return;

  // Acumulado, así que es idempotente. Stripe no devuelve su comisión al
  // reembolsar, así que la base neta se reduce por el reembolso completo.
  const refunded = charge.amount_refunded;
  const { error: upErr } = await admin.from("orders").update({
    refunded_cents: refunded,
    status: refunded >= order.total_cents ? "refunded" : "partially_refunded",
    ...splitColumns(orderSplit({
      kind: order.kind as OrderKind,
      totalCents: order.total_cents,
      ticketSubtotalCents: order.ticket_subtotal_cents ?? undefined,
      refundedCents: Math.min(refunded, order.total_cents),
      feeCents: order.stripe_fee_cents ?? 0,
      foundationBps: order.foundation_bps,
      commissionBps: order.commission_bps,
      basis: order.foundation_basis as FoundationBasis,
    })),
  }).eq("id", order.id);
  if (upErr) throw upErr;

  await notifyPiggyBank();
}
