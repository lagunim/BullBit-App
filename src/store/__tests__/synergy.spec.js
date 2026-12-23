import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useGameStore from '../gameStore.js';
import { loadUserData, saveActiveEffects } from '../../lib/db.js';
import { getLevelThreshold } from '../../utils/gameLogic.js';

vi.mock('../../lib/supabase.js', () => ({ supabase: {} }));
vi.mock('../../lib/db.js', () => ({
  loadDailyChallengesCatalog: async () => [],
  loadItemsCatalog: async () => ({}),
  loadUserData: vi.fn(),
  saveActiveEffects: vi.fn(async () => {}),
  saveStory: vi.fn(async () => {}),
}));

const habits = ['Leer', 'Entrenar', 'Meditar', 'Estudiar'].map((name, i) => ({
  name, id: String(i), minutes: [30, 90, 15, 60][i], multiplier: 1,
  periodicity: 'daily', createdAt: '2026-04-01T00:00:00Z',
}));
const initial = useGameStore.getInitialState();
const game = useGameStore.getState;
const hour = 3600000;

describe('Liquidación del Pergamino de Sinergia', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-02T12:00:00Z'));
    useGameStore.setState({
      ...initial, habits, inventory: [{ itemId: 'xp_scroll', qty: 1 }],
      _checkAchievements: vi.fn(), _recalcGlobalStreak: vi.fn(),
      _checkAndGenerateDaily: vi.fn(), _processExpiredHabits: vi.fn(),
    }, true);
  });

  afterEach(() => {
    useGameStore.setState(initial, true);
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it.each([{ order: ['0', '1', '2', '3'] }, { order: ['3', '2', '1', '0'] }])(
    'abona una única vez el extra de los dos días: $order', ({ order }) => {
      game().useItem('xp_scroll');
      for (const id of order.slice(0, 2)) game().completeHabit(id);
      vi.advanceTimersByTime(24 * hour);
      game()._purgeExpiredEffects();
      expect(game().activeEffects).toHaveLength(1);
      for (const id of order.slice(2)) game().completeHabit(id);
      expect(game().points).toBe(195);
      const history = game().history;
      vi.advanceTimersByTime(24 * hour);
      game()._purgeExpiredEffects();
      game()._purgeExpiredEffects();
      expect(game()).toMatchObject({ points: 341, lifetimePoints: 341, activeEffects: [] });
      expect(game().history).toBe(history);
      expect(game().notifications.at(-1).msg).toBe(
        'Pergamino de Sinergia terminado. Extra acumulado: +75 %. Has obtenido 146 puntos gracias al objeto.',
      );
    },
  );

  it('al reabrir, conserva los puntos de nivel y no paga dos veces el mismo efecto', async () => {
    const expiresAt = new Date(Date.now() - hour).toISOString();
    const levelPoints = getLevelThreshold(0);
    loadUserData.mockResolvedValue({
      level: 0, points: levelPoints - 10, lifetimePoints: levelPoints - 10,
      habits, history: {}, inventory: [], unlockedAchievements: [],
      activeEffects: [{ key: 'synergy', expiresAt, points: 100, habitIds: ['0', '1', '2', '3', '4', '5'] }],
    });
    await game().init('usuario');
    expect(game()).toMatchObject({ level: 1, points: 90, lifetimePoints: levelPoints + 90 });
    expect(game().journeyRewardQueue).toHaveLength(1);
    expect(saveActiveEffects).toHaveBeenCalledExactlyOnceWith('usuario', [], {
      level: 1, points: 90, lifetimePoints: levelPoints + 90, expiresAt,
    });
  });

  it('no descuenta el pergamino si la base no puede guardar sus efectos', () => {
    useGameStore.setState({ _itemEffectsReady: false });
    expect(game().useItem('xp_scroll')).toBe(false);
    expect(game().inventory).toEqual([{ itemId: 'xp_scroll', qty: 1 }]);
    expect(game().activeEffects).toEqual([]);
  });

  it('las repeticiones suman puntos pero no aumentan la variedad', () => {
    game().useItem('xp_scroll');
    game().completeHabit('0');
    vi.advanceTimersByTime(24 * hour);
    game().completeHabit('0');
    expect(game().activeEffects[0]).toMatchObject({ habitIds: ['0'], points: 66 });
    vi.advanceTimersByTime(24 * hour);
    game()._purgeExpiredEffects();
    expect(game().points).toBe(66);
    expect(game().notifications.at(-1).msg).toBe(
      'Pergamino de Sinergia terminado. Extra acumulado: +0 %. Has obtenido 0 puntos gracias al objeto.',
    );
  });
});
