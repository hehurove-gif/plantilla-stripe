/**
 * POST /functions/v1/create-checkout
 *
 * Body (boletos):   { "kind": "ticket",   "ticketTypeId": "<uuid>", "quantity": 2 }   ← requiere sesión
 * Body (donación):  { "kind": "donation", "amountCents": 50000, "displayName": "Ana" }
 *
 * Responde { url } → redirige al navegador a Stripe Checkout.
 *
 * El precio de los boletos se lee de la BD; nunca del cliente.
 * Se crea una orden "pending"; el webhook la marca como pagada.
 */
import {
  admin, commissionBps, feeConfig, foundationBasis, foundationBps, json, passFeesToBuyer, serveWithCors, stripe,
} from "../_shared/clients.ts";
import { MAX_TICKETS_PER_ORDER, quoteTickets, validateDonationCents } from "../_shared/foundation.ts";
import { type AuthedUser, getUser } from "../_shared/auth.ts";

const SITE_URL = Deno.env.get("SITE_URL") ?? "http://localhost:5173";
const EVENT_NAME = Deno.env.get("EVENT_NAME") ?? "Evento";
const FOUNDATION_NAME = Deno.env.get("FOUNDATION_NAME") ?? "la fundación";
const SESSION_MINUTES = 30; // mínimo que permite Stripe
const INSURANCE_LABEL = Deno.env.get("INSURANCE_LABEL") ?? "Seguro de accidentes";
const SERVICE_FEE_LABEL = Deno.env.get("SERVICE_FEE_LABEL") ?? "Cargo por servicio";

serveWithCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }

  try {
    const user = await getUser(req);
    if (body.kind === "ticket") {
      // El boleto queda ligado a la cuenta: de ahí sale el QR de entrada.
      if (!user) return json({ error: "Inicia sesión para comprar boletos" }, 401);
      return await ticketCheckout(body, user);
    }
    if (body.kind === "donation") return await donationCheckout(body, user);
    return json({ error: "kind debe ser 'ticket' o 'donation'" }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: "No se pudo iniciar el pago" }, 500);
  }
});

async function ticketCheckout(body: Record<string, unknown>, user: AuthedUser) {
  const ticketTypeId = String(body.ticketTypeId ?? "");
  const quantity = Number(body.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_ORDER) {
    return json({ error: `Cantidad entre 1 y ${MAX_TICKETS_PER_ORDER}` }, 400);
  }

  const { data: tt, error } = await admin
    .from("ticket_types")
    .select("id, name, price_cents, insurance_cents, capacity, active")
    .eq("id", ticketTypeId)
    .maybeSingle();
  if (error) throw error;
  if (!tt || !tt.active) return json({ error: "Boleto no disponible" }, 404);

  // Cupo: cuenta pagados + pendientes que todavía pueden pagarse:
  //  - sesiones de Checkout abiertas (creadas hace < 35 min), y
  //  - fichas de OXXO emitidas (tienen payment intent; duran hasta 5 días).
  //    Si la ficha vence, el webhook marca la orden "expired" y libera el lugar.
  if (tt.capacity !== null) {
    const since = new Date(Date.now() - (SESSION_MINUTES + 5) * 60_000).toISOString();
    const { data: rows, error: e2 } = await admin
      .from("orders")
      .select("quantity, status, created_at")
      .eq("ticket_type_id", tt.id)
      .or(`status.in.(paid,partially_refunded),and(status.eq.pending,created_at.gte.${since}),and(status.eq.pending,stripe_payment_intent_id.not.is.null)`);
    if (e2) throw e2;
    const taken = (rows ?? []).reduce((s, r) => s + r.quantity, 0);
    if (taken + quantity > tt.capacity) {
      return json({ error: "Ya no hay suficientes boletos de este tipo" }, 409);
    }
  }

  const bps = foundationBps();
  const commission = commissionBps();
  const q = quoteTickets({
    unitPriceCents: tt.price_cents,
    unitInsuranceCents: tt.insurance_cents,
    quantity,
    foundationBps: bps,
    commissionBps: commission,
    passFeesToBuyer: passFeesToBuyer(),
    fee: feeConfig(),
  });

  // Stripe Checkout muestra este desglose renglón por renglón.
  const line_items = [{
    quantity,
    price_data: {
      currency: "mxn",
      unit_amount: tt.price_cents,
      product_data: {
        name: `${EVENT_NAME} · ${tt.name}`,
        description: `${bps / 100}% del precio de tu boleto se destina a ${FOUNDATION_NAME}`,
      },
    },
  }];
  if (q.unitInsuranceCents > 0) {
    line_items.push({
      quantity,
      price_data: {
        currency: "mxn",
        unit_amount: q.unitInsuranceCents,
        product_data: { name: INSURANCE_LABEL, description: "Por participante" },
      },
    });
  }
  if (q.serviceFeeCents > 0) {
    line_items.push({
      quantity: 1,
      price_data: {
        currency: "mxn",
        unit_amount: q.serviceFeeCents,
        product_data: { name: SERVICE_FEE_LABEL, description: "Comisiones de procesamiento de pago e IVA" },
      },
    });
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    currency: "mxn",
    line_items,
    customer_email: user.email ?? undefined,
    client_reference_id: user.id,
    payment_intent_data: { metadata: { kind: "ticket", ticket_type_id: tt.id, user_id: user.id } },
    metadata: { kind: "ticket", ticket_type_id: tt.id, quantity: String(quantity), user_id: user.id },
    expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
    success_url: `${SITE_URL}/gracias?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}/?cancelado=1`,
  });

  const { error: insErr } = await admin.from("orders").insert({
    kind: "ticket",
    user_id: user.id,
    stripe_session_id: session.id,
    ticket_type_id: tt.id,
    quantity,
    total_cents: q.totalCents,
    ticket_subtotal_cents: q.ticketSubtotalCents,
    insurance_cents: q.insuranceCents,
    service_fee_cents: q.serviceFeeCents,
    foundation_bps: bps,
    commission_bps: commission,
    foundation_cents: 0, // el webhook lo confirma cuando Stripe cobra
  });
  if (insErr) throw insErr;

  return json({ url: session.url });
}

async function donationCheckout(body: Record<string, unknown>, user: AuthedUser | null) {
  const amount = Number(body.amountCents);
  const invalid = validateDonationCents(amount);
  if (invalid) return json({ error: invalid }, 400);

  const displayName = typeof body.displayName === "string"
    ? body.displayName.trim().slice(0, 60) || null
    : null;

  const basis = foundationBasis();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    currency: "mxn",
    submit_type: "donate",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "mxn",
        unit_amount: amount,
        product_data: {
          name: `Donación para ${FOUNDATION_NAME}`,
          description: basis === "net"
            ? "Tu donación, menos la comisión del procesador de pago, se entrega íntegra a la fundación"
            : "El 100% de tu donación se entrega a la fundación",
        },
      },
    }],
    customer_email: user?.email ?? undefined,
    client_reference_id: user?.id,
    payment_intent_data: { metadata: { kind: "donation", user_id: user?.id ?? "" } },
    metadata: { kind: "donation", user_id: user?.id ?? "" },
    expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
    success_url: `${SITE_URL}/gracias?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}/?cancelado=1`,
  });

  const { error } = await admin.from("orders").insert({
    kind: "donation",
    user_id: user?.id ?? null,
    stripe_session_id: session.id,
    quantity: 1,
    total_cents: amount,
    foundation_bps: 10_000,
    foundation_basis: basis,
    foundation_cents: 0, // el webhook lo calcula con la comisión real
    donor_display_name: displayName,
  });
  if (error) throw error;

  return json({ url: session.url });
}
