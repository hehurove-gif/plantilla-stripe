import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Variables que DEBEN existir al compilar para producción. En Cloudflare
// Workers Builds se definen en Settings → Build → Variables and secrets.
// Vite las incrusta en el JS al compilar: cambiarlas requiere un nuevo build.
const REQUIRED = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"];

function requireEnv(env: Record<string, string>): Plugin {
  return {
    name: "require-env",
    apply: "build",
    configResolved() {
      const missing = REQUIRED.filter((k) => !env[k]);
      if (missing.length) {
        throw new Error(
          `Faltan variables de entorno para el build: ${missing.join(", ")}.\n` +
          "En Cloudflare: Workers → tu proyecto → Settings → Build → Variables. En local: .env",
        );
      }
      if (!/^https:\/\/.+/.test(env.VITE_SUPABASE_URL)) {
        throw new Error("VITE_SUPABASE_URL debe empezar con https://");
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env } as Record<string, string>;
  return {
    // El sitio debe vivir en la raíz de su dominio o subdominio (p. ej.
    // boletos.ejemplo.com), no en una subruta: las rutas internas asumen "/".
    base: "/",
    plugins: [react(), requireEnv(env)],
  };
});
