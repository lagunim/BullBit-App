import { describe, expect, it } from 'vitest';
import { checkDailyProgress, DAILY_CHALLENGES } from '../dailies.js';
import { getTodayKey, makeHistoryEntry } from '../../utils/gameLogic.js';

const today = getTodayKey();

function state(habits, historyDay = {}) {
  return {
    habits,
    history: { [today]: historyDay },
  };
}

describe('misiones diarias acordadas', () => {
  it('Media Hora cuenta minutos reales de overtime en un solo hábito', () => {
    const daily = DAILY_CHALLENGES.find(d => d.id === 'active_half_hour');
    const habits = [{ id: 'a', minutes: 10, multiplier: 1 }];
    const progress = checkDailyProgress(
      daily,
      state(habits, { a: makeHistoryEntry('over', 35) }),
    );
    expect(progress).toEqual({ current: 35, target: 30, completed: true });
  });

  it('Doble sesión usa umbral 45 con minutos reales', () => {
    const daily = DAILY_CHALLENGES.find(d => d.id === 'focused_three');
    expect(daily.name).toBe('Doble sesión');
    const habits = [
      { id: 'a', minutes: 10, multiplier: 1 },
      { id: 'b', minutes: 10, multiplier: 1 },
    ];
    expect(checkDailyProgress(daily, state(habits, {
      a: makeHistoryEntry('completed', 10),
      b: makeHistoryEntry('over', 40),
    })).completed).toBe(true);
  });

  it('Línea Maestra exige día limpio además de 3×≥2.0', () => {
    const daily = DAILY_CHALLENGES.find(d => d.id === 'master_line');
    const habits = [
      { id: 'a', minutes: 10, multiplier: 2.2 },
      { id: 'b', minutes: 10, multiplier: 2.4 },
      { id: 'c', minutes: 10, multiplier: 2.0 },
      { id: 'd', minutes: 10, multiplier: 1.2 },
    ];
    const almost = checkDailyProgress(daily, state(habits, {
      a: makeHistoryEntry('completed', 10),
      b: makeHistoryEntry('completed', 10),
      c: makeHistoryEntry('completed', 10),
    }));
    expect(almost.completed).toBe(false);

    const clean = checkDailyProgress(daily, state(habits, {
      a: makeHistoryEntry('completed', 10),
      b: makeHistoryEntry('completed', 10),
      c: makeHistoryEntry('completed', 10),
      d: makeHistoryEntry('partial', 5),
    }));
    expect(clean.completed).toBe(true);
  });

  it('una misión de minutos suma el tiempo acumulado del mismo hábito', () => {
    const daily = DAILY_CHALLENGES.find(d => d.id === 'marathon');
    const habits = [
      { id: 'run', minutes: 20, multiplier: 1 },
      { id: 'read', minutes: 40, multiplier: 1 },
    ];
    expect(checkDailyProgress(daily, state(habits, {
      run: makeHistoryEntry('completed', 20),
      read: makeHistoryEntry('over', 60),
    }))).toEqual({ current: 80, target: 60, completed: true });
  });

  it('Dúo ×2 mantiene la condición de multiplicador', () => {
    const daily = DAILY_CHALLENGES.find(d => d.id === 'double_streak');
    expect(daily.name).toBe('Dúo ×2');
    const habits = [
      { id: 'a', minutes: 10, multiplier: 2.0 },
      { id: 'b', minutes: 10, multiplier: 2.1 },
    ];
    expect(checkDailyProgress(daily, state(habits, {
      a: makeHistoryEntry('completed', 10),
      b: makeHistoryEntry('completed', 10),
    })).completed).toBe(true);
  });
});
