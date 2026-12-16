import {
  getTodayKey,
  getHistoryStatus,
  isValidHistoryEntry,
  getHistoryMinutes,
} from '../utils/gameLogic.js';

/** @param {Object} state */
function dayHistory(state) {
  return state.history[getTodayKey()] || {};
}

/** @param {Object} state */
function countValid(state) {
  return Object.values(dayHistory(state)).filter(isValidHistoryEntry).length;
}

/** @param {Object} state */
function sumDayMinutes(state) {
  let total = 0;
  Object.entries(dayHistory(state)).forEach(([habitId, entry]) => {
    if (!isValidHistoryEntry(entry)) return;
    const habit = state.habits.find(h => h.id === habitId);
    total += getHistoryMinutes(entry, habit);
  });
  return total;
}

/** Todos los hábitos con registro válido y sin fallos. */
function isCleanDay(state) {
  if (!state.habits.length) return false;
  const day = dayHistory(state);
  return state.habits.every(h => isValidHistoryEntry(day[h.id]));
}

/** @param {Object} state @param {number} minMult */
function countWithMultiplier(state, minMult) {
  let count = 0;
  Object.entries(dayHistory(state)).forEach(([habitId, entry]) => {
    if (!isValidHistoryEntry(entry)) return;
    const habit = state.habits.find(h => h.id === habitId);
    if (habit && habit.multiplier >= minMult) count++;
  });
  return count;
}

/**
 * Lista maestra de desafíos diarios.
 * Cada desafío contiene:
 * - id: Identificador único.
 * - name/description: Texto para la UI.
 * - condition: Función que evalúa el progreso basado en el estado global (state).
 * - rewards: Puntos y items otorgados al completar.
 */
export const DAILY_CHALLENGES = [
  {
    id: 'productive_day',
    name: 'Día Productivo',
    description: 'Completa 3 hábitos cualquiera',
    icon: '🎯',
    difficulty: 'medium',
    condition: (state) => {
      const completed = countValid(state);
      return { current: completed, target: 3, completed: completed >= 3 };
    },
    rewards: { points: 150, items: [] },
  },
  {
    id: 'double_streak',
    name: 'Dúo ×2',
    description: 'Completa 2 hábitos con multiplicador ≥2.0',
    icon: '⚡',
    difficulty: 'hard',
    condition: (state) => {
      const count = countWithMultiplier(state, 2.0);
      return { current: count, target: 2, completed: count >= 2 };
    },
    rewards: { points: 220, items: [] },
  },
  {
    id: 'marathon',
    name: 'Maratón',
    description: 'Suma al menos 60 minutos reales en hábitos registrados',
    icon: '🏃',
    difficulty: 'medium',
    condition: (state) => {
      const totalMinutes = sumDayMinutes(state);
      return { current: totalMinutes, target: 60, completed: totalMinutes >= 60 };
    },
    rewards: { points: 180, items: [] },
  },
  {
    id: 'perfectionist',
    name: 'Perfeccionista',
    description: 'Completa todos tus hábitos sin fallar ninguno',
    icon: '✨',
    difficulty: 'hard',
    condition: (state) => {
      const success = isCleanDay(state);
      return { current: success ? 1 : 0, target: 1, completed: success };
    },
    rewards: { points: 230, items: [] },
  },
  {
    id: 'quick_start',
    name: 'Inicio Rápido',
    description: 'Completa 1 hábito hoy',
    icon: '🌱',
    difficulty: 'easy',
    condition: (state) => {
      const completed = countValid(state);
      return { current: completed, target: 1, completed: completed >= 1 };
    },
    rewards: { points: 80, items: [] },
  },
  {
    id: 'steady_pair',
    name: 'Par Constante',
    description: 'Completa 2 hábitos en el día',
    icon: '🧩',
    difficulty: 'easy',
    condition: (state) => {
      const completed = countValid(state);
      return { current: completed, target: 2, completed: completed >= 2 };
    },
    rewards: { points: 100, items: [] },
  },
  {
    id: 'active_half_hour',
    name: 'Media Hora Activa',
    description: 'Suma al menos 30 minutos reales en hábitos registrados',
    icon: '⏱️',
    difficulty: 'easy',
    condition: (state) => {
      const totalMinutes = sumDayMinutes(state);
      return { current: totalMinutes, target: 30, completed: totalMinutes >= 30 };
    },
    rewards: { points: 90, items: [] },
  },
  {
    id: 'focused_three',
    name: 'Doble sesión',
    description: 'Suma al menos 45 minutos reales en hábitos registrados',
    icon: '⏱️',
    difficulty: 'medium',
    condition: (state) => {
      const totalMinutes = sumDayMinutes(state);
      return { current: totalMinutes, target: 45, completed: totalMinutes >= 45 };
    },
    rewards: { points: 160, items: [] },
  },
  {
    id: 'rising_multipliers',
    name: 'Multiplicadores en Alza',
    description: 'Completa 2 hábitos con multiplicador ≥1.6',
    icon: '📈',
    difficulty: 'medium',
    condition: (state) => {
      const count = countWithMultiplier(state, 1.6);
      return { current: count, target: 2, completed: count >= 2 };
    },
    rewards: { points: 170, items: [] },
  },
  {
    id: 'long_session',
    name: 'Sesión Larga',
    description: 'Suma al menos 75 minutos reales en hábitos registrados',
    icon: '🏋️',
    difficulty: 'medium',
    condition: (state) => {
      const totalMinutes = sumDayMinutes(state);
      return { current: totalMinutes, target: 75, completed: totalMinutes >= 75 };
    },
    rewards: { points: 180, items: [] },
  },
  {
    id: 'five_checkins',
    name: 'Cinco Check-ins',
    description: 'Registra 5 hábitos como completados',
    icon: '✅',
    difficulty: 'medium',
    condition: (state) => {
      const checkIns = countValid(state);
      return { current: checkIns, target: 5, completed: checkIns >= 5 };
    },
    rewards: { points: 165, items: [] },
  },
  {
    id: 'elite_duo',
    name: 'Dúo de Élite',
    description: 'Completa 2 hábitos con multiplicador ≥2.5',
    icon: '⚔️',
    difficulty: 'hard',
    condition: (state) => {
      const count = countWithMultiplier(state, 2.5);
      return { current: count, target: 2, completed: count >= 2 };
    },
    rewards: { points: 240, items: [] },
  },
  {
    id: 'iron_day',
    name: 'Día de Hierro',
    description: 'Completa todos tus hábitos por encima de su tiempo base',
    icon: '🧱',
    difficulty: 'hard',
    condition: (state) => {
      if (state.habits.length === 0) return { current: 0, target: 1, completed: false };
      const day = dayHistory(state);
      const allOver = state.habits.every(habit => getHistoryStatus(day[habit.id]) === 'over');
      return { current: allOver ? 1 : 0, target: 1, completed: allOver };
    },
    rewards: { points: 235, items: [] },
  },
  {
    id: 'century_push',
    name: 'Empuje del Siglo',
    description: 'Suma al menos 120 minutos reales en hábitos registrados',
    icon: '🔥',
    difficulty: 'epic',
    condition: (state) => {
      const totalMinutes = sumDayMinutes(state);
      return { current: totalMinutes, target: 120, completed: totalMinutes >= 120 };
    },
    rewards: { points: 340, items: [] },
  },
  {
    id: 'epic_chain',
    name: 'Cadena Épica',
    description: 'Completa 4 hábitos con multiplicador ≥2.0',
    icon: '⛓️',
    difficulty: 'epic',
    condition: (state) => {
      const count = countWithMultiplier(state, 2.0);
      return { current: count, target: 4, completed: count >= 4 };
    },
    rewards: { points: 320, items: [] },
  },
  {
    id: 'flawless_six',
    name: 'Seis sin Fallo',
    description: 'Registra 6 hábitos válidos y completa el día sin fallos',
    icon: '🧠',
    difficulty: 'epic',
    condition: (state) => {
      const completed = countValid(state);
      const success = completed >= 6 && isCleanDay(state);
      return { current: success ? 6 : Math.min(completed, 6), target: 6, completed: success };
    },
    rewards: { points: 330, items: [] },
  },
  {
    id: 'triple_elite',
    name: 'Triple Élite',
    description: 'Completa 3 hábitos con multiplicador ≥2.8',
    icon: '⚜️',
    difficulty: 'epic',
    condition: (state) => {
      const count = countWithMultiplier(state, 2.8);
      return { current: count, target: 3, completed: count >= 3 };
    },
    rewards: { points: 350, items: [] },
  },
  {
    id: 'apex_total',
    name: 'Total Apex',
    description: 'Suma 150 minutos reales y completa el día sin fallos',
    icon: '🚀',
    difficulty: 'epic',
    condition: (state) => {
      const totalMinutes = sumDayMinutes(state);
      const success = totalMinutes >= 150 && isCleanDay(state);
      return { current: success ? 150 : Math.min(totalMinutes, 150), target: 150, completed: success };
    },
    rewards: { points: 360, items: [] },
  },
  {
    id: 'master_line',
    name: 'Línea Maestra',
    description: 'Completa el día sin fallos y 3 hábitos con multiplicador ≥2.0',
    icon: '👑',
    difficulty: 'hard',
    condition: (state) => {
      const highMultiplierDone = countWithMultiplier(state, 2.0);
      const success = isCleanDay(state) && highMultiplierDone >= 3;
      return {
        current: success ? 3 : highMultiplierDone,
        target: 3,
        completed: success,
      };
    },
    rewards: { points: 220, items: [] },
  },
];

// Mapa para acceso rápido por ID
const DAILY_CHALLENGES_BY_ID = Object.fromEntries(
  DAILY_CHALLENGES.map(daily => [daily.id, daily])
);

/**
 * Configuración de bonificadores por dificultad.
 * Define el multiplicador de puntos y bonus de rareza para cada nivel.
 */
export const DIFFICULTY_CONFIG = {
  easy: { pointsMultiplier: 1.0, rarityBonus: 0 },
  medium: { pointsMultiplier: 1.5, rarityBonus: 1 },
  hard: { pointsMultiplier: 2.0, rarityBonus: 2 },
  epic: { pointsMultiplier: 2.5, rarityBonus: 3 },
};

/**
 * Obtiene un desafío aleatorio filtrado por dificultad y excluyendo IDs específicos.
 */
export function getDailyByDifficulty(difficulty, excludeIds = []) {
  const pool = DAILY_CHALLENGES.filter(d => d.difficulty === difficulty && !excludeIds.includes(d.id));
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Obtiene cualquier desafío aleatorio que no esté en la lista de excluidos.
 */
export function getRandomDaily(excludeIds = []) {
  const availableDailies = DAILY_CHALLENGES.filter(d => !excludeIds.includes(d.id));
  if (availableDailies.length === 0) return DAILY_CHALLENGES[0];

  const randomIndex = Math.floor(Math.random() * availableDailies.length);
  return availableDailies[randomIndex];
}

/**
 * Combina un objeto de desafío (posiblemente de la base de datos/estado guardado)
 * con su plantilla original para recuperar funciones como 'condition'.
 */
export function hydrateDailyChallenge(daily) {
  if (!daily?.id) return null;

  const template = DAILY_CHALLENGES_BY_ID[daily.id];
  if (!template) return daily;

  return {
    ...template,
    ...daily,
    rewards: daily.rewards ?? template.rewards,
    condition: template.condition,
    check: template.check,
  };
}

/**
 * Hidrata una lista completa de desafíos.
 */
export function hydrateDailyChallenges(dailies = []) {
  return dailies
    .map(hydrateDailyChallenge)
    .filter(Boolean);
}

/**
 * Evalúa el progreso de un desafío contra el estado actual del juego.
 * @param {Object} daily - El desafío a verificar (debe estar hidratado).
 * @param {Object} gameState - El estado global de la aplicación.
 * @returns {Object} { current, target, completed }
 */
export function checkDailyProgress(daily, gameState) {
  if (!daily || !daily.id) return { current: 0, target: 1, completed: false };

  const originalDaily = DAILY_CHALLENGES_BY_ID[daily.id];
  if (!originalDaily || !originalDaily.condition) {
    return { current: 0, target: 1, completed: false };
  }

  try {
    return originalDaily.condition(gameState);
  } catch (error) {
    console.error('Error checking daily progress:', error);
    return { current: 0, target: 1, completed: false };
  }
}
