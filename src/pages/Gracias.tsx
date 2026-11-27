import { useEffect, useState } from "react";
import { formatMXN } from "../../supabase/functions/_shared/foundation";
import { fetchOrderStatus, NotFoundError, type OrderStatus } from "../lib/checkout";
import { useSession } from "../lib/useSession";
import { useMyPass } from "../lib/useMyPass";
import { MyPassCard } from "../components/MyPassCard";
import { PiggyBank } from "../components/PiggyBank";
import { PriceBreakdown } from "../components/PriceBreakdown";

const MAX_TRIES = 20; // ~1 min con backoff
const delay = (n: number) => Math.min(1000 * 1.3 ** n, 5000);

/**
 * /gracias?session_id=cs_...  — Stripe regresa aquí.
 *
 * No se confía en que llegar a esta URL signifique "pagado": se pregunta
 * al servidor, que a su vez confirma con Stripe (order-status).
 */
export function Gracias() {
  const sessionId = new URLSearchParams(window.location.search).get("session_id") ?? "";
  const [order, setOrder] = useState<OrderStatus | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [notFound, setNotFound] = useState(!sessionId);

  const session = useSession();
  const isPaidTicket = order?.status === "paid" && order.kind === "ticket";
  const { pass, refresh } = useMyPass(!!session && isPaidTicket);

  useEffect(() => {
    if (!sessionId) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const poll = async () => {
      try {
        const o = await fetchOrderStatus(sessionId);
        if (!alive) return;
        setOrder(o);
        if (o.status !== "pending") return; // estado final
      } catch (e) {
        if (e instanceof NotFoundError) { setNotFound(true); return; }
      }
      if (++tries < MAX_TRIES) timer = setTimeout(poll, delay(tries));
      else setGaveUp(true);
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [sessionId]);

  useEffect(() => { if (isPaidTicket) refresh(); }, [isPaidTicket, refresh]);

  return (
    <main style={{ maxWidth: 520, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <PaymentResult order={order} gaveUp={gaveUp} notFound={notFound} />

      {isPaidTicket && (session
        ? (pass ? <MyPassCard pass={pass} /> : <p aria-busy="true">Generando tu QR…</p>)
        : <p><a href="/mi-boleto">Inicia sesión para ver tu QR de entrada</a></p>)}

      <PiggyBank />
      <p><a href="/">← Volver al evento</a></p>
    </main>
  );
}

function PaymentResult({ order, gaveUp, notFound }: { order: OrderStatus | null; gaveUp: boolean; notFound: boolean }) {
  if (notFound) {
    return (
      <section data-state="not-found">
        <h1>No encontramos este pago</h1>
        <p>Si se hizo un cargo, revisa <a href="/mi-boleto">Mi entrada</a> o escríbenos con tu recibo de Stripe.</p>
      </section>
    );
  }

  if (!order || (order.status === "pending" && !gaveUp)) {
    const charged = order?.payment_confirmed_by_stripe;
    return (
      <section data-state="verifying" aria-busy="true">
        <h1>Verificando tu pago…</h1>
        <p>{charged
          ? "Stripe ya confirmó el cobro. Estamos terminando de registrarlo."
          : "Estamos confirmando con el banco. No cierres esta página."}</p>
      </section>
    );
  }

  if (order.status === "pending") {
    return (
      <section data-state="pending">
        <h1>Tu pago está en proceso</h1>
        <p>Si pagaste en OXXO, se confirmará cuando se acredite (puede tardar hasta 1 día hábil).
          Te avisaremos por correo y tu QR aparecerá en <a href="/mi-boleto">Mi entrada</a>.</p>
      </section>
    );
  }

  if (order.status === "expired") {
    return (
      <section data-state="failed">
        <h1>El pago no se completó</h1>
        <p>No se hizo ningún cargo. <a href="/">Intentar de nuevo</a></p>
      </section>
    );
  }

  if (order.status === "refunded") {
    return <section data-state="refunded"><h1>Este pago fue reembolsado</h1></section>;
  }

  // paid / partially_refunded
  return (
    <section data-state="paid" role="status">
      <h1 style={{ color: "#2b8a3e" }}>✓ ¡Pago confirmado!</h1>
      {order.kind === "ticket" ? (
        <>
          <PriceBreakdown
            quantity={order.quantity}
            ticketName={order.ticket_type_name}
            ticketSubtotalCents={order.ticket_subtotal_cents ?? order.total_cents}
            insuranceCents={order.insurance_cents}
            serviceFeeCents={order.service_fee_cents}
            totalCents={order.total_cents}
            totalLabel="Pagado"
          />
          <p>{formatMXN(order.foundation_cents)} del precio de tu boleto van a la fundación. Te llegará el recibo por correo.</p>
        </>
      ) : (
        <p>Donaste {formatMXN(order.total_cents)}. {formatMXN(order.foundation_cents)} llegan a la fundación. ¡Gracias!</p>
      )}
    </section>
  );
}
