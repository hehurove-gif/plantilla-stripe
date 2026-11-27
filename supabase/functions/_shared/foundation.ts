/**
 * Reglas de dinero de la fundación. Una sola fuente de verdad que usan
 * las Edge Functions (Deno) y el frontend (Vite). Sin dependencias.
 *
 * Todos los montos van en CENTAVOS (enteros) para no tener errores de
 * redondeo con decimales. $350.00 MXN = 35000.
 *
 * Base de cálculo (FOUNDATION_BASIS):
 *   "net"   → se descuenta la comisión de Stripe antes de repartir (default)
 *   "gross" → se reparte sobre lo cobrado, el organizador absorbe la comisión
 *
 *   Boleto:   fundación = 10% de la base
 *   Donación: fundación = 100% de la base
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

export function parseBasis(value: string | undefined | null): FoundationBasis {
  if (value == null || value === "") return DEFAULT_FOUNDATION_BASIS;
  if (value === "net" || value === "gross") return value;
  throw new Error(`FOUNDATION_BASIS inválido: ${value} (usa "net" o "gross")`);
}

/** % de un monto en puntos base, redondeado al centavo. */
export function ticketFoundationShare(
  baseCents: number,
  bps: number = DEFAULT_TICKET_FOUNDATION_BPS,
): number {
  assertCents(baseCents);
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) {
    throw new Error(`bps inválido: ${bps}`);
  }
  return Math.round((baseCents * bps) / 10_000);
}

export type FoundationInput = {
  kind: OrderKind;
  totalCents: number;
  /** Comisión real de Stripe (balance_transaction.fee). Solo cuenta con basis "net". */
  feeCents?: number;
  /** Acumulado reembolsado. Stripe NO devuelve su comisión en reembolsos. */
  refundedCents?: number;
  bps?: number;
  basis?: FoundationBasis;
};

/** Monto sobre el que se reparte (nunca negativo). */
export function foundationBaseCents({
  totalCents,
  feeCents = 0,
  refundedCents = 0,
  basis = DEFAULT_FOUNDATION_BASIS,
}: FoundationInput): number {
  assertCents(totalCents);
  assertCents(feeCents);
  assertCents(refundedCents);
  const kept = totalCents - refundedCents;
  const base = basis === "net" ? kept - feeCents : kept;
  return Math.max(0, base);
}

/** Cuánto de una orden le corresponde a la fundación. */
export function computeFoundationCents(input: FoundationInput): number {
  const base = foundationBaseCents(input);
  if (input.kind === "donation") return base; // 100%
  return ticketFoundationShare(base, input.bps ?? DEFAULT_TICKET_FOUNDATION_BPS);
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
