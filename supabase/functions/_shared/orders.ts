import Stripe from "npm:stripe@17.7.0";
import { admin, stripe } from "./clients.ts";
import { type FoundationBasis, type OrderKind, orderSplit } from "./foundation.ts";

export type OrderStatus = "pending" | "paid" | "expired" | "refunded" | "partially_refunded";

/**
 * Confirma una orden contra Stripe y la marca como pagada si corresponde.
 * La usan el webhook y order-status (para que la página de "Gracias" no
 * dependa de que el webhook llegue rápido). Segura contra llamadas
 * simultáneas: solo actualiza si la orden sigue "pending".
 *
 * Devuelve el estado final de la orden.
 */
export async function reconcileSession(sessionId: string): Promise<OrderStatus> {
  const { data: order, error } = await admin
    .from("orders")
    .select("id, kind, status, foundation_bps, foundation_basis, commission_bps, ticket_subtotal_cents")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (error) throw error;
  if (!order) throw new Error(`Orden no encontrada para la sesión ${sessionId}`);
  if (order.status !== "pending") return order.status as OrderStatus;

  // Los montos de Stripe son la verdad, no los de la BD.
  const s = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ["payment_intent.latest_charge.balance_transaction"],
  });

  if (s.status === "expired") {
    await admin.from("orders").update({ status: "expired" })
      .eq("id", order.id).eq("status", "pending");
    return "expired";
  }
  if (s.payment_status !== "paid") return "pending"; // p. ej. OXXO sin pagar aún

  const pi = s.payment_intent as Stripe.PaymentIntent | null;
  const charge = pi?.latest_charge as Stripe.Charge | null | undefined;
  const bt = charge?.balance_transaction as Stripe.BalanceTransaction | null | undefined;
  const total = s.amount_total ?? 0;
  const basis = order.foundation_basis as FoundationBasis;
  const fee = bt?.fee;

  // La comisión real solo cambia el cálculo en donaciones netas.
  if (order.kind === "donation" && basis === "net" && fee == null) {
    // Sin comisión no se puede calcular el neto. El webhook lanza error y
    // Stripe reintenta; order-status muestra "verificando".
    throw new FeeNotReadyError(sessionId);
  }

  const { data: updated, error: upErr } = await admin.from("orders").update({
    status: "paid",
    stripe_payment_intent_id: pi?.id ?? null,
    total_cents: total,
    ...splitColumns(orderSplit({
      kind: order.kind as OrderKind,
      totalCents: total,
      ticketSubtotalCents: order.ticket_subtotal_cents ?? undefined,
      feeCents: fee ?? 0,
      foundationBps: order.foundation_bps,
      commissionBps: order.commission_bps,
      basis,
    })),
    stripe_fee_cents: fee ?? null,
    customer_email: s.customer_details?.email ?? null,
    customer_name: s.customer_details?.name ?? null,
    paid_at: new Date().toISOString(),
  }).eq("id", order.id).eq("status", "pending").select("id");
  if (upErr) throw upErr;

  if (updated?.length) await notifyPiggyBank(); // solo quien ganó la carrera avisa
  return "paid";
}

export function splitColumns(s: { foundationCents: number; commissionCents: number }) {
  return { foundation_cents: s.foundationCents, commission_cents: s.commissionCents };
}

export class FeeNotReadyError extends Error {
  constructor(sessionId: string) {
    super(`Comisión aún no disponible para la sesión ${sessionId}`);
  }
}

/** Avisa a los navegadores abiertos que la alcancía cambió (Supabase Realtime). */
export async function notifyPiggyBank() {
  try {
    await admin.channel("piggy-bank").send({
      type: "broadcast", event: "updated", payload: { at: Date.now() },
    });
  } catch (err) {
    console.warn("No se pudo notificar en tiempo real (el front hace polling)", err);
  }
}
