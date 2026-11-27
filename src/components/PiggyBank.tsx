import { formatMXN } from "../../supabase/functions/_shared/foundation";
import { usePiggyBank } from "../lib/usePiggyBank";
import { BASIS, TICKET_PCT_LABEL } from "../lib/foundationConfig";

type Props = {
  /** Meta opcional en centavos para mostrar % de avance. */
  goalCents?: number;
  ticketPercentLabel?: string; // "10%"
};

/**
 * Alcancía: 10% de boletos + donaciones = total para la fundación.
 * Con FOUNDATION_BASIS=net los montos ya vienen sin la comisión de Stripe.
 * Diseño mínimo a propósito: el equipo de Lovable le pone el estilo final.
 * Lo importante son los datos y las clases/data-attributes para estilizar.
 */
export function PiggyBank({ goalCents, ticketPercentLabel = TICKET_PCT_LABEL }: Props) {
  const { totals, error } = usePiggyBank();

  if (error) return <p role="alert">No se pudo cargar la alcancía.</p>;
  if (!totals) return <p aria-busy="true">Cargando alcancía…</p>;

  const { from_tickets_cents: t, from_donations_cents: d, total_cents: total } = totals;
  const base = goalCents && goalCents > 0 ? Math.max(goalCents, total) : total || 1;
  const pctTickets = (t / base) * 100;
  const pctDonations = (d / base) * 100;
  const fill = Math.min(100, ((t + d) / base) * 100);

  return (
    <section className="piggy-bank" aria-label="Alcancía de la fundación">
      <PiggySvg fillPercent={goalCents ? fill : 100} />

      <p className="piggy-total" aria-live="polite">
        <strong>{formatMXN(total)}</strong> para la fundación
        {goalCents ? <> · meta {formatMXN(goalCents)}</> : null}
      </p>

      {/* Barra apilada: boletos + donaciones */}
      <div className="piggy-bar" style={{ display: "flex", height: 16, background: "#eee", borderRadius: 8, overflow: "hidden" }}>
        <div data-part="tickets" style={{ width: `${pctTickets}%`, background: "#f4a3b5" }} />
        <div data-part="donations" style={{ width: `${pctDonations}%`, background: "#d6336c" }} />
      </div>

      <dl className="piggy-breakdown">
        <div>
          <dt>{ticketPercentLabel} de boletos ({totals.tickets_sold} vendidos)</dt>
          <dd>{formatMXN(t)}</dd>
        </div>
        <div>
          <dt>Donaciones ({totals.donations_count})</dt>
          <dd>{formatMXN(d)}</dd>
        </div>
      </dl>
      {BASIS === "net" && <small>Montos netos, después de comisiones de pago.</small>}
    </section>
  );
}

/** Cerdito SVG que se "llena" de abajo hacia arriba. */
function PiggySvg({ fillPercent }: { fillPercent: number }) {
  const h = 100;
  const y = h - (h * Math.max(0, Math.min(100, fillPercent))) / 100;
  return (
    <svg viewBox="0 0 140 100" width="180" role="img" aria-hidden="true">
      <defs>
        <clipPath id="piggy-shape">
          <ellipse cx="68" cy="55" rx="50" ry="36" />
          <circle cx="112" cy="50" r="14" />
          <rect x="35" y="80" width="12" height="16" rx="3" />
          <rect x="85" y="80" width="12" height="16" rx="3" />
        </clipPath>
      </defs>
      <g clipPath="url(#piggy-shape)">
        <rect x="0" y="0" width="140" height="100" fill="#fde2e8" />
        <rect x="0" y={y} width="140" height={h - y} fill="#d6336c"
          style={{ transition: "y .8s ease, height .8s ease" }} />
      </g>
      <rect x="55" y="17" width="26" height="5" rx="2.5" fill="#7a1f3d" /> {/* ranura */}
      <polygon points="40,28 48,10 58,24" fill="#f4a3b5" /> {/* oreja */}
      <circle cx="98" cy="42" r="3" fill="#7a1f3d" /> {/* ojo */}
    </svg>
  );
}
