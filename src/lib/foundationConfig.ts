import { parseBasis } from "../../supabase/functions/_shared/foundation";

// Solo para textos en pantalla. El cálculo real lo hace el webhook con
// FOUNDATION_TICKET_BPS / FOUNDATION_BASIS. Mantén ambos iguales.
export const TICKET_BPS = Number(import.meta.env.VITE_FOUNDATION_TICKET_BPS ?? 1000);
export const BASIS = parseBasis(import.meta.env.VITE_FOUNDATION_BASIS);
export const TICKET_PCT_LABEL = `${TICKET_BPS / 100}%`;

export const ticketFoundationText = BASIS === "net"
  ? `${TICKET_PCT_LABEL} de lo recaudado por boletos (después de comisiones de pago) va a la fundación`
  : `${TICKET_PCT_LABEL} de cada boleto va a la fundación`;

export const donationFoundationText = BASIS === "net"
  ? "Tu donación, menos la comisión del procesador de pago, se entrega íntegra a la fundación."
  : "El 100% de tu donación se entrega a la fundación.";
