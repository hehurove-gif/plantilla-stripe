-- =====================================================================
-- Usuarios, QR de entrada y control de acceso
--
-- - Al registrarse (Supabase Auth) se crea su fila en public.profiles.
-- - Las órdenes de boletos quedan ligadas al usuario (orders.user_id).
-- - Cada usuario tiene UN QR (su id firmado con HMAC) que da acceso a
--   tantas personas como boletos pagados tenga.
-- - check_ins registra cada acceso. perform_check_in() bloquea la fila
--   del usuario para que dos escaneos simultáneos no rebasen el cupo.
-- =====================================================================

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  role        text not null default 'attendee' check (role in ('attendee', 'staff', 'admin')),
  created_at  timestamptz not null default now()
);

-- Crear el perfil automáticamente al registrarse
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data->>'full_name'), ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Usuarios que ya existían antes de esta migración
insert into public.profiles (id, email, full_name)
select id, email, nullif(trim(raw_user_meta_data->>'full_name'), '') from auth.users
on conflict (id) do nothing;

-- RLS: cada quien ve su perfil y solo puede cambiar su nombre (no su rol)
alter table public.profiles enable row level security;

drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read" on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- Órdenes ligadas al usuario
-- ---------------------------------------------------------------------
alter table public.orders
  add column if not exists user_id uuid references public.profiles(id) on delete set null;
create index if not exists orders_user_idx on public.orders (user_id);

-- ---------------------------------------------------------------------
-- Accesos al evento
-- ---------------------------------------------------------------------
create table if not exists public.check_ins (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  people      integer not null check (people > 0),
  staff_id    uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists check_ins_user_idx on public.check_ins (user_id);

alter table public.check_ins enable row level security;
revoke all on public.check_ins from anon, authenticated;

/**
 * Boletos que dan acceso: órdenes de boletos pagadas del usuario.
 * Nota: un reembolso PARCIAL no reduce los accesos automáticamente
 * (Stripe no dice qué boletos se reembolsaron). Ajusta a mano si pasa.
 */
create or replace function public.pass_summary(p_user uuid)
returns table (allowed integer, used integer, remaining integer)
language sql stable security definer set search_path = public as $$
  with a as (
    select coalesce(sum(quantity), 0)::int as allowed
    from orders
    where user_id = p_user and kind = 'ticket' and status in ('paid', 'partially_refunded')
  ), u as (
    select coalesce(sum(people), 0)::int as used from check_ins where user_id = p_user
  )
  select a.allowed, u.used, greatest(a.allowed - u.used, 0) from a, u;
$$;

/**
 * Registra la entrada de p_people personas. Atómico: bloquea el perfil
 * para que dos escáneres al mismo tiempo no dejen pasar de más.
 * p_people = 0 solo consulta.
 */
create or replace function public.perform_check_in(p_user uuid, p_people integer, p_staff uuid)
returns table (allowed integer, used integer, remaining integer, admitted integer)
language plpgsql security definer set search_path = public as $$
declare
  s record;
begin
  if p_people < 0 then raise exception 'p_people inválido'; end if;

  perform 1 from profiles where id = p_user for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;

  select * into s from pass_summary(p_user);

  if p_people = 0 or p_people > s.remaining then
    return query select s.allowed, s.used, s.remaining, 0;
    return;
  end if;

  insert into check_ins (user_id, people, staff_id) values (p_user, p_people, p_staff);
  return query select s.allowed, s.used + p_people, s.remaining - p_people, p_people;
end $$;

revoke execute on function public.pass_summary(uuid) from public, anon, authenticated;
revoke execute on function public.perform_check_in(uuid, integer, uuid) from public, anon, authenticated;
