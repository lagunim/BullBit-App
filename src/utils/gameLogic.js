/**
 * ============================================
 * LÓGICA DEL JUEGO - FUNCIONES UTILITARIAS
 * ============================================
 * Este archivo contiene las funciones centrales del motor de juego
 * que calculan puntos, verifican estados de hábitos, manejan fechas
 * y gestionan la lógica de rachas y progresión.
 * 
 * Este archivo ES EL PRINCIPAL motor de lógica (reemplaza a gameEngine.js).
 * 
 * FUNCIONES PRINCIPALES:
 * - Cálculo de puntos y multiplicadores
 * - Verificación de vencimiento de hábitos
 * - Gestión de fechas y períodos (semanal, mensual)
 * - Cálculo de rachas (streaks)
 * - Progressión de niveles
 */

// ════════════════════════════════════════════════════════════════════════
// UMBRALES DE NIVEL
// ════════════════════════════════════════════════════════════════════════

// Nivel thresholds (puntos necesarios para SUBIR DE NIVEL)
// Ejemplo: LEVEL_THRESHOLDS[0] = 627 significa 627 puntos para pasar del nivel 0 al 1
// La progresión es exponencial, creando mayor dificultad en niveles altos
export const LEVEL_THRESHOLDS = [1572, 2088];

export function getLevelThreshold(level) {
  if (level < LEVEL_THRESHOLDS.length) {
    return LEVEL_THRESHOLDS[level];
  }
  return 2160;
}

/**
 * Interpola entre dos colores hexadecimales.
 * Útil para crear gradientes de color dinámicos.
 * 
 * @param {string} color1 - Color inicio en formato hex (#RRGGBB)
 * @param {string} color2 - Color final en formato hex (#RRGGBB)
 * @param {number} factor - Factor de interpolación (0 = color1, 1 = color2)
 * @returns {string} Color interpolado en hex
 */
function interpolateColor(color1, color2, factor) {
  const r1 = parseInt(color1.slice(1, 3), 16);
  const g1 = parseInt(color1.slice(3, 5), 16);
  const b1 = parseInt(color1.slice(5, 7), 16);
  const r2 = parseInt(color2.slice(1, 3), 16);
  const g2 = parseInt(color2.slice(3, 5), 16);
  const b2 = parseInt(color2.slice(5, 7), 16);
  const r = Math.round(r1 + (r2 - r1) * factor);
  const g = Math.round(g1 + (g2 - g1) * factor);
  const b = Math.round(b1 + (b2 - b1) * factor);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Obtiene el color para la barra de progreso según el porcentaje.
 * 
 * FUNCIONAMIENTO:
 * - 100%: Verde (completado)
 * - 0%: Rojo (sin progreso)
 * - Entre 0-100%: Gradiente de rojo a verde
 * 
 * @param {number} pct - Porcentaje de progreso (0-100)
 * @returns {string} Color en formato hex
 */
export function getProgressColor(pct) {
  if (pct >= 100) return '#22c55e';
  if (pct <= 0) return '#ef4444';
  const factor = pct / 100;
  return interpolateColor('#ef4444', '#22c55e', factor);
}

/**
 * Obtiene información del nivel actual del jugador.
 * 
 * @param {number} level - Nivel actual
 * @param {number} points - Puntos actuales
 * @returns {Object} { threshold, pct, remaining }
 */
export function getLevelInfo(level, points) {
  const threshold = getLevelThreshold(level);
  const pct = Math.min(100, Math.round((points / threshold) * 100));
  return { threshold, pct, remaining: threshold - points };
}

/**
 * Normaliza una fecha a clave local YYYY-MM-DD.
 * Evita desfases por UTC al usar toISOString().
 *
 * @param {Date} date - Fecha a normalizar
 * @returns {string} Clave de fecha local
 */
export function formatDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Obtiene la fecha de hoy en formato YYYY-MM-DD.
 * Utiliza la fecha ISO para consistencia entre zonas horarias.
 * 
 * @returns {string} Fecha de hoy
 */
export function getTodayKey() {
  return formatDateKey(new Date());
}

/**
 * Normaliza una entrada del historial (string legado u objeto { status, minutes }).
 * @param {string|{status?: string, minutes?: number|null}|null|undefined} entry
 * @returns {string|null}
 */
export function getHistoryStatus(entry) {
  if (entry == null) return null;
  if (typeof entry === 'string') return entry;
  return entry.status ?? null;
}

/** @param {string|null|undefined} status */
export function isValidHabitStatus(status) {
  return status === 'completed' || status === 'partial' || status === 'over';
}

/** @param {string|{status?: string}|null|undefined} entry */
export function isValidHistoryEntry(entry) {
  return isValidHabitStatus(getHistoryStatus(entry));
}

/**
 * Minutos reales del registro. Si no hay minutos persistidos, usa la base del hábito
 * (o 15 como tope de legado para parciales antiguos).
 */
export function getHistoryMinutes(entry, habit) {
  const status = getHistoryStatus(entry);
  if (!isValidHabitStatus(status)) return 0;
  if (entry && typeof entry === 'object' && Number.isFinite(entry.minutes) && entry.minutes > 0) {
    return entry.minutes;
  }
  if (status === 'partial') return Math.min(15, habit?.minutes ?? 15);
  return habit?.minutes ?? 0;
}

/** Crea una entrada de historial con estado y minutos opcionales. */
export function makeHistoryEntry(status, minutes = null) {
  if (status === 'failed') return { status: 'failed', minutes: null };
  const value = Number.isFinite(minutes) && minutes > 0 ? minutes : null;
  return { status, minutes: value };
}

/** Deriva el estado del día a partir de los minutos acumulados. */
export function statusFromMinutes(totalMinutes, baseMinutes) {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return 'partial';
  if (!Number.isFinite(baseMinutes) || totalMinutes < baseMinutes) return 'partial';
  if (totalMinutes > baseMinutes) return 'over';
  return 'completed';
}

/**
 * Obtiene la fecha de ayer en formato YYYY-MM-DD.
 * Útil para comparaciones y cálculos de rachas.
 * 
 * @returns {string} Fecha de ayer
 */
export function getYesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatDateKey(d);
}

/**
 * Obtiene una fecha relativa a hoy.
 * 
 * @param {number} daysAgo - Días hacia atrás (0 = hoy, 1 = ayer, etc.)
 * @returns {string} Fecha en formato YYYY-MM-DD
 */
export function getDateKey(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return formatDateKey(d);
}

/**
 * Verifica si un hábito está "debido" (pendiente de completar) en una fecha específica.
 * 
 * FUNCIONAMIENTO:
 * Determina si el usuario debe completar el hábito en la fecha dada,
 * basándose en la periodicidad configurada:
 * 
 * - daily: Siempre está debido
 * - weekly: Está debido si no se ha completado en la semana
 * - monthly: Está debido si no se ha completado en el mes
 * - custom: Verifica configuración personalizada
 * - weekly_times: Siempre está debido (se gestiona por cantidad semanal)
 * 
 * @param {Object} habit - Objeto del hábito
 * @param {string} dateStr - Fecha a verificar en formato YYYY-MM-DD
 * @param {Object} history - Historial de completaciones
 * @returns {boolean} true si el hábito está debido
 */
export function isHabitDueOnDate(habit, dateStr, history = {}) {
  // Los hábitos weekly_times siempre se muestran (la lógica de objetivo está en otro lugar)
  if (habit.weeklyTimesTarget) return true;
  const date = new Date(dateStr + 'T12:00:00');

  switch (habit.periodicity) {
    case 'daily':
      return true;

    case 'weekly':
      // Solo está debido si NO se ha completado en la semana actual
      return !isHabitCompletedThisPeriod(habit, dateStr, history);

    case 'monthly':
      // Solo está debido si NO se ha completado en el mes actual
      return !isHabitCompletedThisPeriod(habit, dateStr, history);

    case 'custom':
      return _checkCustomPeriodicity(habit, date);

    default:
      return true; // Fallback para retrocompatibilidad
  }
}

/**
 * Función auxiliar que verifica la periodicidad personalizada.
 * 
 * TIPOS DE PERSONALIZACIÓN:
 * 1. customDays: Días específicos de la semana (ej: "1,3,5" = Lun, Mie, Vie)
 * 2. customInterval: Intervalo de días desde creación (ej: "3" = cada 3 días)
 * 
 * @param {Object} habit - Objeto del hábito
 * @param {Date} date - Fecha a verificar
 * @returns {boolean}
 */
function _checkCustomPeriodicity(habit, date) {
  // Manejo de customDays (ej: "1,3,5" = Lun,Mié,Vie)
  if (habit.customDays && habit.customDays.trim()) {
    return _isCustomDaysDue(habit.customDays, date);
  }

  // Manejo de customInterval (ej: "3" = cada 3 días desde creación)
  if (habit.customInterval && String(habit.customInterval).trim()) {
    return _isCustomIntervalDue(habit.customInterval, habit.createdAt, date);
  }

  return false; // Sin configuración válida
}

/**
 * Verifica si el día actual coincide con los días personalizados.
 * 
 * SISTEMA DE DÍAS:
 * - 1 = Lunes
 * - 2 = Martes
 * - 3 = Miércoles
 * - 4 = Jueves
 * - 5 = Viernes
 * - 6 = Sábado
 * - 7 = Domingo
 * 
 * @param {string} customDays - Cadena con días separados por coma (ej: "1,3,5")
 * @param {Date} date - Fecha a verificar
 * @returns {boolean}
 */
function _isCustomDaysDue(customDays, date) {
  try {
    const validDays = _parseCustomDays(customDays);
    const todayDay = date.getDay(); // 0=Dom, 1=Lun, 2=Mar, ... 6=Sáb
    // Convertir de getDay() (0=Dom) a nuestro sistema (1=Lun, 7=Dom)
    const adjustedDay = todayDay === 0 ? 7 : todayDay;
    return validDays.includes(adjustedDay);
  } catch (error) {
    console.error('Error parsing custom days:', customDays, error);
    return false;
  }
}

/**
 * Verifica si la fecha actual coincide con el intervalo personalizado.
 * 
 * FUNCIONAMIENTO:
 * Calcula los días transcurridos desde la creación del hábito.
 * El hábito es debido si el resultado es múltiplo del intervalo.
 * 
 * @param {string} customInterval - Intervalo en días (ej: "3")
 * @param {string} createdAt - Fecha de creación del hábito
 * @param {Date} date - Fecha a verificar
 * @returns {boolean}
 */
function _isCustomIntervalDue(customInterval, createdAt, date) {
  try {
    const interval = parseInt(customInterval, 10);
    if (!Number.isInteger(interval) || interval <= 0) {
      throw new Error('Invalid interval');
    }

    // Comparar días del calendario local: al adelantar el reloj, dos fechas
    // consecutivas pueden estar separadas por solo 23 horas.
    const dayNumber = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
    const daysSinceCreation = dayNumber(date) - dayNumber(new Date(createdAt));

    // El hábito es debido si han pasado múltiplos exactos del intervalo
    return daysSinceCreation >= 0 && daysSinceCreation % interval === 0;
  } catch (error) {
    console.error('Error parsing custom interval:', customInterval, error);
    return false;
  }
}

/**
 * Parsea y valida una cadena de días personalizados.
 * 
 * EJEMPLOS:
 * - "1,3,5" -> [1, 3, 5] (Lunes, Miércoles, Viernes)
 * - "1,2,3,4,5" -> [1, 2, 3, 4, 5] (Días laborales)
 * - "7" -> [7] (Solo domingos)
 * 
 * @param {string} customDays - Cadena con días separados por coma
 * @returns {Array<number>} Array de días válidos (sin duplicados)
 * @throws Error si el formato es inválido
 */
function _parseCustomDays(customDays) {
  const parts = customDays.split(',').map(s => s.trim());
  const validDays = [];

  for (const part of parts) {
    const day = parseInt(part, 10);
    if (Number.isInteger(day) && day >= 1 && day <= 7) {
      validDays.push(day);
    } else {
      throw new Error(`Invalid day: ${part}`);
    }
  }

  if (validDays.length === 0) {
    throw new Error('No valid days found');
  }

  return [...new Set(validDays)]; // Elimina duplicados
}

/**
 * Verifica si un hábito ha expirado (ya no se puede completar).
 * 
 * FUNCIONAMIENTO:
 * - daily/custom: Expira después de las 23:59:59 del día
 * - weekly: Expira después del domingo de la semana
 * - monthly: Expira después del último día del mes
 * - weekly_times: No expira (se gestiona por cantidad)
 * 
 * @param {Object} habit - Objeto del hábito
 * @param {string} today - Fecha actual en formato YYYY-MM-DD
 * @param {Object} history - Historial de completaciones
 * @returns {boolean} true si el hábito ha expirado
 */
export function isHabitExpired(habit, today, history) {
  if (habit.weeklyTimesTarget) return false;

  // For weekly and monthly, check if the period has ended
  if (habit.periodicity === 'weekly') {
    const weekEnd = getWeekEnd(today);
    const todayDate = new Date(today + 'T12:00:00');
    const weekEndDate = new Date(weekEnd + 'T12:00:00');
    const now = new Date();

    // Only expired if we're past the week end AND not completed in this period
    if (now > weekEndDate && !isHabitCompletedThisPeriod(habit, today, history)) {
      return true;
    }
    return false;
  }

  if (habit.periodicity === 'monthly') {
    const monthEnd = getMonthEnd(today);
    const todayDate = new Date(today + 'T12:00:00');
    const monthEndDate = new Date(monthEnd + 'T12:00:00');
    const now = new Date();

    // Only expired if we're past the month end AND not completed in this period
    if (now > monthEndDate && !isHabitCompletedThisPeriod(habit, today, history)) {
      return true;
    }
    return false;
  }

  // Daily and custom: original logic
  const todayStatus = getHistoryStatus(history[today]?.[habit.id]);
  if (todayStatus) return false;

  if (!isHabitDueOnDate(habit, today, history)) return false;

  const now = new Date();
  const todayEnd = new Date(today + 'T23:59:59');

  return now > todayEnd;
}

/** El indicador del pergamino y su liquidación deben usar el mismo redondeo. */
export function getSynergyReward(effect) {
  const ids = [...new Set(effect.habitIds ?? [])];
  const percent = Math.max(0, Math.min(100, (ids.length - 1) * 25));
  const points = effect.points ?? 0;
  return { ids, percent, points, bonus: Math.round(points * percent / 100) };
}

// La puntuación y el consumo usan las mismas instancias, incluso con cargas en cola.
function completionEffects(habit, activeEffects) {
  const now = Date.now();
  const effects = activeEffects.filter(e =>
    (!e.expiresAt || new Date(e.expiresAt).getTime() > now) &&
    (!e.targetHabitId || e.targetHabitId === habit.id)
  );
  const directed = key => effects.find(e => e.key === key && e.targetHabitId === habit.id);
  const charged = key => effects.find(e =>
    e.key === key && e.targetHabitId === habit.id && e.usesRemaining > 0
  );
  const fusion = directed('fusion_degradation');
  const cap = getHabitMultiplierCap(habit.id, effects, habit.maxMultiplier);
  return {
    effects, fusion, cap,
    seed: directed('small_mult_boost'),
    focus: directed('focus_overtime'),
    echo: directed('streak_echo'),
    fragment: directed('next_point_boost_target'),
    triple: directed('next_triple'),
    globalTriple: effects.find(e => e.key === 'next_triple' && !e.targetHabitId),
    boost: effects.find(e => e.key === 'next_point_boost'),
    phoenix: charged('phoenix_bonus'),
    golden: charged('golden_boost'),
  };
}

function effectiveMultiplier(habit, { effects, fusion, cap, seed }) {
  const global = effects.find(e => e.key === 'global_mult_boost');
  const legacy = effects.find(e => e.key === 'habit_mult_boost');
  const ordinary = Math.min(cap, habit.multiplier + (seed ? 0.5 : 0) + (legacy?.value ?? 0));
  const base = fusion ? Math.max(habit.multiplier, ordinary) : ordinary;
  return Number((base + (global ? 1 : 0)).toFixed(1));
}

/** Multiplicador visible, incluidos los bonos temporales, sin alterar la base. */
export function getEffectiveMultiplier(habit, activeEffects = []) {
  return effectiveMultiplier(habit, completionEffects(habit, activeEffects));
}

function activityPoints(habit, bonuses, minutesDone, streak) {
  const extra = bonuses.focus ? Math.max(0, minutesDone - habit.minutes) : 0;
  // Trabajar en décimas evita redondear antes de aplicar Fénix, Fragmento y Eco.
  let points = (minutesDone + 2 * extra) * Math.round(effectiveMultiplier(habit, bonuses) * 10);
  if (bonuses.effects.some(e => e.key === 'double_points')) points *= 2;
  if (bonuses.effects.some(e => e.key === 'triple_points')) points *= 3;
  if (bonuses.triple) points *= 3;
  if (bonuses.globalTriple) points *= 3;
  if (bonuses.boost) points *= bonuses.boost.value;
  if (bonuses.fragment) points *= 1.5;
  if (bonuses.phoenix) points *= 2;
  if (bonuses.echo) points = points * (10 + Math.min(streak, 10)) / 10;
  return Math.round(points / 10);
}

/** Puntúa los minutos reales con la racha resultante y un único redondeo. */
export function calcPoints(habit, activeEffects = [], minutesDone = habit.minutes, streak = (habit.streak ?? 0) + 1) {
  return activityPoints(habit, completionEffects(habit, activeEffects), minutesDone, streak);
}

function nextBaseMultiplier(habit, { fusion, cap, golden }) {
  if (fusion || habit.multiplier >= cap) return habit.multiplier;
  return Math.min(cap, Number((habit.multiplier + (golden ? 0.4 : 0.2)).toFixed(1)));
}

/** Solo progresa la base; la degradación de fusión corresponde al cierre de periodo. */
export function calcMultiplierOnComplete(habit, activeEffects = []) {
  return nextBaseMultiplier(habit, completionEffects(habit, activeEffects));
}

/** Resuelve el registro completo con una única instantánea de efectos vigentes. */
export function resolveHabitCompletion(habit, activeEffects, minutesDone, streak) {
  const bonuses = completionEffects(habit, activeEffects);
  const earned = activityPoints(habit, bonuses, minutesDone, streak);
  const multiplier = nextBaseMultiplier(habit, bonuses);
  const { triple, globalTriple, boost, fragment, echo, phoenix, golden } = bonuses;
  const consumed = [triple, globalTriple, boost, fragment, echo];
  const nextEffects = activeEffects.flatMap(effect => {
    if (consumed.includes(effect)) return [];
    if (effect === phoenix || effect === golden) {
      const usesRemaining = effect.usesRemaining - 1;
      return usesRemaining ? [{ ...effect, usesRemaining }] : [];
    }
    if (effect.key === 'synergy' && bonuses.effects.includes(effect)) {
      return [{
        ...effect,
        points: (effect.points ?? 0) + earned,
        habitIds: [...new Set([...(effect.habitIds ?? []), habit.id])],
      }];
    }
    return [effect];
  });
  const displayed = effectiveMultiplier({ ...habit, multiplier }, bonuses);
  return { earned, multiplier, displayed, nextEffects };
}

/**
 * Normaliza el multiplicador hacia maxMultiplier segun unidades de periodicidad.
 * Solo reduce cuando multiplier > maxMultiplier.
 *
 * @param {Object} habit - Habito con multiplier y maxMultiplier
 * @param {number} units - Unidades de periodicidad a aplicar (1 por defecto)
 * @param {number|null} fromMultiplier - Valor base opcional para el calculo
 * @returns {number} Multiplicador normalizado
 */
export function normalizeMultiplierToHabitMax(habit, units = 1, fromMultiplier = null) {
  const maxMultiplier = habit?.maxMultiplier ?? 3.0;
  const baseMultiplier = fromMultiplier ?? habit?.multiplier ?? 1.0;
  const safeUnits = Number.isFinite(units) ? Math.max(0, units) : 0;

  if (safeUnits <= 0 || baseMultiplier <= maxMultiplier) {
    return baseMultiplier;
  }

  const nextMultiplier = Math.max(maxMultiplier, baseMultiplier - (0.4 * safeUnits));
  return parseFloat(nextMultiplier.toFixed(1));
}

/**
 * Aplica la degradación periódica de la Poción de Fusión.
 * newMult = max(maxMultiplier, currentMultiplier - degradationAmount * units).
 * Solo reduce cuando multiplier > maxMultiplier.
 *
 * @param {Object} habit - Hábito con multiplier y maxMultiplier
 * @param {Object|null} fusionEffect - Efecto fusion_degradation activo (o null)
 * @param {number} units - Unidades de periodicidad a aplicar (1 por defecto)
 * @returns {{ newMult: number, effectEnded: boolean, applied: boolean }}
 */
export function applyFusionDecay(habit, fusionEffect, units = 1) {
  const maxMult = habit?.maxMultiplier ?? 3.0;
  const current = parseFloat((habit?.multiplier ?? 1.0).toFixed(1));
  const safeUnits = Number.isFinite(units) ? Math.max(0, units) : 0;

  if (!fusionEffect) {
    return { newMult: current, effectEnded: current <= maxMult, applied: false };
  }
  if (safeUnits <= 0 || current <= maxMult) {
    return { newMult: current, effectEnded: current <= maxMult, applied: false };
  }
  const dec = (fusionEffect.degradationAmount ?? 0.4) * safeUnits;
  const next = parseFloat(Math.max(maxMult, current - dec).toFixed(1));
  return { newMult: next, effectEnded: next <= maxMult, applied: true };
}

/**
 * Resuelve un único fallo sobre la base, sin modificar el diario ni las rachas.
 * El índice identifica una sola unidad, incluso entre efectos con la misma clave.
 */
export function calcMultiplierOnFail(habit, activeEffects = [], failedAt = Date.now()) {
  for (const key of ['balance_shield', 'streak_shield', 'reduced_penalty', 'reduced_fail']) {
    const index = activeEffects.findIndex(e =>
      e.key === key &&
      (!e.createdAt || Date.parse(e.createdAt) <= failedAt) &&
      (!e.expiresAt || Date.parse(e.expiresAt) > failedAt) &&
      (key === 'streak_shield' ? e.targetHabitId === habit.id : !e.targetHabitId)
    );
    if (index === -1) continue;
    const consumed = key === 'streak_shield' || key === 'reduced_fail';
    const protectedMult = key === 'balance_shield' || key === 'streak_shield';
    return {
      newMult: protectedMult ? habit.multiplier : Math.max(1, Number((habit.multiplier - 0.2).toFixed(1))),
      appliedKey: key,
      consumedKey: consumed ? key : null,
      consumedIndex: consumed ? index : -1,
      consumedTargetHabitId: activeEffects[index].targetHabitId,
    };
  }
  return {
    newMult: Math.max(1, Number((habit.multiplier - 0.4).toFixed(1))),
    appliedKey: null, consumedKey: null, consumedIndex: -1,
  };
}

/**
 * Verifica si un hábito tiene activa la gema del multiplicador.
 */
export function hasPermanentMultiplierGem(habitId, activeEffects = []) {
  if (!habitId) return false;
  return activeEffects.some(e => e.key === 'perm_base_mult' && e.targetHabitId === habitId);
}

/**
 * Obtiene el límite de multiplicador dinámico del Token de Maestría.
 * Si no tiene efecto, retorna null.
 */
export function getDynamicMultiplierCap(habitId, activeEffects = []) {
  if (!habitId) return null;
  const effect = activeEffects.find(e => e.key === 'dynamic_mult_cap' && e.targetHabitId === habitId);
  return effect?.value > 3 ? Math.min(3.4, effect.value) : null;
}

/**
 * Verifica si un hábito tiene un límite de multiplicador dinámico activo.
 */
export function hasDynamicMultiplierCap(habitId, activeEffects = []) {
  if (!habitId) return false;
  return activeEffects.some(e => e.key === 'dynamic_mult_cap' && e.targetHabitId === habitId);
}

/**
 * Obtiene el tope de multiplicador para un hábito:
 * - 3.0 por defecto
 * - 4.0 si tiene efecto de Gema del Multiplicador
 * - Valor dinámico si tiene efecto de Token de Maestría (mayor que 3.0)
 */
export function getHabitMultiplierCap(habitId, activeEffects = [], maxMultiplier = 3.0) {
  if (!habitId) return maxMultiplier;

  // La fusión permite un exceso, pero no amplía el límite de progresión.
  // Gema del multiplicador tiene prioridad (límite fijo de 4.0)
  if (hasPermanentMultiplierGem(habitId, activeEffects)) return 4.0;

  // Límite dinámico del Token de Maestría
  const dynamicCap = getDynamicMultiplierCap(habitId, activeEffects);
  if (dynamicCap !== null) return dynamicCap;

  return maxMultiplier;
}

/**
 * Obtiene el historial de los últimos N días para un hábito específico.
 * Útil para mostrar gráficos o estadísticas de progreso.
 * 
 * @param {string} habitId - ID del hábito
 * @param {Object} history - Historial completo { fecha: { hábito: estado } }
 * @param {number} days - Número de días hacia atrás (por defecto 14)
 * @returns {Array} Array de { date, status } para cada día
 */
export function getHabitRecentHistory(habitId, history, days = 14) {
  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = getDateKey(i);
    const dayData = history[key] ?? {};
    result.push({ date: key, status: getHistoryStatus(dayData[habitId]) ?? 'none' });
  }
  return result;
}

/**
 * Calcula la racha global del jugador.
 * 
 * FUNCIONAMIENTO:
 * Una racha global cuenta los días consecutivos donde el jugador
 * ha completado TODOS los hábitos que le correspondían.
 * 
 * ESTADOS CONSIDERADOS COMO "COMPLETADOS":
 * - completed: Completado normalmente
 * - partial: Completado parcialmente (menos tiempo del requerido)
 * - over: Completado de más (más tiempo del requerido)
 * 
 * @param {Array} habits - Lista de hábitos del jugador
 * @param {Object} history - Historial de completaciones
 * @returns {number} Días consecutivos de racha global
 */
export function calcGlobalStreak(habits, history) {
  if (habits.length === 0) return 0;
  let streak = 0;

  // Nueva política de racha (sin retroactivo).
  // Antes de esta fecha no recalculamos con la nueva semántica.
  const STREAK_POLICY_START_DATE = '2026-03-09';

  const isSameOrAfter = (dateA, dateB) => dateA >= dateB;

  const isHabitActiveOnDate = (habit, dateKey) => {
    const createdAt = habit?.createdAt;
    if (!createdAt) return true;
    const createdDate = formatDateKey(new Date(createdAt));
    return createdDate <= dateKey;
  };

  const requiresDailyCompletion = (habit, dateKey, allHistory) => {
    if (habit.weeklyTimesTarget) return false;
    if (habit.periodicity === 'weekly' || habit.periodicity === 'monthly') return false;
    return isHabitDueOnDate(habit, dateKey, allHistory);
  };

  // Recorrer hasta 365 días hacia atrás
  for (let i = 1; i <= 365; i++) {
    const key = getDateKey(i);
    if (!isSameOrAfter(key, STREAK_POLICY_START_DATE)) break;

    const day = history[key] ?? {};
    const activeHabits = habits.filter(h => isHabitActiveOnDate(h, key));
    if (activeHabits.length === 0) continue;

    // Regla principal: si existe cualquier fallo en hábitos activos, corta racha.
    const hasFailed = activeHabits.some(h => getHistoryStatus(day[h.id]) === 'failed');
    if (hasFailed) break;

    // Para hábitos diarios/custom due ese día, sí exigimos completación explícita.
    const strictDueHabits = activeHabits.filter(h => requiresDailyCompletion(h, key, history));
    const allStrictDueCompleted = strictDueHabits.every(h => isValidHistoryEntry(day[h.id]));
    if (!allStrictDueCompleted) break;

    streak++;
  }
  return streak;
}

/**
 * Obtiene el lunes de la semana para una fecha dada.
 * Utilizado para cálculos de hábitos semanales y mensuales.
 * 
 * @param {string} dateStr - Fecha en formato YYYY-MM-DD
 * @returns {string} Fecha del lunes en formato YYYY-MM-DD
 */
export function getWeekStart(dateStr) {
  const date = new Date(dateStr + 'T12:00:00');
  const day = date.getDay();
  // Ajuste: si es domingo (0), ir al lunes anterior (-6 días)
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setDate(date.getDate() + diff);
  return formatDateKey(monday);
}

/**
 * Obtiene el domingo de la semana para una fecha dada.
 * 
 * @param {string} dateStr - Fecha en formato YYYY-MM-DD
 * @returns {string} Fecha del domingo en formato YYYY-MM-DD
 */
export function getWeekEnd(dateStr) {
  const weekStart = getWeekStart(dateStr);
  const monday = new Date(weekStart + 'T12:00:00');
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return formatDateKey(sunday);
}

/**
 * Obtiene el primer día del mes para una fecha dada.
 * 
 * @param {string} dateStr - Fecha en formato YYYY-MM-DD
 * @returns {string} Primer día del mes en formato YYYY-MM-DD
 */
export function getMonthStart(dateStr) {
  const date = new Date(dateStr + 'T12:00:00');
  return formatDateKey(new Date(date.getFullYear(), date.getMonth(), 1));
}

/**
 * Obtiene el último día del mes para una fecha dada.
 * 
 * @param {string} dateStr - Fecha en formato YYYY-MM-DD
 * @returns {string} Último día del mes en formato YYYY-MM-DD
 */
export function getMonthEnd(dateStr) {
  const date = new Date(dateStr + 'T12:00:00');
  // Mes + 1, día 0 = último día del mes actual
  return formatDateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

/**
 * Verifica si un hábito ha sido completado en el período actual (semana o mes).
 * 
 * FUNCIONAMIENTO:
 * Para hábitos semanales: busca cualquier completación desde el lunes hasta el domingo
 * Para hábitos mensuales: busca cualquier completación desde el día 1 hasta el último día del mes
 * 
 * @param {Object} habit - Objeto del hábito
 * @param {string} dateStr - Fecha de referencia en formato YYYY-MM-DD
 * @param {Object} history - Historial de completaciones
 * @returns {boolean} true si el hábito fue completado en el período
 */
export function isHabitCompletedThisPeriod(habit, dateStr, history) {
  if (!history || Object.keys(history).length === 0) return false;

  if (habit.periodicity === 'weekly') {
    const weekStart = getWeekStart(dateStr);
    const weekStartDate = new Date(weekStart + 'T12:00:00');

    // Buscar cualquier completación en la semana
    for (let i = 0; i < 7; i++) {
      const currentDate = new Date(weekStartDate);
      currentDate.setDate(weekStartDate.getDate() + i);
      const dateKey = formatDateKey(currentDate);
      const dayData = history[dateKey] ?? {};
      if (isValidHistoryEntry(dayData[habit.id])) {
        return true;
      }
    }
    return false;
  }

  if (habit.periodicity === 'monthly') {
    const monthStart = getMonthStart(dateStr);
    const monthEnd = getMonthEnd(dateStr);
    const startDate = new Date(monthStart + 'T12:00:00');
    const endDate = new Date(monthEnd + 'T12:00:00');

    // Calcular días en el mes
    const daysInMonth = Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;

    // Buscar cualquier completación en el mes
    for (let i = 0; i < daysInMonth; i++) {
      const currentDate = new Date(startDate);
      currentDate.setDate(startDate.getDate() + i);
      const dateKey = formatDateKey(currentDate);
      const dayData = history[dateKey] ?? {};
      if (isValidHistoryEntry(dayData[habit.id])) {
        return true;
      }
    }
    return false;
  }

  return false;
}

/**
 * Cuenta las completaciones de un hábito "weekly_times" en una semana específica.
 * Útil para verificar si se alcanzó el objetivo semanal.
 * 
 * @param {string} habitId - ID del hábito
 * @param {Object} history - Historial de completaciones
 * @param {string} dateStr - Fecha de referencia (cualquier día de la semana)
 * @returns {number} Número de días completados en la semana
 */
export function getWeekCompletions(habitId, history, dateStr) {
  const weekStart = getWeekStart(dateStr);
  const weekStartDate = new Date(weekStart + 'T12:00:00');

  let completions = 0;
  // Contar de lunes a domingo
  for (let i = 0; i < 7; i++) {
    const currentDate = new Date(weekStartDate);
    currentDate.setDate(weekStartDate.getDate() + i);
    const dateKey = formatDateKey(currentDate);
    const dayData = history[dateKey] ?? {};

    if (isValidHistoryEntry(dayData[habitId])) {
      completions++;
    }
  }
  return completions;
}

/**
 * Fechas de una semana (lunes-domingo) en YYYY-MM-DD.
 *
 * @param {string} dateStr - Cualquier día de la semana
 * @returns {string[]}
 */
function getWeekDateKeys(dateStr) {
  const weekStart = getWeekStart(dateStr);
  return Array.from({ length: 7 }, (_, i) => shiftDateKey(weekStart, i));
}

/**
 * Días que deben quedar como fallo al cerrar una semana de un hábito N veces.
 * Marca tantas faltas como completaciones faltan, siempre en los últimos
 * días no completados de la semana (desde el alta del hábito).
 *
 * @param {Object} habit
 * @param {Object} history
 * @param {string} dateStr - Cualquier día de la semana
 * @returns {string[]}
 */
export function getWeeklyTimesFailDates(habit, history, dateStr) {
  const target = Number(habit?.weeklyTimesTarget);
  if (!habit?.id || !Number.isFinite(target) || target <= 0) return [];

  const createdKey = getHabitCreatedKey(habit, history);
  const weekDates = getWeekDateKeys(dateStr).filter(day => !createdKey || day >= createdKey);
  const completions = getWeekCompletions(habit.id, history, dateStr);
  const misses = Math.max(0, target - completions);
  if (misses <= 0) return [];

  const uncompleted = weekDates.filter(day => !isValidHistoryEntry(history?.[day]?.[habit.id]));
  return uncompleted.slice(-misses);
}

/**
 * Recorta fallos de más en semanas ya cerradas de hábitos N veces/semana.
 * Conserva solo los últimos días no completados que corresponden a las faltas.
 * No añade fallos nuevos ni modifica hábitos o penalizaciones.
 *
 * @param {Object[]} habits
 * @param {Object} history
 * @param {string} [todayKey]
 * @returns {{ history: Object, deleted: Array<{ habitId: string, date: string }> }}
 */
export function compactWeeklyTimesFailHistory(habits, history, todayKey = getTodayKey()) {
  const next = { ...(history ?? {}) };
  const deleted = [];

  for (const habit of habits ?? []) {
    if (!habit?.weeklyTimesTarget) continue;

    const createdKey = getHabitCreatedKey(habit, next);
    if (!createdKey) continue;

    let weekStart = getWeekStart(createdKey);
    while (getWeekEnd(weekStart) < todayKey) {
      const keep = new Set(getWeeklyTimesFailDates(habit, next, weekStart));
      for (const day of getWeekDateKeys(weekStart)) {
        if (createdKey && day < createdKey) continue;
        if (getHistoryStatus(next[day]?.[habit.id]) !== 'failed' || keep.has(day)) continue;

        const dayMap = { ...next[day] };
        delete dayMap[habit.id];
        next[day] = dayMap;
        deleted.push({ habitId: habit.id, date: day });
      }
      weekStart = shiftDateKey(weekStart, 7);
    }
  }

  return { history: next, deleted };
}

/**
 * Obtiene la racha actual de un hábito específico basándose en el historial.
 * Esto asegura que la racha mostrada sea la real hasta hoy, incluso si no se ha
 * procesado el fallo automático todavía.
 * 
 * @param {Object} habit - Objeto del hábito
 * @param {Object} history - Historial completo de completaciones
 * @returns {number} Racha actual consecutiva
 */
export function getHabitStreak(habit, history) {
  let streak = 0;
  const today = getTodayKey();

  // Si hoy ya se falló, la racha es 0
  if (getHistoryStatus(history[today]?.[habit.id]) === 'failed') return 0;

  // Si hoy se completó, empezamos en 1
  if (isValidHistoryEntry(history[today]?.[habit.id])) {
    streak = 1;
  }

  // Contar hacia atrás desde ayer
  for (let i = 1; i <= 365; i++) {
    const dateKey = getDateKey(i);
    const entry = history[dateKey]?.[habit.id];

    // Si el hábito no era debido ese día, saltamos el día sin romper la racha
    if (!isHabitDueOnDate(habit, dateKey, history)) {
      continue;
    }

    if (isValidHistoryEntry(entry)) {
      streak++;
    } else {
      // Si era debido y no se completó (o se falló), se rompe la racha
      break;
    }
  }

  return streak;
}

/**
 * Fecha de alta del hábito en YYYY-MM-DD.
 * Si no hay createdAt, infiere la primera fecha con registro en el historial.
 *
 * @param {Object} habit
 * @param {Object} history
 * @returns {string|null}
 */
export function getHabitCreatedKey(habit, history = {}) {
  const direct = (habit?.createdAt || '').slice(0, 10);
  if (direct) return direct;

  let firstKey = null;
  for (const dateKey of Object.keys(history ?? {})) {
    const day = history[dateKey];
    if (day && getHistoryStatus(day[habit.id])) {
      if (!firstKey || dateKey < firstKey) firstKey = dateKey;
    }
  }
  return firstKey;
}

/**
 * Desplaza una clave YYYY-MM-DD un número de días (negativo = hacia atrás).
 * Usa mediodía local para evitar desfases por horario de verano.
 *
 * @param {string} dateKey
 * @param {number} deltaDays
 * @returns {string}
 */
function shiftDateKey(dateKey, deltaDays) {
  const date = new Date(dateKey + 'T12:00:00');
  date.setDate(date.getDate() + deltaDays);
  return formatDateKey(date);
}

/**
 * Estado visual de un hábito en una fecha, fiel al diario persistido.
 *
 * @param {Object} habit
 * @param {string} dateKey
 * @param {Object} history
 * @param {string} [todayKey]
 * @returns {'completed'|'partial'|'over'|'failed'|'none'}
 */
export function deriveHabitDayStatus(habit, dateKey, history, todayKey = getTodayKey()) {
  const createdKey = getHabitCreatedKey(habit, history);
  if (createdKey && dateKey < createdKey) return 'none';
  if (dateKey > todayKey) return 'none';

  const raw = getHistoryStatus(history?.[dateKey]?.[habit.id]);
  if (raw === 'completed' || raw === 'partial' || raw === 'over' || raw === 'failed') {
    return raw;
  }

  if (dateKey === todayKey) return 'none';

  // Semanal, mensual y N veces/semana: el fallo se escribe en días concretos del periodo.
  if (habit.weeklyTimesTarget) return 'none';
  if (habit.periodicity === 'weekly' || habit.periodicity === 'monthly') return 'none';

  if (!isHabitDueOnDate(habit, dateKey, history)) return 'none';
  return 'failed';
}

/**
 * Estadísticas del historial de un hábito en una ventana de N días.
 *
 * @param {Object} habit
 * @param {Object} history
 * @param {number} [days=30]
 * @param {string} [todayKey]
 * @returns {Object}
 */
export function getHabitHistoryStats(habit, history, days = 30, todayKey = getTodayKey()) {
  const calendarDays = [];
  let completed = 0;
  let partial = 0;
  let over = 0;
  let failed = 0;
  let totalMinutes = 0;

  for (let i = days - 1; i >= 0; i--) {
    const date = shiftDateKey(todayKey, -i);
    const status = deriveHabitDayStatus(habit, date, history, todayKey);
    const minutes = isValidHistoryEntry(history?.[date]?.[habit.id])
      ? getHistoryMinutes(history[date][habit.id], habit)
      : 0;

    calendarDays.push({ date, status, minutes });

    if (status === 'completed') completed += 1;
    else if (status === 'partial') partial += 1;
    else if (status === 'over') over += 1;
    else if (status === 'failed') failed += 1;

    if (isValidHabitStatus(status)) totalMinutes += minutes;
  }

  const valid = completed + partial + over;
  const rate = valid + failed > 0 ? Math.round((valid / (valid + failed)) * 100) : 0;
  const averageMinutes = valid > 0 ? Math.round(totalMinutes / valid) : 0;

  const recentLogs = [];
  for (let i = calendarDays.length - 1; i >= 0 && recentLogs.length < 10; i--) {
    const day = calendarDays[i];
    if (day.status === 'none') continue;
    recentLogs.push(day);
  }

  return {
    days,
    calendarDays,
    completed,
    partial,
    over,
    failed,
    valid,
    rate,
    totalMinutes,
    averageMinutes,
    currentStreak: getHabitStreak(habit, history),
    bestStreak: habit.bestStreak ?? 0,
    recentLogs,
  };
}

/**
 * Etiquetas legible de las periodicidades disponibles.

 * Usadas para mostrar en la UI.
 */
export const PERIODICITY_LABELS = {
  daily: 'Diaria',
  weekly: 'Semanal',
  monthly: 'Mensual',
  custom: 'Personalizado',
};

