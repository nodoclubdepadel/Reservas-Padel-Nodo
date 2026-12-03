-- NODO · Migración 011 · Grilla de ATC (con nombres). Correr una vez en el SQL Editor.
-- Los nombres NO tienen lectura pública: RLS sin políticas, solo se leen con sesión de la app.
create table if not exists public.reservas_nodo_atc_grilla (
  fecha       date primary key,
  reservas    jsonb not null default '[]',
  actualizado timestamptz not null default now()
);
alter table public.reservas_nodo_atc_grilla enable row level security;
revoke all on table public.reservas_nodo_atc_grilla from public, anon, authenticated;
grant all on table public.reservas_nodo_atc_grilla to service_role;

create or replace function public.reservas_nodo_atc_grilla_leer(p_token uuid, p_fecha date)
returns table (reservas jsonb, actualizado timestamptz)
language plpgsql security definer set search_path = public
as $$
begin
  perform public.reservas_nodo__sesion(p_token);
  return query select g.reservas, g.actualizado from public.reservas_nodo_atc_grilla g where g.fecha = p_fecha;
end;
$$;
revoke all on function public.reservas_nodo_atc_grilla_leer(uuid, date) from public;
grant execute on function public.reservas_nodo_atc_grilla_leer(uuid, date) to anon, authenticated, service_role;
