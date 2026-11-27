import { useState, type FormEvent } from "react";
import { signIn, signUp } from "../lib/useSession";

const ERRORS: Record<string, string> = {
  "Invalid login credentials": "Correo o contraseña incorrectos",
  "User already registered": "Ese correo ya tiene cuenta. Inicia sesión.",
  "Email not confirmed": "Confirma tu correo antes de entrar",
};

/** Registro / inicio de sesión. Al registrarse se crea el perfil en la BD (trigger). */
export function AuthForm({ intro }: { intro?: string }) {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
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
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={onSubmit}>
      {intro && <p>{intro}</p>}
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
      <button type="submit" disabled={busy}>
        {busy ? "Un momento…" : mode === "signup" ? "Crear cuenta" : "Iniciar sesión"}
      </button>{" "}
      <button type="button" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMsg(null); }}>
        {mode === "signup" ? "Ya tengo cuenta" : "Crear cuenta nueva"}
      </button>
      {msg && <p role={msg.kind === "error" ? "alert" : "status"}>{msg.text}</p>}
    </form>
  );
}
