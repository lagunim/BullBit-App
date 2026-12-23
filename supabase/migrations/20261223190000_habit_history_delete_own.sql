-- Permite al usuario borrar sus propias filas de historial
-- (necesario para recortar fallos semanales de más).
drop policy if exists "Users can delete their own history" on public.habit_history;
create policy "Users can delete their own history"
  on public.habit_history
  for delete
  using (auth.uid() = user_id);
