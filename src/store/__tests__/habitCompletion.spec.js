import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveActiveEffects } from '../../lib/db.js';
import { calcPoints, getEffectiveMultiplier, getTodayKey } from '../../utils/gameLogic.js';
import useGameStore from '../gameStore.js';

vi.mock('../../lib/supabase.js', () => ({ supabase: {} }));
vi.mock('../../lib/db.js', () => ({
  saveActiveEffects: vi.fn().mockResolvedValue(),
  saveHabit: vi.fn().mockResolvedValue(),
  saveHabitEntry: vi.fn().mockResolvedValue(),
  saveProfile: vi.fn().mockResolvedValue(),
  saveStory: vi.fn().mockResolvedValue(),
}));

const habit = { id: 'a', periodicity: 'daily', minutes: 10, multiplier: 2, streak: 0 };
const target = (key, extra) => ({ key, targetHabitId: 'a', ...extra });
const get = useGameStore.getState;
const set = useGameStore.setState;
const expiresIn = hours => new Date(Date.now() + hours * 3600000).toISOString();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-16T12:00:00Z'));
  set({
    ...useGameStore.getInitialState(),
    habits: [habit, { ...habit, id: 'b' }],
    _checkAchievements: vi.fn(),
  });
});

afterEach(() => {
  set(useGameStore.getInitialState(), true);
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Puntuación temporal', () => {
  it.each([[5, 10], [10, 20], [15, 50], [20, 80], [30, 140]])(
    'Enfoque: %i minutos dan %i puntos solo en el destino y antes de las 72 horas',
    (minutes, points) => {
      const effects = [target('focus_overtime', { expiresAt: expiresIn(72) })];
      expect(calcPoints(habit, effects, minutes)).toBe(points);
      expect(calcPoints(get().habits[1], effects, minutes)).toBe(minutes * 2);
      vi.advanceTimersByTime(72 * 3600000);
      expect(calcPoints(habit, effects, minutes)).toBe(minutes * 2);
    }
  );

  it('limita la semilla antes del impulso y conserva la progresión real al vencer', () => {
    const effects = [
      target('small_mult_boost', { expiresAt: expiresIn(24) }),
      { key: 'global_mult_boost', expiresAt: expiresIn(72) },
      { key: 'double_points', expiresAt: expiresIn(24) },
    ];
    set({ activeEffects: effects });
    expect(getEffectiveMultiplier({ ...habit, multiplier: 2.8 }, effects)).toBe(4);
    expect(getEffectiveMultiplier({ ...habit, multiplier: 2.8 }, [...effects, target('perm_base_mult')])).toBe(4.3);
    expect(getEffectiveMultiplier(get().habits[1], effects)).toBe(3);
    get().completeHabitPartial('a', 5);
    expect(get().lifetimePoints).toBe(35);
    expect(get().habits[0].multiplier).toBe(2.2);
    vi.advanceTimersByTime(24 * 3600000);
    expect(calcPoints(get().habits[0], effects)).toBe(32);
    vi.advanceTimersByTime(48 * 3600000);
    expect(getEffectiveMultiplier(get().habits[0], effects)).toBe(2.2);
  });

  it('no degrada la fusión por registro ni recorta su exceso', () => {
    set({
      habits: [{ ...habit, multiplier: 5.2 }],
      activeEffects: [target('fusion_degradation'), target('small_mult_boost'), { key: 'global_mult_boost' }],
    });
    get().completeHabit('a');
    get().completeHabitOvertime('a', 15);
    expect(get().lifetimePoints).toBe(155);
    expect(get().habits[0].multiplier).toBe(5.2);
  });
});

describe('Consumo y diario', () => {
  it('retira los efectos caducados sin aplicarlos y redondea después de Fénix', () => {
    const expired = target('next_triple', { expiresAt: expiresIn(0) });
    const queued = target('phoenix_bonus', { usesRemaining: 5 });
    set({
      habits: [{ ...habit, multiplier: 1.5 }],
      activeEffects: [expired, target('phoenix_bonus', { usesRemaining: 1 }), queued],
    });
    get().completeHabitPartial('a', 1);
    expect(get().lifetimePoints).toBe(3);
    expect(get().activeEffects).toEqual([queued]);
  });

  it.each([
    ['completeHabit', 10, 'completed'],
    ['completeHabitPartial', 5, 'partial'],
    ['completeHabitOvertime', 15, 'over'],
  ])('%s combina piedra y fragmento una vez con un solo redondeo', (method, minutes, status) => {
    const effects = [target('next_triple'), target('next_point_boost_target')];
    set({ activeEffects: effects, habits: [{ ...habit, multiplier: 3 }, get().habits[1]] });
    get().completeHabit('b');
    expect(get().activeEffects).toEqual(effects);
    get()[method]('a', minutes);
    expect(get().history[getTodayKey()].a).toMatchObject({ status, minutes });
    expect(get().activeEffects).toEqual([]);
    get().completeHabit('a');
    expect(get().lifetimePoints).toBe(20 + Math.round(minutes * 3 * 4.5) + 30);
    expect(get().habits[0].streak).toBe(1);
  });

  it.each([[2, 36], [5, 45], [10, 60], [15, 60]])('Eco usa la racha resultante de %i días sin limitarla', (streak, points) => {
    set({ habits: [{ ...habit, multiplier: 3, streak: streak - 1 }], activeEffects: [target('streak_echo')] });
    get().completeHabit('a');
    expect(get().lifetimePoints).toBe(points);
    expect(get().activeEffects).toEqual([]);
    set({ activeEffects: [target('streak_echo')] });
    get().completeHabit('a');
    expect(get().lifetimePoints).toBe(points * 2);
    expect(get().habits[0]).toMatchObject({ streak, bestStreak: streak });
  });

  it('guarda tres cargas doradas y cinco de Fénix, incluso sin cambios de longitud', () => {
    set({
      _userId: 'usuario',
      habits: [{ ...habit, multiplier: 1.6 }, get().habits[1]],
      activeEffects: [target('golden_boost', { usesRemaining: 3 }), target('phoenix_bonus', { usesRemaining: 5 })],
    });
    get().completeHabit('b');
    expect(saveActiveEffects).not.toHaveBeenCalled();
    for (const [i, multiplier] of [2, 2.4, 2.8, 3, 3, 3].entries()) {
      const before = get();
      before.completeHabit('a');
      expect(get().habits[0].multiplier).toBe(multiplier);
      expect(get().lifetimePoints - before.lifetimePoints).toBe(before.habits[0].multiplier * (i < 5 ? 20 : 10));
      expect(get().activeEffects.map(e => e.usesRemaining)).toEqual([2 - i, 4 - i].filter(n => n > 0));
      expect(saveActiveEffects).toHaveBeenLastCalledWith('usuario', get().activeEffects);
      set({ activeEffects: structuredClone(get().activeEffects) });
    }
  });

  it('Sinergia suma todos los registros sin duplicar hábitos ni tocar periodos vencidos', () => {
    const expired = { key: 'synergy', points: 42, habitIds: ['c'], expiresAt: expiresIn(0) };
    set({ activeEffects: [expired, { key: 'synergy', expiresAt: expiresIn(48) }, target('focus_overtime')] });
    get().completeHabitPartial('a', 0);
    expect(get().history).toEqual({});
    get().completeHabitPartial('a', 5);
    get().completeHabitOvertime('a', 15);
    get().completeHabit('b');
    expect(get().activeEffects).not.toContainEqual(expired);
    expect(get().activeEffects[0]).toMatchObject({ points: 85, habitIds: ['a', 'b'] });
    expect(get().lifetimePoints).toBe(85);
    expect(get().history[getTodayKey()]).toEqual({
      a: { status: 'over', minutes: 20 },
      b: { status: 'completed', minutes: 10 },
    });
  });

  it('suma minutos al repetir un hábito y no desmarca la misión de tiempo', () => {
    set({
      habits: [
        { id: 'run', periodicity: 'daily', minutes: 20, multiplier: 1, streak: 0 },
        { id: 'read', periodicity: 'daily', minutes: 40, multiplier: 1, streak: 0 },
      ],
      currentDaily: { id: 'marathon', completed: false, rewards: { points: 180, items: [] } },
      lastDailyDate: getTodayKey(),
      _completeDailyChallenge: vi.fn(),
    });
    get().completeHabit('run');
    get().completeHabit('read');
    expect(get().currentDaily.completed).toBe(true);
    expect(get().currentDaily.progress.current).toBe(60);

    get().completeHabitOvertime('read', 20);
    expect(get().history[getTodayKey()].read).toEqual({ status: 'over', minutes: 60 });
    expect(get().currentDaily.completed).toBe(true);
    expect(get().currentDaily.progress.current).toBeGreaterThanOrEqual(60);
  });
});
