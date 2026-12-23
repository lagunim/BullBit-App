import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useGameStore from '../gameStore.js';
import { getHabitMultiplierCap } from '../../utils/gameLogic.js';

vi.mock('../../lib/supabase.js', () => ({ supabase: {} }));
vi.mock('../../lib/db.js', () => ({}));

const state = useGameStore.getState;
const habit = (changes = {}) => ({
  id: 'a', name: 'Leer', multiplier: 2, streak: 4, bestStreak: 6,
  periodicity: 'daily', createdAt: '2026-12-13T12:00:00', ...changes,
});
const shield = targetHabitId => ({ key: 'streak_shield', targetHabitId });
const mark = { key: 'reduced_fail' };
const gem = { key: 'perm_base_mult', targetHabitId: 'a' };
const token = { key: 'dynamic_mult_cap', targetHabitId: 'a', value: 3.4 };
const fusion = { key: 'fusion_degradation', targetHabitId: 'a', createdAt: '2026-12-13T14:00:00' };
const monday = new Date(2026, 11, 14, 12);
const start = (habits, activeEffects, history = {}) => {
  useGameStore.setState({ ...useGameStore.getInitialState(), habits, activeEffects, history }, true);
};
const reload = () => {
  const { habits, activeEffects, history, lastWeeklyProcessDate } = state();
  useGameStore.setState(structuredClone({ habits, activeEffects, history, lastWeeklyProcessDate }));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(monday);
});
afterEach(() => {
  vi.useRealTimers();
  useGameStore.setState(useGameStore.getInitialState(), true);
});

describe('Fallos y protecciones', () => {
  it('al volver tras varios días aplica únicamente las protecciones vigentes al cerrar cada día', () => {
    const balance = {
      key: 'balance_shield', createdAt: '2026-12-12T12:00:00', expiresAt: '2026-12-13T12:00:00',
    };
    start([habit({ multiplier: 3, createdAt: '2026-12-11T12:00:00' })],
      [balance, { ...mark, createdAt: '2026-12-12T13:00:00' }]);
    state()._processExpiredHabits();
    state()._purgeExpiredEffects();
    // El día 11 no había objetos, el 12 protege Equilibrio y el 13 se gasta la marca.
    expect(state().habits[0].multiplier).toBe(2.4);
    expect(state().activeEffects).toEqual([]);
    expect(Object.keys(state().history)).toHaveLength(3);
  });

  it('respeta dos destinos tras recargar y no protege el segundo fallo', () => {
    start([habit(), habit({ id: 'b' })], [shield('b'), shield('a')]);
    reload();
    state()._processExpiredHabits();
    expect(state().habits.map(h => h.multiplier)).toEqual([2, 2]);
    expect(state().activeEffects).toEqual([]);
    reload();
    state().failHabit('b');
    expect(state().habits.map(h => h.multiplier)).toEqual([2, 1.6]);
  });

  it('prioriza Equilibrio, escudo, Constancia y marca sin proteger el diario', () => {
    const balance = { key: 'balance_shield', expiresAt: '2026-12-17T12:00:00' };
    const constancy = { key: 'reduced_penalty', expiresAt: '2026-12-21T12:00:00' };
    const effects = [mark, constancy, shield('a'), balance, shield('b')];
    start([habit()], effects);
    state().failHabit('a');
    expect(state().habits[0]).toMatchObject({ multiplier: 2, streak: 0, bestStreak: 6 });
    expect(state().history['2026-12-14'].a).toMatchObject({ status: 'failed' });
    expect(state().activeEffects).toEqual(effects);
    reload();
    for (const [day, multiplier] of [[17, 2], [18, 1.8], [19, 1.6], [21, 1.4], [22, 1]]) {
      vi.setSystemTime(new Date(2026, 11, day, 12));
      state().failHabit('a');
      expect(state().habits[0].multiplier).toBe(multiplier);
      expect(state().activeEffects).toContainEqual(shield('b'));
      expect(state().activeEffects.some(e => e.key === mark.key)).toBe(day < 21);
    }
  });

  it('ignora el escudo dorado antiguo y no gasta cargas de actividad', () => {
    const effects = ['golden_shield', 'golden_boost', 'phoenix_bonus', 'next_triple', 'streak_echo']
      .map(key => ({ key, targetHabitId: 'a', usesRemaining: 3 }));
    start([habit()], effects);
    state().failHabit('a');
    expect(state().habits[0].multiplier).toBe(1.6);
    expect(state().activeEffects).toEqual(effects);
  });

  it.each([
    ['daily', {}, '2026-12-13'],
    ['custom', { customDays: '7' }, '2026-12-13'],
    ['custom', { customInterval: '3' }, '2026-12-13'],
    ['weekly', {}, '2026-12-13'],
    ['monthly', {}, '2026-11-30'],
  ])('consume solo el escudo correspondiente en el cierre %s', (periodicity, extra, date) => {
    const h = habit({ periodicity, createdAt: `${date}T12:00:00`, ...extra });
    start([h], []);
    state()._processExpiredHabits();
    const baseline = state();
    expect(baseline.habits[0].multiplier).toBe(1.6);
    start([h], [shield('b'), shield('a'), mark]);
    state()._processExpiredHabits();
    reload();
    state()._processExpiredHabits();
    expect(state().activeEffects).toEqual([shield('b'), mark]);
    expect(state().history).toEqual(baseline.history);
    expect(state().history[date].a).toMatchObject({ status: 'failed' });
    expect(state().globalStreak).toBe(baseline.globalStreak);
    expect(state().habits[0]).toMatchObject({ streak: 0, multiplier: 2 });
  });

  it.each([
    [[mark], 1.4, []],
    [[shield('b'), shield('a')], 1.6, [shield('b')]],
    [[shield('a'), mark], 1.8, []],
    [[{ key: 'reduced_penalty' }, mark], 1.6, [{ key: 'reduced_penalty' }, mark]],
    [[{ key: 'balance_shield' }, shield('a'), mark], 2, [{ key: 'balance_shield' }, shield('a'), mark]],
  ])('resuelve dos faltas semanales por separado: %j', (effects, expected, remaining) => {
    const h = habit({ periodicity: 'weekly_times', weeklyTimesTarget: 3, createdAt: '2026-12-07T12:00:00' });
    const history = { '2026-12-10': { a: 'partial' } };
    start([h], [], history);
    state()._processExpiredHabits();
    const baseline = state();
    start([h], effects, history);
    state()._processExpiredHabits();
    reload();
    state()._processExpiredHabits();
    expect(state().habits[0]).toMatchObject({ multiplier: expected, streak: 0 });
    expect(state().history).toEqual(baseline.history);
    expect(state().globalStreak).toBe(baseline.globalStreak);
    expect(state().activeEffects).toEqual(remaining);
  });

  it('en un hábito 3/semana con una completación marca solo sábado y domingo', () => {
    const h = habit({ periodicity: 'weekly_times', weeklyTimesTarget: 3, createdAt: '2026-12-07T12:00:00' });
    start([h], [], { '2026-12-10': { a: 'partial' } });
    state()._processExpiredHabits();
    expect(state().history['2026-12-12'].a).toMatchObject({ status: 'failed' });
    expect(state().history['2026-12-13'].a).toMatchObject({ status: 'failed' });
    expect(state().history['2026-12-07']?.a).toBeUndefined();
    expect(state().history['2026-12-11']?.a).toBeUndefined();
    expect(state().habits[0].multiplier).toBe(1.2);
  });

  it('en un hábito 3/semana sin completaciones marca solo los tres últimos días', () => {
    const h = habit({ periodicity: 'weekly_times', weeklyTimesTarget: 3, createdAt: '2026-12-07T12:00:00' });
    start([h], []);
    state()._processExpiredHabits();
    expect(['2026-12-11', '2026-12-12', '2026-12-13'].every(day => state().history[day].a.status === 'failed')).toBe(true);
    expect(state().history['2026-12-07']?.a).toBeUndefined();
    expect(state().history['2026-12-10']?.a).toBeUndefined();
    expect(state().habits[0].multiplier).toBe(1);
  });

  it('en un hábito 1/semana incumplido marca solo el domingo', () => {
    const h = habit({ periodicity: 'weekly_times', weeklyTimesTarget: 1, createdAt: '2026-12-07T12:00:00' });
    start([h], []);
    state()._processExpiredHabits();
    expect(state().history['2026-12-13'].a).toMatchObject({ status: 'failed' });
    expect(state().history['2026-12-07']?.a).toBeUndefined();
    expect(state().history['2026-12-12']?.a).toBeUndefined();
    expect(state().habits[0].multiplier).toBe(1.6);
  });

  it('recorta fallos semanales antiguos sin volver a penalizar', () => {
    const h = habit({
      periodicity: 'weekly_times',
      weeklyTimesTarget: 3,
      createdAt: '2026-12-07T12:00:00',
      multiplier: 1.2,
    });
    const history = {
      '2026-12-07': { a: { status: 'failed', minutes: null } },
      '2026-12-08': { a: { status: 'failed', minutes: null } },
      '2026-12-09': { a: { status: 'failed', minutes: null } },
      '2026-12-10': { a: 'partial' },
      '2026-12-11': { a: { status: 'failed', minutes: null } },
      '2026-12-12': { a: { status: 'failed', minutes: null } },
      '2026-12-13': { a: { status: 'failed', minutes: null } },
    };
    start([h], [], history);
    useGameStore.setState({ lastWeeklyProcessDate: '2026-12-14' });
    state()._processExpiredHabits();
    expect(state().habits[0].multiplier).toBe(1.2);
    expect(state().history['2026-12-12'].a).toMatchObject({ status: 'failed' });
    expect(state().history['2026-12-13'].a).toMatchObject({ status: 'failed' });
    expect(state().history['2026-12-07']?.a).toBeUndefined();
    expect(state().history['2026-12-11']?.a).toBeUndefined();
  });

  it('aplica la marca al cierre más antiguo entre distintas periodicidades', () => {
    vi.setSystemTime(new Date(2026, 11, 15, 12));
    start([
      habit({ createdAt: '2026-12-14T12:00:00' }),
      habit({ id: 'b', periodicity: 'weekly_times', weeklyTimesTarget: 1 }),
    ], [mark]);
    state()._processExpiredHabits();
    expect(state().habits.map(h => h.multiplier)).toEqual([1.6, 1.8]);
  });

  it('pierde el token al volver a ×3 y la gema solo al bajar de ×3', () => {
    const boost = { key: 'global_mult_boost', value: 1 };
    start([habit({ multiplier: 3.4 })], [token, gem, boost]);
    state()._processExpiredHabits();
    expect(state().activeEffects).toEqual([gem, boost]);
    expect(getHabitMultiplierCap('a', state().activeEffects)).toBe(4);
    state().failHabit('a');
    expect(state().habits[0].multiplier).toBe(2.6);
    expect(state().activeEffects).toEqual([boost]);
    expect(getHabitMultiplierCap('a', state().activeEffects)).toBe(3);
    expect(getHabitMultiplierCap('a', [{ ...token, value: 5 }])).toBe(3.4);
  });
});

describe('Cierre de fusión', () => {
  it('degrada una vez por día cerrado desde la activación, incluso tras recargar', () => {
    const history = Object.fromEntries([12, 13, 14, 15, 16, 17, 18].map(day => [`2026-12-${day}`, { a: 'completed' }]));
    start([habit({ createdAt: '2026-12-12T10:00:00', multiplier: 5.2 })], [fusion], history);
    for (const [i, expected] of [4.8, 4.4, 4, 3.6, 3.2, 3].entries()) {
      vi.setSystemTime(new Date(2026, 11, 14 + i, 12));
      state()._processExpiredHabits();
      reload();
      state()._processExpiredHabits();
      expect(state().habits[0].multiplier).toBe(expected);
    }
    expect(state().activeEffects).toEqual([]);
  });

  it('no duplica la degradación ni la penalización del fallo manual', () => {
    vi.setSystemTime(new Date(2026, 11, 13, 15));
    start([habit({ multiplier: 5.2 })], [fusion]);
    state().failHabit('a');
    expect(state().habits[0].multiplier).toBe(4.8);
    vi.setSystemTime(monday);
    state()._processExpiredHabits();
    expect(state().habits[0].multiplier).toBe(4.4);
  });

  it.each([[gem, 4.2, 4], [token, 3.6, 3.4]])('se detiene en el límite individual %j', (effect, multiplier, cap) => {
    start([habit({ multiplier })], [effect, fusion], { '2026-12-13': { a: 'over' } });
    state()._processExpiredHabits();
    expect(state().habits[0].multiplier).toBe(cap);
    expect(state().activeEffects).toEqual([effect]);
  });

  it('degrada una sola vez por semana aunque haya tres objetivos y se abra el martes', () => {
    vi.setSystemTime(new Date(2026, 11, 15, 12));
    start([habit({ periodicity: 'custom', weeklyTimesTarget: 3, multiplier: 5.2, createdAt: '2026-12-07T12:00:00' })],
      [fusion, { key: 'balance_shield' }]);
    state()._processExpiredHabits();
    expect(state().habits[0].multiplier).toBe(4.8);
  });
});
