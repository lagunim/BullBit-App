-- Sincroniza public.items con el catálogo local de src/data/items.js.
-- Retira time_crystal convirtiendo existencias a void_stone (precio raro: 4).
begin;

-- Inventario obsoleto: Cristal del Tiempo → Piedras del Vacío
with retired as (
  delete from public.user_inventory
  where item_id = 'time_crystal'
  returning user_id, quantity
)
insert into public.user_inventory as inventory (user_id, item_id, quantity, updated_at)
select user_id, 'void_stone', (quantity * 4)::integer, now()
from retired
on conflict (user_id, item_id) do update
set quantity = inventory.quantity + excluded.quantity,
    updated_at = now();

delete from public.active_effects
where effect_key in (
  'retroactive_complete',
  'golden_shield',
  'double_streak',
  'triple_points',
  'habit_mult_boost_target'
);

delete from public.items where id = 'time_crystal';

insert into public.items (
  id, name, icon, rarity, description,
  effect_type, effect_key, effect_value,
  duration_days, max_stack, requires_two_targets
) values
  (
    'shield_of_streak',
    'Escudo de Multiplicador',
    '🛡️',
    'common',
    'Evita la próxima penalización del hábito elegido sin proteger su racha. No se consume durante el Amuleto de Equilibrio.',
    'passive',
    'streak_shield_target',
    1,
    null,
    5,
    false
  ),
  (
    'effort_drop',
    'Gota de Esfuerzo',
    '💧',
    'common',
    'Suma +0,1 al multiplicador de dos hábitos distintos sin superar sus respectivos límites.',
    'instant',
    'mult_boost_two',
    0.1,
    null,
    5,
    true
  ),
  (
    'habit_seed',
    'Semilla de Hábito',
    '🌱',
    'common',
    'Suma +0,5 al multiplicador de un hábito durante 24 horas, sin superar su límite ni modificar la base.',
    'timed',
    'small_mult_boost_target',
    0.5,
    1,
    5,
    false
  ),
  (
    'point_fragment',
    'Fragmento de Punto',
    '🔹',
    'common',
    'Multiplica por 1,5 los puntos del próximo registro del hábito elegido, incluso parcial o con tiempo extra.',
    'instant',
    'next_point_boost_target',
    1.5,
    null,
    5,
    false
  ),
  (
    'protection_mark',
    'Marca de Protección',
    '⭕',
    'common',
    'La próxima penalización por fallo se reduce de -0.4 a -0.2.',
    'passive',
    'reduced_fail',
    0.2,
    null,
    5,
    false
  ),
  (
    'boost_potion',
    'Poción de Impulso',
    '⚗️',
    'epic',
    'Suma +1,0 a todos los multiplicadores durante 72 horas, incluso por encima de sus límites, sin modificar las bases.',
    'timed',
    'global_mult_boost',
    1.0,
    3,
    3,
    false
  ),
  (
    'double_elixir',
    'Elixir del Doble',
    '✨',
    'epic',
    'Duplica los puntos de todos los registros de actividad durante 24 horas.',
    'timed',
    'double_points',
    2,
    1,
    2,
    false
  ),
  (
    'amulet_constancy',
    'Amuleto de Constancia',
    '📿',
    'epic',
    'En vez de -0.4, los fallos solo penalizan -0.2 al multiplicador durante 7 días.',
    'timed',
    'reduced_penalty',
    0.2,
    7,
    2,
    false
  ),
  (
    'recovery_totem',
    'Tótem de Recuperación',
    '🗿',
    'common',
    'Suma +0,2 al multiplicador de un hábito al instante, sin superar su límite.',
    'instant',
    'mult_recovery',
    0.2,
    null,
    5,
    false
  ),
  (
    'multiplier_gem',
    'Gema del Multiplicador',
    '💠',
    'legendary',
    'Con base ×3, eleva el límite a ×4 sin aumentar la base. Solo una gema por hábito. Se pierde al bajar de ×3.',
    'instant',
    'perm_base_mult',
    1,
    null,
    1,
    false
  ),
  (
    'golden_streak',
    'Impulso Dorado',
    '⭐',
    'rare',
    'Los tres próximos cumplimientos del hábito elegido suman +0,4 en vez de +0,2 al multiplicador, hasta su límite.',
    'passive',
    'golden_boost_target',
    0.4,
    null,
    3,
    false
  ),
  (
    'xp_multiplier',
    'Piedra de Poder',
    '🔺',
    'epic',
    'Triplica los puntos del próximo registro del hábito elegido, incluso parcial o con tiempo extra.',
    'instant',
    'next_triple_target',
    3,
    null,
    2,
    false
  ),
  (
    'balance_amulet',
    'Amuleto de Equilibrio',
    '⚖️',
    'epic',
    'Evita todas las penalizaciones por fallo durante 72 horas sin consumir escudos ni marcas. Las rachas se rompen normalmente.',
    'timed',
    'balance_shield',
    1,
    3,
    2,
    false
  ),
  (
    'streak_ghost',
    'Eco de Constancia',
    '👻',
    'rare',
    'En el próximo cumplimiento del hábito elegido, gana un 10 % extra de puntos por día de racha individual, hasta un 100 %.',
    'passive',
    'streak_echo_target',
    0.1,
    null,
    1,
    false
  ),
  (
    'mult_recovery',
    'Cristal de Recuperación',
    '💎',
    'rare',
    'Suma +0,4 al multiplicador de un hábito al instante, sin superar su límite.',
    'instant',
    'mult_recovery',
    0.4,
    null,
    5,
    false
  ),
  (
    'xp_scroll',
    'Pergamino de Sinergia',
    '📜',
    'epic',
    'Al terminar 48 horas, gana un 25 % extra de los puntos de actividad por cada hábito distinto completado a partir del segundo, hasta un 100 %.',
    'timed',
    'synergy',
    0.25,
    2,
    2,
    false
  ),
  (
    'mastery_token',
    'Token de Maestría',
    '🎖️',
    'epic',
    'Suma +0,4 a la base de un hábito hasta ×3,4. Si supera ×3, amplía el límite al valor alcanzado hasta volver a ×3 o menos.',
    'instant',
    'dynamic_mult_cap',
    0.4,
    null,
    3,
    false
  ),
  (
    'mirror',
    'Espejo Mágico',
    '🪞',
    'epic',
    'Copia el multiplicador base de un hábito a otro para mejorarlo, sin superar el límite del destino ni copiar efectos.',
    'instant',
    'copy_multiplier',
    0,
    null,
    1,
    false
  ),
  (
    'phoenix',
    'Pluma de Fénix',
    '🪶',
    'legendary',
    'Eleva a ×3 una base inferior a ×3 y duplica los puntos de las cinco próximas realizaciones de ese hábito, sin caducidad.',
    'instant',
    'phoenix_restore',
    3.0,
    null,
    1,
    false
  ),
  (
    'void_stone',
    'Piedra del Vacío',
    '🕳️',
    'common',
    'Canjea piedras por un objeto aleatorio: 2 común, 4 raro, 8 épico o 14 legendario.',
    'instant',
    'void_exchange',
    0,
    null,
    99,
    false
  ),
  (
    'fusion_potion',
    'Poción de Fusión',
    '🧪',
    'legendary',
    'Asigna a dos hábitos la suma de sus multiplicadores base. El exceso de cada uno baja 0,4 por periodo hasta su límite individual.',
    'instant',
    'fusion',
    0,
    null,
    1,
    false
  ),
  (
    'focused_elixir',
    'Elixir de Enfoque',
    '🎯',
    'rare',
    'Durante 72 horas, triplica solo los puntos de los minutos que superen el objetivo del hábito elegido.',
    'timed',
    'focus_overtime_target',
    3,
    3,
    2,
    false
  )
on conflict (id) do update set
  name = excluded.name,
  icon = excluded.icon,
  rarity = excluded.rarity,
  description = excluded.description,
  effect_type = excluded.effect_type,
  effect_key = excluded.effect_key,
  effect_value = excluded.effect_value,
  duration_days = excluded.duration_days,
  max_stack = excluded.max_stack,
  requires_two_targets = excluded.requires_two_targets;

commit;
