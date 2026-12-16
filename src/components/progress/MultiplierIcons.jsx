import { useActiveEffects } from '../../utils/useActiveEffects.js';
import { getEffectiveMultiplier, hasPermanentMultiplierGem } from '../../utils/gameLogic.js';

/** Indica si debe destacarse el multiplicador del hábito. */
export function useHasActiveMultiplierEffect(habitId = null) {
  return useActiveEffects(habitId).hasMultiplierEffect;
}

/** Obtiene solo las activaciones dirigidas al hábito. */
export function useHabitTargetedEffects(habitId) {
  return useActiveEffects(habitId).applicable.filter(e => e.targetHabitId === habitId);
}

/** Muestra el mismo multiplicador que usa el cálculo de puntos. */
export function useEffectiveMultiplier(habitId, currentMultiplier = 1, maxMultiplier = 3) {
  const { activeEffects } = useActiveEffects(habitId);
  return getEffectiveMultiplier({ id: habitId, multiplier: currentMultiplier, maxMultiplier }, activeEffects);
}

/** Comprueba si hay una gema vigente sobre este hábito. */
export function useHasMultiplierGem(habitId) {
  return hasPermanentMultiplierGem(habitId, useActiveEffects(habitId).activeEffects);
}

/** Iconos exclusivamente dirigidos al hábito seleccionado. */
export function HabitTargetedIcons(props) {
  return <MultiplierIcons {...props} targetedOnly />;
}

/** Muestra cada tipo de efecto aplicable una sola vez. */
export default function MultiplierIcons({ habitId, className = '', targetedOnly = false }) {
  const icons = useActiveEffects(habitId).getEffectIcons(targetedOnly);
  if (!icons.length) return null;
  return (
    <span className={`flex max-w-28 flex-wrap justify-end gap-1 ${className}`}>
      {icons.map(({ key, color, title, icon }) => (
        <span key={key} role="img" aria-label={title} title={title}
          className={`text-[11px] ${color} motion-safe:animate-pulse drop-shadow-sm`}>
          {icon}
        </span>
      ))}
    </span>
  );
}
