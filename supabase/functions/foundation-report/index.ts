/**
 * GET /functions/v1/foundation-report            → JSON con totales y desglose diario
 * GET /functions/v1/foundation-report?format=csv → CSV de todas las órdenes pagadas
 *
 * Header obligatorio:  x-admin-token: <ADMIN_REPORT_TOKEN>
 *
 * Es el respaldo para el cheque: cuánto se le debe a la fundación y de dónde sale.
 */
import { admin, json } from "../_shared/clients.ts";

const TOKEN = Deno.env.get("ADMIN_REPORT_TOKEN");

Deno.serve(async (req) => {
  if (!TOKEN || req.headers.get("x-admin-token") !== TOKEN) {
    return json({ error: "No autorizado" }, 401);
  }

  const format = new URL(req.url).searchParams.get("format");

  if (format === "csv") {
    const { data, error } = await admin
      .from("orders")
      .select("paid_at, kind, quantity, total_cents, ticket_subtotal_cents, insurance_cents, service_fee_cents, refunded_cents, stripe_fee_cents, foundation_cents, commission_cents, stripe_payment_intent_id, status")
      .in("status", ["paid", "partially_refunded", "refunded"])
      .order("paid_at");
    if (error) return json({ error: error.message }, 500);

    const header = [
      "fecha_pago", "tipo", "cantidad", "precio_boletos_mxn", "seguro_mxn", "cargo_servicio_mxn",
      "cobrado_mxn", "reembolsado_mxn", "comision_stripe_mxn", "fundacion_mxn", "comision_mxn",
      "payment_intent", "estatus",
    ];
    const mxn = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));
    const lines = (data ?? []).map((o) => [
      o.paid_at, o.kind, o.quantity, mxn(o.ticket_subtotal_cents), mxn(o.insurance_cents), mxn(o.service_fee_cents),
      mxn(o.total_cents), mxn(o.refunded_cents), mxn(o.stripe_fee_cents), mxn(o.foundation_cents), mxn(o.commission_cents),
      o.stripe_payment_intent_id, o.status,
    ].join(","));
    return new Response([header.join(","), ...lines].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="fundacion-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const [{ data: totals, error: e1 }, { data: daily, error: e2 }] = await Promise.all([
    admin.from("foundation_piggy_bank").select("*").single(),
    admin.from("foundation_report").select("*"),
  ]);
  if (e1 || e2) return json({ error: (e1 ?? e2)!.message }, 500);
  return json({ totals, daily });
});
