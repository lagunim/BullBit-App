import { beforeEach, expect, it, vi } from 'vitest';
import { loadUserData, saveActiveEffects, saveProfile } from '../db.js';
import { supabase } from '../supabase.js';

vi.mock('../supabase.js', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));

const uid = 'jugador';
const expiresAt = '2026-12-19T16:10:00.000Z';
let profile;
let rows;

beforeEach(() => {
  profile = { last_synergy_at: null };
  rows = [];
  supabase.from.mockImplementation(table => ({
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    single: () => ({ data: profile }),
    data: table === 'active_effects' ? rows : [],
  }));
  supabase.rpc.mockImplementation(async (_, args) => {
    rows = structuredClone(args.p_effects);
    return { error: null };
  });
});

it('recupera cargas, hábitos distintos y último cierre de fusión tras guardar', async () => {
  const effects = [
    { key: 'golden_boost', targetHabitId: 'a', usesRemaining: 2 },
    { key: 'fusion_degradation', targetHabitId: 'b', lastDecayDate: '2026-12-16' },
    { key: 'synergy', points: 195, habitIds: ['a', 'b', 'c', 'd'], expiresAt },
  ];
  await saveActiveEffects(uid, effects);
  expect((await loadUserData(uid)).activeEffects).toMatchObject(effects);
  profile.last_synergy_at = expiresAt;
  expect((await loadUserData(uid)).activeEffects).toMatchObject(effects.slice(0, 2));
});

it('respeta el orden entre el abono y las escrituras del perfil del mismo usuario', async () => {
  const order = [];
  let release;
  const held = new Promise(resolve => { release = resolve; });
  supabase.rpc.mockImplementationOnce(async () => {
    await held;
    order.push('sinergia');
    return {};
  });
  supabase.from.mockImplementation(() => ({ upsert: () => { order.push('perfil'); return {}; } }));
  const payment = saveActiveEffects(uid, [], { expiresAt, points: 341, level: 0, lifetimePoints: 341 });
  const save = saveProfile(uid, { points: 360 });
  await Promise.resolve();
  expect(order).toEqual([]);
  release();
  await Promise.all([payment, save]);
  expect(order).toEqual(['sinergia', 'perfil']);
});
