/**
 * HabitHistoryDetail - Ficha de historial de un hábito
 *
 * Muestra el diario de los últimos 30 días: calendario, minutos,
 * desglose de calidad, rachas y los registros más recientes.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getHabitHistoryStats,
  getTodayKey,
  PERIODICITY_LABELS,
} from '../../utils/gameLogic.js';

export const HISTORY_STATUS_STYLE = {
  completed: { bg: 'bg-[#003322]', border: 'border-quest-green', symbol: '✔', text: 'text-quest-green' },
  over: { bg: 'bg-[#332800]', border: 'border-quest-gold', symbol: '✔', text: 'text-quest-gold' },
  partial: { bg: 'bg-[#001933]', border: 'border-quest-blue', symbol: '✔', text: 'text-quest-blue' },
  failed: { bg: 'bg-[#330011]', border: 'border-quest-red', symbol: '✖', text: 'text-quest-red' },
  none: { bg: 'bg-quest-bg', border: 'border-quest-border', symbol: '·', text: 'text-quest-textMuted' },
};

const STATUS_LABEL = {
  completed: 'Hecho',
  partial: 'Menos tiempo',
  over: 'Más tiempo',
  failed: 'Fallo',
  none: 'Sin registro',
};

const WEEKDAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function getPeriodicityDetails(habit) {
  const dayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  if (habit.weeklyTimesTarget) {
    return `${habit.weeklyTimesTarget} vez${habit.weeklyTimesTarget > 1 ? 'es' : ''} por semana`;
  }

  if (habit.periodicity === 'custom') {
    if (habit.customInterval && Number(habit.customInterval) > 0) {
      return `Cada ${habit.customInterval} día${Number(habit.customInterval) > 1 ? 's' : ''}`;
    }
    if (habit.customDays && String(habit.customDays).length > 0) {
      return String(habit.customDays)
        .split(',')
        .map(d => dayNames[parseInt(d.trim(), 10) - 1] || d)
        .join(', ');
    }
  }

  return PERIODICITY_LABELS[habit.periodicity] || 'Diaria';
}

function formatDayLabel(dateKey) {
  return new Date(dateKey + 'T12:00:00').toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function getMondayPad(dateKey) {
  const day = new Date(dateKey + 'T12:00:00').getDay();
  return day === 0 ? 6 : day - 1;
}

export default function HabitHistoryDetail({
  habit,
  history,
  onClose,
  onEdit,
  onDelete,
}) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const cancelDeleteRef = useRef(null);
  const [selectedDate, setSelectedDate] = useState(getTodayKey());
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  onCloseRef.current = onClose;

  const todayKey = getTodayKey();
  const stats = useMemo(
    () => getHabitHistoryStats(habit, history, 30, todayKey),
    [habit, history, todayKey]
  );

  const selectedDay = stats.calendarDays.find(day => day.date === selectedDate)
    ?? stats.calendarDays.at(-1);
  const selectedStyle = HISTORY_STATUS_STYLE[selectedDay?.status] ?? HISTORY_STATUS_STYLE.none;
  const pad = stats.calendarDays[0] ? getMondayPad(stats.calendarDays[0].date) : 0;

  const requestClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onCloseRef.current();
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (!dialog.open) dialog.showModal();

    let settled = false;
    const notifyClose = () => {
      if (settled) return;
      settled = true;
      onCloseRef.current();
    };

    const handleClose = () => notifyClose();
    dialog.addEventListener('close', handleClose);

    // Algunos visores cierran el dialog sin disparar el evento close.
    const observer = new MutationObserver(() => {
      if (!dialog.open) notifyClose();
    });
    observer.observe(dialog, { attributes: true, attributeFilter: ['open'] });

    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    const isOutside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (event) => {
      pressedOutside = isOutside(event);
    };
    const onPointerUp = (event) => {
      if (pressedOutside && isOutside(event)) {
        dialog.close();
        notifyClose();
      }
    };

    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      observer.disconnect();
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      }
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (deleteConfirm) cancelDeleteRef.current?.focus();
  }, [deleteConfirm]);

  const selectedStatusLabel = selectedDay?.date === todayKey && selectedDay.status === 'none'
    ? 'Pendiente'
    : (STATUS_LABEL[selectedDay?.status] ?? STATUS_LABEL.none);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="habit-history-dialog"
      closedby="any"
      aria-labelledby="habit-history-title"
    >
      <div className="card-pixel w-full !p-5 flex flex-col gap-4 max-h-[90dvh] overflow-y-auto">
        <div className="flex justify-between items-start border-b border-quest-border pb-2 gap-3">
          <div className="min-w-0">
            <h1 id="habit-history-title" className="text-sm text-quest-cyan font-pixel uppercase flex items-center gap-2">
              <span>{habit.emoji}</span>
              <span className="truncate">{habit.name}</span>
            </h1>
            <p className="mt-2 text-[8px] sm:text-[9px] text-quest-textDim font-pixel uppercase tracking-tighter">
              {habit.minutes} min · {getPeriodicityDetails(habit)}
            </p>
          </div>
          <button
            type="button"
            autoFocus={!deleteConfirm}
            onClick={requestClose}
            className="btn-pixel-gray !py-2 !px-3 !text-xs"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        {/* Calendario de 30 días */}
        <section className="flex flex-col gap-2">
          <div className="text-[8px] text-quest-textDim font-pixel uppercase tracking-widest">
            Últimos 30 días
          </div>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map(label => (
              <div key={label} className="text-center text-[8px] font-pixel text-quest-textMuted">
                {label}
              </div>
            ))}
            {Array.from({ length: pad }, (_, i) => (
              <div key={`pad-${i}`} />
            ))}
            {stats.calendarDays.map(day => {
              const style = HISTORY_STATUS_STYLE[day.status] ?? HISTORY_STATUS_STYLE.none;
              const isToday = day.date === todayKey;
              const isSelected = day.date === selectedDay?.date;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  title={`${formatDayLabel(day.date)}: ${STATUS_LABEL[day.status]}`}
                  aria-label={`${formatDayLabel(day.date)}, ${STATUS_LABEL[day.status]}`}
                  aria-pressed={isSelected}
                  className={`aspect-square w-full flex items-center justify-center text-[10px] border transition-all ${style.bg} ${style.border} ${style.text} ${isToday ? 'border-quest-cyan' : ''} ${isSelected ? 'shadow-[0_0_0_2px_#ffd700]' : ''}`}
                >
                  {style.symbol}
                </button>
              );
            })}
          </div>
          {selectedDay && (
            <div className={`flex justify-between items-center text-[9px] font-pixel uppercase tracking-tighter ${selectedStyle.text}`}>
              <span>{formatDayLabel(selectedDay.date)}</span>
              <span>
                {selectedStatusLabel}
                {selectedDay.minutes > 0 ? ` · ${selectedDay.minutes} min` : ''}
              </span>
            </div>
          )}
        </section>

        {/* Desglose y rachas */}
        <section className="grid grid-cols-2 gap-2 text-[9px] font-pixel uppercase tracking-tighter">
          <div className="border border-quest-border p-2">
            <div className="text-quest-textDim">Completo</div>
            <div className="text-quest-green text-sm mt-1">{stats.completed}</div>
          </div>
          <div className="border border-quest-border p-2">
            <div className="text-quest-textDim">Parcial</div>
            <div className="text-quest-blue text-sm mt-1">{stats.partial}</div>
          </div>
          <div className="border border-quest-border p-2">
            <div className="text-quest-textDim">Extra</div>
            <div className="text-quest-gold text-sm mt-1">{stats.over}</div>
          </div>
          <div className="border border-quest-border p-2">
            <div className="text-quest-textDim">Fallo</div>
            <div className="text-quest-red text-sm mt-1">{stats.failed}</div>
          </div>
        </section>

        <section className="space-y-2 text-[9px] font-pixel uppercase tracking-tighter">
          <div className="flex justify-between items-center">
            <span className="text-quest-textDim">Tasa de éxito</span>
            <span className="text-quest-gold">{stats.rate}%</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-quest-textDim">Minutos totales</span>
            <span className="text-quest-cyan">{stats.totalMinutes} min</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-quest-textDim">Media por día hecho</span>
            <span className="text-quest-cyan">{stats.averageMinutes} min</span>
          </div>
          <div className="flex justify-between items-center pt-2 border-t border-quest-border">
            <span className="text-quest-textDim">Racha actual</span>
            <span className="text-quest-orange">🔥 {stats.currentStreak}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-quest-textDim">Mejor racha</span>
            <span className="text-quest-orange">🔥 {stats.bestStreak}</span>
          </div>
        </section>

        {/* Últimos registros */}
        <section className="flex flex-col gap-2">
          <div className="text-[8px] text-quest-textDim font-pixel uppercase tracking-widest">
            Últimos registros
          </div>
          {stats.recentLogs.length === 0 ? (
            <p className="text-[9px] text-quest-textMuted font-pixel uppercase">
              Aún no hay registros en este periodo.
            </p>
          ) : (
            <ul className="flex flex-col gap-1 max-h-[180px] overflow-y-auto pr-1">
              {stats.recentLogs.map(day => {
                const style = HISTORY_STATUS_STYLE[day.status] ?? HISTORY_STATUS_STYLE.none;
                return (
                  <li
                    key={day.date}
                    className="flex justify-between items-center border border-quest-border px-2 py-1.5 text-[9px] font-pixel uppercase tracking-tighter"
                  >
                    <span className="text-quest-textDim">{formatDayLabel(day.date)}</span>
                    <span className={style.text}>
                      {STATUS_LABEL[day.status]}
                      {day.minutes > 0 ? ` · ${day.minutes} min` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="flex gap-2 mt-1">
          <button
            type="button"
            onClick={onEdit}
            className="btn-pixel-gold flex-1 text-xs py-3"
          >
            ✎ Editar
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirm(true)}
            className="btn-pixel-red flex-1 text-xs py-3"
          >
            🗑 Borrar
          </button>
        </div>

        {deleteConfirm && (
          <div className="mt-1 p-2 border border-quest-red bg-quest-red/10 text-xs font-pixel">
            <div className="mb-2">
              <p className="text-quest-textDim">
                ¿Seguro que quieres borrar este hábito?
                <span className=" text-quest-red"> Esta acción no se puede deshacer.</span>
              </p>
            </div>
            <div className="flex gap-2">
              <button
                ref={cancelDeleteRef}
                type="button"
                onClick={() => setDeleteConfirm(false)}
                className="btn-pixel-gray flex-1 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="btn-pixel-red flex-1 text-xs"
              >
                Sí, borrar
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>,
    document.body
  );
}
