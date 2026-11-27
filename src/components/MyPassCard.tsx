import { formatMXN } from "../../supabase/functions/_shared/foundation";
import type { MyPass } from "../lib/checkout";
import { EntryQR } from "./EntryQR";
import { PaymentStatus } from "./PaymentStatus";

/**
 * QR de entrada + resumen de boletos + historial de pagos del usuario.
 * El QR solo aparece cuando hay al menos un boleto PAGADO (validado por Stripe).
 */
export function MyPassCard({ pass }: { pass: MyPass }) {
  const { tickets, qr, orders, user } = pass;
  const pending = orders.filter((o) => o.status === "pending" && o.kind === "ticket");

  return (
    <section className="my-pass" aria-label="Mi entrada">
      {qr ? (
        <>
          <p className="my-pass-ok" role="status" style={{ fontWeight: 600, color: "#2b8a3e" }}>
            ✓ Pago confirmado · {tickets.allowed} {tickets.allowed === 1 ? "boleto" : "boletos"}
          </p>
          <EntryQR value={qr} downloadName={`entrada-${user.full_name ?? "evento"}`} />
          <p>
            {user.full_name && <><strong>{user.full_name}</strong><br /></>}
            Este QR da acceso a <strong>{tickets.allowed}</strong> {tickets.allowed === 1 ? "persona" : "personas"}.
            {tickets.used > 0 && <> Ya {tickets.used === 1 ? "entró 1" : `entraron ${tickets.used}`}, quedan <strong>{tickets.remaining}</strong>.</>}
          </p>
          <p><small>Muéstralo en la entrada desde tu celular o impreso. Es personal: no lo compartas.</small></p>
        </>
      ) : pending.length ? (
        <p role="status">Tu pago se está procesando. El QR aparecerá aquí en cuanto se confirme.</p>
      ) : (
        <p>Aún no tienes boletos pagados.</p>
      )}

      {pending.length > 0 && qr && (
        <p role="status">Tienes {pending.length} pago(s) en proceso. Se sumarán a este mismo QR al confirmarse.</p>
      )}

      {orders.length > 0 && (
        <table className="my-orders" style={{ width: "100%", borderCollapse: "collapse" }}>
          <caption style={{ textAlign: "left", fontWeight: 600 }}>Mis pagos</caption>
          <thead>
            <tr><th align="left">Concepto</th><th align="right">Monto</th><th align="right">Estado</th></tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>
                  {o.kind === "ticket" ? `${o.quantity} × ${o.ticket_type_name ?? "Boleto"}` : "Donación"}
                  <br /><small>{new Date(o.paid_at ?? o.created_at).toLocaleString("es-MX")}</small>
                </td>
                <td align="right">{formatMXN(o.total_cents)}</td>
                <td align="right"><PaymentStatus status={o.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
