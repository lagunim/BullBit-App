-- Persiste los minutos reales de cada registro de hábito (parcial / overtime).
alter table public.habit_history
  add column if not exists minutes integer;
