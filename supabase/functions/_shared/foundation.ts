/**
 * Reglas de dinero. Una sola fuente de verdad que usan las Edge Functions
 * (Deno) y el frontend (Vite). Sin dependencias.
 *
 * Todos los montos van en CENTAVOS (enteros). $350.00 MXN = 35000.
 *
 * ── Boletos ─────────────────────────────────────────────────────────────
 *   Precio del boleto           $100.00   (ticket_types.price_cents × cantidad)
 *   Seguro de accidentes         $50.00   (ticket_types.insurance_cents × cantidad)
 *   Cargo por servicio           $10.17   (cubre la comisión de Stripe + IVA)
 *   ───────────────────────────────────
 *   Total que paga el cliente   $160.17
 *
 *   Del PRECIO del boleto ($100):
 *     10% → fundación                      $10.00
 *     resto ($90) × % de comisión → comisión
 *     lo demás → organizador
 *   El seguro se lleva aparte (se le debe a la aseguradora).
 *   El cargo por servicio paga la comisión real de Stripe.
 *
 * ── Donaciones ──────────────────────────────────────────────────────────
 *   FOUNDATION_BASIS = "net"   → la fundación recibe la donación menos la comisión de Stripe
 *   FOUNDATION_BASIS = "gross" → recibe el 100% y el organizador absorbe la comisión
 */

/** 10% expresado en puntos base (1% = 100 bps). */
export const DEFAULT_TICKET_FOUNDATION_BPS = 1000;
export const DEFAULT_FOUNDATION_BASIS: FoundationBasis = "net";

/** Donación mínima: Stripe no acepta cargos menores a $10 MXN. */
export const MIN_DONATION_CENTS = 1000;
/** Tope de seguridad para evitar errores de dedo ($100,000 MXN). */
export const MAX_DONATION_CENTS = 10_000_000;

export const MAX_TICKETS_PER_ORDER = 10;

export type OrderKind = "ticket" | "donation";
export type FoundationBasis = "net" | "gross";

/** Comisión de Stripe para tarjeta nacional en México: 3.6% + $3 MXN, más IVA 16%. */
export type FeeConfig = { pctBps: number; fixedCents: number; ivaBps: number };
export const DEFAULT_FEE: FeeConfig = { pctBps: 360, fixedCents: 300, ivaBps: 1600 };

export function parseBasis(value: string | undefined | null): FoundationBasis {
  if (value == null || value === "") return DEFAULT_FOUNDATION_BASIS;
  if (value === "net" || value === "gross") return value;
  throw new Error(`FOUNDATION_BASIS inválido: ${value} (usa "net" o "gross")`);
}

export function parseBps(value: string | undefined | null, fallback: number, name = "bps"): number {
  if (value == null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 10_000) throw new Error(`${name} inválido: ${value}`);
  return n;
}

/** % de un monto en puntos base, redondeado al centavo. */
export function bpsOf(baseCents: number, bps: number): number {
  assertCents(baseCents);
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new Error(`bps inválido: ${bps}`);
  return Math.round((baseCents * bps) / 10_000);
}

/** Alias histórico: 10% (o el bps dado) del precio de los boletos. */
export const ticketFoundationShare = (baseCents: number, bps = DEFAULT_TICKET_FOUNDATION_BPS) =>
  bpsOf(baseCents, bps);

/**
 * Cargo por servicio para que, después de la comisión de Stripe, entre
 * `baseCents` completo. Despeja T en:  T − (pct·T + fijo)·(1+IVA) = base
 *
 * Es una ESTIMACIÓN con la tarifa de tarjeta nacional: con tarjeta
 * internacional u OXXO la comisión real cambia un poco. La comisión real
 * se registra en cada orden (stripe_fee_cents) y la diferencia la absorbe
 * o la gana el organizador; la fundación no se ve afectada.
 */
export function serviceFeeFor(baseCents: number, fee: FeeConfig = DEFAULT_FEE): number {
  assertCents(baseCents);
  if (baseCents === 0) return 0;
  const k = 1 + fee.ivaBps / 10_000;
  const pct = (fee.pctBps / 10_000) * k;
  const fixed = fee.fixedCents * k;
  const total = Math.ceil((baseCents + fixed) / (1 - pct));
  return total - baseCents;
}

export type TicketQuote = {
  quantity: number;
  unitPriceCents: number;
  unitInsuranceCents: number;
  ticketSubtotalCents: number; // precio × cantidad: sobre esto se calcula la fundación
  insuranceCents: number;
  serviceFeeCents: number;
  totalCents: number;          // lo que se cobra en Stripe
  foundationCents: number;
  commissionCents: number;
  organizerCents: number;      // antes de la diferencia entre cargo estimado y comisión real
};

export function quoteTickets(opts: {
  unitPriceCents: number;
  unitInsuranceCents?: number;
  quantity: number;
  foundationBps?: number;
  commissionBps?: number;
  passFeesToBuyer?: boolean;
  fee?: FeeConfig;
}): TicketQuote {
  const {
    unitPriceCents, unitInsuranceCents = 0, quantity,
    foundationBps = DEFAULT_TICKET_FOUNDATION_BPS, commissionBps = 0,
    passFeesToBuyer = true, fee = DEFAULT_FEE,
  } = opts;
  assertCents(unitPriceCents);
  assertCents(unitInsuranceCents);
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error(`Cantidad inválida: ${quantity}`);

  const ticketSubtotalCents = unitPriceCents * quantity;
  const insuranceCents = unitInsuranceCents * quantity;
  const serviceFeeCents = passFeesToBuyer ? serviceFeeFor(ticketSubtotalCents + insuranceCents, fee) : 0;
  const split = ticketSplit(ticketSubtotalCents, foundationBps, commissionBps);

  return {
    quantity, unitPriceCents, unitInsuranceCents,
    ticketSubtotalCents, insuranceCents, serviceFeeCents,
    totalCents: ticketSubtotalCents + insuranceCents + serviceFeeCents,
    ...split,
  };
}

/** Reparto del precio de los boletos: fundación → comisión sobre el resto → organizador. */
export function ticketSplit(ticketSubtotalCents: number, foundationBps: number, commissionBps: number) {
  const foundationCents = bpsOf(ticketSubtotalCents, foundationBps);
  const commissionCents = bpsOf(ticketSubtotalCents - foundationCents, commissionBps);
  return {
    foundationCents,
    commissionCents,
    organizerCents: ticketSubtotalCents - foundationCents - commissionCents,
  };
}

export type OrderSplitInput = {
  kind: OrderKind;
  totalCents: number;
  /** Solo boletos: precio × cantidad (sin seguro ni cargo por servicio). */
  ticketSubtotalCents?: number;
  /** Acumulado reembolsado. Stripe NO devuelve su comisión en reembolsos. */
  refundedCents?: number;
  /** Comisión real de Stripe. Solo cuenta en donaciones con basis "net". */
  feeCents?: number;
  foundationBps?: number;
  commissionBps?: number;
  basis?: FoundationBasis;
};

/**
 * Lo que le toca a la fundación y a la comisión en una orden pagada,
 * incluyendo reembolsos. Lo usa el webhook para registrar cada pago.
 */
export function orderSplit(o: OrderSplitInput): { foundationCents: number; commissionCents: number } {
  const refunded = o.refundedCents ?? 0;
  const fee = o.feeCents ?? 0;
  assertCents(o.totalCents);
  assertCents(refunded);
  assertCents(fee);

  if (o.kind === "donation") {
    const kept = Math.max(0, o.totalCents - refunded);
    const base = (o.basis ?? DEFAULT_FOUNDATION_BASIS) === "net" ? kept - fee : kept;
    return { foundationCents: Math.max(0, base), commissionCents: 0 };
  }

  // Boletos: con reembolso parcial se reparte en proporción a lo que quedó cobrado.
  const subtotal = o.ticketSubtotalCents ?? o.totalCents;
  assertCents(subtotal);
  const keptRatio = o.totalCents > 0 ? Math.max(0, o.totalCents - refunded) / o.totalCents : 0;
  const keptSubtotal = Math.round(subtotal * keptRatio);
  const { foundationCents, commissionCents } = ticketSplit(
    keptSubtotal,
    o.foundationBps ?? DEFAULT_TICKET_FOUNDATION_BPS,
    o.commissionBps ?? 0,
  );
  return { foundationCents, commissionCents };
}

/** Convierte "250", "250.5" o "250.50" a centavos. Devuelve null si no es válido. */
export function parsePesosToCents(input: string): number | null {
  const clean = input.trim().replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function validateDonationCents(cents: number): string | null {
  if (!Number.isInteger(cents)) return "Monto inválido";
  if (cents < MIN_DONATION_CENTS) return "La donación mínima es de $10 MXN";
  if (cents > MAX_DONATION_CENTS) return "Para montos mayores contáctanos directamente";
  return null;
}

export function formatMXN(cents: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" })
    .format(cents / 100);
}

function assertCents(n: number) {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Monto en centavos inválido: ${n}`);
}
