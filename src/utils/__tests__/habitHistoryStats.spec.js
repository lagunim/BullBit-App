import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deriveHabitDayStatus,
  getHabitCreatedKey,
  getHabitHistoryStats,
} from '../gameLogic.js';

const TODAY = '2026-12-23';

function makeHabit(overrides = {}) {
  return {
    id: 'habit-1',
    name: 'Leer',
    minutes: 20,
    multiplier: 1,
    maxMultiplier: 3,
    periodicity: 'daily',
    createdAt: '2026-12-01T12:00:00',
    customDays: '',
    customInterval: '',
    weeklyTimesTarget: null,
    bestStreak: 4,
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-23T12:00:00'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getHabitCreatedKey', () => {
  it('usa createdAt cuando existe', () => {
    expect(getHabitCreatedKey(makeHabit(), {})).toBe('2026-12-01');
  });

  it('infiere la primera fecha del historial si no hay createdAt', () => {
    const habit = makeHabit({ createdAt: '' });
    const history = {
      '2026-12-10': { 'habit-1': { status: 'completed', minutes: 20 } },
      '2026-12-08': { 'habit-1': { status: 'partial', minutes: 10 } },
    };
    expect(getHabitCreatedKey(habit, history)).toBe('2026-12-08');
  });
});

describe('deriveHabitDayStatus', () => {
  it('marca none antes de la creación', () => {
    expect(deriveHabitDayStatus(makeHabit(), '2026-11-30', {}, TODAY)).toBe('none');
  });

  it('marca failed un día diario vacío del pasado', () => {
    expect(deriveHabitDayStatus(makeHabit(), '2026-12-20', {}, TODAY)).toBe('failed');
  });

  it('deja none un día semanal vacío del pasado', () => {
    const habit = makeHabit({ periodicity: 'weekly' });
    expect(deriveHabitDayStatus(habit, '2026-12-20', {}, TODAY)).toBe('none');
  });

  it('deja none un día weekly_times vacío del pasado', () => {
    const habit = makeHabit({ periodicity: 'weekly_times', weeklyTimesTarget: 3 });
    expect(deriveHabitDayStatus(habit, '2026-12-20', {}, TODAY)).toBe('none');
  });

  it('respeta el registro persistido', () => {
    const history = {
      '2026-12-20': { 'habit-1': { status: 'over', minutes: 35 } },
    };
    expect(deriveHabitDayStatus(makeHabit(), '2026-12-20', history, TODAY)).toBe('over');
  });

  it('deja none un día custom que no tocaba', () => {
    // 1,3,5 = lun, mié, vie. 2026-12-20 es domingo.
    const habit = makeHabit({ periodicity: 'custom', customDays: '1,3,5' });
    expect(deriveHabitDayStatus(habit, '2026-12-20', {}, TODAY)).toBe('none');
  });
});

describe('getHabitHistoryStats', () => {
  it('desglosa estados, minutos legado y media por día hecho', () => {
    const habit = makeHabit();
    const history = {
      '2026-12-21': { 'habit-1': { status: 'completed', minutes: 20 } },
      '2026-12-22': { 'habit-1': 'partial' },
      '2026-12-23': { 'habit-1': { status: 'over', minutes: 30 } },
    };

    const stats = getHabitHistoryStats(habit, history, 30, TODAY);

    expect(stats.calendarDays).toHaveLength(30);
    expect(stats.calendarDays[0].date).toBe('2026-11-24');
    expect(stats.calendarDays.at(-1).date).toBe(TODAY);
    expect(stats.completed).toBe(1);
    expect(stats.partial).toBe(1);
    expect(stats.over).toBe(1);
    // Días diarios vacíos del 1 al 20 de diciembre (el 21–23 tienen registro)
    expect(stats.failed).toBe(20);
    expect(stats.valid).toBe(3);
    expect(stats.rate).toBe(13);
    // completed 20 + partial legado min(15, 20) + over 30
    expect(stats.totalMinutes).toBe(65);
    expect(stats.averageMinutes).toBe(22);
    expect(stats.bestStreak).toBe(4);
    expect(stats.recentLogs[0]).toMatchObject({ date: TODAY, status: 'over', minutes: 30 });
    expect(stats.recentLogs).toHaveLength(10);
  });

  it('no cuenta como fallo los días previos al alta', () => {
    const habit = makeHabit({ createdAt: '2026-12-22T12:00:00' });
    const stats = getHabitHistoryStats(habit, {}, 30, TODAY);

    expect(stats.calendarDays.find(d => d.date === '2026-12-21').status).toBe('none');
    expect(stats.failed).toBe(1); // solo el 22; hoy pendiente
    expect(stats.rate).toBe(0);
  });
});
