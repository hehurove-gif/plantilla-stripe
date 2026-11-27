import { supabase } from "./supabase";

export type TicketType = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  capacity: number | null;
  sold: number;
  remaining: number | null;
};

export type PiggyBankTotals = {
  from_tickets_cents: number;
  from_donations_cents: number;
  total_cents: number;
  tickets_sold: number;
  donations_count: number;
  last_payment_at: string | null;
};

export type OrderStatus = {
  kind: "ticket" | "donation";
  status: "pending" | "paid" | "expired" | "refunded" | "partially_refunded";
  quantity: number;
  total_cents: number;
  foundation_cents: number;
};

async function redirectToCheckout(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(
    "create-checkout",
    { body },
  );
  if (error) {
    // supabase-js trae el cuerpo de error en error.context
    let msg = "No se pudo iniciar el pago";
    try { msg = (await error.context.json()).error ?? msg; } catch { /* nada */ }
    throw new Error(msg);
  }
  if (!data?.url) throw new Error(data?.error ?? "Respuesta inválida");
  window.location.assign(data.url);
}

export function buyTickets(ticketTypeId: string, quantity: number) {
  return redirectToCheckout({ kind: "ticket", ticketTypeId, quantity });
}

export function donate(amountCents: number, displayName?: string) {
  return redirectToCheckout({ kind: "donation", amountCents, displayName });
}

export async function fetchTicketTypes(): Promise<TicketType[]> {
  const { data, error } = await supabase
    .from("ticket_availability")
    .select("*")
    .order("sort_order");
  if (error) throw error;
  return data as TicketType[];
}

export async function fetchPiggyBank(): Promise<PiggyBankTotals> {
  const { data, error } = await supabase.from("foundation_piggy_bank").select("*").single();
  if (error) throw error;
  // bigint llega como string desde PostgREST en algunos casos
  const d = data as Record<string, unknown>;
  return {
    from_tickets_cents: Number(d.from_tickets_cents),
    from_donations_cents: Number(d.from_donations_cents),
    total_cents: Number(d.total_cents),
    tickets_sold: Number(d.tickets_sold),
    donations_count: Number(d.donations_count),
    last_payment_at: (d.last_payment_at as string) ?? null,
  };
}

export async function fetchOrderStatus(sessionId: string): Promise<OrderStatus> {
  const { data, error } = await supabase.functions.invoke<OrderStatus>(
    `order-status?session_id=${encodeURIComponent(sessionId)}`,
    { method: "GET" },
  );
  if (error || !data) throw error ?? new Error("Sin datos");
  return data;
}
