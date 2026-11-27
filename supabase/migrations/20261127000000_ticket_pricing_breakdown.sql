-- =====================================================================
-- Desglose del boleto: precio + seguro + cargo por servicio
--
--   Total cobrado = precio×cant + seguro×cant + cargo por servicio
--   Fundación     = 10% del precio×cant
--   Comisión      = % sobre (precio×cant − fundación)
--   Seguro        = se le debe a la aseguradora
--   Cargo serv.   = cubre la comisión real de Stripe
-- =====================================================================

alter table public.ticket_types
  add column if not exists insurance_cents integer not null default 0 check (insurance_cents >= 0);

alter table public.orders
  add column if not exists ticket_subtotal_cents integer check (ticket_subtotal_cents is null or ticket_subtotal_cents >= 0),
  add column if not exists insurance_cents       integer not null default 0 check (insurance_cents >= 0),
  add column if not exists service_fee_cents     integer not null default 0 check (service_fee_cents >= 0),
  add column if not exists commission_bps        integer not null default 0 check (commission_bps between 0 and 10000),
  add column if not exists commission_cents      integer not null default 0 check (commission_cents >= 0);

comment on column public.orders.foundation_basis is
  'Solo aplica a donaciones (net = menos comisión de Stripe). En boletos la fundación es % del precio.';

-- Órdenes de boletos anteriores: todo lo cobrado era precio del boleto
update public.orders
set ticket_subtotal_cents = total_cents
where kind = 'ticket' and ticket_subtotal_cents is null;

-- Disponibilidad: agrega el seguro (al final, para poder usar create or replace)
create or replace view public.ticket_availability
with (security_invoker = false) as
select
  t.id, t.name, t.description, t.price_cents, t.capacity, t.sort_order,
  coalesce(sum(o.quantity) filter (where o.status in ('paid','partially_refunded')), 0)::int as sold,
  case when t.capacity is null then null
       else greatest(t.capacity - coalesce(sum(o.quantity) filter (where o.status in ('paid','partially_refunded')), 0), 0)::int
  end as remaining,
  t.insurance_cents
from public.ticket_types t
left join public.orders o on o.ticket_type_id = t.id
where t.active
group by t.id;

grant select on public.ticket_availability to anon, authenticated;

-- Reporte: a quién le toca cada peso.
-- cobrado = comisión Stripe + fundación + comisión + seguro + organizador
drop view if exists public.foundation_report;
create view public.foundation_report as
with o as (
  select *,
    case when total_cents > 0
         then (total_cents - refunded_cents)::numeric / total_cents else 0 end as kept_ratio
  from public.orders
  where status in ('paid', 'partially_refunded')
)
select
  date_trunc('day', paid_at at time zone 'America/Mexico_City')::date as day,
  kind,
  count(*)                                              as orders,
  sum(quantity)                                         as units,
  sum(total_cents - refunded_cents)                     as collected_cents,
  sum(coalesce(stripe_fee_cents, 0))                    as stripe_fees_cents,
  sum(foundation_cents)                                 as foundation_cents,
  sum(commission_cents)                                 as commission_cents,
  sum(round(insurance_cents * kept_ratio))::bigint      as insurance_cents,
  sum(round(service_fee_cents * kept_ratio))::bigint    as service_fee_charged_cents,
  sum(total_cents - refunded_cents - coalesce(stripe_fee_cents, 0)
      - foundation_cents - commission_cents
      - round(insurance_cents * kept_ratio))::bigint    as organizer_cents
from o
group by 1, 2
order by 1, 2;

revoke all on public.foundation_report from anon, authenticated;
