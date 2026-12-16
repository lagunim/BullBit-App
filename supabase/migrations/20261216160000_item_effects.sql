-- Ejecutar en el proyecto de BullBit antes de desplegar el cliente actualizado.
begin;

alter table public.active_effects add column if not exists metadata jsonb;
alter table public.profiles add column if not exists last_synergy_at timestamptz;

-- El antiguo escudo era global. Se devuelve para que el usuario elija el destino
-- de Impulso Dorado. La devolución y la retirada del efecto son indivisibles.
with retired as (
  delete from public.active_effects where effect_key = 'golden_shield'
  returning user_id
)
insert into public.user_inventory as inventory (user_id, item_id, quantity, updated_at)
select user_id, 'golden_streak', count(*)::integer, now() from retired group by user_id
on conflict (user_id, item_id) do update
set quantity = inventory.quantity + excluded.quantity, updated_at = now();

-- Un error de inserción no debe dejar al jugador sin sus efectos. Al vencer
-- Sinergia, el abono y la retirada del pergamino se confirman juntos.
create or replace function public.replace_item_effects(
  p_user_id uuid, p_effects jsonb, p_settlement jsonb default null
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  last_paid timestamptz;
  deadline timestamptz := (p_settlement->>'expiresAt')::timestamptz;
begin
  if auth.uid() is distinct from p_user_id or p_user_id is null then
    raise exception 'Usuario de efectos no válido';
  end if;
  select last_synergy_at into strict last_paid
  from public.profiles where id = p_user_id for update;

  if deadline is not null and (last_paid is null or deadline > last_paid) then
    update public.profiles set
      points = (p_settlement->>'points')::integer,
      level = (p_settlement->>'level')::integer,
      lifetime_points = (p_settlement->>'lifetimePoints')::bigint,
      last_synergy_at = deadline, updated_at = now()
    where id = p_user_id;
    last_paid := deadline;
  end if;

  delete from public.active_effects where user_id = p_user_id;
  insert into public.active_effects
    (user_id, effect_key, value, expires_at, item_name, target_habit_id,
     uses_remaining, created_at, metadata)
  select p_user_id, e.effect_key, e.value, e.expires_at, e.item_name,
         e.target_habit_id, e.uses_remaining, e.created_at, e.metadata
  from jsonb_populate_recordset(null::public.active_effects, p_effects) e
  where e.effect_key <> 'synergy' or last_paid is null or e.expires_at > last_paid;
end;
$$;

revoke execute on function public.replace_item_effects(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.replace_item_effects(uuid, jsonb, jsonb) to authenticated;
commit;
