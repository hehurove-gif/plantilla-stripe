import { DEFAULT_FEE, type FeeConfig, parseBasis, parseBps } from "../../supabase/functions/_shared/foundation";

// Solo para mostrar el desglose en pantalla ANTES de pagar. Lo que se cobra
// lo decide el servidor con las mismas fórmulas y sus propias variables
// (FOUNDATION_TICKET_BPS, PASS_FEES_TO_BUYER, STRIPE_FEE_*). Mantenlas iguales.
const env = import.meta.env;

export const TICKET_BPS = parseBps(env.VITE_FOUNDATION_TICKET_BPS, 1000);
/** Solo donaciones. */
export const BASIS = parseBasis(env.VITE_FOUNDATION_BASIS);
export const PASS_FEES_TO_BUYER = (env.VITE_PASS_FEES_TO_BUYER ?? "true").toLowerCase() !== "false";
export const FEE: FeeConfig = {
  pctBps: parseBps(env.VITE_STRIPE_FEE_PCT_BPS, DEFAULT_FEE.pctBps),
  fixedCents: Number(env.VITE_STRIPE_FEE_FIXED_CENTS ?? DEFAULT_FEE.fixedCents),
  ivaBps: parseBps(env.VITE_STRIPE_FEE_IVA_BPS, DEFAULT_FEE.ivaBps),
};
export const INSURANCE_LABEL = env.VITE_INSURANCE_LABEL || "Seguro de accidentes";
export const SERVICE_FEE_LABEL = env.VITE_SERVICE_FEE_LABEL || "Cargo por servicio";

export const TICKET_PCT_LABEL = `${TICKET_BPS / 100}%`;

export const ticketFoundationText = `${TICKET_PCT_LABEL} del precio de tu boleto va a la fundación`;

export const donationFoundationText = BASIS === "net"
  ? "Tu donación, menos la comisión del procesador de pago, se entrega íntegra a la fundación."
  : "El 100% de tu donación se entrega a la fundación.";
