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
 * Desplegar con:  supabase functions deploy stripe-webhook --no-verify-jwt
 */
import Stripe from "npm:stripe@17.7.0";
import { admin, stripe } from "../_shared/clients.ts";
import {
  computeFoundationCents,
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
        if (s.payment_status === "paid") await markPaid(s.id);
        // Si es OXXO, payment_status llega "unpaid": se espera al async_payment_succeeded.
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

async function markPaid(sessionId: string) {
  // Se vuelve a pedir la sesión a Stripe: los montos de Stripe son la verdad.
  const s = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ["payment_intent.latest_charge.balance_transaction"],
  });

  const pi = s.payment_intent as Stripe.PaymentIntent | null;
  const charge = pi?.latest_charge as Stripe.Charge | null | undefined;
  const bt = charge?.balance_transaction as Stripe.BalanceTransaction | null | undefined;
  const total = s.amount_total ?? 0;

  const { data: order, error } = await admin
    .from("orders")
    .select("id, kind, status, foundation_bps, foundation_basis")
    .eq("stripe_session_id", s.id)
    .maybeSingle();
  if (error) throw error;
  if (!order) throw new Error(`Orden no encontrada para la sesión ${s.id}`);
  if (order.status === "paid" || order.status.includes("refunded")) return; // idempotente

  const basis = order.foundation_basis as FoundationBasis;
  const fee = bt?.fee;
  if (basis === "net" && fee == null) {
    // Sin comisión no se puede calcular el neto. Se responde 500 para que
    // Stripe reintente en unos minutos, cuando la balance transaction exista.
    throw new Error(`Comisión aún no disponible para la sesión ${s.id}`);
  }

  const { error: upErr } = await admin.from("orders").update({
    status: "paid",
    stripe_payment_intent_id: pi?.id ?? null,
    total_cents: total,
    foundation_cents: computeFoundationCents({
      kind: order.kind as OrderKind,
      totalCents: total,
      feeCents: fee ?? 0,
      bps: order.foundation_bps,
      basis,
    }),
    stripe_fee_cents: fee ?? null,
    customer_email: s.customer_details?.email ?? null,
    customer_name: s.customer_details?.name ?? null,
    paid_at: new Date().toISOString(),
  }).eq("id", order.id);
  if (upErr) throw upErr;

  await notifyPiggyBank();
}

async function applyRefund(charge: Stripe.Charge) {
  const piId = typeof charge.payment_intent === "string"
    ? charge.payment_intent : charge.payment_intent?.id;
  if (!piId) return;

  const { data: order, error } = await admin
    .from("orders")
    .select("id, kind, total_cents, foundation_bps, foundation_basis, stripe_fee_cents")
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
    foundation_cents: computeFoundationCents({
      kind: order.kind as OrderKind,
      totalCents: order.total_cents,
      refundedCents: Math.min(refunded, order.total_cents),
      feeCents: order.stripe_fee_cents ?? 0,
      bps: order.foundation_bps,
      basis: order.foundation_basis as FoundationBasis,
    }),
  }).eq("id", order.id);
  if (upErr) throw upErr;

  await notifyPiggyBank();
}

/** Avisa a los navegadores abiertos que la alcancía cambió (Supabase Realtime). */
async function notifyPiggyBank() {
  try {
    await admin.channel("piggy-bank").send({
      type: "broadcast", event: "updated", payload: { at: Date.now() },
    });
  } catch (err) {
    console.warn("No se pudo notificar en tiempo real (el front hace polling)", err);
  }
}
