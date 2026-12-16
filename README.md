# HABIT QUEST - RPG de Habitos

## Configuración
La aplicación usa un proyecto Supabase existente. Define `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY` en `.env` con la URL y la clave publicable de BullBit.

Antes de desplegar la actualización de objetos, ejecuta [20261216160000_item_effects.sql](supabase/migrations/20261216160000_item_effects.sql) en el editor SQL de **ese mismo proyecto**. No es un esquema inicial: requiere `profiles`, `active_effects` y `user_inventory`. La migración devuelve al inventario los antiguos escudos dorados activos y permite guardar las cargas, el progreso de Sinergia y los cierres de Fusión. Recarga la aplicación después de aplicarla.

```bash
npm install
npm run dev
```

## Tech Stack
- Astro 4 + React 18 + Tailwind CSS 3

## Estructura
```
src/
  pages/index.astro          - Pagina principal
  components/
    App.jsx                  - Estado global y logica principal
    HabitCard.jsx            - Tarjeta de cada habito
    AddHabitModal.jsx        - Modal para crear habitos
    LevelProgress.jsx        - Barra de progreso de nivel
    HistoryCalendar.jsx      - Historial visual 90 dias
    AchievementsPanel.jsx    - Panel de logros
    ItemsPanel.jsx           - Inventario y objetos
    Toast.jsx                - Notificaciones
  lib/
    constants.js             - Constantes del juego
    gameEngine.js            - Logica de puntos, multiplicadores, niveles
    achievements.js          - Definicion y deteccion de logros (16 logros)
    itemsCatalog.js          - Normalización del catálogo remoto
    storage.js               - Persistencia localStorage
  styles/global.css          - Estilos pixel art
```

## Mecanicas
- Multiplicador individual por habito: +0.2 al completar, -0.4 al fallar
- Puntos = minutos x multiplicador
- Puntos se reinician al subir de nivel; multiplicador NO se reinicia
- Niveles: 627 / 2268 / 4872 pts...

## Logros (16)
Primer Paso, Guerrero Semanal, Racha de Fuego (10d), Maestro Constante (30d),
Momentum (x2.0), Imparable (x3.0), Trascendencia (x5.0), Primer Nivel,
Veterano (Nivel 3), Coleccionista (5 habitos), Mil Puntos, Semana Perfecta,
Resurgimiento, Constante Digital, Grindeo Epico, Afortunado

## Objetos (22)
El [catálogo](src/data/items.js) define los efectos y los precios de canje. Los objetos modifican las recompensas y los multiplicadores, nunca el historial ni las rachas. Ejecuta `npm test` para comprobar las reglas.

## Consola del navegador
Si ves errores como `NotFoundError` (insertBefore) o `GET .../undefined 404` en la consola, suelen venir de **extensiones de autocompletado/gestores de contraseñas** (p. ej. Bitwarden, 1Password). No son del código del proyecto. Puedes ignorarlos o desactivar la extensión en `localhost` para ocultarlos.
