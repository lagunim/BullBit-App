import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../achievements.js';
import { makeHistoryEntry } from '../../utils/gameLogic.js';

const byId = Object.fromEntries(ACHIEVEMENTS.map(ach => [ach.id, ach]));
const RETIRED = ['streak_broken_5', 'streak_failed_5', 'streak_100_inv', 'multiplier_3_max', 'no_miss_30'];

describe('catálogo de logros positivos', () => {
  it('no incluye logros negativos ni duplicados retirados', () => {
    for (const id of RETIRED) {
      expect(byId[id]).toBeUndefined();
    }
  });

  it('mantiene nombres únicos y la rareza de viajes en progresión', () => {
    const names = ACHIEVEMENTS.map(ach => ach.name);
    expect(new Set(names).size).toBe(names.length);
    expect(byId.level_5).toMatchObject({ name: 'Héroe', rarity: 'epic' });
    expect(byId.level_10).toMatchObject({ name: 'Campeón', rarity: 'legendary' });
    expect(byId.streak_60.name).toBe('Sesenta Días');
    expect(byId.completions_100.name).toBe('Centena');
    expect(byId.object_master.name).toBe('Variedad');
  });

  it('Paso a Paso exige 5 días parciales del mismo hábito', () => {
    const habits = [{ id: 'a' }, { id: 'b' }];
    const history = Object.fromEntries(
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map(date => [
        date,
        { a: makeHistoryEntry('partial', 5) },
      ]),
    );
    expect(byId.speed_runner_5.check({ habits, history })).toBe(false);
    history['2026-12-05'] = { a: makeHistoryEntry('partial', 4) };
    expect(byId.speed_runner_5.check({ habits, history })).toBe(true);
  });

  it('Milla Extra exige 5 días overtime del mismo hábito', () => {
    const habits = [{ id: 'a' }];
    const history = Object.fromEntries(
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map(date => [
        date,
        { a: makeHistoryEntry('over', 20) },
      ]),
    );
    expect(byId.overachiever_5.check({ habits, history })).toBe(true);
    history['2026-12-05'] = { a: makeHistoryEntry('completed', 10) };
    expect(byId.overachiever_5.check({ habits, history })).toBe(false);
  });
});
