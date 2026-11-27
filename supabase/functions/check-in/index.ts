/**
 * POST /functions/v1/check-in      (solo usuarios con role staff/admin)
 *
 * Body: { "qr": "EVT1.<id>.<firma>", "people": 0 }
 *   people = 0 → solo consulta (al escanear)
 *   people = N → registra la entrada de N personas (al confirmar)
 *
 * Respuesta:
 * { valid: true, attendee: { full_name, email }, allowed, used, remaining, admitted,
 *   history: [{ people, created_at }] }
 * { valid: false, reason: "..." }
 */
import { admin, corsHeaders, json } from "../_shared/clients.ts";
import { getUser, isStaff, passSecret } from "../_shared/auth.ts";
import { verifyPass } from "../_shared/pass.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const staff = await getUser(req);
  if (!isStaff(staff)) return json({ error: "Solo personal autorizado" }, 403);

  let body: { qr?: unknown; people?: unknown };
  try { body = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }

  const people = Number(body.people ?? 0);
  if (!Number.isInteger(people) || people < 0 || people > 50) {
    return json({ error: "people inválido" }, 400);
  }

  const userId = await verifyPass(String(body.qr ?? ""), passSecret());
  if (!userId) return json({ valid: false, reason: "QR no válido o alterado" });

  const { data, error } = await admin
    .rpc("perform_check_in", { p_user: userId, p_people: people, p_staff: staff!.id })
    .single();
  if (error) {
    if (error.message.includes("USER_NOT_FOUND")) return json({ valid: false, reason: "Usuario no encontrado" });
    console.error(error);
    return json({ error: "Error al registrar" }, 500);
  }
  const r = data as { allowed: number; used: number; remaining: number; admitted: number };

  const [{ data: profile }, { data: history }] = await Promise.all([
    admin.from("profiles").select("full_name, email").eq("id", userId).single(),
    admin.from("check_ins").select("people, created_at").eq("user_id", userId)
      .order("created_at", { ascending: false }).limit(10),
  ]);

  if (r.allowed === 0) {
    return json({ valid: false, reason: "Este usuario no tiene boletos pagados", attendee: profile });
  }

  return json({
    valid: true,
    attendee: profile,
    ...r,
    rejected: people > 0 && r.admitted === 0, // pidió más entradas de las que quedan
    history: history ?? [],
  });
});
