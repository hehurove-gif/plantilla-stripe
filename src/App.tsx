import { PiggyBank } from "./components/PiggyBank";
import { TicketPicker } from "./components/TicketPicker";
import { DonationForm } from "./components/DonationForm";
import { Gracias } from "./pages/Gracias";
import { MiBoleto } from "./pages/MiBoleto";
import { Escanear } from "./pages/Escanear";
import { signOut, useSession } from "./lib/useSession";
import { useMyPass } from "./lib/useMyPass";

// Ruteo mínimo para probar la plantilla sola. En Lovable usa react-router:
//   /            → Home
//   /gracias     → Gracias      (success_url de Stripe)
//   /mi-boleto   → MiBoleto     (QR de entrada)
//   /staff/escanear → Escanear  (control de acceso)
export default function App() {
  const path = window.location.pathname;
  if (path.startsWith("/gracias")) return <Gracias />;
  if (path.startsWith("/mi-boleto")) return <MiBoleto />;
  if (path.startsWith("/staff/escanear")) return <Escanear />;
  return <Home />;
}

function Home() {
  const canceled = new URLSearchParams(window.location.search).has("cancelado");
  const goal = Number(import.meta.env.VITE_FOUNDATION_GOAL_CENTS) || undefined;
  const session = useSession();
  const { pass } = useMyPass(!!session);
  const pendingTickets = pass?.orders.some((o) => o.kind === "ticket" && o.status === "pending");

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Evento</h1>
        {session && (
          <span>
            <a href="/mi-boleto">Mi entrada</a>{" · "}
            <button type="button" onClick={() => signOut()}>Salir</button>
          </span>
        )}
      </header>

      {canceled && <p role="status">El pago se canceló. No se hizo ningún cargo.</p>}

      {/* Aviso de que ya pagó: viene validado del servidor, no del navegador */}
      {pass && pass.tickets.allowed > 0 && (
        <p role="status" data-banner="paid"
          style={{ background: "#ebfbee", border: "1px solid #2b8a3e", borderRadius: 8, padding: 12 }}>
          ✓ Ya tienes <strong>{pass.tickets.allowed}</strong> {pass.tickets.allowed === 1 ? "boleto pagado" : "boletos pagados"}.{" "}
          <a href="/mi-boleto">Ver mi QR de entrada →</a>
        </p>
      )}
      {pendingTickets && (
        <p role="status" data-banner="pending"
          style={{ background: "#fff4e6", border: "1px solid #e67700", borderRadius: 8, padding: 12 }}>
          Tienes un pago en proceso. Te avisaremos cuando se confirme.
        </p>
      )}

      <PiggyBank goalCents={goal} />
      <h2>Boletos</h2>
      <TicketPicker />
      <h2>Donar</h2>
      <DonationForm />
    </main>
  );
}
