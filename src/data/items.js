/**
 * ============================================
 * CATÁLOGO DE OBJETOS DEL JUEGO
 * ============================================
 * Este archivo define todos los objetos/items disponibles en el juego.
 * Cada objeto tiene propiedades que determinan su comportamiento.
 * 
 * PROPIEDADES DE CADA OBJETO:
 * - id: Identificador único del objeto
 * - name: Nombre visible para el jugador
 * - icon: Emoji que representa el objeto
 * - rarity: Rareza (common, rare, epic, legendary)
 * - desc: Descripción del efecto
 * - effectType: Tipo de efecto (timed, passive, instant)
 * - effectKey: Clave del efecto en el sistema de juego
 * - effectValue: Valor numérico del efecto
 * - durationDays: Duración en días (solo para effectType: 'timed')
 * - maxStack: Máximo apilable en inventario
 * 
 * TIPOS DE EFECTOS (effectType):
 * - timed: Efecto temporal que dura X días
 * - passive: Efecto pasivo que se activa bajo ciertas condiciones
 * - instant: Efecto que se aplica inmediatamente al usar
 * 
 * SISTEMA DE RAREZA:
 * - common (común): Fácil de obtener, efectos básicos
 * - rare (raro): Efectos útiles, moderately difíciles de obtener
 * - epic (épico): Efectos poderosos, difíciles de obtener
 * - legendary (legendario): Efectos únicos o muy poderosos
 */

// ════════════════════════════════════════════════════════════════════════
// DEFINICIÓN DE OBJETOS
// ════════════════════════════════════════════════════════════════════════

export const VOID_PRICES = { common: 2, rare: 4, epic: 8, legendary: 14 };

export const ITEMS = {
  /**
   * ESCUDO DE MULTIPLICADOR
   * Tipo: Pasivo (Dirigido)
   * Efecto: Protege el multiplicador de UN hábito específico de UNA penalización por fallo.
   * Uso: Selecciona un hábito al usar. Se consume automáticamente cuando fallas ese hábito.
   */
  shield_of_streak: {
    id: 'shield_of_streak',
    name: 'Escudo de Multiplicador',
    icon: '🛡️',
    rarity: 'common',
    desc: 'Evita la próxima penalización del hábito elegido sin proteger su racha. No se consume durante el Amuleto de Equilibrio.',
    effectType: 'passive',
    effectKey: 'streak_shield_target',
    effectValue: 1,
    maxStack: 5,
  },

  /**
   * GOTA DE ESFUERZO
   * Tipo: Instantáneo
   */
  effort_drop: {
    id: 'effort_drop',
    name: 'Gota de Esfuerzo',
    icon: '💧',
    rarity: 'common',
    desc: 'Suma +0,1 al multiplicador de dos hábitos distintos sin superar sus respectivos límites.',
    effectType: 'instant',
    effectKey: 'mult_boost_two',
    effectValue: 0.1,
    maxStack: 5,
    requiresTwoTargets: true,
  },

  /**
   * SEMILLA DE HÁBITO
   * Tipo: Temporal
   * Efecto: Añade +0.5 al multiplicador del hábito seleccionado durante 1 día.
   */
  habit_seed: {
    id: 'habit_seed',
    name: 'Semilla de Hábito',
    icon: '🌱',
    rarity: 'common',
    desc: 'Suma +0,5 al multiplicador de un hábito durante 24 horas, sin superar su límite ni modificar la base.',
    effectType: 'timed',
    effectKey: 'small_mult_boost_target',
    effectValue: 0.5,
    durationDays: 1,
    maxStack: 5,
  },

  /**
   * FRAGMENTO DE PUNTO
   * Tipo: Instantáneo
   * Efecto: Multiplica por 1.5 los puntos de la próxima completación de un hábito específico.
   * Requiere selección de hábito.
   */
  point_fragment: {
    id: 'point_fragment',
    name: 'Fragmento de Punto',
    icon: '🔹',
    rarity: 'common',
    desc: 'Multiplica por 1,5 los puntos del próximo registro del hábito elegido, incluso parcial o con tiempo extra.',
    effectType: 'instant',
    effectKey: 'next_point_boost_target',
    effectValue: 1.5,
    maxStack: 5,
  },

  /**
   * MARCA DE PROTECCIÓN
   * Tipo: Pasivo
   * Efecto: La próxima penalización por fallo se reduce de -0.4 a -0.2.
   */
  protection_mark: {
    id: 'protection_mark',
    name: 'Marca de Protección',
    icon: '⭕',
    rarity: 'common',
    desc: 'La próxima penalización por fallo se reduce de -0.4 a -0.2.',
    effectType: 'passive',
    effectKey: 'reduced_fail',
    effectValue: 0.2,
    maxStack: 5,
  },

  /**
   * POCIÓN DE IMPULSO
   * Tipo: Temporal
   * Efecto: Añade +1.0 a TODOS los multiplicadores durante 3 días.
   */
  boost_potion: {
    id: 'boost_potion',
    name: 'Poción de Impulso',
    icon: '⚗️',
    rarity: 'epic',
    desc: 'Suma +1,0 a todos los multiplicadores durante 72 horas, incluso por encima de sus límites, sin modificar las bases.',
    effectType: 'timed',
    effectKey: 'global_mult_boost',
    effectValue: 1.0,
    durationDays: 3,
    maxStack: 3,
  },

  /**
   * ELIXIR DEL DOBLE
   * Tipo: Temporal
   * Efecto: Duplica todos los puntos ganados durante 24 horas.
   */
  double_elixir: {
    id: 'double_elixir',
    name: 'Elixir del Doble',
    icon: '✨',
    rarity: 'epic',
    desc: 'Duplica los puntos de todos los registros de actividad durante 24 horas.',
    effectType: 'timed',
    effectKey: 'double_points',
    effectValue: 2,
    durationDays: 1,
    maxStack: 2,
  },

  /**
   * AMULETO DE CONSTANCIA
   * Tipo: Temporal
   * Efecto: Reduce la penalización por fallo de -0.4 a -0.2 durante 7 días.
   */
  amulet_constancy: {
    id: 'amulet_constancy',
    name: 'Amuleto de Constancia',
    icon: '📿',
    rarity: 'epic',
    desc: 'En vez de -0.4, los fallos solo penalizan -0.2 al multiplicador durante 7 días.',
    effectType: 'timed',
    effectKey: 'reduced_penalty',
    effectValue: 0.2,
    durationDays: 7,
    maxStack: 2,
  },

  /**
   * TÓTEM DE RECUPERACIÓN
   * Tipo: Instantáneo
   * Efecto: Recupera +0,2 al multiplicador de un hábito específico.
   * Requiere selección de hábito.
   */
  recovery_totem: {
    id: 'recovery_totem',
    name: 'Tótem de Recuperación',
    icon: '🗿',
    rarity: 'common',
    desc: 'Suma +0,2 al multiplicador de un hábito al instante, sin superar su límite.',
    effectType: 'instant',
    effectKey: 'mult_recovery',
    effectValue: 0.2,
    maxStack: 5,
  },

  /**
   * GEMA DEL MULTIPLICADOR
   * Tipo: Instantáneo
   * Efecto: Aumenta PERMANENTEMENTE límite del multiplicador BASE a 4.
   * Importante: Es permanente, pero se pierde al reducir el multiplicador por debajo de 3.
   */
  multiplier_gem: {
    id: 'multiplier_gem',
    name: 'Gema del Multiplicador',
    icon: '💠',
    rarity: 'legendary',
    desc: 'Con base ×3, eleva el límite a ×4 sin aumentar la base. Solo una gema por hábito. Se pierde al bajar de ×3.',
    effectType: 'instant',
    effectKey: 'perm_base_mult',
    effectValue: 1,
    maxStack: 1,
  },

  /**
   * IMPULSO DORADO
   * Tipo: Pasivo
   */
  golden_streak: {
    id: 'golden_streak',
    name: 'Impulso Dorado',
    icon: '⭐',
    rarity: 'rare',
    desc: 'Los tres próximos cumplimientos del hábito elegido suman +0,4 en vez de +0,2 al multiplicador, hasta su límite.',
    effectType: 'passive',
    effectKey: 'golden_boost_target',
    effectValue: 0.4,
    maxStack: 3,
  },

  /**
   * PIEDRA DE PODER
   * Tipo: Instantáneo
   * Efecto: Triplica los puntos de la próxima completación de un hábito específico.
   * Requiere selección de hábito.
   */
  xp_multiplier: {
    id: 'xp_multiplier',
    name: 'Piedra de Poder',
    icon: '🔺',
    rarity: 'epic',
    desc: 'Triplica los puntos del próximo registro del hábito elegido, incluso parcial o con tiempo extra.',
    effectType: 'instant',
    effectKey: 'next_triple_target',
    effectValue: 3,
    maxStack: 2,
  },

  // ════════════════════════════════════════════════════════════════════════
  // OBJETOS ADICIONALES
  // ════════════════════════════════════════════════════════════════════════

  /**
   * AMULETO DE EQUILIBRIO
   * Tipo: Temporal
   * Efecto: El multiplicador no baja al fallar durante 3 días.
   */
  balance_amulet: {
    id: 'balance_amulet',
    name: 'Amuleto de Equilibrio',
    icon: '⚖️',
    rarity: 'epic',
    desc: 'Evita todas las penalizaciones por fallo durante 72 horas sin consumir escudos ni marcas. Las rachas se rompen normalmente.',
    effectType: 'timed',
    effectKey: 'balance_shield',
    effectValue: 1,
    durationDays: 3,
    maxStack: 2,
  },

  /**
   * ECO DE CONSTANCIA
   * Tipo: Pasivo
   */
  streak_ghost: {
    id: 'streak_ghost',
    name: 'Eco de Constancia',
    icon: '👻',
    rarity: 'rare',
    desc: 'En el próximo cumplimiento del hábito elegido, gana un 10 % extra de puntos por día de racha individual, hasta un 100 %.',
    effectType: 'passive',
    effectKey: 'streak_echo_target',
    effectValue: 0.1,
    maxStack: 1,
  },

  /**
   * CRISTAL DE RECUPERACIÓN
   * Tipo: Instantáneo
   * Efecto: Recupera +0.4 al multiplicador de un hábito al instante.
   */
  mult_recovery: {
    id: 'mult_recovery',
    name: 'Cristal de Recuperación',
    icon: '💎',
    rarity: 'rare',
    desc: 'Suma +0,4 al multiplicador de un hábito al instante, sin superar su límite.',
    effectType: 'instant',
    effectKey: 'mult_recovery',
    effectValue: 0.4,
    maxStack: 5,
  },

  /**
   * PERGAMINO DE SINERGIA
   * Tipo: Temporal
   */
  xp_scroll: {
    id: 'xp_scroll',
    name: 'Pergamino de Sinergia',
    icon: '📜',
    rarity: 'epic',
    desc: 'Al terminar 48 horas, gana un 25 % extra de los puntos de actividad por cada hábito distinto completado a partir del segundo, hasta un 100 %.',
    effectType: 'timed',
    effectKey: 'synergy',
    effectValue: 0.25,
    durationDays: 2,
    maxStack: 2,
  },

  /**
   * TOKEN DE MAESTRÍA
   * Tipo: Instantáneo
   * Efecto: Añade +0.4 al multiplicador. Si supera 3.0, el límite se ajusta al nuevo valor.
   * El límite personalizado se pierde al volver a ×3 o menos.
   * Requiere selección de hábito.
   */
  mastery_token: {
    id: 'mastery_token',
    name: 'Token de Maestría',
    icon: '🎖️',
    rarity: 'epic',
    desc: 'Suma +0,4 a la base de un hábito hasta ×3,4. Si supera ×3, amplía el límite al valor alcanzado hasta volver a ×3 o menos.',
    effectType: 'instant',
    effectKey: 'dynamic_mult_cap',
    effectValue: 0.4,
    maxStack: 3,
  },

  /**
   * ESPEJO MÁGICO
   * Tipo: Instantáneo
   */
  mirror: {
    id: 'mirror',
    name: 'Espejo Mágico',
    icon: '🪞',
    rarity: 'epic',
    desc: 'Copia el multiplicador base de un hábito a otro para mejorarlo, sin superar el límite del destino ni copiar efectos.',
    effectType: 'instant',
    effectKey: 'copy_multiplier',
    effectValue: 0,
    maxStack: 1,
  },

  /**
   * PLUMA DE FÉNIX
   * Tipo: Instantáneo
   * Efecto: Selecciona un hábito con multiplicador < 3 para establecerlo en ×3.
   * Los próximos 5 completados otorgan el doble de puntos.
   */
  phoenix: {
    id: 'phoenix',
    name: 'Pluma de Fénix',
    icon: '🪶',
    rarity: 'legendary',
    desc: 'Eleva a ×3 una base inferior a ×3 y duplica los puntos de las cinco próximas realizaciones de ese hábito, sin caducidad.',
    effectType: 'instant',
    effectKey: 'phoenix_restore',
    effectValue: 3.0,
    maxStack: 1,
  },

  /**
   * PIEDRA DEL VACÍO
   * Tipo: Instantáneo
   * Efecto: Canjea piedras del vacío por objetos aleatorios.
   */
  void_stone: {
    id: 'void_stone',
    name: 'Piedra del Vacío',
    icon: '🕳️',
    rarity: 'common',
    desc: `Canjea piedras por un objeto aleatorio: ${VOID_PRICES.common} común, ${VOID_PRICES.rare} raro, ${VOID_PRICES.epic} épico o ${VOID_PRICES.legendary} legendario.`,
    effectType: 'instant',
    effectKey: 'void_exchange',
    effectValue: 0,
    maxStack: 99,
  },

  /**
   * POCIÓN DE FUSIÓN
   * Tipo: Instantáneo
   */
  fusion_potion: {
    id: 'fusion_potion',
    name: 'Poción de Fusión',
    icon: '🧪',
    rarity: 'legendary',
    desc: 'Asigna a dos hábitos la suma de sus multiplicadores base. El exceso de cada uno baja 0,4 por periodo hasta su límite individual.',
    effectType: 'instant',
    effectKey: 'fusion',
    effectValue: 0,
    maxStack: 1,
  },

  /**
   * ELIXIR DE ENFOQUE
   * Tipo: Temporal
   */
  focused_elixir: {
    id: 'focused_elixir',
    name: 'Elixir de Enfoque',
    icon: '🎯',
    rarity: 'rare',
    desc: 'Durante 72 horas, triplica solo los puntos de los minutos que superen el objetivo del hábito elegido.',
    effectType: 'timed',
    effectKey: 'focus_overtime_target',
    effectValue: 3,
    durationDays: 3,
    maxStack: 2,
  },
};

// ════════════════════════════════════════════════════════════════════════
// COLORES POR RAREZA
// ════════════════════════════════════════════════════════════════════════

/**
 * Definición de colores y efectos visuales para cada nivel de rareza.
 * Se usa para mostrar los objetos con el estilo visual apropiado.
 */
export const RARITY_COLORS = {
  // Común: Gris azulado, sin brillo
  common: { color: '#a0a0c0', glow: 'none', label: 'COMÚN' },
  // Raro: Cian, brillo suave azul
  rare: { color: '#00e5ff', glow: '0 0 8px #00e5ff66', label: 'RARO' },
  // Épico: Púrpura, brillo púrpura
  epic: { color: '#b44fff', glow: '0 0 8px #b44fff66', label: 'ÉPICO' },
  // Legendario: Dorado, brillo dorado intenso
  legendary: { color: '#ffd700', glow: '0 0 12px #ffd70088', label: 'LEGENDARIO' },
};
