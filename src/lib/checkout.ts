import { supabase } from "./supabase";

export type TicketType = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  capacity: number | null;
  sold: number;
  remaining: number | null;
  insurance_cents: number;
};

export type PiggyBankTotals = {
  from_tickets_cents: number;
  from_donations_cents: number;
  total_cents: number;
  tickets_sold: number;
  donations_count: number;
  last_payment_at: string | null;
};

export type OrderStatusValue = "pending" | "paid" | "expired" | "refunded" | "partially_refunded";

export type OrderStatus = {
  kind: "ticket" | "donation";
  status: OrderStatusValue;
  quantity: number;
  total_cents: number;
  ticket_subtotal_cents: number | null;
  insurance_cents: number;
  service_fee_cents: number;
  foundation_cents: number;
  ticket_type_name: string | null;
  paid_at: string | null;
  /** Stripe ya confirmó el cobro y se está terminando de registrar. */
  payment_confirmed_by_stripe: boolean;
};

export type MyPass = {
  user: { id: string; email: string | null; full_name: string | null };
  qr: string | null;
  tickets: { allowed: number; used: number; remaining: number };
  orders: Array<{
    id: string;
    kind: "ticket" | "donation";
    status: OrderStatusValue;
    quantity: number;
    total_cents: number;
    ticket_subtotal_cents: number | null;
    insurance_cents: number;
    service_fee_cents: number;
    foundation_cents: number;
    ticket_type_name: string | null;
    paid_at: string | null;
    created_at: string;
  }>;
};

export type CheckInResult =
  | { valid: false; reason: string; attendee?: { full_name: string | null; email: string | null } }
  | {
    valid: true;
    attendee: { full_name: string | null; email: string | null };
    allowed: number;
    used: number;
    remaining: number;
    admitted: number;
    rejected: boolean;
    history: Array<{ people: number; created_at: string }>;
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

export class NotFoundError extends Error {}

export async function fetchOrderStatus(sessionId: string): Promise<OrderStatus> {
  const { data, error } = await supabase.functions.invoke<OrderStatus>(
    `order-status?session_id=${encodeURIComponent(sessionId)}`,
    { method: "GET" },
  );
  if (error) {
    const status = (error as { context?: Response }).context?.status;
    if (status === 404 || status === 400) throw new NotFoundError("Orden no encontrada");
    throw error;
  }
  if (!data) throw new Error("Sin datos");
  return data;
}

async function invokeOrThrow<T>(name: string, options: Parameters<typeof supabase.functions.invoke>[1]): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, options);
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error ?? msg; } catch { /* nada */ }
    throw new Error(msg);
  }
  if (!data) throw new Error("Sin datos");
  return data;
}

/** QR y pagos del usuario con sesión iniciada. */
export const fetchMyPass = () => invokeOrThrow<MyPass>("my-pass", { method: "GET" });

/** Staff: people = 0 consulta, people = N registra la entrada. */
export const checkIn = (qr: string, people = 0) =>
  invokeOrThrow<CheckInResult>("check-in", { body: { qr, people } });
