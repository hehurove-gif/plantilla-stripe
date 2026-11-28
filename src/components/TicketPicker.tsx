import { useEffect, useState } from "react";
import { formatMXN, MAX_TICKETS_PER_ORDER, quoteTickets } from "../../supabase/functions/_shared/foundation";
import { FEE, PASS_FEES_TO_BUYER, TICKET_BPS, ticketFoundationText } from "../lib/foundationConfig";
import { PriceBreakdown } from "./PriceBreakdown";
import { buyTickets, fetchTicketTypes, type TicketType } from "../lib/checkout";
import { useSession } from "../lib/useSession";
import { AuthForm } from "./AuthForm";

// La selección sobrevive al viaje a Google/Apple y de regreso (solo en esta pestaña).
const SELECTION_KEY = "ticket-picker:selection";

function loadSelection(): { id: string; qty: number } | null {
  try {
    const raw = sessionStorage.getItem(SELECTION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveSelection(id: string, qty: number) {
  try { sessionStorage.setItem(SELECTION_KEY, JSON.stringify({ id, qty })); } catch { /* sin storage */ }
}

export function TicketPicker() {
  const session = useSession();
  const [types, setTypes] = useState<TicketType[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTicketTypes()
      .then((t) => {
        setTypes(t);
        const saved = loadSelection();
        const match = saved && t.find((x) => x.id === saved.id && x.remaining !== 0);
        if (match) {
          setSelected(match.id);
          setQty(Math.max(1, Math.min(saved.qty, MAX_TICKETS_PER_ORDER, match.remaining ?? MAX_TICKETS_PER_ORDER)));
        } else {
          setSelected(t[0]?.id ?? "");
        }
      })
      .catch(() => setError("No se pudieron cargar los boletos"));
  }, []);

  const current = types.find((t) => t.id === selected);
  const maxQty = Math.min(MAX_TICKETS_PER_ORDER, current?.remaining ?? MAX_TICKETS_PER_ORDER);
  const quote = current
    ? quoteTickets({
      unitPriceCents: current.price_cents,
      unitInsuranceCents: current.insurance_cents ?? 0,
      quantity: qty,
      foundationBps: TICKET_BPS,
      passFeesToBuyer: PASS_FEES_TO_BUYER,
      fee: FEE,
    })
    : null;

  async function onBuy() {
    if (!current) return;
    setBusy(true); setError(null);
    try { await buyTickets(current.id, qty); }
    catch (e) { setError(e instanceof Error ? e.message : "Error"); setBusy(false); }
  }

  return (
    <section className="ticket-picker" aria-label="Comprar boletos">
      {types.map((t) => (
        <label key={t.id} style={{ display: "block" }}>
          <input type="radio" name="ticket" value={t.id} checked={selected === t.id}
            disabled={t.remaining === 0}
            onChange={() => { setSelected(t.id); setQty(1); }} />
          {" "}{t.name} — {formatMXN(t.price_cents)}
          {t.remaining === 0 ? " (agotado)" : t.remaining !== null ? ` (${t.remaining} disponibles)` : ""}
        </label>
      ))}

      <label>
        Cantidad{" "}
        <input type="number" min={1} max={Math.max(1, maxQty)} value={qty}
          onChange={(e) => setQty(Math.max(1, Math.min(maxQty, Number(e.target.value) || 1)))} />
      </label>

      {quote && (
        <PriceBreakdown
          quantity={qty}
          ticketName={current?.name}
          ticketSubtotalCents={quote.ticketSubtotalCents}
          insuranceCents={quote.insuranceCents}
          serviceFeeCents={quote.serviceFeeCents}
          totalCents={quote.totalCents}
          note={`${ticketFoundationText}: ${formatMXN(quote.foundationCents)}`}
        />
      )}

      {session ? (
        <button onClick={onBuy} disabled={busy || !current || maxQty < 1}>
          {busy ? "Redirigiendo…" : "Comprar boletos"}
        </button>
      ) : session === null ? (
        <AuthForm
          intro="Crea tu cuenta o inicia sesión para comprar. Tu QR de entrada quedará ligado a ella."
          onBeforeRedirect={() => saveSelection(selected, qty)}
        />
      ) : null}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
