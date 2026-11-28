import { useState, type FormEvent } from "react";
import type { Provider } from "@supabase/supabase-js";
import { oauthErrorOnLoad, signIn, signInWithProvider, signUp } from "../lib/useSession";
import { AUTH_EMAIL_ENABLED, AUTH_PROVIDERS, PROVIDER_LABELS } from "../lib/authProviders";

const ERRORS: Record<string, string> = {
  "Invalid login credentials": "Correo o contraseña incorrectos",
  "User already registered": "Ese correo ya tiene cuenta. Inicia sesión.",
  "Email not confirmed": "Confirma tu correo antes de entrar",
};

type Msg = { kind: "error" | "info"; text: string } | null;

/**
 * Registro / inicio de sesión.
 * - Botones de proveedor (Google, Apple, …): un clic crea la cuenta o inicia sesión.
 * - Correo y contraseña como alternativa (plegado si hay proveedores).
 * En ambos casos el trigger crea el perfil en public.profiles.
 *
 * Los botones son texto a propósito: en Lovable usen los recursos oficiales
 * de cada marca (logo y colores) según sus guías. data-provider sirve para estilizar.
 */
export function AuthForm({ intro, onBeforeRedirect }: { intro?: string; onBeforeRedirect?: () => void }) {
  const hasProviders = AUTH_PROVIDERS.length > 0;
  const [showEmail, setShowEmail] = useState(!hasProviders);
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(oauthErrorOnLoad ? { kind: "error", text: oauthErrorOnLoad } : null);

  async function onProvider(provider: Provider) {
    setBusy(provider); setMsg(null);
    try {
      onBeforeRedirect?.();
      await signInWithProvider(provider); // el navegador se va al proveedor
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "No se pudo iniciar sesión" });
      setBusy(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy("email"); setMsg(null);
    try {
      if (mode === "signup") {
        const { needsConfirmation } = await signUp(email.trim(), password, name.trim());
        if (needsConfirmation) {
          setMsg({ kind: "info", text: "Te enviamos un correo para confirmar tu cuenta. Después inicia sesión." });
          setMode("signin");
        }
      } else {
        await signIn(email.trim(), password);
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : "Error";
      setMsg({ kind: "error", text: ERRORS[text] ?? text });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="auth-form">
      {intro && <p>{intro}</p>}

      {hasProviders && (
        <div className="auth-providers" style={{ display: "grid", gap: 8, maxWidth: 320 }}>
          {AUTH_PROVIDERS.map((p) => (
            <button key={p} type="button" data-provider={p} disabled={!!busy} onClick={() => onProvider(p)}>
              {busy === p ? "Redirigiendo…" : `Continuar con ${PROVIDER_LABELS[p]}`}
            </button>
          ))}
        </div>
      )}

      {AUTH_EMAIL_ENABLED && hasProviders && !showEmail && (
        <p>
          <button type="button" className="auth-email-toggle" onClick={() => setShowEmail(true)}>
            Usar mi correo
          </button>
        </p>
      )}

      {AUTH_EMAIL_ENABLED && showEmail && (
        <form onSubmit={onSubmit}>
          {hasProviders && <p className="auth-divider"><small>o con tu correo</small></p>}
          {mode === "signup" && (
            <label style={{ display: "block" }}>
              Nombre completo{" "}
              <input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
          )}
          <label style={{ display: "block" }}>
            Correo{" "}
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
          <label style={{ display: "block" }}>
            Contraseña{" "}
            <input required type="password" minLength={8} value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"} />
          </label>
          <button type="submit" disabled={!!busy}>
            {busy === "email" ? "Un momento…" : mode === "signup" ? "Crear cuenta" : "Iniciar sesión"}
          </button>{" "}
          <button type="button" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMsg(null); }}>
            {mode === "signup" ? "Ya tengo cuenta" : "Crear cuenta nueva"}
          </button>
        </form>
      )}

      {msg && <p role={msg.kind === "error" ? "alert" : "status"}>{msg.text}</p>}
    </div>
  );
}
