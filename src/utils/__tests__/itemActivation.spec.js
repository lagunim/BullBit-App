import { describe, expect, it, vi } from 'vitest';
import { ITEMS, VOID_PRICES } from '../../data/items.js';
import { findItemByEffect, getItemsCatalogMap, normalizeItemsCatalog } from '../../lib/itemsCatalog.js';
import { activateItem } from '../itemActivation.js';

const NOW = Date.parse('2026-03-28T18:30:00+01:00');
const gem = { key: 'perm_base_mult', targetHabitId: 'b', value: 1 };

function stateFor(itemId, a = 2, b = 3, activeEffects = []) {
  return {
    habits: [a, b, 1.2].map((multiplier, i) => ({
      id: 'abc'[i], multiplier, streak: 6, bestStreak: 9, periodicity: 'daily',
    })),
    inventory: [{ itemId, qty: 1 }],
    activeEffects,
    globalStreak: 10,
    history: { '2026-03-27': { a: 'completed' } },
  };
}

function use(state, target, quantity = 1, random = () => 0) {
  const copy = structuredClone(state);
  const result = activateItem(state, state.inventory[0].itemId, target, quantity, NOW, random);
  expect(state).toEqual(copy);
  if (result.error) {
    expect(result.changes).toBeUndefined();
  } else {
    expect(Object.keys(result.changes).every(k => ['habits', 'activeEffects', 'inventory'].includes(k))).toBe(true);
    result.changes.habits?.forEach((h, i) => expect(h).toEqual({ ...state.habits[i], multiplier: h.multiplier }));
  }
  return result;
}

describe('Catálogo por ID', () => {
  it.each(['delete_habit', 'double_streak', 'golden_shield'])('rechaza %s aunque lo devuelva un catálogo antiguo', effectKey => {
    const state = stateFor('retirado');
    state.itemsCatalog = { retirado: { id: 'retirado', effectKey, effectType: 'passive' } };
    expect(use(state, 'a').error).toBeTruthy();
  });

  it('corrige las reglas antiguas sin perder iconos, objetos nuevos ni alterar el mapa recibido', () => {
    const remote = Object.fromEntries(Object.keys(ITEMS).map(id => [id, {
      id, effectKey: 'obsoleto', rarity: 'rare', icon: '!', effectValue: 7, durationDays: 9,
    }]));
    remote.extra = { id: 'extra' };
    const catalog = getItemsCatalogMap(remote);
    expect(catalog).toBe(normalizeItemsCatalog(catalog));
    expect(catalog.extra).toEqual(remote.extra);
    for (const [id, item] of Object.entries(ITEMS)) {
      expect(catalog[id]).toMatchObject({ ...item, icon: '!' });
      expect(catalog[id].durationDays).toBe(item.durationDays);
      expect(remote[id].effectKey).toBe('obsoleto');
    }
    expect(getItemsCatalogMap({})).toBe(ITEMS);
  });
});

describe('Efectos y cargas', () => {
  it.each([
    ['shield_of_streak', 'streak_shield', 'a'],
    ['habit_seed', 'small_mult_boost', 'a', 24],
    ['point_fragment', 'next_point_boost_target', 'a'],
    ['protection_mark', 'reduced_fail', null],
    ['boost_potion', 'global_mult_boost', null, 72],
    ['double_elixir', 'double_points', null, 24],
    ['amulet_constancy', 'reduced_penalty', null, 168],
    ['balance_amulet', 'balance_shield', null, 72],
    ['golden_streak', 'golden_boost', 'a', null, { usesRemaining: 3 }],
    ['xp_multiplier', 'next_triple', 'a'],
    ['streak_ghost', 'streak_echo', 'a'],
    ['xp_scroll', 'synergy', null, 48, { points: 0, habitIds: [] }],
    ['focused_elixir', 'focus_overtime', 'a', 72],
    ['multiplier_gem', 'perm_base_mult', 'b'],
    ['phoenix', 'phoenix_bonus', 'a', null, { usesRemaining: 5, value: 2 }],
  ])('%s no se duplica y conserva el diario', (id, key, target, hours, extra) => {
    const state = stateFor(id);
    const { changes } = use(state, target);
    expect(changes.inventory).toEqual([]);
    const [effect] = changes.activeEffects;
    expect(effect).toMatchObject({ key, ...extra });
    expect(effect.targetHabitId ?? null).toBe(target);
    expect(findItemByEffect(null, { key }).id).toBe(id);
    if (hours) expect(Date.parse(effect.expiresAt)).toBe(NOW + hours * 3_600_000);
    else expect(effect.expiresAt).toBeUndefined();
    if (id === 'phoenix') expect(changes.habits[0].multiplier).toBe(3);
    else expect(changes.habits).toBeUndefined();
    expect(use({ ...state, activeEffects: changes.activeEffects }, target).error).toBeTruthy();
    if (target) expect(use(state, 'inexistente').error).toBeTruthy();
  });

  it('admite un escudo por hábito y permite renovar un efecto justo al vencer', () => {
    const shield = stateFor('shield_of_streak', 3, 3, [{ key: 'streak_shield', targetHabitId: 'a' }]);
    expect(use(shield, 'b').changes.activeEffects).toHaveLength(2);
    const seed = stateFor('habit_seed', 2, 3, [{ key: 'small_mult_boost', targetHabitId: 'a', expiresAt: new Date(NOW).toISOString() }]);
    expect(use(seed, 'a').changes.activeEffects).toHaveLength(1);
  });

  it('rechaza la gema sin base exacta y la pluma a partir de ×3', () => {
    expect(use(stateFor('multiplier_gem', 2, 3, [{ key: 'global_mult_boost', value: 1 }]), 'a').error).toBeTruthy();
    expect(use(stateFor('multiplier_gem', 3.2), 'a').error).toBeTruthy();
    expect(use(stateFor('phoenix'), 'b').error).toBeTruthy();
  });
});

describe('Cambios en la base', () => {
  it.each([['recovery_totem', 2.2], ['mult_recovery', 2.4]])('%s respeta el límite individual', (id, result) => {
    expect(use(stateFor(id), 'a').changes.habits[0].multiplier).toBe(result);
    expect(use(stateFor(id, 2.9), 'a').changes.habits[0].multiplier).toBe(3);
    expect(use(stateFor(id), 'b').error).toBeTruthy();
    expect(use(stateFor(id, 2, 3, [gem]), 'b').changes.habits[1].multiplier).toBeGreaterThan(3);
  });

  it('valida ambos destinos de la gota antes de aplicar incrementos', () => {
    const result = use(stateFor('effort_drop', 2.9, 3, [gem]), ['a', 'b']);
    expect(result.changes.habits.map(h => h.multiplier)).toEqual([3, 3.1, 1.2]);
    expect(use(stateFor('effort_drop'), ['a', 'b']).error).toBeTruthy();
  });

  it.each(['effort_drop', 'mirror', 'fusion_potion'])('%s necesita dos hábitos distintos', id => {
    for (const target of [null, 'a', ['a', 'a'], ['a', 'x'], ['a', 'b', 'c']]) {
      expect(use(stateFor(id), target).error).toBeTruthy();
    }
  });

  it('copia solo la base del origen al destino hasta su límite', () => {
    const state = stateFor('mirror', 2.8, 1.2, [{ key: 'global_mult_boost', value: 1 }]);
    expect(use(state, ['a', 'b']).changes.habits.map(h => h.multiplier)).toEqual([2.8, 2.8, 1.2]);
    expect(use(state, ['b', 'a']).error).toBeTruthy();
    expect(use(stateFor('mirror', 2, 4, [gem]), ['b', 'a']).changes.habits[0].multiplier).toBe(3);
  });

  it.each([[2, 2.4], [2.8, 3.2], [3, 3.4], [3.2, 3.4]])('aplica maestría desde ×%s', (initial, next) => {
    const effects = initial > 3 ? [{ key: 'dynamic_mult_cap', targetHabitId: 'a', value: initial }] : [];
    const { changes } = use(stateFor('mastery_token', initial, 3, effects), 'a');
    expect(changes.habits[0].multiplier).toBe(next);
    if (next > 3) expect(changes.activeEffects).toMatchObject([{ key: 'dynamic_mult_cap', value: next }]);
    else expect(changes.activeEffects).toBeUndefined();
    expect(use(stateFor('mastery_token', 3.4), 'a').error).toBeTruthy();
    expect(use(stateFor('mastery_token', 4), 'a').error).toBeTruthy();
  });

  it('fusiona sin recortar y solo crea degradación para bases excedidas', () => {
    const state = stateFor('fusion_potion', 2.8, 2.4, [{ key: 'global_mult_boost', value: 1 }]);
    const { changes } = use(state, ['a', 'b']);
    expect(changes.habits.map(h => h.multiplier)).toEqual([5.2, 5.2, 1.2]);
    expect(changes.activeEffects.filter(e => e.key === 'fusion_degradation')).toHaveLength(2);
    expect(use({ ...state, activeEffects: changes.activeEffects }, ['a', 'c']).error).toBeTruthy();
    const limited = use(stateFor('fusion_potion', 1, 3, [gem]), ['a', 'b']);
    expect(limited.changes.activeEffects).toMatchObject([gem, { key: 'fusion_degradation', targetHabitId: 'a' }]);
    expect(use(stateFor('fusion_potion', 1, 1), ['a', 'b']).changes.activeEffects).toBeUndefined();
  });
});

describe('Canje de piedras', () => {
  it.each(Object.entries(VOID_PRICES))('canjea el saldo exacto para %s sin incluir piedras ni objetos llenos', (rarity, cost) => {
    const state = stateFor('void_stone');
    const random = vi.fn(() => 0);
    const full = Object.values(ITEMS).find(i => i.rarity === rarity && i.id !== 'void_stone');
    state.inventory.push({ itemId: full.id, qty: full.maxStack });
    state.inventory[0].qty = cost - 1;
    expect(use(state, null, cost, random).error).toBeTruthy();
    expect(random).not.toHaveBeenCalled();
    state.inventory[0].qty = cost;
    const { changes, reward } = use(state, null, cost, random);
    expect(reward.rarity).toBe(rarity);
    expect(reward.id).not.toBe(full.id);
    expect(reward.id).not.toBe('void_stone');
    expect(changes.inventory).toEqual([state.inventory[1], { itemId: reward.id, qty: 1 }]);
  });

  it('no sortea si el precio es inválido o no hay candidatos', () => {
    const state = stateFor('void_stone');
    state.inventory[0].qty = 99;
    const random = vi.fn();
    for (const cost of [0, -1, 6, 10, '2', 1.5]) expect(use(state, null, cost, random).error).toBeTruthy();
    state.itemsCatalog = { void_stone: ITEMS.void_stone, phoenix: ITEMS.phoenix };
    state.inventory.push({ itemId: 'phoenix', qty: 1 });
    expect(use(state, null, 14, random).error).toBeTruthy();
    expect(random).not.toHaveBeenCalled();
  });
});
