import { describe, expect, it } from 'vitest';
import {
  compactWeeklyTimesFailHistory,
  getWeeklyTimesFailDates,
} from '../gameLogic.js';

const WEEK = '2026-12-10'; // jueves; semana 7–13 de diciembre

function makeHabit(overrides = {}) {
  return {
    id: 'habit-1',
    name: 'Leer',
    periodicity: 'weekly_times',
    weeklyTimesTarget: 3,
    createdAt: '2026-12-07T12:00:00',
    ...overrides,
  };
}

function failedHistory(dates, habitId = 'habit-1') {
  return Object.fromEntries(dates.map(date => [date, { [habitId]: { status: 'failed', minutes: null } }]));
}

describe('getWeeklyTimesFailDates', () => {
  it('con 2 de 3 completaciones marca solo el último día no completado', () => {
    const habit = makeHabit();
    const history = {
      '2026-12-07': { 'habit-1': { status: 'completed', minutes: 20 } },
      '2026-12-09': { 'habit-1': { status: 'partial', minutes: 10 } },
    };
    expect(getWeeklyTimesFailDates(habit, history, WEEK)).toEqual(['2026-12-13']);
  });

  it('con 0 de 3 marca los tres últimos días de la semana', () => {
    expect(getWeeklyTimesFailDates(makeHabit(), {}, WEEK)).toEqual([
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
  });

  it('con objetivo 1 e incumplimiento marca solo el domingo', () => {
    const habit = makeHabit({ weeklyTimesTarget: 1 });
    expect(getWeeklyTimesFailDates(habit, {}, WEEK)).toEqual(['2026-12-13']);
  });

  it('si el último día está hecho, usa el último día no completado anterior', () => {
    const habit = makeHabit({ weeklyTimesTarget: 1 });
    const history = {
      '2026-12-13': { 'habit-1': { status: 'completed', minutes: 20 } },
    };
    expect(getWeeklyTimesFailDates(habit, history, WEEK)).toEqual([]);
  });

  it('respeta el alta a mitad de semana y no marca días previos', () => {
    const habit = makeHabit({ createdAt: '2026-12-11T12:00:00' });
    expect(getWeeklyTimesFailDates(habit, {}, WEEK)).toEqual([
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
  });

  it('si hay menos días disponibles que faltas, marca todos los no completados', () => {
    const habit = makeHabit({ createdAt: '2026-12-12T12:00:00' });
    expect(getWeeklyTimesFailDates(habit, {}, WEEK)).toEqual([
      '2026-12-12',
      '2026-12-13',
    ]);
  });
});

describe('compactWeeklyTimesFailHistory', () => {
  it('recorta fallos antiguos de más y deja los últimos días no completados', () => {
    const habit = makeHabit();
    const history = {
      ...failedHistory([
        '2026-12-07',
        '2026-12-08',
        '2026-12-09',
        '2026-12-11',
        '2026-12-12',
        '2026-12-13',
      ]),
      '2026-12-10': { 'habit-1': { status: 'partial', minutes: 10 } },
    };

    const { history: next, deleted } = compactWeeklyTimesFailHistory([habit], history, '2026-12-14');

    expect(next['2026-12-10']['habit-1']).toMatchObject({ status: 'partial' });
    expect(next['2026-12-12']['habit-1']).toMatchObject({ status: 'failed' });
    expect(next['2026-12-13']['habit-1']).toMatchObject({ status: 'failed' });
    expect(next['2026-12-07']?.['habit-1']).toBeUndefined();
    expect(next['2026-12-11']?.['habit-1']).toBeUndefined();
    expect(deleted.map(entry => entry.date).sort()).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-11',
    ]);
  });

  it('no recorta la semana todavía abierta', () => {
    const habit = makeHabit({ createdAt: '2026-12-14T12:00:00' });
    const history = failedHistory(['2026-12-14', '2026-12-15']);
    const { history: next, deleted } = compactWeeklyTimesFailHistory([habit], history, '2026-12-16');
    expect(deleted).toEqual([]);
    expect(next).toEqual(history);
  });
});
