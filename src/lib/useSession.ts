import { useEffect, useState } from "react";
import type { Provider, Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

/** Sesión actual de Supabase Auth. undefined = cargando, null = sin sesión. */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return session;
}

export async function signUp(email: string, password: string, fullName: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    // full_name lo copia el trigger handle_new_user a public.profiles
    options: { data: { full_name: fullName }, emailRedirectTo: window.location.href },
  });
  if (error) throw error;
  // Si "Confirm email" está activo en Supabase, no hay sesión hasta confirmar.
  return { needsConfirmation: !data.session };
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export const signOut = () => supabase.auth.signOut();

/**
 * Inicia sesión con Google, Apple, etc. Sale del sitio hacia el proveedor y
 * regresa a la MISMA página (debe estar en Supabase → Auth → Redirect URLs).
 * Si el usuario no tenía cuenta, se crea en ese momento (y su perfil, por el trigger).
 */
export async function signInWithProvider(provider: Provider) {
  const back = new URL(window.location.href);
  back.hash = "";
  // Quita restos de un intento anterior para no mostrar errores viejos
  ["error", "error_code", "error_description"].forEach((k) => back.searchParams.delete(k));

  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: back.toString(),
      // Google: deja elegir cuenta (útil en computadoras compartidas)
      queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
    },
  });
  if (error) throw error;
}

/**
 * Si el proveedor regresó con error (usuario canceló, proveedor mal
 * configurado), lo devuelve en español y limpia la URL.
 */
export function consumeOAuthError(): string | null {
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const code = url.searchParams.get("error") ?? hash.get("error");
  if (!code) return null;
  const desc = url.searchParams.get("error_description") ?? hash.get("error_description") ?? "";

  ["error", "error_code", "error_description"].forEach((k) => url.searchParams.delete(k));
  if (hash.has("error")) url.hash = "";
  window.history.replaceState(null, "", url.toString());

  if (code === "access_denied") return "Cancelaste el inicio de sesión.";
  if (/provider is not enabled/i.test(desc)) return "Ese método de inicio de sesión no está activado todavía.";
  return `No se pudo iniciar sesión${desc ? `: ${desc.replace(/\+/g, " ")}` : "."}`;
}

/** Error del último intento con proveedor, leído UNA vez al cargar la página. */
export const oauthErrorOnLoad: string | null =
  typeof window !== "undefined" ? consumeOAuthError() : null;
