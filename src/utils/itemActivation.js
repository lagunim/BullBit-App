import { VOID_PRICES } from '../data/items.js';
import { getItemsCatalogMap } from '../lib/itemsCatalog.js';
import { getHabitMultiplierCap } from './gameLogic.js';

const PAIRS = new Set(['mult_boost_two', 'fusion', 'copy_multiplier']);
const SINGLE = new Set(['mult_recovery', 'perm_base_mult', 'dynamic_mult_cap', 'phoenix_restore']);
const round = value => Math.round(value * 10) / 10;
const base = habit => Number(habit.multiplier ?? 1);

function subtract(inventory, entry, cost) {
  return inventory.map(i => i === entry ? { ...i, qty: i.qty - cost } : i).filter(i => i.qty > 0);
}

function exchange(inventory, catalog, entry, cost, random) {
  const rarity = Object.keys(VOID_PRICES).find(key => VOID_PRICES[key] === cost);
  if (!rarity) return { error: 'Elige un precio de canje válido.' };
  if (entry.qty < cost) return { error: 'No tienes suficientes Piedras del Vacío.' };

  const counts = new Map(inventory.map(i => [i.itemId, i.qty]));
  const candidates = Object.values(catalog).filter(i =>
    i.id !== entry.itemId && i.rarity === rarity && (counts.get(i.id) ?? 0) < (i.maxStack ?? 99)
  );
  if (!candidates.length) return { error: 'No hay objetos de esta rareza con espacio en el inventario.' };

  const reward = candidates[Math.floor(random() * candidates.length)];
  const remaining = subtract(inventory, entry, cost).filter(i => i.itemId !== reward.id);
  const qty = (counts.get(reward.id) ?? 0) + 1;
  return { changes: { inventory: [...remaining, { itemId: reward.id, qty }] }, reward };
}

/**
 * Calcula los cambios de una activación sin modificar el estado de entrada.
 * Recibe el instante en milisegundos y un generador para el sorteo del canje.
 * El store liquida antes cualquier Sinergia vencida.
 */
export function activateItem(state, itemId, target, quantity, now, random) {
  const { inventory, habits, activeEffects } = state;
  const catalog = getItemsCatalogMap(state.itemsCatalog);
  const item = catalog[itemId];
  const entry = inventory.find(i => i.itemId === itemId);
  if (!item || !entry || !(entry.qty >= 1)) return { error: 'No tienes este objeto en el inventario.' };
  const { effectKey: key, effectValue: value, name: itemName } = item;
  if (!key || ['delete_habit', 'double_streak', 'golden_shield'].includes(key)) {
    return { error: 'Este efecto ya no está disponible.' };
  }
  if (key === 'void_exchange') return exchange(inventory, catalog, entry, quantity, random);

  const pair = PAIRS.has(key);
  const single = SINGLE.has(key) || key.endsWith('_target');
  if (pair && (!Array.isArray(target) || target.length !== 2 || target[0] === target[1])) {
    return { error: 'Elige dos hábitos distintos.' };
  }
  const ids = pair ? target : single ? [target] : [];
  const selected = ids.map(id => habits.find(h => h.id === id));
  if (selected.some(h => !h)) return { error: 'Selecciona hábitos válidos.' };

  const [first, second] = selected;
  const effects = activeEffects.filter(e => !e.expiresAt || Date.parse(e.expiresAt) > now);
  const cap = h => getHabitMultiplierCap(h.id, effects, h.maxMultiplier);
  const has = (effectKey, h) => effects.some(e =>
    e.key === effectKey && (e.targetHabitId ?? null) === (h?.id ?? null)
  );
  const createdAt = new Date(now).toISOString();
  const updates = new Map();
  const additions = [];
  const noRoom = { error: 'El multiplicador no puede mejorar con este objeto.' };
  const duplicate = { error: 'Este efecto ya está activo.' };

  switch (key) {
    case 'mult_boost_two':
    case 'mult_recovery':
      for (const h of selected) {
        if (base(h) >= cap(h)) return noRoom;
        updates.set(h.id, Math.min(cap(h), round(base(h) + value)));
      }
      break;
    case 'copy_multiplier': {
      const copied = Math.min(base(first), cap(second));
      if (copied <= base(second)) return noRoom;
      updates.set(second.id, copied);
      break;
    }
    case 'fusion': {
      if (selected.some(h => has('fusion_degradation', h))) return { error: 'Uno de los hábitos ya está fusionado.' };
      const sum = round(base(first) + base(second));
      for (const h of selected) {
        updates.set(h.id, sum);
        if (sum <= cap(h)) continue;
        additions.push({
          key: 'fusion_degradation', targetHabitId: h.id, itemName, createdAt, degradationAmount: 0.4,
        });
      }
      break;
    }
    case 'dynamic_mult_cap': {
      const next = Math.min(3.4, round(base(first) + value));
      if (next <= base(first)) return noRoom;
      updates.set(first.id, next);
      if (next > 3) additions.push({ key, value: next, targetHabitId: first.id, itemName, createdAt });
      break;
    }
    case 'phoenix_restore':
      if (base(first) >= 3) return noRoom;
      if (has('phoenix_bonus', first)) return duplicate;
      updates.set(first.id, 3);
      additions.push({ key: 'phoenix_bonus', value: 2, usesRemaining: 5, targetHabitId: first.id, itemName, createdAt });
      break;
    default: {
      if (key === 'perm_base_mult' && base(first) !== 3) return { error: 'La gema requiere una base exacta de ×3.' };
      if (key === 'small_mult_boost_target' && base(first) >= cap(first)) return noRoom;
      if (item.effectType === 'instant' && !single && key !== 'next_point_boost') {
        return { error: 'Este objeto no se puede activar.' };
      }
      const activeKey = key === 'next_point_boost_target' ? key : key.replace(/_target$/, '');
      if (has(activeKey, first)) return duplicate;
      const effect = { key: activeKey, value, itemName, createdAt };
      if (single) effect.targetHabitId = first.id;
      if (key === 'golden_boost_target') effect.usesRemaining = 3;
      if (key === 'synergy') Object.assign(effect, { points: 0, habitIds: [] });
      if (item.effectType === 'timed') {
        // Intervalos exactos incluso cuando cambia la hora local.
        effect.expiresAt = new Date(now + item.durationDays * 86_400_000).toISOString();
      }
      additions.push(effect);
    }
  }

  const changes = { inventory: subtract(inventory, entry, 1) };
  if (updates.size) {
    changes.habits = habits.map(h => updates.has(h.id) ? { ...h, multiplier: updates.get(h.id) } : h);
  }
  if (additions.length) {
    const previous = key === 'dynamic_mult_cap'
      ? effects.filter(e => e.key !== key || e.targetHabitId !== first.id)
      : effects;
    changes.activeEffects = [...previous, ...additions];
  }
  return { changes, item, targetName: selected.map(h => h.name).join(key === 'copy_multiplier' ? ' → ' : ' y ') };
}
