import { admin } from "./clients.ts";

export type AuthedUser = { id: string; email: string | null; role: "attendee" | "staff" | "admin" };

/**
 * Usuario de la petición (JWT de Supabase Auth en Authorization), o null
 * si viene sin sesión (solo con la anon key).
 */
export async function getUser(req: Request): Promise<AuthedUser | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null; // la anon key no es un usuario

  const { data: profile } = await admin
    .from("profiles").select("role").eq("id", data.user.id).maybeSingle();

  return {
    id: data.user.id,
    email: data.user.email ?? null,
    role: (profile?.role as AuthedUser["role"]) ?? "attendee",
  };
}

export const isStaff = (u: AuthedUser | null) => u?.role === "staff" || u?.role === "admin";

export function passSecret(): string {
  const s = Deno.env.get("PASS_QR_SECRET");
  if (!s) throw new Error("Falta PASS_QR_SECRET");
  return s;
}
