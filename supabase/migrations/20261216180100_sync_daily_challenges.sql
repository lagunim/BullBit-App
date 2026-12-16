-- Sincroniza textos y metadatos de daily_challenges con src/data/dailies.js.
-- No toca la columna chosen.
begin;

insert into public.daily_challenges (id, name, description, icon, difficulty, rewards)
values
  ('quick_start', 'Inicio Rápido', 'Completa 1 hábito hoy', '🌱', 'easy', '{"points":80,"items":[]}'::jsonb),
  ('steady_pair', 'Par Constante', 'Completa 2 hábitos en el día', '🧩', 'easy', '{"points":100,"items":[]}'::jsonb),
  ('active_half_hour', 'Media Hora Activa', 'Suma al menos 30 minutos reales en hábitos registrados', '⏱️', 'easy', '{"points":90,"items":[]}'::jsonb),
  ('productive_day', 'Día Productivo', 'Completa 3 hábitos cualquiera', '🎯', 'medium', '{"points":150,"items":[]}'::jsonb),
  ('focused_three', 'Doble sesión', 'Suma al menos 45 minutos reales en hábitos registrados', '⏱️', 'medium', '{"points":160,"items":[]}'::jsonb),
  ('marathon', 'Maratón', 'Suma al menos 60 minutos reales en hábitos registrados', '🏃', 'medium', '{"points":180,"items":[]}'::jsonb),
  ('rising_multipliers', 'Multiplicadores en Alza', 'Completa 2 hábitos con multiplicador ≥1.6', '📈', 'medium', '{"points":170,"items":[]}'::jsonb),
  ('long_session', 'Sesión Larga', 'Suma al menos 75 minutos reales en hábitos registrados', '🏋️', 'medium', '{"points":180,"items":[]}'::jsonb),
  ('five_checkins', 'Cinco Check-ins', 'Registra 5 hábitos como completados', '✅', 'medium', '{"points":165,"items":[]}'::jsonb),
  ('double_streak', 'Dúo ×2', 'Completa 2 hábitos con multiplicador ≥2.0', '⚡', 'hard', '{"points":220,"items":[]}'::jsonb),
  ('elite_duo', 'Dúo de Élite', 'Completa 2 hábitos con multiplicador ≥2.5', '⚔️', 'hard', '{"points":240,"items":[]}'::jsonb),
  ('perfectionist', 'Perfeccionista', 'Completa todos tus hábitos sin fallar ninguno', '✨', 'hard', '{"points":230,"items":[]}'::jsonb),
  ('iron_day', 'Día de Hierro', 'Completa todos tus hábitos por encima de su tiempo base', '🧱', 'hard', '{"points":235,"items":[]}'::jsonb),
  ('master_line', 'Línea Maestra', 'Completa el día sin fallos y 3 hábitos con multiplicador ≥2.0', '👑', 'hard', '{"points":220,"items":[]}'::jsonb),
  ('century_push', 'Empuje del Siglo', 'Suma al menos 120 minutos reales en hábitos registrados', '🔥', 'epic', '{"points":340,"items":[]}'::jsonb),
  ('epic_chain', 'Cadena Épica', 'Completa 4 hábitos con multiplicador ≥2.0', '⛓️', 'epic', '{"points":320,"items":[]}'::jsonb),
  ('flawless_six', 'Seis sin Fallo', 'Registra 6 hábitos válidos y completa el día sin fallos', '🧠', 'epic', '{"points":330,"items":[]}'::jsonb),
  ('triple_elite', 'Triple Élite', 'Completa 3 hábitos con multiplicador ≥2.8', '⚜️', 'epic', '{"points":350,"items":[]}'::jsonb),
  ('apex_total', 'Total Apex', 'Suma 150 minutos reales y completa el día sin fallos', '🚀', 'epic', '{"points":360,"items":[]}'::jsonb)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon,
  difficulty = excluded.difficulty,
  rewards = excluded.rewards,
  updated_at = now();

commit;
