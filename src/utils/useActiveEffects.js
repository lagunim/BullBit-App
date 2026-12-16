import { findItemByEffect, getItemById } from '../lib/itemsCatalog.js';
import useGameStore from '../store/gameStore.js';

const POINT_EFFECTS = new Set([
  'double_points', 'next_triple', 'next_point_boost_target', 'phoenix_bonus',
  'streak_echo', 'focus_overtime', 'synergy',
]);

/** Efectos vigentes y metadatos del catálogo para un hábito o para toda la rutina. */
export function useActiveEffects(habitId = null) {
  const rawEffects = useGameStore(s => s.activeEffects);
  const catalog = useGameStore(s => s.itemsCatalog);
  const now = Date.now();
  const activeEffects = rawEffects.filter(e => !e.expiresAt || Date.parse(e.expiresAt) > now);
  const applicable = activeEffects.filter(e => !e.targetHabitId || e.targetHabitId === habitId);
  const globalBoost = applicable.find(e => e.key === 'global_mult_boost');
  const reducedPenalty = applicable.find(e => e.key === 'reduced_penalty');

  function getEffectIcons(targetedOnly = false) {
    const icons = new Map();
    for (const effect of applicable) {
      if (targetedOnly && !effect.targetHabitId) continue;
      if (icons.has(effect.key)) continue;
      const item = getItemById(catalog, effect.itemId) ?? findItemByEffect(catalog, effect);
      if (!item) continue;
      const uses = effect.usesRemaining == null ? '' : ` · Usos restantes: ${effect.usesRemaining}`;
      icons.set(effect.key, {
        key: effect.key,
        icon: item.icon,
        title: `${item.name}: ${item.desc}${uses}`,
        color: POINT_EFFECTS.has(effect.key) ? 'text-purple-400' : 'text-quest-gold',
      });
    }
    return [...icons.values()];
  }

  return {
    activeEffects,
    applicable,
    hasMultiplierEffect: applicable.some(e => !POINT_EFFECTS.has(e.key)),
    hasShield: applicable.some(e => e.key === 'streak_shield' || e.key === 'balance_shield'),
    hasGlobalBoost: Boolean(globalBoost),
    hasReducedPenalty: Boolean(reducedPenalty),
    hasPointsBoost: applicable.some(e => POINT_EFFECTS.has(e.key) && e.key !== 'synergy'),
    globalBoostValue: globalBoost?.value ?? 0,
    reducedPenaltyValue: reducedPenalty?.value ?? 0.4,
    getEffectIcons,
  };
}
