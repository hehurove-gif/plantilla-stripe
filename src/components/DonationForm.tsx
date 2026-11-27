import { useState } from "react";
import {
  formatMXN,
  parsePesosToCents,
  validateDonationCents,
} from "../../supabase/functions/_shared/foundation";
import { donationFoundationText } from "../lib/foundationConfig";
import { donate } from "../lib/checkout";

const PRESETS_CENTS = [10000, 25000, 50000, 100000]; // $100, $250, $500, $1,000

export function DonationForm() {
  const [amount, setAmount] = useState("250");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cents = parsePesosToCents(amount);
  const validation = cents === null ? "Escribe un monto válido" : validateDonationCents(cents);

  async function onDonate() {
    if (cents === null || validation) return;
    setBusy(true); setError(null);
    try { await donate(cents, name || undefined); }
    catch (e) { setError(e instanceof Error ? e.message : "Error"); setBusy(false); }
  }

  return (
    <section className="donation-form" aria-label="Donar a la fundación">
      <div>
        {PRESETS_CENTS.map((c) => (
          <button key={c} type="button" onClick={() => setAmount(String(c / 100))}
            aria-pressed={cents === c}>
            {formatMXN(c)}
          </button>
        ))}
      </div>
      <label>
        Otro monto (MXN){" "}
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label>
        Nombre para agradecerte (opcional){" "}
        <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
      <p>{donationFoundationText}</p>
      <button onClick={onDonate} disabled={busy || !!validation}>
        {busy ? "Redirigiendo…" : cents ? `Donar ${formatMXN(cents)}` : "Donar"}
      </button>
      {(error || (amount && validation)) && <p role="alert">{error ?? validation}</p>}
    </section>
  );
}
