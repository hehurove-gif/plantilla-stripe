import { useEffect, useState } from "react";
import { formatMXN } from "../../supabase/functions/_shared/foundation";
import { fetchOrderStatus, type OrderStatus } from "../lib/checkout";
import { PiggyBank } from "../components/PiggyBank";

/**
 * Página a la que Stripe regresa: /gracias?session_id=cs_...
 * El webhook puede tardar unos segundos, así que se consulta varias veces.
 */
export function Gracias() {
  const sessionId = new URLSearchParams(window.location.search).get("session_id") ?? "";
  const [order, setOrder] = useState<OrderStatus | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const o = await fetchOrderStatus(sessionId);
        setOrder(o);
        if (o.status !== "pending") return;
      } catch { /* reintenta */ }
      if (++tries < 10) timer = setTimeout(poll, 2000);
    };
    poll();
    return () => clearTimeout(timer);
  }, [sessionId]);

  return (
    <main>
      <h1>¡Gracias!</h1>
      {!order && <p>Confirmando tu pago…</p>}
      {order?.status === "pending" && (
        <p>Tu pago está en proceso. Si pagaste en OXXO, se confirmará cuando se acredite.</p>
      )}
      {order?.status === "paid" && order.kind === "ticket" && (
        <p>Compraste {order.quantity} boleto(s) por {formatMXN(order.total_cents)}.{" "}
          {formatMXN(order.foundation_cents)} van a la fundación. Te llegará el recibo por correo.</p>
      )}
      {order?.status === "paid" && order.kind === "donation" && (
        <p>Donaste {formatMXN(order.total_cents)}. {formatMXN(order.foundation_cents)} llegan a la fundación.</p>
      )}
      <PiggyBank />
    </main>
  );
}
