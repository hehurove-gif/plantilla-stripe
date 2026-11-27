import { formatMXN } from "../../supabase/functions/_shared/foundation";
import { INSURANCE_LABEL, SERVICE_FEE_LABEL } from "../lib/foundationConfig";

type Props = {
  quantity: number;
  ticketName?: string | null;
  ticketSubtotalCents: number;
  insuranceCents: number;
  serviceFeeCents: number;
  totalCents: number;
  /** "Por pagar" antes de comprar, "Pagado" en la confirmación. */
  totalLabel?: string;
  note?: string;
};

/** Desglose del boleto: precio + seguro + cargo por servicio = total. */
export function PriceBreakdown({
  quantity, ticketName, ticketSubtotalCents, insuranceCents, serviceFeeCents, totalCents,
  totalLabel = "Por pagar", note,
}: Props) {
  const row = (label: string, cents: number, key: string) => (
    <tr key={key} data-row={key}>
      <td>{label}</td>
      <td align="right">{formatMXN(cents)}</td>
    </tr>
  );
  return (
    <table className="price-breakdown" style={{ width: "100%", maxWidth: 360, borderCollapse: "collapse" }}>
      <tbody>
        {row(`Precio${ticketName ? ` · ${ticketName}` : ""}${quantity > 1 ? ` × ${quantity}` : ""}`, ticketSubtotalCents, "price")}
        {insuranceCents > 0 && row(`${INSURANCE_LABEL}${quantity > 1 ? ` × ${quantity}` : ""}`, insuranceCents, "insurance")}
        {serviceFeeCents > 0 && row(SERVICE_FEE_LABEL, serviceFeeCents, "fee")}
      </tbody>
      <tfoot>
        <tr data-row="total" style={{ borderTop: "1px solid currentColor" }}>
          <th align="left">{totalLabel}</th>
          <th align="right">{formatMXN(totalCents)}</th>
        </tr>
        {note && (
          <tr><td colSpan={2}><small>{note}</small></td></tr>
        )}
      </tfoot>
    </table>
  );
}
