-- =====================================================================
-- Boletos + donaciones con apartado para la fundación
-- Todo el dinero entra a la cuenta de Stripe del organizador.
-- La fundación NO recibe transferencias automáticas: este esquema es el
-- libro contable de cuánto se le debe para entregarle el cheque al final.
-- Montos en centavos (MXN).
-- =====================================================================

-- Tipos de boleto (General, VIP, etc.). El precio SIEMPRE se lee de aquí
-- en el servidor; nunca se confía en el precio que manda el navegador.
create table if not exists public.ticket_types (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  description   text,
  price_cents   integer not null check (price_cents >= 1000),
  capacity      integer check (capacity is null or capacity >= 0), -- null = sin límite
  active        boolean not null default true,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now()
);

-- Una fila por Checkout Session de Stripe (boletos o donación).
create table if not exists public.orders (
  id                        uuid primary key default gen_random_uuid(),
  kind                      text not null check (kind in ('ticket', 'donation')),
  status                    text not null default 'pending'
                              check (status in ('pending', 'paid', 'expired', 'refunded', 'partially_refunded')),
  stripe_session_id         text not null unique,
  stripe_payment_intent_id  text unique,
  ticket_type_id            uuid references public.ticket_types(id),
  quantity                  integer not null default 1 check (quantity > 0),
  total_cents               integer not null check (total_cents >= 0),
  refunded_cents            integer not null default 0 check (refunded_cents >= 0),
  -- Porcentaje aplicado al momento de la compra (1000 = 10%). Se guarda
  -- por orden para que cambiar la config no reescriba el histórico.
  foundation_bps            integer not null,
  -- 'net' = se descuenta la comisión de Stripe antes de repartir; 'gross' = no.
  -- También se fija por orden al momento de la compra.
  foundation_basis          text not null default 'net' check (foundation_basis in ('net', 'gross')),
  -- Se calcula en el webhook cuando ya se conoce la comisión real. 0 mientras está pending.
  foundation_cents          integer not null default 0 check (foundation_cents >= 0),
  stripe_fee_cents          integer check (stripe_fee_cents is null or stripe_fee_cents >= 0),
  customer_email            text,
  customer_name             text,
  donor_display_name        text,    -- opcional, para mostrar "Gracias a ..."
  paid_at                   timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_kind_idx   on public.orders (kind);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- La alcancía: totales públicos (solo agregados, sin datos personales)
-- ---------------------------------------------------------------------
create or replace view public.foundation_piggy_bank
with (security_invoker = false) as
select
  coalesce(sum(foundation_cents) filter (where kind = 'ticket'),   0)::bigint as from_tickets_cents,
  coalesce(sum(foundation_cents) filter (where kind = 'donation'), 0)::bigint as from_donations_cents,
  coalesce(sum(foundation_cents), 0)::bigint                                  as total_cents,
  coalesce(sum(quantity) filter (where kind = 'ticket'), 0)::bigint           as tickets_sold,
  count(*) filter (where kind = 'donation')::bigint                           as donations_count,
  max(paid_at)                                                                as last_payment_at
from public.orders
where status in ('paid', 'partially_refunded');

-- Boletos vendidos por tipo (para mostrar disponibilidad)
create or replace view public.ticket_availability
with (security_invoker = false) as
select
  t.id, t.name, t.description, t.price_cents, t.capacity, t.sort_order,
  coalesce(sum(o.quantity) filter (where o.status in ('paid','partially_refunded')), 0)::int as sold,
  case when t.capacity is null then null
       else greatest(t.capacity - coalesce(sum(o.quantity) filter (where o.status in ('paid','partially_refunded')), 0), 0)::int
  end as remaining
from public.ticket_types t
left join public.orders o on o.ticket_type_id = t.id
where t.active
group by t.id;

-- ---------------------------------------------------------------------
-- Reporte para el cheque (solo admin / service role)
-- ---------------------------------------------------------------------
create or replace view public.foundation_report as
select
  date_trunc('day', paid_at at time zone 'America/Mexico_City')::date as day,
  kind,
  count(*)                    as orders,
  sum(quantity)               as units,
  sum(total_cents - refunded_cents) as collected_cents,
  sum(stripe_fee_cents)       as stripe_fees_cents,
  sum(foundation_cents)       as foundation_cents,
  sum(total_cents - refunded_cents - coalesce(stripe_fee_cents, 0) - foundation_cents) as organizer_cents
from public.orders
where status in ('paid', 'partially_refunded')
group by 1, 2
order by 1, 2;

-- ---------------------------------------------------------------------
-- Seguridad (RLS)
-- - Público: puede leer tipos de boleto activos y las vistas agregadas.
-- - Nadie desde el navegador puede leer ni escribir orders.
--   Solo las Edge Functions (service role) escriben.
-- ---------------------------------------------------------------------
alter table public.ticket_types enable row level security;
alter table public.orders       enable row level security;

drop policy if exists "ticket_types public read" on public.ticket_types;
create policy "ticket_types public read" on public.ticket_types
  for select using (active);

revoke all on public.orders from anon, authenticated;
revoke all on public.foundation_report from anon, authenticated;
grant select on public.foundation_piggy_bank to anon, authenticated;
grant select on public.ticket_availability   to anon, authenticated;

-- Tiempo real: la alcancía se actualiza sola cuando entra un pago.
-- (El frontend escucha "algo cambió" y vuelve a leer la vista agregada.)
-- Como orders no es legible por anon, se usa un canal broadcast desde el
-- webhook en lugar de postgres_changes. Ver stripe-webhook/index.ts.

-- Datos de ejemplo: bórralos o cámbialos
insert into public.ticket_types (name, description, price_cents, capacity, sort_order)
select * from (values
  ('General', 'Acceso general al evento', 35000, 500, 1),
  ('VIP',     'Acceso preferente',        90000, 100, 2)
) v
where not exists (select 1 from public.ticket_types);
