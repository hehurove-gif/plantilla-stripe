import type { OrderStatusValue } from "../lib/checkout";

const LABELS: Record<OrderStatusValue, { text: string; icon: string; color: string }> = {
  paid:               { text: "Pagado",              icon: "✓", color: "#2b8a3e" },
  pending:            { text: "Pago en proceso",     icon: "…", color: "#e67700" },
  expired:            { text: "No se completó",      icon: "✕", color: "#868e96" },
  refunded:           { text: "Reembolsado",         icon: "↺", color: "#868e96" },
  partially_refunded: { text: "Reembolso parcial",   icon: "↺", color: "#e67700" },
};

/** Etiqueta de estado de pago. data-status para estilizar en Lovable. */
export function PaymentStatus({ status }: { status: OrderStatusValue }) {
  const l = LABELS[status];
  return (
    <span className="payment-status" data-status={status}
      style={{ color: l.color, fontWeight: 600, whiteSpace: "nowrap" }}>
      <span aria-hidden="true">{l.icon}</span> {l.text}
    </span>
  );
}
