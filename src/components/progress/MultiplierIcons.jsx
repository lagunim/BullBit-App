import { useState } from 'react';
import { useActiveEffects } from '../../utils/useActiveEffects.js';
import { getEffectiveMultiplier, getSynergyReward, hasPermanentMultiplierGem } from '../../utils/gameLogic.js';
import ActiveEffectModal from '../inventory/ActiveEffectModal.jsx';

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

/**
 * Botón del Pergamino de Sinergia: borde dorado, porcentaje actual y acceso al panel.
 *
 * @param {Object} props
 * @param {Object} props.effect - Efecto synergy vigente
 * @param {Function} props.onOpen - Abre el panel de progreso
 * @param {string} [props.className]
 */
export function SynergyEffectButton({ effect, onOpen, className = '' }) {
  const { percent } = getSynergyReward(effect);
  return (
    <button
      type="button"
      aria-label={`Pergamino de Sinergia, +${percent}%. Ver progreso`}
      title={`Pergamino de Sinergia, +${percent}%. Ver progreso`}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className={`relative inline-flex min-h-6 min-w-6 items-center justify-center gap-0.5 border-2 border-quest-gold bg-quest-gold/15 px-1 py-0.5 text-quest-gold shadow-[1px_1px_0_#b8860b] cursor-pointer hover:bg-quest-gold/25 transition-colors [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 ${className}`}
    >
      <span aria-hidden="true" className="text-[11px] leading-none">📜</span>
      <span className="font-pixel text-[8px] leading-none">+{percent}%</span>
    </button>
  );
}

/** Muestra cada tipo de efecto aplicable una sola vez. */
export default function MultiplierIcons({ habitId, className = '', targetedOnly = false }) {
  const { activeEffects, getEffectIcons } = useActiveEffects(habitId);
  const icons = getEffectIcons(targetedOnly);
  const synergy = !targetedOnly ? activeEffects.find(e => e.key === 'synergy') : null;
  const [synergyOpen, setSynergyOpen] = useState(false);

  if (!icons.length && !synergy) return null;

  return (
    <>
      <span className={`flex max-w-36 flex-wrap justify-end gap-1 ${className}`}>
        {icons.map(({ key, color, title, icon }) => {
          if (key === 'synergy' && synergy) {
            return (
              <SynergyEffectButton
                key={key}
                effect={synergy}
                onOpen={() => setSynergyOpen(true)}
              />
            );
          }
          return (
            <span key={key} role="img" aria-label={title} title={title}
              className={`text-[11px] ${color} motion-safe:animate-pulse drop-shadow-sm`}>
              {icon}
            </span>
          );
        })}
      </span>
      {synergyOpen && synergy && (
        <ActiveEffectModal effect={synergy} onClose={() => setSynergyOpen(false)} />
      )}
    </>
  );
}
