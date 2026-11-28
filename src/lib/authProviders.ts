import type { Provider } from "@supabase/supabase-js";

/**
 * Proveedores de inicio de sesión que se muestran como botones.
 * Configúralos con VITE_AUTH_PROVIDERS (lista separada por comas, en el
 * orden en que deben aparecer). Cada uno debe estar ACTIVADO en
 * Supabase → Authentication → Sign In / Providers, o el botón dará error.
 *
 *   VITE_AUTH_PROVIDERS=google,apple,facebook
 *
 * VITE_AUTH_EMAIL=false oculta el formulario de correo y contraseña.
 */
export const PROVIDER_LABELS: Partial<Record<Provider, string>> = {
  google: "Google",
  apple: "Apple",
  facebook: "Facebook",
  azure: "Microsoft",
  discord: "Discord",
  twitch: "Twitch",
  github: "GitHub",
};

export function parseProviders(value: string | undefined): Provider[] {
  const raw = (value ?? "google").split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);
  const known = raw.filter((p): p is Provider => p in PROVIDER_LABELS);
  const unknown = raw.filter((p) => !(p in PROVIDER_LABELS));
  if (unknown.length) console.warn(`VITE_AUTH_PROVIDERS: se ignoran proveedores desconocidos: ${unknown.join(", ")}`);
  return [...new Set(known)];
}

export const AUTH_PROVIDERS = parseProviders(import.meta.env.VITE_AUTH_PROVIDERS);
export const AUTH_EMAIL_ENABLED = (import.meta.env.VITE_AUTH_EMAIL ?? "true").toLowerCase() !== "false";
