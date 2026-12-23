-- Sincroniza public.achievements con src/data/achievements.js.
-- Retira logros negativos y duplicados. No borra user_achievements.
begin;

delete from public.achievements
where id in (
  'streak_broken_5',
  'streak_failed_5',
  'streak_100_inv',
  'multiplier_3_max',
  'no_miss_30'
);

insert into public.achievements (id, name, description, icon, rarity, reward_item_id)
values
  ('first_habit', 'Primer Paso', 'Completa tu primer hábito', '👣', 'common', 'random_common'),
  ('first_habit_added', 'El Viaje Comienza', 'Añade tu primer hábito', '🌱', 'common', 'random_common'),
  ('three_habits', 'Multitarea', 'Añade 3 hábitos distintos', '🎯', 'common', 'random_common'),
  ('streak_3', 'Tres en Raya', 'Completa un hábito 3 días seguidos', '🔥', 'common', 'random_common'),
  ('streak_7', 'Semana Perfecta', 'Completa un hábito 7 días seguidos', '⚡', 'rare', 'shield_of_streak'),
  ('streak_14', 'Quincena Imparable', 'Completa un hábito 14 días seguidos', '🌟', 'rare', 'boost_potion'),
  ('streak_30', 'Mes de Hierro', 'Completa un hábito 30 días seguidos', '💎', 'epic', 'double_elixir'),
  ('streak_100', 'Centurión', 'Completa un hábito 100 días seguidos', '🏛️', 'legendary', 'multiplier_gem'),
  ('all_day', 'Día Completo', 'Completa todos tus hábitos en un mismo día', '🌈', 'rare', 'random_rare'),
  ('all_week', 'Guerrero Total', 'Completa todos tus hábitos durante 7 días seguidos', '⚔️', 'epic', 'amulet_constancy'),
  ('all_month', 'Constancia Total', 'Completa todos tus hábitos durante 30 días seguidos', '👑', 'legendary', 'multiplier_gem'),
  ('mult_2', 'Engranaje', 'Consigue un multiplicador de x2.0 en cualquier hábito', '⚙️', 'rare', 'random_rare'),
  ('mult_3', 'Turbocargado', 'Consigue un multiplicador de x3.0 en cualquier hábito', '🚀', 'epic', 'boost_potion'),
  ('mult_5', 'Modo Dios', 'Consigue un multiplicador de x5.0 en cualquier hábito', '🌌', 'legendary', 'double_elixir'),
  ('level_1', 'Iniciado', 'Completa el Viaje 1', '🥉', 'common', 'shield_of_streak'),
  ('level_2', 'Aventurero', 'Completa el Viaje 2', '🥈', 'rare', 'random_rare'),
  ('level_3', 'Maestro', 'Completa el Viaje 3', '🥇', 'epic', 'double_elixir'),
  ('level_5', 'Héroe', 'Completa el Viaje 5', '🏆', 'epic', 'multiplier_gem'),
  ('collect_5', 'Coleccionista', 'Consigue 5 objetos en tu inventario', '🎒', 'rare', 'random_rare'),
  ('points_1000', 'Mil Puntos', 'Acumula 1000 puntos en total (histórico)', '💯', 'common', 'random_common'),
  ('points_10000', 'Diez Mil', 'Acumula 10,000 puntos en total (histórico)', '💰', 'rare', 'random_rare'),
  ('streak_60', 'Sesenta Días', 'Completa un hábito 60 días seguidos', '📅', 'legendary', 'multiplier_gem'),
  ('level_10', 'Campeón', 'Completa el Viaje 10', '🏅', 'legendary', 'multiplier_gem'),
  ('level_20', 'Leyenda', 'Completa el Viaje 20', '👑', 'legendary', 'multiplier_gem'),
  ('habits_10', 'Ejército', 'Ten 10 hábitos activos', '💂', 'rare', 'random_rare'),
  ('completions_100', 'Centena', 'Completa 100 hábitos en total', '💯', 'uncommon', 'random_uncommon'),
  ('completions_500', 'Guerrero', 'Completa 500 hábitos en total', '⚔️', 'rare', 'boost_potion'),
  ('completions_1000', 'Caballero', 'Completa 1000 hábitos en total', '🛡️', 'epic', 'multiplier_gem'),
  ('points_day', 'Día Explosivo', 'Consigue 100 puntos en un solo día', '💥', 'uncommon', 'random_uncommon'),
  ('points_week', 'Semana Épica', 'Consigue 500 puntos en una semana', '🌟', 'rare', 'random_rare'),
  ('all_x2', 'Sincronía', 'Consigue que todos tus hábitos tengan x2.0+ de multiplicador', '🎭', 'epic', 'random_epic'),
  ('all_max', 'Orquesta', 'Consigue 5 hábitos con multiplicador x3.0', '🎼', 'legendary', 'random_legendary'),
  ('object_master', 'Variedad', 'Consigue 5 tipos distintos de objetos en tu inventario', '🎒', 'uncommon', 'random_uncommon'),
  ('early_achiever', 'Madrugador', 'Desbloquea 5 logros', '🌄', 'common', 'random_common'),
  ('speed_runner_5', 'Paso a Paso', 'Registra el mismo hábito de forma parcial en 5 días distintos', '⚡', 'rare', 'boost_potion'),
  ('overachiever_5', 'Milla Extra', 'Registra el mismo hábito con tiempo extra en 5 días distintos', '🏃', 'rare', 'boost_potion')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon,
  rarity = excluded.rarity,
  reward_item_id = excluded.reward_item_id;

commit;
