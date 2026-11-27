import { PiggyBank } from "./components/PiggyBank";
import { TicketPicker } from "./components/TicketPicker";
import { DonationForm } from "./components/DonationForm";
import { Gracias } from "./pages/Gracias";

// Ruteo mínimo para probar la plantilla sola. En Lovable usa react-router:
//   <Route path="/" element={<Home/>} />  <Route path="/gracias" element={<Gracias/>} />
export default function App() {
  if (window.location.pathname.startsWith("/gracias")) return <Gracias />;

  const canceled = new URLSearchParams(window.location.search).has("cancelado");
  const goal = Number(import.meta.env.VITE_FOUNDATION_GOAL_CENTS) || undefined;

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <h1>Evento</h1>
      {canceled && <p role="status">El pago se canceló. No se hizo ningún cargo.</p>}
      <PiggyBank goalCents={goal} />
      <h2>Boletos</h2>
      <TicketPicker />
      <h2>Donar</h2>
      <DonationForm />
    </main>
  );
}
