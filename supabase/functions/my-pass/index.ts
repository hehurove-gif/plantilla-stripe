/**
 * GET /functions/v1/my-pass      (requiere sesión iniciada)
 *
 * Devuelve el QR de entrada del usuario y el estado de sus pagos:
 * {
 *   user: { id, email, full_name },
 *   qr: "EVT1.<id>.<firma>" | null,   // null si aún no tiene boletos pagados
 *   tickets: { allowed, used, remaining },
 *   orders: [{ id, kind, status, quantity, total_cents, foundation_cents, ticket_type_name, paid_at, created_at }]
 * }
 */
import { admin, corsHeaders, json } from "../_shared/clients.ts";
import { getUser, passSecret } from "../_shared/auth.ts";
import { signPass } from "../_shared/pass.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const user = await getUser(req);
  if (!user) return json({ error: "Inicia sesión" }, 401);

  const [{ data: profile }, { data: orders, error: e1 }, { data: summary, error: e2 }] = await Promise.all([
    admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    admin.from("orders")
      .select("id, kind, status, quantity, total_cents, foundation_cents, paid_at, created_at, ticket_types(name)")
      .eq("user_id", user.id)
      .neq("status", "expired")
      .order("created_at", { ascending: false }),
    admin.rpc("pass_summary", { p_user: user.id }).single(),
  ]);
  if (e1 || e2) {
    console.error(e1 ?? e2);
    return json({ error: "No se pudo cargar tu boleto" }, 500);
  }

  const tickets = summary as { allowed: number; used: number; remaining: number };

  return json({
    user: { id: user.id, email: user.email, full_name: profile?.full_name ?? null },
    qr: tickets.allowed > 0 ? await signPass(user.id, passSecret()) : null,
    tickets,
    orders: (orders ?? []).map(({ ticket_types, ...o }) => ({
      ...o,
      ticket_type_name: (ticket_types as unknown as { name: string } | null)?.name ?? null,
    })),
  });
});
