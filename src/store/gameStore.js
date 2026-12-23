import { create } from 'zustand';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { DAILY_CHALLENGES, checkDailyProgress, hydrateDailyChallenges } from '../data/dailies.js';
import { FALLBACK_ITEMS, getAllItems, getItemById, normalizeItemsCatalog } from '../lib/itemsCatalog.js';
import { activateItem } from '../utils/itemActivation.js';
import {
  getTodayKey,
  getYesterdayKey,
  getLevelThreshold,
  getSynergyReward,
  resolveHabitCompletion,
  calcMultiplierOnFail,
  calcGlobalStreak,
  isHabitDueOnDate,
  getWeekStart,
  getWeekEnd,
  getMonthStart,
  getMonthEnd,
  getWeekCompletions,
  getWeeklyTimesFailDates,
  compactWeeklyTimesFailHistory,
  getHabitMultiplierCap,
  hasPermanentMultiplierGem,
  hasDynamicMultiplierCap,
  applyFusionDecay,
  formatDateKey,
  getHistoryStatus,
  getHistoryMinutes,
  isValidHistoryEntry,
  makeHistoryEntry,
  statusFromMinutes,
} from '../utils/gameLogic.js';
import { DEFAULT_HABIT_THEME, HABIT_THEME_BY_ID, attachThemeToHabit } from '../data/habitThemes.js';
import { assignStoryForJourney, assignStoryForEpicAchievement, assignStoryForLegendaryAchievement, getStoryById } from '../data/stories.js';
import {
  loadUserData,
  saveProfile,
  saveHabit,
  saveHabits,
  deleteHabit as dbDeleteHabit,
  saveHabitEntry,
  saveHabitEntries,
  deleteHabitHistoryEntries,
  saveInventory,
  saveActiveEffects,
  saveAchievements,
  saveDaily,
  saveStory,
  savePlan,
  deletePlan as dbDeletePlan,
  updatePlanTask,
  applyTripleBonus,
  checkDailyForToday,
  loadDailyChallengesCatalog,
  loadItemsCatalog,
  incrementItemChosen,
  incrementDailyChosen,
} from '../lib/db.js';
import { supabase } from '../lib/supabase.js';
import { loadState, clearState } from '../lib/storage.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

function createUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map(b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function normalizeActiveEffects(rawEffects = [], habits = []) {
  const habitIds = new Set(habits.map(h => h.id));
  const permGemByHabit = new Set();
  const normalized = [];

  rawEffects.forEach(effect => {
    if (!effect) return;

    // El cierre de periodos pendientes necesita las protecciones que estaban
    // vigentes entonces. La limpieza y el pago de Sinergia se hacen después.
    if (effect.key === 'perm_base_mult') {
      if (!effect.targetHabitId || !habitIds.has(effect.targetHabitId)) {
        return;
      }
      if (permGemByHabit.has(effect.targetHabitId)) {
        return;
      }
      permGemByHabit.add(effect.targetHabitId);
    }

    normalized.push(effect);
  });

  return normalized;
}

function removeGemIfLostThreshold(activeEffects = [], habitId, nextMultiplier) {
  if (!habitId || nextMultiplier >= 3) {
    return { effects: activeEffects, removed: false };
  }

  const shouldHaveGem = hasPermanentMultiplierGem(habitId, activeEffects);
  if (!shouldHaveGem) {
    return { effects: activeEffects, removed: false };
  }

  const effects = activeEffects.filter(e => !(e.key === 'perm_base_mult' && e.targetHabitId === habitId));
  return { effects, removed: true };
}

function removeDynamicCapIfLostThreshold(activeEffects = [], habitId, nextMultiplier) {
  if (!habitId || nextMultiplier > 3) {
    return { effects: activeEffects, removed: false };
  }

  const hasDynamicCap = hasDynamicMultiplierCap(habitId, activeEffects);
  if (!hasDynamicCap) {
    return { effects: activeEffects, removed: false };
  }

  const effects = activeEffects.filter(e => !(e.key === 'dynamic_mult_cap' && e.targetHabitId === habitId));
  return { effects, removed: true };
}

// Una resolución por fallo, tanto manual como automático o por cantidad.
function resolveFailure(habit, activeEffects, notify, failedAt) {
  const { newMult, consumedIndex, appliedKey } = calcMultiplierOnFail(habit, activeEffects, failedAt);
  const remaining = consumedIndex < 0
    ? activeEffects
    : activeEffects.filter((_, index) => index !== consumedIndex);
  const gem = removeGemIfLostThreshold(remaining, habit.id, newMult);
  const token = removeDynamicCapIfLostThreshold(gem.effects, habit.id, newMult);
  let effects = token.effects;
  const fusion = effects.find(e => e.key === 'fusion_degradation' && e.targetHabitId === habit.id);
  if (fusion && newMult <= getHabitMultiplierCap(habit.id, effects, habit.maxMultiplier)) {
    effects = effects.filter(e => e !== fusion);
    notify('item', `✨ El efecto de fusión ha terminado para "${habit.name}".`);
  }
  if (gem.removed) notify('item', `💠 "${habit.name}" perdió la Gema del Multiplicador al bajar de ×3.`);
  if (token.removed) notify('item', `⚠️ "${habit.name}" perdió la ampliación del Token de Maestría.`);
  return { habit: { ...habit, multiplier: newMult, streak: 0 }, effects, appliedKey };
}

function localCalendarDate(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

// La fusión se liquida al cerrar el período, nunca por registrar una actividad.
function closeFusionPeriod(habit, effects, periodEnd, notify) {
  const fusion = effects.find(e => e.key === 'fusion_degradation' && e.targetHabitId === habit.id);
  if (!fusion || periodEnd <= fusion.lastDecayDate ||
      (fusion.createdAt && periodEnd < formatDateKey(new Date(fusion.createdAt)))) {
    return { habit, effects };
  }
  const maxMultiplier = getHabitMultiplierCap(habit.id, effects, habit.maxMultiplier);
  const { newMult, effectEnded } = applyFusionDecay({ ...habit, maxMultiplier }, fusion, 1);
  if (effectEnded) notify('item', `✨ El efecto de fusión ha terminado para "${habit.name}".`);
  return {
    habit: { ...habit, multiplier: newMult },
    effects: effectEnded
      ? effects.filter(e => e !== fusion)
      : effects.map(e => e === fusion ? { ...e, lastDecayDate: periodEnd } : e),
  };
}

function migrateHabitIds(habits) {
  const idMap = new Map();
  const migrated = habits.map(habit => {
    if (habit?.id && isUuid(habit.id)) return habit;
    const newId = createUuid();
    if (habit?.id) idMap.set(habit.id, newId);
    return { ...habit, id: newId };
  });
  return { habits: migrated, idMap };
}

function migrateHistory(history, idMap) {
  if (!history || !Object.keys(history).length) return history ?? {};
  const next = {};
  for (const [date, dayMap] of Object.entries(history)) {
    const nextDay = {};
    for (const [habitId, status] of Object.entries(dayMap ?? {})) {
      const mappedId = idMap.get(habitId) ?? habitId;
      nextDay[mappedId] = status;
    }
    next[date] = nextDay;
  }
  return next;
}

function resolveJourneyProgress({ level, points, earnedPoints, unlockedStories, pickJourneyItemChoices }) {
  let finalLevel = level;
  let finalPoints = points + earnedPoints;
  const rewards = [];

  while (finalPoints >= getLevelThreshold(finalLevel)) {
    const threshold = getLevelThreshold(finalLevel);
    finalPoints -= threshold;
    finalLevel += 1;

    const story = assignStoryForJourney(finalLevel, unlockedStories);
    const itemChoices = pickJourneyItemChoices(finalLevel);
    rewards.push({ journeyNumber: finalLevel, story, itemChoices });
  }

  return { finalLevel, finalPoints, rewards };
}

const INVENTORY_SAVE_DEBOUNCE_MS = 180;
const inventorySaveQueue = new Map();

function normalizeInventorySnapshot(inventory) {
  const normalized = new Map();
  for (const entry of (inventory ?? [])) {
    if (!entry?.itemId) continue;
    const qty = Number(entry.qty ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    normalized.set(entry.itemId, (normalized.get(entry.itemId) ?? 0) + qty);
  }

  return [...normalized.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([itemId, qty]) => ({ itemId, qty }));
}

function clearQueuedInventorySaves(exceptUserId) {
  for (const [queuedUserId, entry] of inventorySaveQueue.entries()) {
    if (exceptUserId && queuedUserId === exceptUserId) continue;
    if (entry.timer) clearTimeout(entry.timer);
    inventorySaveQueue.delete(queuedUserId);
  }
}

function getItemsState(state) {
  return state?.itemsCatalog && Object.keys(state.itemsCatalog).length
    ? state.itemsCatalog
    : FALLBACK_ITEMS;
}

function flushInventorySave(userId) {
  const entry = inventorySaveQueue.get(userId);
  if (!entry) return;
  if (entry.running) {
    entry.needsRun = true;
    return;
  }

  entry.running = true;
  entry.timer = null;

  const run = async () => {
    try {
      do {
        entry.needsRun = false;
        const snapshot = normalizeInventorySnapshot(entry.getSnapshot?.() ?? []);
        const signature = JSON.stringify(snapshot);
        if (!snapshot.length && entry.lastSavedSignature === '[]') {
          continue;
        }
        if (entry.lastSavedSignature === signature) {
          continue;
        }

        await saveInventory(userId, snapshot);
        entry.lastSavedSignature = signature;
      } while (entry.needsRun);
    } catch {
      // Mantener fire-and-forget para no bloquear UX por errores de red.
    } finally {
      entry.running = false;
      if (!entry.timer && !entry.needsRun) {
        inventorySaveQueue.delete(userId);
      }
    }
  };

  run();
}

function queueInventorySave(userId, getSnapshot) {
  if (!userId || typeof getSnapshot !== 'function') return;

  let entry = inventorySaveQueue.get(userId);
  if (!entry) {
    entry = {
      timer: null,
      running: false,
      needsRun: false,
      getSnapshot,
      lastSavedSignature: null,
    };
    inventorySaveQueue.set(userId, entry);
  }

  entry.getSnapshot = getSnapshot;
  entry.needsRun = true;

  if (entry.timer) {
    clearTimeout(entry.timer);
  }

  entry.timer = setTimeout(() => flushInventorySave(userId), INVENTORY_SAVE_DEBOUNCE_MS);
}

const useGameStore = create(
  (set, get) => ({
    // Core
    _userId: null,        // Supabase user ID (set on init)
    _initPromise: null,
    _initializingUserId: null,
    _initializedUserId: null,
    _itemEffectsReady: true,
    _processedThrough: null,
    _dailyCheckPromise: null,
    habits: [],
    level: 0,
    points: 0,
    lifetimePoints: 0,
    history: {},          // { 'YYYY-MM-DD': { [habitId]: { status, minutes } } } (también acepta string legado)
    globalStreak: 0,
    lastWeeklyProcessDate: null, // Track when weekly habits were last processed

    // Dailies
    currentDaily: null,   // { id, name, description, icon, difficulty, condition, rewards, progress, completed }
    dailyOptions: null,   // Array de 3 opciones para elegir
    dailySelectionMade: false, // Si el usuario ya eligió su daily
    lastDailyDate: null,  // 'YYYY-MM-DD'
    dailyCatalog: [],     // Se carga desde BD o fallback a DAILY_CHALLENGES
    itemsCatalog: FALLBACK_ITEMS,

    // Gamification
    unlockedAchievements: [],
    inventory: [],        // [{ itemId, qty }]
    activeEffects: [],    // [{ key, value, expiresAt (ISO date) }]

    // Viajes e historias
    unlockedStories: [],  // [{ journeyId, storyId, unlockedAt }]
    journeyRewardQueue: [], // [{ journeyNumber, story, itemChoices }] — flujo post-viaje
    pendingDailyReward: null, // { dailyId, dailyName, points, itemChoices }

    // Planes
    plans: {}, // { 'YYYY-MM-DD': { id, date, name, tasks: [...], tripleApplied } }

    // UI notifications queue
    notifications: [],
    savedNotifications: [],

    // Streak rewards
    streakReward: null,

    // ── HABITS ────────────────────────────────────────────────────
    addHabit(habit) {
      const newHabit = {
        id: createUuid(),
        name: habit.name,
        minutes: habit.minutes,
        periodicity: habit.periodicity,
        emoji: habit.emoji ?? HABIT_THEME_BY_ID[habit.themeId ?? DEFAULT_HABIT_THEME]?.icon ?? '🎯',
        themeId: habit.themeId ?? DEFAULT_HABIT_THEME,
        customDays: habit.customDays,
        customInterval: habit.customInterval,
        weeklyTimesTarget: habit.weeklyTimesTarget ?? null,
        multiplier: 1.0,
        maxMultiplier: 3.0,
        streak: 0,
        bestStreak: 0,
        createdAt: new Date().toISOString(),
      };
      set(state => ({ habits: [...state.habits, newHabit] }));

      // Persistir en BD
      const userId = get()._userId;
      if (userId) {
        saveHabit(userId, newHabit)
          .then(saved => {
            if (saved && saved.id !== newHabit.id) {
              set(state => ({
                habits: state.habits.map(h => h.id === newHabit.id ? saved : h),
              }));
            }
          })
          .catch(() => { });
      }

      get()._checkAchievements();
      get()._checkAndGenerateDaily().catch(err => console.error('[store] Error in addHabit daily check:', err));
    },

    removeHabit(id) {
      // Primero eliminar efectos activos relacionados con este hábito
      set(state => ({
        habits: state.habits.filter(h => h.id !== id),
        activeEffects: state.activeEffects.filter(e => e.targetHabitId !== id)
      }));

      // Persistir en BD
      if (get()._userId) {
        dbDeleteHabit(id).catch(() => { });
        saveActiveEffects(get()._userId, get().activeEffects).catch(() => { });
      }
    },

    updateHabit(id, updates) {
      set(state => ({
        habits: state.habits.map(h =>
          h.id === id ? { ...h, ...updates } : h
        )
      }));

      // Persistir en BD
      const userId = get()._userId;
      if (userId) {
        const updated = get().habits.find(h => h.id === id);
        if (updated) saveHabit(userId, updated).catch(() => { });
      }
    },

    // ── INITIALIZATION ────────────────────────────────────────────
    async init(userId) {
      if (!userId) return;

      const state = get();
      if (state._userId && state._userId !== userId) {
        clearQueuedInventorySaves();
      }
      if (state._initPromise && state._initializingUserId === userId) {
        await state._initPromise;
        return;
      }

      if (!state._initPromise && state._initializedUserId === userId) {
        return;
      }

      const initPromise = (async () => {
        // Guardar el userId en el store para que las acciones puedan acceder a él
        set({ _userId: userId, _initializingUserId: userId, _itemEffectsReady: true, _processedThrough: null });

        try {
          // ── Cargar catalogo de misiones desde BD (con fallback al archivo local) ──
          const dailyCatalogFromDB = await loadDailyChallengesCatalog();
          const dailyCatalog = dailyCatalogFromDB.length > 0
            ? dailyCatalogFromDB
            : hydrateDailyChallenges(DAILY_CHALLENGES);

          const remoteData = await loadUserData(userId);

          if (remoteData) {
            const normalizedEffects = normalizeActiveEffects(remoteData.activeEffects ?? [], remoteData.habits ?? []);
            // ── Hay datos en Supabase → usarlos como fuente de verdad ──
            set({
              _itemEffectsReady: remoteData.itemEffectsReady !== false,
              habits: remoteData.habits,
              level: remoteData.level,
              points: remoteData.points,
              lifetimePoints: remoteData.lifetimePoints,
              history: remoteData.history,
              globalStreak: remoteData.globalStreak,
              unlockedAchievements: remoteData.unlockedAchievements,
              unlockedStories: remoteData.unlockedStories ?? [],
              journeyRewardQueue: [],
              inventory: remoteData.inventory,
              activeEffects: normalizedEffects,
              currentDaily: remoteData.currentDaily,
              dailyOptions: remoteData.dailyOptions ?? null,
              dailySelectionMade: remoteData.dailySelectionMade ?? false,
              lastDailyDate: remoteData.lastDailyDate,
              dailyCatalog,
              itemsCatalog: remoteData.itemsCatalog && Object.keys(remoteData.itemsCatalog).length
                ? normalizeItemsCatalog(remoteData.itemsCatalog)
                : FALLBACK_ITEMS,
              lastWeeklyProcessDate: remoteData.lastWeeklyProcessDate,
              plans: remoteData.plans ?? {},
            });
          } else {
            // ── BD vacía → intentar migrar estado local (si existe) ──
            const localState = loadState();
            if (localState && Object.keys(localState).length) {
              const { habits: migratedHabits, idMap } = migrateHabitIds(localState.habits ?? []);
              const migratedHistory = migrateHistory(localState.history ?? {}, idMap);
              const normalizedEffects = normalizeActiveEffects(localState.activeEffects ?? [], migratedHabits);

              set({
                habits: migratedHabits.map(attachThemeToHabit),
                level: localState.level ?? 0,
                points: localState.points ?? 0,
                lifetimePoints: localState.lifetimePoints ?? 0,
                history: migratedHistory,
                globalStreak: localState.globalStreak ?? 0,
                unlockedAchievements: localState.unlockedAchievements ?? [],
                journeyRewardQueue: [],
                inventory: localState.inventory ?? [],
                activeEffects: normalizedEffects,
                currentDaily: localState.currentDaily ?? null,
                dailyCatalog, // Usar el catalogo cargado desde BD o fallback
                itemsCatalog: FALLBACK_ITEMS,
                lastDailyDate: localState.lastDailyDate ?? null,
                lastWeeklyProcessDate: localState.lastWeeklyProcessDate ?? null,
              });

              saveProfile(userId, {
                level: localState.level ?? 0,
                points: localState.points ?? 0,
                lifetimePoints: localState.lifetimePoints ?? 0,
                globalStreak: localState.globalStreak ?? 0,
                lastWeeklyProcessDate: localState.lastWeeklyProcessDate ?? null,
              }).catch(() => { });

              saveHabits(userId, migratedHabits)
                .then(saved => {
                  if (saved?.length) {
                    set({ habits: saved });
                  }
                })
                .catch(() => { });

              const entries = [];
              for (const [date, dayMap] of Object.entries(migratedHistory)) {
                for (const [habitId, status] of Object.entries(dayMap)) {
                  entries.push({ habitId, date, status });
                }
              }
              if (entries.length) saveHabitEntries(userId, entries).catch(() => { });
              if (localState.inventory?.length) queueInventorySave(userId, () => localState.inventory);
              if (normalizedEffects.length) saveActiveEffects(userId, normalizedEffects).catch(() => { });
              if (localState.unlockedAchievements?.length) saveAchievements(userId, localState.unlockedAchievements).catch(() => { });
              if (localState.currentDaily && localState.lastDailyDate) {
                saveDaily(userId, localState.currentDaily, localState.lastDailyDate).catch(() => { });
              }

              clearState();
            } else {
              // ── BD vacía y sin datos locales → usuario nuevo ──
              set({
                habits: [],
                level: 0,
                points: 0,
                lifetimePoints: 0,
                history: {},
                globalStreak: 0,
                unlockedAchievements: [],
                journeyRewardQueue: [],
                inventory: [],
                activeEffects: [],
                currentDaily: null,
                dailyCatalog, // Usar el catalogo cargado desde BD o fallback
                itemsCatalog: FALLBACK_ITEMS,
                lastDailyDate: null,
                lastWeeklyProcessDate: null,
                plans: {},
              });
              saveProfile(userId, {
                level: 0,
                points: 0,
                lifetimePoints: 0,
                globalStreak: 0,
                lastWeeklyProcessDate: null,
              }).catch(() => { });
            }
          }
        } catch (err) {
          // Si Supabase falla, seguir con el estado local sin interrumpir
          console.error('[store] Error cargando datos de BD, usando estado local:', err);
        }

        try {
          const itemsCatalog = await loadItemsCatalog();
          if (Object.keys(itemsCatalog).length) {
            set({ itemsCatalog: normalizeItemsCatalog(itemsCatalog) });
          }
        } catch (error) {
          console.error('[store] Error cargando catálogo de items:', error);
        }

        try {
          const catalog = await loadDailyChallengesCatalog();
          if (catalog.length) {
            set({ dailyCatalog: catalog });
          }
        } catch (error) {
          console.error('[store] Error cargando catálogo de dailies:', error);
        }

        // Procesos de inicio (siempre, independientemente del origen de datos)
        get()._processExpiredHabits();
        get()._purgeExpiredEffects();
        get()._recalcGlobalStreak();
        await get()._checkAndGenerateDaily();
        get()._purgeExpiredEffects();
        set({ _initializedUserId: userId, _processedThrough: getTodayKey() });
      })();

      set({ _initPromise: initPromise });

      try {
        await initPromise;
      } finally {
        const latestState = get();
        if (latestState._initializingUserId === userId) {
          set({ _initPromise: null, _initializingUserId: null });
        } else {
          set({ _initPromise: null });
        }
      }
    },

    // ── COMPLETING / FAILING ──────────────────────────────────────
    completeHabit(habitId, minutesDone, status = 'completed') {
      get()._refreshItemPeriods();
      const state = get();
      const today = getTodayKey();
      const habit = state.habits.find(h => h.id === habitId);
      if (!habit) return;
      if (!isHabitDueOnDate(habit, today, state.history)) return;
      const todayStatus = getHistoryStatus(state.history[today]?.[habitId]);
      if (todayStatus === 'failed') return;
      const isRepeatCompletion = isValidHistoryEntry(state.history[today]?.[habitId]);

      const minutes = status === 'completed' ? habit.minutes : minutesDone;
      if (!Number.isFinite(minutes) || minutes <= 0) return;
      const previousMinutes = isRepeatCompletion
        ? getHistoryMinutes(state.history[today]?.[habitId], habit)
        : 0;
      const totalMinutes = previousMinutes + minutes;
      const storedStatus = isRepeatCompletion
        ? statusFromMinutes(totalMinutes, habit.minutes)
        : status;
      const streak = (habit.streak ?? 0) + (isRepeatCompletion ? 0 : 1);
      const { earned, multiplier, displayed, nextEffects } = resolveHabitCompletion(
        habit, state.activeEffects, minutes, streak
      );
      const newLifetime = state.lifetimePoints + earned;
      const historyEntry = makeHistoryEntry(storedStatus, totalMinutes);
      const newHistory = {
        ...state.history,
        [today]: { ...(state.history[today] ?? {}), [habitId]: historyEntry },
      };

      const { finalLevel, finalPoints, rewards: journeyRewards } = resolveJourneyProgress({
        level: state.level,
        points: state.points,
        earnedPoints: earned,
        unlockedStories: state.unlockedStories,
        pickJourneyItemChoices: get()._pickJourneyRewards,
      });

      set(state2 => ({
        habits: state2.habits.map(h =>
          h.id === habitId
            ? {
              ...h,
              multiplier,
              streak,
              bestStreak: isRepeatCompletion ? (h.bestStreak ?? 0) : Math.max(h.bestStreak ?? 0, streak),
            }
            : h
        ),
        points: finalPoints,
        lifetimePoints: newLifetime,
        level: finalLevel,
        history: newHistory,
        activeEffects: nextEffects,
        journeyRewardQueue: [...state2.journeyRewardQueue, ...journeyRewards],
      }));

      // Persistir en BD (fire & forget)
      const userId = get()._userId;
      if (userId) {
        const updatedHabit = get().habits.find(h => h.id === habitId);
        if (updatedHabit) saveHabit(userId, updatedHabit).catch(() => { });
        saveHabitEntry(userId, habitId, today, storedStatus, totalMinutes).catch(() => { });
        saveProfile(userId, { level: finalLevel, points: finalPoints, lifetimePoints: newLifetime, globalStreak: get().globalStreak, lastWeeklyProcessDate: get().lastWeeklyProcessDate }).catch(() => { });
        if (nextEffects.length !== state.activeEffects.length || nextEffects.some((e, i) => e !== state.activeEffects[i])) {
          saveActiveEffects(userId, nextEffects).catch(() => { });
        }
        journeyRewards.forEach(reward => {
          if (reward.story) saveStory(userId, reward.journeyNumber, reward.story.id).catch(() => { });
        });
      }

      const suffix = storedStatus === 'partial' ? ' (parcial)' : storedStatus === 'over' ? ' (extra)' : '';
      get()._pushNotification('habit_complete', `+${earned} pts — ×${displayed.toFixed(1)}${suffix}`, null, {
        habitName: habit.name,
        minutes,
        multiplier: displayed.toFixed(1),
        points: earned,
        icon: habit.emoji,
        isPartial: storedStatus === 'partial',
        isOvertime: storedStatus === 'over',
      });
      get()._recalcGlobalStreak();
      get()._checkAchievements();
      get()._updateDailyProgress();
    },

    completeHabitPartial(habitId, minutesDone) {
      get().completeHabit(habitId, minutesDone, 'partial');
    },

    completeHabitOvertime(habitId, minutesDone) {
      get().completeHabit(habitId, minutesDone, 'over');
    },


    failHabit(habitId) {
      get()._refreshItemPeriods();
      const state = get();
      const today = getTodayKey();
      const habit = state.habits.find(h => h.id === habitId);
      if (!habit || state.history[today]?.[habitId] || !isHabitDueOnDate(habit, today, state.history)) return;

      const result = resolveFailure(habit, state.activeEffects, state._pushNotification);
      set({
        habits: state.habits.map(h => h.id === habitId ? result.habit : h),
        history: { ...state.history, [today]: { ...state.history[today], [habitId]: makeHistoryEntry('failed') } },
        activeEffects: result.effects,
      });

      const uid = state._userId;
      if (uid) {
        saveHabit(uid, result.habit).catch(() => {});
        saveHabitEntry(uid, habitId, today, 'failed', null).catch(() => {});
        if (result.effects !== state.activeEffects) saveActiveEffects(uid, result.effects).catch(() => {});
      }
      const protection = {
        streak_shield: '🛡️ Escudo de Multiplicador consumido.',
        reduced_fail: '⭕ Marca de Protección consumida: penalización reducida a −0,2.',
        balance_shield: '⚖️ El Amuleto de Equilibrio evitó la penalización.',
        reduced_penalty: '📿 El Amuleto de Constancia redujo la penalización a −0,2.',
      }[result.appliedKey];
      if (protection) state._pushNotification('item', protection);
      state._pushNotification('fail', `Fallo registrado: ×${result.habit.multiplier.toFixed(1)}`);
      state._recalcGlobalStreak();
      state._updateDailyProgress();
    },

    // ── ITEMS ──────────────────────────────────────────────────────
    useItem(itemId, targetHabitId = null, quantity = 1) {
      // Liquidar primero la Sinergia anterior, incluso si se activa otro pergamino.
      const now = Date.now();
      get()._refreshItemPeriods();
      const state = get();
      const result = activateItem(state, itemId, targetHabitId, quantity, now, Math.random);
      if (result.error) {
        state._pushNotification('item', result.error);
        return false;
      }

      const { changes, reward, item, targetName } = result;
      if (changes.activeEffects && !state._itemEffectsReady) {
        state._pushNotification('item', 'No se pueden guardar efectos. Comprueba la conexión y la migración de objetos de BullBit. No se ha gastado el objeto.');
        return false;
      }
      set(changes);
      const uid = state._userId;
      if (uid) {
        queueInventorySave(uid, () => get().inventory);
        if (changes.activeEffects) saveActiveEffects(uid, changes.activeEffects).catch(() => {});
        if (changes.habits) {
          const updated = changes.habits.filter((h, i) => h !== state.habits[i]);
          saveHabits(uid, updated).catch(() => {});
        }
      }

      const message = reward
        ? `Has recibido: ${reward.icon} ${reward.name}`
        : itemId === 'xp_scroll'
          ? '📜 Pergamino de Sinergia activado durante 48 horas. Pulsa el icono del pergamino para ver el porcentaje extra.'
          : `${item.icon} ${item.name} activado${targetName ? `: ${targetName}` : ''}.`;
      state._pushNotification('item_use', message, reward?.id ?? null);
      return true;
    },

    grantItem(itemId) {
      const item = getItemById(getItemsState(get()), itemId);
      if (!item) return;

      // Tabla de compensación según rareza
      const VOID_STONE_COMPENSATION = {
        common: 2,
        rare: 4,
        epic: 6,
        legendary: 10,
      };

      const voidStoneId = 'void_stone';
      let wasCompensated = false;
      let compensationQty = 0;
      let actualCompensation = 0;

      set(state => {
        const existing = state.inventory.find(i => i.itemId === itemId);

        // Caso especial: multiplier_gem solo se puede tener 1
        if (itemId === 'multiplier_gem' && existing?.qty >= 1) {
          // Intentar compensar con void_stone
          if (itemId !== voidStoneId) {
            compensationQty = VOID_STONE_COMPENSATION[item.rarity] || 2;
            const voidStoneExisting = state.inventory.find(i => i.itemId === voidStoneId);
            const voidStoneMax = 99;
            const voidStoneCurrent = voidStoneExisting?.qty || 0;

            if (voidStoneCurrent < voidStoneMax) {
              actualCompensation = Math.min(compensationQty, voidStoneMax - voidStoneCurrent);
              wasCompensated = true;

              const newInventory = voidStoneExisting
                ? state.inventory.map(i => i.itemId === voidStoneId ? { ...i, qty: i.qty + actualCompensation } : i)
                : [...state.inventory, { itemId: voidStoneId, qty: actualCompensation }];

              return { inventory: newInventory };
            }
          }
          return {};
        }

        const maxStack = item.maxStack ?? 99;

        // Si está en límite, intentar compensar con void_stone
        if (existing && existing.qty >= maxStack) {
          // No compensar void_stone consigo mismo (evitar loop infinito)
          if (itemId !== voidStoneId) {
            compensationQty = VOID_STONE_COMPENSATION[item.rarity] || 2;
            const voidStoneExisting = state.inventory.find(i => i.itemId === voidStoneId);
            const voidStoneMax = 99;
            const voidStoneCurrent = voidStoneExisting?.qty || 0;

            if (voidStoneCurrent < voidStoneMax) {
              actualCompensation = Math.min(compensationQty, voidStoneMax - voidStoneCurrent);
              wasCompensated = true;

              const newInventory = voidStoneExisting
                ? state.inventory.map(i => i.itemId === voidStoneId ? { ...i, qty: i.qty + actualCompensation } : i)
                : [...state.inventory, { itemId: voidStoneId, qty: actualCompensation }];

              return { inventory: newInventory };
            } else {
              // void_stone también está en límite, no se puede compensar
              wasCompensated = true; // Para notificar que falló la compensación
              actualCompensation = 0;
            }
          }
          return {};
        }

        // Agregar objeto normalmente
        return {
          inventory: existing
            ? state.inventory.map(i => i.itemId === itemId ? { ...i, qty: i.qty + 1 } : i)
            : [...state.inventory, { itemId, qty: 1 }],
        };
      });

      // Notificar al usuario sobre la compensación
      if (wasCompensated) {
        const itemsCatalog = getItemsState(get());
        const voidStoneItem = getItemById(itemsCatalog, voidStoneId);

        if (actualCompensation > 0) {
          if (actualCompensation < compensationQty) {
            // Compensación parcial
            get()._pushNotification('item', `${item.icon} ${item.name} está en límite máximo. Recibiste ${actualCompensation}/${compensationQty} ${voidStoneItem?.name || 'Piedras del Vacío'} (límite alcanzado).`);
          } else {
            // Compensación completa
            get()._pushNotification('item', `${item.icon} ${item.name} está en límite máximo. Recibiste ${actualCompensation} ${voidStoneItem?.name || 'Piedras del Vacío'} como compensación.`);
          }
        } else {
          // No se pudo compensar porque void_stone también está en límite
          get()._pushNotification('item', `${item.icon} ${item.name} está en límite máximo. No se pudo compensar: ${voidStoneItem?.name || 'Piedra del Vacío'} también está en límite.`);
        }
      }

      // Persistir en BD
      const uid = get()._userId;
      if (uid) queueInventorySave(uid, () => get().inventory);
    },

    // ── JOURNEY REWARDS ───────────────────────────────────────────

    /**
     * Called when the user closes the story modal after completing a journey.
     * Grants all 3 item rewards, records the story unlock, and consumes the queue.
     */
    claimJourneyItems() {
      const state = get();
      const reward = state.journeyRewardQueue[0];
      if (!reward) return;

      // Record the story as unlocked in the store
      const alreadyUnlocked = reward.story
        ? state.unlockedStories.some(s => s.storyId === reward.story.id)
        : false;
      const newStory = reward.story
        && !alreadyUnlocked
        ? { journeyId: reward.journeyNumber, storyId: reward.story.id, unlockedAt: new Date().toISOString() }
        : null;

      set(state2 => ({
        journeyRewardQueue: state2.journeyRewardQueue.slice(1),
        unlockedStories: newStory
          ? [...state2.unlockedStories, newStory]
          : state2.unlockedStories,
      }));

      // Grant all 3 items
      if (reward.itemChoices && reward.itemChoices.length > 0) {
        reward.itemChoices.forEach(itemId => {
          get().grantItem(itemId);
        });
      }

      // Get item names for notification
      const itemNames = reward.itemChoices
        ? reward.itemChoices.map(id => getItemById(getItemsState(get()), id)?.name || id).join(', ')
        : '';

      get()._pushNotification('journey', `¡VIAJE ${reward.journeyNumber} COMPLETADO! +${reward.itemChoices?.length || 0} objetos${itemNames ? `: ${itemNames}` : ''}`, reward.journeyNumber);
      get()._checkAchievements();
    },

    /**
     * Picks 3 random items for journey completion.
     * - 2 items: 70% common, 30% rare
     * - 1 item: 70% epic, 30% legendary
     */
    _pickJourneyRewards(journeyNumber) {
      const itemsCatalog = getItemsState(get());
      const allItemIds = Object.keys(itemsCatalog);
      const chosen = [];
      const usedIds = new Set();

      const rarity1 = Math.random() < 0.7 ? 'common' : 'rare';
      const rarity2 = Math.random() < 0.7 ? 'common' : 'rare';
      const rarity3 = Math.random() < 0.7 ? 'epic' : 'legendary';

      const rarities = [rarity1, rarity2, rarity3];

      for (const rarity of rarities) {
        let pool = allItemIds.filter(id => itemsCatalog[id].rarity === rarity && !usedIds.has(id));
        if (pool.length === 0) {
          pool = allItemIds.filter(id => !usedIds.has(id));
        }
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick) {
          chosen.push(pick);
          usedIds.add(pick);
        }
      }

      return chosen;
    },

    // Compatibilidad: hay llamadas existentes que esperan este nombre.
    _pickJourneyItemChoices(journeyNumber) {
      return get()._pickJourneyRewards(journeyNumber);
    },

    _pickDailyItemChoices(daily) {
      if (!daily) return [];

      const itemsCatalog = getItemsState(get());
      const allItemIds = Object.keys(itemsCatalog);
      const usedIds = new Set();
      const choices = [];

      // Función auxiliar para obtener items por rareza
      const getItemsByRarity = (rarity) => {
        return allItemIds.filter(id => itemsCatalog[id]?.rarity === rarity && !usedIds.has(id));
      };

      // Función auxiliar para seleccionar un item aleatorio de un array
      const pickRandom = (pool) => {
        if (!pool || pool.length === 0) return null;
        return pool[Math.floor(Math.random() * pool.length)];
      };

      // Configuración de probabilidades por dificultad
      const difficulty = daily.difficulty || 'easy';

      if (difficulty === 'easy') {
        // 70% common, 30% rare
        const roll = Math.random();
        const rarity = roll < 0.7 ? 'common' : 'rare';
        const pool = getItemsByRarity(rarity);
        const picked = pickRandom(pool) || pickRandom(allItemIds.filter(id => !usedIds.has(id)));
        if (picked) {
          choices.push(picked);
          usedIds.add(picked);
        }
      } else if (difficulty === 'medium') {
        // 30% common, 70% rare
        const roll = Math.random();
        const rarity = roll < 0.3 ? 'common' : 'rare';
        const pool = getItemsByRarity(rarity);
        const picked = pickRandom(pool) || pickRandom(allItemIds.filter(id => !usedIds.has(id)));
        if (picked) {
          choices.push(picked);
          usedIds.add(picked);
        }
      } else if (difficulty === 'hard') {
        // 2 objetos: Item 1 (70% rare, 30% epic) + Item 2 (100% common)
        // Item 1
        const roll1 = Math.random();
        const rarity1 = roll1 < 0.7 ? 'rare' : 'epic';
        const pool1 = getItemsByRarity(rarity1);
        const picked1 = pickRandom(pool1) || pickRandom(allItemIds.filter(id => !usedIds.has(id)));
        if (picked1) {
          choices.push(picked1);
          usedIds.add(picked1);
        }
        // Item 2 (common)
        const pool2 = getItemsByRarity('common');
        const picked2 = pickRandom(pool2) || pickRandom(allItemIds.filter(id => !usedIds.has(id)));
        if (picked2) {
          choices.push(picked2);
          usedIds.add(picked2);
        }
      } else if (difficulty === 'epic') {
        // 2 objetos: Item 1 (70% epic, 30% legendary) + Item 2 (100% rare)
        // Item 1
        const roll1 = Math.random();
        const rarity1 = roll1 < 0.7 ? 'epic' : 'legendary';
        const pool1 = getItemsByRarity(rarity1);
        const picked1 = pickRandom(pool1) || pickRandom(allItemIds.filter(id => !usedIds.has(id)));
        if (picked1) {
          choices.push(picked1);
          usedIds.add(picked1);
        }
        // Item 2 (rare)
        const pool2 = getItemsByRarity('rare');
        const picked2 = pickRandom(pool2) || pickRandom(allItemIds.filter(id => !usedIds.has(id)));
        if (picked2) {
          choices.push(picked2);
          usedIds.add(picked2);
        }
      }

      return choices;
    },

    // ── INTERNAL ──────────────────────────────────────────────────
    _getActiveEffects() {
      const now = new Date();
      return get().activeEffects.filter(e =>
        !e.expiresAt || new Date(e.expiresAt) > now
      );
    },

    _refreshItemPeriods() {
      const state = get();
      const today = getTodayKey();
      if (state._processedThrough && state._processedThrough !== today) {
        state._processExpiredHabits();
        set({ _processedThrough: today });
      }
      state._purgeExpiredEffects();
    },

    _purgeExpiredEffects() {
      const state = get();
      const activeEffects = state._getActiveEffects();
      if (activeEffects.length === state.activeEffects.length) return;

      const scroll = state.activeEffects.find(e => e.key === 'synergy' && !activeEffects.includes(e));
      const uid = state._userId;
      if (!scroll) {
        set({ activeEffects });
        if (uid) saveActiveEffects(uid, activeEffects).catch(() => {});
        return;
      }

      // Los puntos de actividad ya se entregaron al registrar cada hábito.
      // Redondear únicamente el extra, una vez para todo el periodo.
      const { percent, bonus } = getSynergyReward(scroll);
      const { finalLevel, finalPoints, rewards } = resolveJourneyProgress({
        level: state.level,
        points: state.points,
        earnedPoints: bonus,
        unlockedStories: state.unlockedStories,
        pickJourneyItemChoices: state._pickJourneyRewards,
      });
      const profile = {
        level: finalLevel,
        points: finalPoints,
        lifetimePoints: state.lifetimePoints + bonus,
      };
      set({
        ...profile,
        activeEffects,
        journeyRewardQueue: [...state.journeyRewardQueue, ...rewards],
      });
      if (uid) {
        saveActiveEffects(uid, activeEffects, { ...profile, expiresAt: scroll.expiresAt })
          .catch(() => {
            if (get()._userId === uid) get()._pushNotification('item', 'No se pudo guardar la bonificación de Sinergia.');
          });
        for (const reward of rewards) {
          if (reward.story) saveStory(uid, reward.journeyNumber, reward.story.id).catch(() => {});
        }
      }
      get()._pushNotification(
        'item',
        `Pergamino de Sinergia terminado. Extra acumulado: +${percent} %. Has obtenido ${bonus} puntos gracias al objeto.`,
        'xp_scroll',
      );
      if (bonus) get()._checkAchievements();
    },

    // Un único orden cronológico: una falta semanal del domingo debe gastar
    // la marca global antes que un incumplimiento diario del lunes.
    _processExpiredHabits() {
      const state = get();
      const today = getTodayKey();
      const monday = getWeekStart(today);
      const periods = [];
      const habits = [...state.habits];
      const compacted = compactWeeklyTimesFailHistory(habits, state.history, today);
      const history = { ...compacted.history };
      const entries = [];
      const deleted = compacted.deleted;
      let effects = state.activeEffects;
      let hasWeeklyTargets = false;

      habits.forEach((habit, index) => {
        const byQuantity = Boolean(habit.weeklyTimesTarget);
        if (byQuantity && state.lastWeeklyProcessDate >= monday) return;
        if (habit.periodicity === 'weekly_times' && !byQuantity) return;
        if (byQuantity) hasWeeklyTargets = true;
        const weekly = byQuantity || habit.periodicity === 'weekly';
        const monthly = !weekly && habit.periodicity === 'monthly';
        const created = habit.createdAt ? formatDateKey(new Date(habit.createdAt)) : getYesterdayKey();
        const fusion = effects.find(e => e.key === 'fusion_degradation' && e.targetHabitId === habit.id);
        let start = weekly ? getWeekStart(created) : monthly ? getMonthStart(created) : created;
        if (byQuantity && state.lastWeeklyProcessDate && start < state.lastWeeklyProcessDate) {
          start = state.lastWeeklyProcessDate;
        }
        const cursor = localCalendarDate(start);
        while (start < today) {
          const end = weekly ? getWeekEnd(start) : monthly ? getMonthEnd(start) : start;
          if (end >= today) break;
          const dates = [];
          while (start <= end) {
            if (start >= created) dates.push(start);
            cursor.setDate(cursor.getDate() + 1);
            start = formatDateKey(cursor);
          }
          if (!weekly && !monthly && !isHabitDueOnDate(habit, end, history)) continue;
          const pending = dates.every(day => !getHistoryStatus(history[day]?.[habit.id]));
          if (byQuantity || pending || fusion) {
            periods.push({ index, end, dates, pending });
          }
        }
      });

      periods.sort((a, b) => a.end.localeCompare(b.end));
      for (const { index, end, dates, pending } of periods) {
        const result = closeFusionPeriod(habits[index], effects, end, state._pushNotification);
        habits[index] = result.habit;
        effects = result.effects;
        const { id, weeklyTimesTarget } = habits[index];
        let misses = pending ? 1 : 0;
        if (weeklyTimesTarget) {
          const completed = getWeekCompletions(id, history, end);
          const alreadyFailed = dates.filter(day => getHistoryStatus(history[day]?.[id]) === 'failed').length;
          misses = weeklyTimesTarget - completed - alreadyFailed;
        }
        if (misses <= 0) continue;
        const failDays = weeklyTimesTarget ? getWeeklyTimesFailDates(habits[index], history, end) : [end];
        for (const day of failDays) {
          if (getHistoryStatus(history[day]?.[id])) continue;
          history[day] = { ...history[day], [id]: makeHistoryEntry('failed') };
          entries.push({ habitId: id, date: day, status: 'failed', minutes: null });
        }
        const failedAt = localCalendarDate(end).setHours(23, 59, 59, 999);
        for (let i = 0; i < misses; i++) {
          const failure = resolveFailure(habits[index], effects, state._pushNotification, failedAt);
          habits[index] = failure.habit;
          effects = failure.effects;
        }
      }

      const changed = entries.length || deleted.length || effects !== state.activeEffects || habits.some((h, i) => h !== state.habits[i]);
      if (!changed && !hasWeeklyTargets) return;
      set({ habits, history, activeEffects: effects, ...(hasWeeklyTargets && { lastWeeklyProcessDate: monday }) });
      const uid = state._userId;
      if (uid && changed) {
        saveHabits(uid, habits).catch(() => {});
        if (entries.length) saveHabitEntries(uid, entries).catch(() => {});
        if (deleted.length) deleteHabitHistoryEntries(uid, deleted).catch(() => {});
        if (effects !== state.activeEffects) saveActiveEffects(uid, effects).catch(() => {});
      }
      // El recálculo persiste también la fecha de revisión, aunque no haya fallos.
      if (hasWeeklyTargets || entries.length || deleted.length) state._recalcGlobalStreak();
      if (hasWeeklyTargets && changed) {
        state._pushNotification('weekly_review', 'Resumen semanal de hábitos procesado');
      } else if (entries.length) {
        const count = new Set(entries.map(e => e.habitId)).size;
        state._pushNotification('auto_fail', count === 1
          ? 'Hábito marcado como fallido automáticamente'
          : `${count} hábitos marcados como fallidos automáticamente`);
      }
    },

    _recalcGlobalStreak() {
      const { habits, history, globalStreak: oldStreak } = get();
      const newStreak = calcGlobalStreak(habits, history);

      const oldIsMultiple = oldStreak > 0 && oldStreak % 3 === 0;
      const newIsMultiple = newStreak > 0 && newStreak % 3 === 0;

      if (newStreak > 0 && newIsMultiple && !oldIsMultiple) {
        const rarity = newStreak >= 12 ? 'legendary'
          : newStreak >= 9 ? 'epic'
            : newStreak >= 6 ? 'rare'
              : 'common';

        const itemsOfRarity = getAllItems(getItemsState(get())).filter(i => i.rarity === rarity);
        if (itemsOfRarity.length > 0) {
          const randomItem = itemsOfRarity[Math.floor(Math.random() * itemsOfRarity.length)];
          set({
            globalStreak: newStreak,
            streakReward: { id: randomItem.id },
          });
          const uid = get()._userId;
          if (uid) {
            saveProfile(uid, { level: get().level, points: get().points, lifetimePoints: get().lifetimePoints, globalStreak: newStreak, lastWeeklyProcessDate: get().lastWeeklyProcessDate }).catch(() => { });
          }
          return;
        }
      }

      set({ globalStreak: newStreak });
      const uid = get()._userId;
      if (uid) saveProfile(uid, { level: get().level, points: get().points, lifetimePoints: get().lifetimePoints, globalStreak: newStreak, lastWeeklyProcessDate: get().lastWeeklyProcessDate }).catch(() => { });
    },

    clearStreakReward() {
      set({ streakReward: null });
    },

    // === SELECCIÓN ALEATORIA DE RECOMPENSAS ===
    _getItemsByRarity(rarity) {
      return getAllItems(getItemsState(get())).filter(item => item.rarity === rarity).map(item => item.id);
    },

    _selectRandomReward(rarity) {
      const POOL_CONFIG = {
        random_common: { primary: 'common', secondary: 'uncommon', primaryChance: 0.7 },
        random_uncommon: { primary: 'uncommon', secondary: 'rare', primaryChance: 0.7 },
        random_rare: { primary: 'rare', secondary: 'epic', primaryChance: 0.7 },
        random_epic: { primary: 'epic', secondary: 'legendary', primaryChance: 0.7 },
        random_legendary: { primary: 'legendary', secondary: null, primaryChance: 1.0 },
      };

      const config = POOL_CONFIG[rarity];
      if (!config) return null;

      const pool = config.secondary
        ? (Math.random() < config.primaryChance
          ? this._getItemsByRarity(config.primary)
          : this._getItemsByRarity(config.secondary))
        : this._getItemsByRarity(config.primary);

      if (pool.length === 0) return null;
      return pool[Math.floor(Math.random() * pool.length)];
    },

    _checkAchievements() {
      const state = get();
      const newlyUnlocked = [];

      ACHIEVEMENTS.forEach(ach => {
        if (state.unlockedAchievements.includes(ach.id)) return;
        try {
          if (ach.check(state)) {
            newlyUnlocked.push(ach);
          }
        } catch { }
      });

      if (newlyUnlocked.length > 0) {
        set(state2 => ({
          unlockedAchievements: [
            ...state2.unlockedAchievements,
            ...newlyUnlocked.map(a => a.id),
          ],
        }));
        // Persistir logros nuevos en BD
        const uid = get()._userId;
        if (uid) saveAchievements(uid, newlyUnlocked.map(a => a.id)).catch(() => { });

        newlyUnlocked.forEach(ach => {
          get()._pushNotification('achievement', `🏆 LOGRO: ${ach.name}`, ach.id);

          // Desbloquear historia si tiene y no estaba antes
          if (ach.storyId) {
            const storyData = getStoryById(ach.storyId);
            if (storyData) {
              const newStory = {
                journeyId: 0,
                storyId: ach.storyId,
                unlockedAt: new Date().toISOString()
              };
              const alreadyUnlocked = get().unlockedStories.some(s => s.storyId === ach.storyId);

              if (!alreadyUnlocked) {
                set(state3 => ({
                  unlockedStories: [...state3.unlockedStories, newStory],
                }));
                if (uid) saveStory(uid, 0, ach.storyId).catch(() => { });
                get()._pushNotification('story', `📜 Historia desbloqueada`, ach.storyId);
              }
            }
          }

          // Otorgar recompensa de item
          if (ach.reward) {
            const rewardId = ach.reward.startsWith('random_')
              ? get()._selectRandomReward(ach.reward)
              : ach.reward;
            if (rewardId) get().grantItem(rewardId);
          }
        });
      }
    },

    _pushNotification(type, msg, refId = null) {
      const id = Date.now() + Math.random();
      const notificationObj = { id, type, msg, refId, timestamp: Date.now() };

      set(state => {
        const nextState = {
          notifications: [...state.notifications, notificationObj],
        };

        // Save to persistent notifications if it's an important type
        const importantTypes = ['achievement', 'story', 'item', 'level', 'journey'];
        if (importantTypes.includes(type)) {
          // Si es un item sin refId, suele ser un error o mensaje de uso, no lo guardamos en el historial
          if (!(type === 'item' && !refId)) {
            nextState.savedNotifications = [notificationObj, ...(state.savedNotifications || [])];
          }
        }

        return nextState;
      });

    },

    removeSavedNotification(id) {
      set(state => ({
        savedNotifications: (state.savedNotifications || []).filter(n => n.id !== id)
      }));
    },

    clearSavedNotifications() {
      set({ savedNotifications: [] });
    },

    dismissNotification(id) {
      set(state => ({
        notifications: state.notifications.filter(n => n.id !== id),
      }));
    },

    // ── DAILIES ───────────────────────────────────────────────────
    async _checkAndGenerateDaily() {
      const state = get();

      if (state._dailyCheckPromise) {
        await state._dailyCheckPromise;
        return;
      }

      const dailyCheckPromise = (async () => {
        const today = getTodayKey();
        const userId = get()._userId;

        if (!userId) {
          console.warn('[store] No userId available for daily check');
          return;
        }

        try {
          // Verificar en la base de datos si existe una misión para hoy
          const dailyData = await checkDailyForToday(userId, today);

          if (dailyData) {
            // Existe una misión seleccionada para hoy, cargarla
            const { currentDaily } = dailyData;

            set({
              currentDaily,
              dailySelectionMade: true,
              dailyOptions: null,
              lastDailyDate: today,
            });

            // Actualizar progreso de la misión actual
            get()._updateDailyProgress();
          } else {
            // No existe misión para hoy, generar opciones ponderadas para el modal
            // Usar el dailyCatalog del store (cargado desde BD o fallback)
            const dailyCatalog = get().dailyCatalog;

            const getDailyByDifficultyFromCatalog = (difficulty, excludeIds = []) => {
              const pool = dailyCatalog.filter(d => d.difficulty === difficulty && !excludeIds.includes(d.id));
              if (pool.length === 0) return null;
              return pool[Math.floor(Math.random() * pool.length)];
            };

            const pickWeighted = (diffA, diffB, weightA) => {
              const targetDiff = Math.random() < weightA ? diffA : diffB;
              let daily = getDailyByDifficultyFromCatalog(targetDiff, []);
              // Fallback si no hay de esa dificultad
              if (!daily) daily = getDailyByDifficultyFromCatalog(diffA === targetDiff ? diffB : diffA, []);
              return daily;
            };

            const options = [];
            const usedIds = [];

            // Opción 1: 80% easy, 20% medium
            const opt1 = pickWeighted('easy', 'medium', 0.8);
            if (opt1) { options.push(opt1); usedIds.push(opt1.id); }

            // Opción 2: 60% medium, 40% hard
            let opt2 = pickWeighted('medium', 'hard', 0.6);
            if (opt2 && usedIds.includes(opt2.id)) opt2 = getDailyByDifficultyFromCatalog('hard', usedIds) || getDailyByDifficultyFromCatalog('medium', usedIds);
            if (opt2) { options.push(opt2); usedIds.push(opt2.id); }

            // Opción 3: 60% hard, 40% epic
            let opt3 = pickWeighted('hard', 'epic', 0.6);
            if (opt3 && usedIds.includes(opt3.id)) opt3 = getDailyByDifficultyFromCatalog('epic', usedIds) || getDailyByDifficultyFromCatalog('hard', usedIds);
            if (opt3) { options.push(opt3); usedIds.push(opt3.id); }

            // Mapear a formato de progreso
            const finalOptions = options.map(daily => ({
              ...daily,
              progress: { current: 0, target: 1, completed: false },
              completed: false,
            }));

            set({
              dailyOptions: finalOptions,
              currentDaily: null,
              dailySelectionMade: false,
              lastDailyDate: today,
            });

            // Crear fila inicial solo si no existe (sin sobrescribir selección existente).
            const { error: insertError } = await supabase.from('user_daily_progress').upsert({
              user_id: userId,
              date: today,
              daily_id: null,
              daily_data: { options: finalOptions },
              daily_selection_made: false,
              completed: false,
              progress_current: 0,
              progress_target: 1,
            }, { onConflict: 'user_id,date', ignoreDuplicates: true });

            if (insertError) {
              console.error('[store] Error inserting daily options:', insertError.message);
            }
          }
        } catch (error) {
          console.error('[store] Error checking daily for today:', error);
          // En caso de error, continuar con el comportamiento anterior
          // para no bloquear la app
        }
      })();

      set({ _dailyCheckPromise: dailyCheckPromise });

      try {
        await dailyCheckPromise;
      } finally {
        set({ _dailyCheckPromise: null });
      }
    },

    selectDaily(dailyId) {
      const state = get();
      const selectedOption = state.dailyOptions?.find(o => o.id === dailyId);
      if (!selectedOption) {
        return;
      }

      const today = getTodayKey();

      set({
        currentDaily: selectedOption,
        dailySelectionMade: true,
        dailyOptions: null, // Clear options after selection
      });

      // Persistir selección en BD
      const uid = get()._userId;
      if (uid) {
        // eslint-disable-next-line no-unused-vars
        const { condition, check, ...serializableDaily } = selectedOption;

        supabase.from('user_daily_progress').upsert({
          user_id: uid,
          date: today,
          daily_id: dailyId,
          daily_data: serializableDaily, // Only save the selected daily, not the options
          daily_selection_made: true,
          completed: false,
          progress_current: 0,
          progress_target: 1,
        }, { onConflict: 'user_id,date' });

        incrementDailyChosen(dailyId).catch(() => { });
      }

      // Iniciar seguimiento de progreso
      get()._updateDailyProgress();
    },

    _updateDailyProgress() {
      const state = get();
      if (!state.currentDaily) return;

      const progress = checkDailyProgress(state.currentDaily, state);
      const wasCompleted = Boolean(state.currentDaily.completed);
      // Una misión ya completada no se desmarca aunque un recálculo baje el progreso.
      const completed = wasCompleted || progress.completed;
      const nextProgress = completed
        ? {
          ...progress,
          current: Math.max(progress.current, progress.target, state.currentDaily.progress?.current ?? 0),
          completed: true,
        }
        : progress;

      set(state2 => ({
        currentDaily: {
          ...state2.currentDaily,
          progress: nextProgress,
          completed,
        }
      }));

      // Persistir progreso del daily en BD
      const uid = get()._userId;
      if (uid) saveDaily(uid, get().currentDaily, get().lastDailyDate).catch(() => { });

      // If just completed, give rewards
      if (completed && !wasCompleted) {
        get()._completeDailyChallenge();
      }
    },

    _completeDailyChallenge() {
      const state = get();
      if (!state.currentDaily || !state.currentDaily.rewards) return;

      const { points } = state.currentDaily.rewards;

      // Award points
      let journeyRewards = [];
      if (points) {
        const progress = resolveJourneyProgress({
          level: state.level,
          points: state.points,
          earnedPoints: points,
          unlockedStories: state.unlockedStories,
          pickJourneyItemChoices: get()._pickJourneyRewards,
        });
        journeyRewards = progress.rewards;
        const newLifetime = state.lifetimePoints + points;

        set(state2 => ({
          points: progress.finalPoints,
          lifetimePoints: newLifetime,
          level: progress.finalLevel,
          journeyRewardQueue: [...state2.journeyRewardQueue, ...journeyRewards],
        }));

        const uid = get()._userId;
        if (uid) {
          saveProfile(uid, {
            level: progress.finalLevel,
            points: progress.finalPoints,
            lifetimePoints: newLifetime,
            globalStreak: get().globalStreak,
            lastWeeklyProcessDate: get().lastWeeklyProcessDate
          }).catch(() => { });
          journeyRewards.forEach(reward => {
            if (reward.story) saveStory(uid, reward.journeyNumber, reward.story.id).catch(() => { });
          });
        }
      }

      // Nuevo sistema: obtener objetos según dificultad y otorgarlos directamente
      const grantedItems = get()._pickDailyItemChoices(state.currentDaily);

      // Otorgar los objetos directamente al inventario
      grantedItems.forEach(itemId => {
        get().grantItem(itemId);
        incrementItemChosen(itemId).catch(() => { });
      });

      // Siempre mostrar el modal con los objetos recibidos (aunque sea vacío)
      set({
        pendingDailyReward: {
          dailyId: state.currentDaily.id,
          dailyName: state.currentDaily.name,
          points: points ?? 0,
          grantedItems, // Array de IDs de objetos ya otorgados
        },
      });
    },

    claimDailyItem() {
      const reward = get().pendingDailyReward;
      if (!reward) return;

      // Los objetos ya fueron otorgados en _completeDailyChallenge
      // Solo mostrar notificación con los nombres de los objetos recibidos
      const itemsCatalog = getItemsState(get());
      const itemNames = reward.grantedItems?.map(id => getItemById(itemsCatalog, id)?.name).filter(Boolean) || [];

      if (itemNames.length > 0) {
        get()._pushNotification('daily_complete', `🏆 Daily completado! +${reward.points} pts, ${itemNames.join(', ')}`, null, {
          dailyName: reward.dailyName,
          points: reward.points,
          rewards: reward.grantedItems // IDs de los objetos
        });
      } else {
        get()._pushNotification('daily_complete', `🏆 Daily completado! +${reward.points} pts`, null, {
          dailyName: reward.dailyName,
          points: reward.points,
          rewards: []
        });
      }

      set({ pendingDailyReward: null });
    },

    // ── PLANES ─────────────────────────────────────────────────────────
    /**
     * Crea un nuevo plan para una fecha específica.
     */
    createPlan(planData) {
      const state = get();
      const userId = state._userId;
      if (!userId) return;

      const newPlan = {
        date: planData.date,
        name: planData.name || 'Mi Plan',
        tasks: planData.tasks.map(t => ({
          id: createUuid(),
          name: t.name,
          durationMinutes: t.durationMinutes,
          completed: false,
          completedAt: null,
          deleted: false,
        })),
        tripleApplied: false,
      };

      savePlan(userId, newPlan)
        .then(saved => {
          if (saved) {
            set(state2 => ({
              plans: {
                ...state2.plans,
                [saved.date]: { id: saved.id, ...newPlan },
              },
            }));
          }
        })
        .catch(() => { });
    },

    /**
     * Actualiza un plan existente.
     */
    updatePlan(date, updates) {
      const state = get();
      const userId = state._userId;
      const existingPlan = state.plans[date];
      if (!userId || !existingPlan) return;

      const targetDate = updates.date || date;
      const hasDateCollision = targetDate !== date && Boolean(state.plans[targetDate]);
      if (hasDateCollision) {
        get()._pushNotification('item', 'Ya existe un plan en esa fecha.');
        return;
      }

      const updatedTasks = Array.isArray(updates.tasks)
        ? updates.tasks.map(task => {
          const previousTask = existingPlan.tasks.find(existingTask => existingTask.id === task.id);
          return {
            id: task.id || createUuid(),
            name: task.name,
            durationMinutes: task.durationMinutes,
            completed: previousTask?.completed ?? false,
            completedAt: previousTask?.completedAt ?? null,
            deleted: previousTask?.deleted ?? false,
          };
        })
        : existingPlan.tasks;

      const updatedPlan = {
        ...existingPlan,
        ...updates,
        date: targetDate,
        tasks: updatedTasks,
      };

      set(state2 => {
        const nextPlans = { ...state2.plans };
        if (targetDate !== date) {
          delete nextPlans[date];
        }
        nextPlans[targetDate] = updatedPlan;
        return { plans: nextPlans };
      });

      savePlan(userId, updatedPlan, existingPlan.id).catch(() => { });
    },

    /**
     * Elimina un plan.
     */
    removePlan(date) {
      const state = get();
      const userId = state._userId;
      const existingPlan = state.plans[date];
      if (!userId || !existingPlan) return;

      set(state2 => {
        const newPlans = { ...state2.plans };
        delete newPlans[date];
        return { plans: newPlans };
      });

      dbDeletePlan(existingPlan.id).catch(() => { });
    },

    /**
     * Completa una tarea del plan y otorga puntos.
     */
    completePlanTask(date, taskId, actualMinutes) {
      const state = get();
      const userId = state._userId;
      const plan = state.plans[date];
      if (!userId || !plan) return;

      const task = plan.tasks.find(t => t.id === taskId);
      if (!task || task.completed) return;

      const activeEffects = state._getActiveEffects();

      const duration = actualMinutes || task.durationMinutes;
      let basePoints = duration;

      let bonusMult = 1;
      if (activeEffects.some(e => e.key === 'double_points')) bonusMult *= 2;
      if (activeEffects.some(e => e.key === 'triple_points')) bonusMult *= 3;

      const earned = Math.round(basePoints * bonusMult);
      const newPoints = state.points + earned;
      const newLifetime = state.lifetimePoints + earned;

      const updatedTasks = plan.tasks.map(t =>
        t.id === taskId
          ? { ...t, completed: true, completedAt: new Date().toISOString(), durationMinutes: duration }
          : t
      );

      const activeTasks = updatedTasks.filter(t => !t.deleted);
      const allCompleted = activeTasks.every(t => t.completed);

      const progress = resolveJourneyProgress({
        level: state.level,
        points: state.points,
        earnedPoints: earned,
        unlockedStories: state.unlockedStories,
        pickJourneyItemChoices: get()._pickJourneyRewards,
      });
      let finalPoints = progress.finalPoints;
      let finalLevel = progress.finalLevel;
      let finalLifetime = newLifetime;
      let tripleApplied = plan.tripleApplied;
      let journeyRewards = [...progress.rewards];

      if (allCompleted && !plan.tripleApplied) {
        const planPoints = updatedTasks.reduce((sum, t) => sum + (t.durationMinutes || 0), 0);
        const tripleBonus = planPoints * 2;
        const bonusProgress = resolveJourneyProgress({
          level: finalLevel,
          points: finalPoints,
          earnedPoints: tripleBonus,
          unlockedStories: state.unlockedStories,
          pickJourneyItemChoices: get()._pickJourneyRewards,
        });
        finalPoints = bonusProgress.finalPoints;
        finalLevel = bonusProgress.finalLevel;
        finalLifetime += tripleBonus;
        tripleApplied = true;
        journeyRewards = [...journeyRewards, ...bonusProgress.rewards];

        if (plan.id) {
          applyTripleBonus(plan.id).catch(() => { });
        }

        get()._pushNotification('task_complete', `¡PLAN COMPLETO! ×3 → +${tripleBonus} pts`, null, {
          planName: plan.name || date,
          points: tripleBonus,
          isPlanBonus: true
        });
      }

      const updatedPlan = {
        ...plan,
        tasks: updatedTasks,
        tripleApplied,
      };

      set(state2 => ({
        plans: {
          ...state2.plans,
          [date]: updatedPlan,
        },
        points: finalPoints,
        lifetimePoints: finalLifetime,
        level: finalLevel,
        journeyRewardQueue: [...state2.journeyRewardQueue, ...journeyRewards],
      }));

      updatePlanTask(taskId, { completed: true, completedAt: new Date().toISOString() }).catch(() => { });

      const uid = get()._userId;
      if (uid) {
        saveProfile(uid, {
          level: finalLevel,
          points: finalPoints,
          lifetimePoints: finalLifetime,
          globalStreak: get().globalStreak,
          lastWeeklyProcessDate: get().lastWeeklyProcessDate
        }).catch(() => { });
        journeyRewards.forEach(reward => {
          if (reward.story) saveStory(uid, reward.journeyNumber, reward.story.id).catch(() => { });
        });
      }

      if (!plan.tripleApplied) {
        get()._pushNotification('task_complete', `+${earned} pts`, null, {
          taskName: task.name,
          planName: plan.name || date,
          minutes: duration,
          points: earned
        });
      }

      get()._checkAchievements();
    },

    /**
     * Elimina una tarea del plan (marca como eliminada).
     */
    deletePlanTask(date, taskId) {
      const state = get();
      const userId = state._userId;
      const plan = state.plans[date];
      if (!userId || !plan) return;

      const updatedTasks = plan.tasks.map(t =>
        t.id === taskId ? { ...t, deleted: true } : t
      );

      const updatedPlan = {
        ...plan,
        tasks: updatedTasks,
      };

      set(state2 => ({
        plans: {
          ...state2.plans,
          [date]: updatedPlan,
        },
      }));

      updatePlanTask(taskId, { deleted: true }).catch(() => { });
    },
  })
);

export default useGameStore;
