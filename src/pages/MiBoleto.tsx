import { AuthForm } from "../components/AuthForm";
import { MyPassCard } from "../components/MyPassCard";
import { signOut, useSession } from "../lib/useSession";
import { useMyPass } from "../lib/useMyPass";

/** /mi-boleto — QR de entrada y pagos del usuario. */
export function MiBoleto() {
  const session = useSession();
  const { pass, error, loading } = useMyPass(!!session);

  if (session === undefined) return <p aria-busy="true">Cargando…</p>;

  return (
    <main style={{ maxWidth: 520, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <p><a href="/">← Volver al evento</a></p>
      <h1>Mi entrada</h1>
      {!session ? (
        <AuthForm intro="Inicia sesión para ver tu QR de entrada." />
      ) : (
        <>
          {error && <p role="alert">{error}</p>}
          {!pass && loading && <p aria-busy="true">Cargando tu boleto…</p>}
          {pass && <MyPassCard pass={pass} />}
          <p><button type="button" onClick={() => signOut()}>Cerrar sesión</button></p>
        </>
      )}
    </main>
  );
}
