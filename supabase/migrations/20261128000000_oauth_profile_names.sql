-- =====================================================================
-- Login con Google / Apple / Facebook / Microsoft / Discord
--
-- Cada proveedor manda el nombre en un campo distinto de
-- raw_user_meta_data. El perfil toma el primero que exista:
--   full_name  → registro con correo (formulario) y Google
--   name       → Google, Facebook, Microsoft, Apple (si el usuario lo comparte)
--   user_name / preferred_username → Discord y otros
-- =====================================================================

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    nullif(trim(coalesce(
      m->>'full_name', m->>'name', m->>'user_name', m->>'preferred_username'
    )), '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- Si alguien se registró antes con un proveedor y quedó sin nombre, rellenarlo
update public.profiles p
set full_name = nullif(trim(coalesce(
  u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name',
  u.raw_user_meta_data->>'user_name', u.raw_user_meta_data->>'preferred_username'
)), '')
from auth.users u
where u.id = p.id and p.full_name is null;
