/**
 * InventoryPanel - Panel de inventario y objetos del jugador
 * 
 * Gestiona el inventario del jugador mostrando:
 * - Efectos activos actualmente aplicados
 * - Objetos poseídos con su cantidad
 * - Catálogo completo de todos los objetos disponibles
 * 
 * Permite usar objetos que requieren seleccionar un hábito objetivo
 * (como potenciadores de multiplicador específicos).
 * 
 * @component
 * @returns {JSX.Element} Panel de inventario con objetos y efectos
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import useGameStore from '../../store/gameStore.js';
import { findItemByEffect, getAllItems, getItemById, RARITY_COLORS } from '../../lib/itemsCatalog.js';
import ActiveEffectModal from './ActiveEffectModal.jsx';
import { getEffectiveMultiplier, getHabitMultiplierCap, hasPermanentMultiplierGem } from '../../utils/gameLogic.js';
import { useActiveEffects } from '../../utils/useActiveEffects.js';
import { VOID_PRICES } from '../../data/items.js';

const TARGET_EFFECTS = ['mult_recovery', 'perm_base_mult', 'dynamic_mult_cap', 'phoenix_restore'];
const PAIR_ACTIONS = { fusion: 'Fusionar hábitos', mult_boost_two: 'Aplicar', copy_multiplier: 'Copiar' };

function eligibleTargets(key, habits, effects, source = null) {
  const base = h => h.multiplier ?? 1;
  const hasRoom = h => base(h) < getHabitMultiplierCap(h.id, effects, h.maxMultiplier ?? 3);
  const canCopy = (from, to) => from.id !== to.id && base(from) > base(to) && hasRoom(to);
  const activeKey = key === 'phoenix_restore' ? 'phoenix_bonus'
    : key === 'next_point_boost_target' ? key : key.replace(/_target$/, '');
  return habits.filter(h => {
    if ((key.endsWith('_target') || key === 'phoenix_restore')
      && effects.some(e => e.key === activeKey && e.targetHabitId === h.id)) return false;
    switch (key) {
      case 'mult_recovery':
      case 'mult_boost_two':
      case 'small_mult_boost_target': return hasRoom(h);
      case 'perm_base_mult': return base(h) === 3 && !hasPermanentMultiplierGem(h.id, effects);
      case 'phoenix_restore': return base(h) < 3;
      case 'dynamic_mult_cap': return base(h) < 3.4;
      case 'fusion': return !effects.some(e => e.key === 'fusion_degradation' && e.targetHabitId === h.id);
      case 'copy_multiplier': return source ? canCopy(source, h) : habits.some(to => canCopy(h, to));
      default: return true;
    }
  }).sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
}

function multiplierLabel(habit, effects) {
  const base = habit.multiplier ?? 1;
  const effective = getEffectiveMultiplier(habit, effects);
  return `Base ×${base.toFixed(1)}${effective !== base ? ` · Actual ×${effective.toFixed(1)}` : ''}`;
}

export default function InventoryPanel() {
  const inventory = useGameStore(s => s.inventory ?? []);
  const { activeEffects } = useActiveEffects();
  const useItem = useGameStore(s => s.useItem);
  const habits = useGameStore(s => s.habits ?? []);
  const itemsCatalog = useGameStore(s => s.itemsCatalog ?? {});
  const pushNotification = useGameStore(s => s._pushNotification);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [pendingTargetItem, setPendingTargetItem] = useState(null);
  const [pendingMultiSelectItem, setPendingMultiSelectItem] = useState(null);
  const [selectedHabits, setSelectedHabits] = useState([]);
  const [confirmedHabit, setConfirmedHabit] = useState(null);
  const [confirmedQuantity, setConfirmedQuantity] = useState(null);

  /** Agrupa por nombre visible (itemName o key) para un solo chip por tipo de objeto */
  const groupedActiveEffects = (() => {
    const map = new Map();
    for (const eff of activeEffects) {
      const label = findItemByEffect(itemsCatalog, eff)?.name ?? eff.itemName ?? eff.key;
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(eff);
    }
    return [...map.entries()].map(([displayName, instances]) => {
      const expirations = instances
        .map(e => e.expiresAt)
        .filter(Boolean)
        .map(iso => new Date(iso).toDateString());
      const uniqueExp = [...new Set(expirations)];
      let expiryLine = null;
      if (uniqueExp.length === 1) {
        const iso = instances.find(e => e.expiresAt)?.expiresAt;
        expiryLine = `Expira: ${new Date(iso).toLocaleDateString('es-ES')}`;
      } else if (uniqueExp.length > 1) {
        expiryLine = 'Varias fechas de expiración';
      }
      return {
        id: `${displayName}__${instances[0]?.key ?? ''}`,
        displayName,
        instances,
        count: instances.length,
        expiryLine,
      };
    });
  })();

  const selectedGroup = groupedActiveEffects.find(group => group.id === selectedGroupId);
  const allItems = getAllItems(itemsCatalog).sort((a, b) => {
    const invA = inventory.find(i => i.itemId === a.id);
    const invB = inventory.find(i => i.itemId === b.id);
    const qtyA = invA?.qty ?? 0;
    const qtyB = invB?.qty ?? 0;
    // Ordena: primero los que tienen cantidad > 0
    if (qtyA > 0 && qtyB === 0) return -1;
    if (qtyA === 0 && qtyB > 0) return 1;
    return 0;
  });

  // Items que requieren seleccionar cantidad (no hábito)
  const quantitySelectEffects = ['void_exchange'];

  const [pendingQuantityItem, setPendingQuantityItem] = useState(null);

  // Maneja el uso de un objeto del inventario
  // Algunos objetos requieren seleccionar un hábito objetivo primero
  function handleUse(itemId) {
    const item = getItemById(itemsCatalog, itemId);
    // Si el efecto requiere cantidad (Piedra del Vacío)
    if (quantitySelectEffects.includes(item?.effectKey)) {
      const invEntry = inventory.find(i => i.itemId === itemId);
      const qty = invEntry?.qty ?? 0;

      const options = Object.entries(VOID_PRICES)
        .filter(([, cost]) => qty >= cost)
        .map(([rarity, cost]) => ({ qty: cost, label: `${cost} piedras`, rarity }));

      if (options.length === 0) {
        pushNotification?.('item', `Necesitas al menos ${VOID_PRICES.common} Piedras del Vacío.`);
        return;
      }

      setPendingQuantityItem({
        itemId,
        name: item?.name ?? 'Objeto',
        icon: item?.icon ?? '🕳️',
        effectKey: item?.effectKey,
        desc: item?.desc ?? 'Descripción no disponible',
        options,
        availableQty: qty
      });
      return;
    }

    if (PAIR_ACTIONS[item?.effectKey]) {
      const mirror = item.effectKey === 'copy_multiplier';
      if (eligibleTargets(item.effectKey, habits, activeEffects).length < (mirror ? 1 : 2)) {
        pushNotification?.('item', mirror ? 'No hay un destino que pueda mejorar con la copia.'
          : item.effectKey === 'fusion' ? 'Necesitas dos hábitos sin fusión activa.'
            : 'Necesitas dos hábitos con margen en su multiplicador.');
        return;
      }
      setPendingMultiSelectItem({
        itemId,
        name: item?.name ?? 'Objeto',
        icon: item?.icon ?? '🧪',
        effectKey: item?.effectKey,
        desc: item?.desc ?? 'Descripción no disponible',
        requiredCount: 2,
        buttonText: PAIR_ACTIONS[item.effectKey]
      });
      setSelectedHabits([]);
      return;
    }

    // Si el efecto requiere un objetivo (hábito específico)
    if (TARGET_EFFECTS.includes(item?.effectKey) || item?.effectKey?.endsWith('_target')) {
      if (!eligibleTargets(item.effectKey, habits, activeEffects).length) {
        const messages = {
          perm_base_mult: 'Necesitas un hábito con base ×3 y sin gema activa.',
          phoenix_restore: 'Necesitas un hábito con base inferior a ×3 y sin Fénix activo.',
          mult_recovery: 'Ningún hábito tiene margen en su multiplicador.',
          small_mult_boost_target: 'Necesitas un hábito con margen y sin semilla activa.',
          dynamic_mult_cap: 'Necesitas un hábito con base inferior a ×3,4.',
        };
        pushNotification?.('item', !habits.length ? 'No tienes hábitos disponibles.'
          : messages[item.effectKey] ?? 'Este efecto ya está activo en todos tus hábitos.');
        return;
      }
      // Abre el modal de selección de hábito
      setPendingTargetItem({
        itemId,
        name: item?.name ?? 'Objeto',
        icon: item?.icon ?? '🔮',
        effectKey: item?.effectKey,
        desc: item?.desc ?? 'Descripción no disponible'
      });
      return;
    }
    // Uso directo del objeto
    useItem(itemId);
  }

  const pending = pendingTargetItem ?? pendingMultiSelectItem;
  const isMirror = pending?.effectKey === 'copy_multiplier';
  const source = isMirror && habits.find(h => h.id === selectedHabits[0]);
  const eligibleHabits = pending ? eligibleTargets(pending.effectKey, habits, activeEffects, source) : [];
  const canConfirmPair = selectedHabits.length === 2 && (!isMirror || source)
    && selectedHabits.every(id => id === source?.id || eligibleHabits.some(h => h.id === id));

  function handleSelectHabit(habitId) {
    if (!pendingTargetItem) return;
    const habit = habits.find(h => h.id === habitId);
    setConfirmedHabit({
      itemId: pendingTargetItem.itemId,
      itemName: pendingTargetItem.name,
      itemIcon: pendingTargetItem.icon,
      effectKey: pendingTargetItem.effectKey,
      habitId,
      habitName: habit?.name ?? 'Hábito',
      habitEmoji: habit?.emoji ?? '📝',
      multiplierLabel: multiplierLabel(habit, activeEffects)
    });
  }

  function handleConfirmHabit() {
    if (!confirmedHabit) return;
    useItem(confirmedHabit.itemId, confirmedHabit.habitId);
    setPendingTargetItem(null);
    setConfirmedHabit(null);
  }

  function handleCancelConfirmHabit() {
    setConfirmedHabit(null);
  }

  function handleSelectQuantity(qty) {
    if (!pendingQuantityItem) return;
    const selectedOption = pendingQuantityItem.options.find(opt => opt.qty === qty);
    setConfirmedQuantity({
      itemId: pendingQuantityItem.itemId,
      itemName: pendingQuantityItem.name,
      itemIcon: pendingQuantityItem.icon,
      effectKey: pendingQuantityItem.effectKey,
      qty,
      rarity: selectedOption?.rarity ?? 'common'
    });
  }

  function handleConfirmQuantity() {
    if (!confirmedQuantity) return;
    useItem(confirmedQuantity.itemId, null, confirmedQuantity.qty);
    setPendingQuantityItem(null);
    setConfirmedQuantity(null);
  }

  function handleCancelConfirmQuantity() {
    setConfirmedQuantity(null);
  }

  function handleHabitToggle(habitId) {
    setSelectedHabits(prev => {
      if (prev.includes(habitId)) {
        return prev.filter(id => id !== habitId);
      } else if (prev.length < (pendingMultiSelectItem?.requiredCount || 2)) {
        return [...prev, habitId];
      }
      return prev;
    });
  }

  function handleConfirmMultiSelect() {
    if (!pendingMultiSelectItem || !canConfirmPair) return;
    useItem(pendingMultiSelectItem.itemId, selectedHabits);
    setPendingMultiSelectItem(null);
    setSelectedHabits([]);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-quest-border pb-3">
        <div className="text-xs text-quest-cyan font-pixel mb-2 tracking-widest uppercase">🎒 Inventario</div>
        <div className="text-[8px] text-quest-textDim leading-relaxed uppercase">
          Consigue objetos desbloqueando logros. Úsalos para ganar más puntos y mejorar multiplicadores.
        </div>
      </div>

      {/* Active effects */}
      {groupedActiveEffects.length > 0 && (
        <div className="anim-fade-in">
          <div className="text-xs text-quest-gold font-pixel mb-3 flex items-center gap-2">
            <h2 className='text-[10px] sm:text-xs font-pixel uppercase'>
              <span className="animate-pulse">★</span> EFECTOS ACTIVOS
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {groupedActiveEffects.map((group) => (
              <button type="button"
                key={group.id}
                onClick={() => setSelectedGroupId(group.id)}
                className="bg-quest-panel/50 border-2 border-quest-gold px-3 py-2 shadow-[2px_2px_0_theme(colors.quest.goldDark)] text-quest-gold text-[7px] font-pixel flex items-center gap-3 cursor-pointer hover:bg-quest-gold/10 transition-colors"
              >
                <span>{findItemByEffect(itemsCatalog, group.instances[0])?.icon ?? '◆'}</span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="mb-1 uppercase text-[8px] flex items-center gap-2 flex-wrap">
                    <span className="break-words">{group.displayName}</span>
                    {group.count > 1 && (
                      <span className="shrink-0 text-[6px] px-1 py-0.5 border border-quest-gold/80 bg-quest-gold/15 rounded">
                        ×{group.count}
                      </span>
                    )}
                  </span>
                  {group.count === 1 && group.instances[0].usesRemaining != null && (
                    <span className="block text-quest-cyan">Usos restantes: {group.instances[0].usesRemaining}</span>
                  )}
                  {group.expiryLine && (
                    <span className="text-quest-textMuted text-[6px]">
                      {group.expiryLine}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Inventory grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <h2 className='text-[10px] sm:text-xs font-pixel text-quest-purple uppercase flex items-center gap-2'>
          <span className="animate-pulse">💎</span> Objetos
        </h2>
        {allItems.map(item => {
          const invEntry = inventory.find(i => i.itemId === item.id);
          const qty = invEntry?.qty ?? 0;
          const owned = qty > 0;
          const rarity = RARITY_COLORS[item.rarity];

          return (
            <div key={item.id} className={`card-pixel transition-all duration-300 ${owned ? 'border-quest-borderLight opacity-100' : 'opacity-30 grayscale saturate-50'
              }`}>
              {/* Qty badge with limit */}
              {owned && (
                <div className={`absolute -top-3 -right-3 z-10 h-6 px-1.5 bg-quest-bg border-2 font-pixel text-[9px] flex items-center justify-center shadow-pixel-sm ${
                  qty >= (item.maxStack ?? 99) * 0.8
                    ? 'border-quest-gold text-quest-gold'
                    : 'border-quest-cyan text-quest-cyan'
                }`}>
                  {qty}/{(item.maxStack ?? 99)}
                </div>
              )}

              <div className="flex items-center gap-4 mb-3">
                <div className="text-3xl drop-shadow-[0_0_8px_rgba(0,0,0,0.5)]">{item.icon}</div>
                <div className="min-w-0">
                  <div className={`text-xs font-pixel mb-1 break-words ${owned ? 'text-quest-text' : 'text-quest-textMuted'}`}>
                    {item.name}
                  </div>
                  <div className="inline-block text-[6px] px-1.5 py-0.5 border uppercase tracking-wider font-bold"
                    style={{ borderColor: rarity.color, color: rarity.color, background: `${rarity.color}11` }}>
                    {rarity.label}
                  </div>
                </div>
              </div>

              <div className="text-[8px] text-quest-textDim leading-relaxed min-h-[30px] mb-3 uppercase">
                {item.desc}
              </div>

              {owned ? (
                <button
                  onClick={() => handleUse(item.id)}
                  className="btn-pixel-cyan w-full text-[8px] font-pixel bg-quest-cyan/10 border-quest-cyan text-white hover:bg-quest-cyan py-2"
                >
                  ▶ ACTIVAR
                </button>
              ) : (
                <div className="text-[5px] text-quest-textMuted text-center font-pixel border border-dashed border-quest-border py-1">
                  BLOQUEADO
                </div>
              )}
            </div>
          );
        })}
      </div>

      {pendingTargetItem && createPortal(
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-[12000] p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setPendingTargetItem(null); }}
        >
          <div className="card-pixel w-full max-w-[520px] max-h-[90dvh] overflow-y-auto bg-quest-bg border border-quest-border relative p-5">
            <div className="flex justify-between items-center mb-4">
              <div>
                <div className="text-xs text-quest-cyan uppercase font-pixel tracking-widest">
                  {pendingTargetItem.icon} {pendingTargetItem.name}
                </div>
                <div className="text-[10px] text-quest-textDim font-pixel uppercase">
                  {pendingTargetItem.desc}
                </div>
              </div>
              <button
                onClick={() => setPendingTargetItem(null)}
                className="btn-pixel-gray py-1 px-3 text-[10px]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 max-h-[320px] overflow-y-auto">
              {eligibleHabits.map(habit => {
                const hasGem = hasPermanentMultiplierGem(habit.id, activeEffects);
                return (
                  <button
                    key={habit.id}
                    onClick={() => handleSelectHabit(habit.id)}
                    className="w-full flex items-center gap-3 p-3 border border-quest-border text-left text-[10px] font-pixel uppercase rounded-md hover:border-quest-cyan hover:bg-quest-cyan/5 transition-colors"
                  >
                    <span className="text-xl">{habit.emoji}</span>
                    <div className="flex-1 truncate">
                      <div className="truncate text-quest-text">{habit.name}</div>
                      <div className="text-[8px] text-quest-textDim flex items-center gap-1">
                        {hasGem && <span title="Gema del Multiplicador activa">💠</span>}
                        <span>{multiplierLabel(habit, activeEffects)}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => setPendingTargetItem(null)}
                className="btn-pixel-gray text-[8px] py-2 uppercase"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {pendingQuantityItem && createPortal(
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-[12000] p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setPendingQuantityItem(null); }}
        >
          <div className="card-pixel w-full max-w-[420px] bg-quest-bg border border-quest-border relative p-5">
            <div className="flex justify-between items-center mb-4">
              <div>
                <div className="text-xs text-quest-purple uppercase font-pixel tracking-widest">
                  {pendingQuantityItem.icon} {pendingQuantityItem.name}
                </div>
                <div className="text-[10px] text-quest-textDim font-pixel uppercase">
                  {pendingQuantityItem.desc}
                </div>
                <div className="text-[8px] text-quest-cyan mt-1">
                  Disponibles: {pendingQuantityItem.availableQty}
                </div>
              </div>
              <button
                onClick={() => setPendingQuantityItem(null)}
                className="btn-pixel-gray py-1 px-3 text-[10px]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              {pendingQuantityItem.options.map(opt => (
                <button
                  key={opt.qty}
                  onClick={() => handleSelectQuantity(opt.qty)}
                  className="w-full flex items-center justify-between p-4 border border-quest-border text-left text-[10px] font-pixel uppercase rounded-md hover:border-quest-cyan hover:bg-quest-cyan/5 transition-colors"
                >
                  <span className="text-quest-text">{opt.label}</span>
                  <span
                    className="text-[8px] px-2 py-1 border uppercase"
                    style={{
                      borderColor: RARITY_COLORS[opt.rarity]?.color ?? '#fff',
                      color: RARITY_COLORS[opt.rarity]?.color ?? '#fff'
                    }}
                  >
                    {RARITY_COLORS[opt.rarity]?.label ?? opt.rarity}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => setPendingQuantityItem(null)}
                className="btn-pixel-gray text-[8px] py-2 uppercase"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {pendingMultiSelectItem && createPortal(
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-[12000] p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setPendingMultiSelectItem(null); }}
        >
          <div className="card-pixel w-full max-w-[520px] max-h-[90dvh] overflow-y-auto bg-quest-bg border border-quest-border relative p-5">
            <div className="flex justify-between items-center mb-4">
              <div>
                <div className="text-xs text-quest-cyan uppercase font-pixel tracking-widest">
                  {pendingMultiSelectItem.icon} {pendingMultiSelectItem.name}
                </div>
                <div className="text-[10px] text-quest-textDim font-pixel uppercase">
                  {pendingMultiSelectItem.desc}
                </div>
                <div className="text-[8px] text-quest-cyan mt-1 uppercase font-pixel">
                  {isMirror ? (source ? '2. Elige el destino' : '1. Elige el origen')
                    : `Seleccionados: ${selectedHabits.length}/${pendingMultiSelectItem.requiredCount}`}
                </div>
              </div>
              <button
                onClick={() => setPendingMultiSelectItem(null)}
                className="btn-pixel-gray py-1 px-3 text-[10px]"
              >
                ✕
              </button>
            </div>

            {source && (
              <button type="button" onClick={() => setSelectedHabits([])} className="mb-3 text-xs text-quest-gold">
                Origen: {source.name} (×{(source.multiplier ?? 1).toFixed(1)}) · Cambiar
              </button>
            )}
            <fieldset className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              <legend className="sr-only">{isMirror ? (source ? 'Destino' : 'Origen') : 'Elige dos hábitos'}</legend>
              {eligibleHabits.map(habit => {
                  const isSelected = selectedHabits.includes(habit.id);
                  const hasGem = hasPermanentMultiplierGem(habit.id, activeEffects);

                  return (
                    <label
                      key={habit.id}
                      className={`w-full flex items-center gap-3 p-3 border text-left text-[10px] font-pixel uppercase rounded-md cursor-pointer transition-all ${isSelected ? 'border-quest-cyan bg-quest-cyan/10 ring-1 ring-quest-cyan/30' : 'border-quest-border hover:border-quest-cyan/50 hover:bg-quest-cyan/5'
                        }`}
                    >
                      <input
                        type={isMirror ? 'radio' : 'checkbox'}
                        name="habitTargets"
                        checked={isSelected}
                        onChange={() => isMirror
                          ? setSelectedHabits(source ? [source.id, habit.id] : [habit.id])
                          : handleHabitToggle(habit.id)}
                        disabled={!isMirror && !isSelected && selectedHabits.length >= pendingMultiSelectItem.requiredCount}
                        className="w-4 h-4 rounded-sm border-quest-border bg-quest-bg text-quest-cyan focus:ring-quest-cyan focus:ring-offset-0 cursor-pointer accent-quest-cyan"
                      />
                      <span className="text-xl">{habit.emoji}</span>
                      <div className="flex-1 truncate">
                        <div className="truncate text-quest-text">{habit.name}</div>
                        <div className="text-[8px] text-quest-textDim flex items-center gap-1">
                          {hasGem && <span title="Gema del Multiplicador activa">💠</span>}
                          <span>{multiplierLabel(habit, activeEffects)}</span>
                        </div>
                      </div>
                    </label>
                  );
                })}
            </fieldset>

            <div className="flex justify-between items-center mt-5">
              <button
                onClick={() => setPendingMultiSelectItem(null)}
                className="btn-pixel-gray text-[8px] py-2 px-4 uppercase"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmMultiSelect}
                disabled={!canConfirmPair}
                className="btn-pixel-cyan text-[8px] py-2 px-6 uppercase disabled:opacity-50 disabled:cursor-not-allowed shadow-pixel-sm"
              >
                {pendingMultiSelectItem.buttonText || 'CONFIRMAR'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {selectedGroup && (
        <ActiveEffectModal effect={{ ...selectedGroup.instances[0], effectInstances: selectedGroup.instances }}
          onClose={() => setSelectedGroupId(null)} />
      )}

      {confirmedHabit && createPortal(
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-[13000] p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) handleCancelConfirmHabit(); }}
        >
          <div className="card-pixel w-full max-w-[420px] bg-quest-bg border border-quest-border relative p-5">
            <div className="text-center mb-5">
              <div className="text-3xl mb-2">⚠️</div>
              <div className="text-xs text-quest-cyan uppercase font-pixel tracking-widest">
                Confirmar uso
              </div>
            </div>

            <div className="bg-quest-panel/30 border border-quest-border p-4 mb-5">
              <div className="flex items-center gap-3 mb-3">
                <span className="text-2xl">{confirmedHabit.itemIcon}</span>
                <div>
                  <div className="text-[10px] text-quest-textDim uppercase font-pixel">Objeto</div>
                  <div className="text-xs text-quest-text font-pixel">{confirmedHabit.itemName}</div>
                </div>
              </div>
              <div className="h-px bg-quest-border my-3"></div>
              <div className="flex items-center gap-3">
                <span className="text-2xl">{confirmedHabit.habitEmoji}</span>
                <div>
                  <div className="text-[10px] text-quest-textDim uppercase font-pixel">Hábito seleccionado</div>
                  <div className="text-xs text-quest-text font-pixel">{confirmedHabit.habitName}</div>
                  <div className="text-[8px] text-quest-cyan">{confirmedHabit.multiplierLabel}</div>
                </div>
              </div>
            </div>

            <div className="text-[9px] text-quest-textDim text-center mb-5 font-pixel uppercase">
              ¿Estás seguro de usar este objeto en el hábito seleccionado?
            </div>

            <div className="flex justify-between items-center">
              <button
                onClick={handleCancelConfirmHabit}
                className="btn-pixel-gray text-[8px] py-2 px-4 uppercase"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmHabit}
                className="btn-pixel-cyan text-[8px] py-2 px-6 uppercase shadow-pixel-sm"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {confirmedQuantity && createPortal(
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-[13000] p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) handleCancelConfirmQuantity(); }}
        >
          <div className="card-pixel w-full max-w-[420px] bg-quest-bg border border-quest-border relative p-5">
            <div className="text-center mb-5">
              <div className="text-3xl mb-2">⚠️</div>
              <div className="text-xs text-quest-purple uppercase font-pixel tracking-widest">
                Confirmar intercambio
              </div>
            </div>

            <div className="bg-quest-panel/30 border border-quest-border p-4 mb-5">
              <div className="flex items-center gap-3 mb-3">
                <span className="text-2xl">{confirmedQuantity.itemIcon}</span>
                <div>
                  <div className="text-[10px] text-quest-textDim uppercase font-pixel">Objeto</div>
                  <div className="text-xs text-quest-text font-pixel">{confirmedQuantity.itemName}</div>
                </div>
              </div>
              <div className="h-px bg-quest-border my-3"></div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-quest-textDim uppercase font-pixel">Cantidad a intercambiar</div>
                  <div className="text-lg text-quest-text font-pixel">{confirmedQuantity.qty} Piedras</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-quest-textDim uppercase font-pixel">Obtendrás</div>
                  <div 
                    className="text-lg font-pixel"
                    style={{ color: RARITY_COLORS[confirmedQuantity.rarity]?.color ?? '#fff' }}
                  >
                    {RARITY_COLORS[confirmedQuantity.rarity]?.label ?? confirmedQuantity.rarity}
                  </div>
                </div>
              </div>
            </div>

            <div className="text-[9px] text-quest-textDim text-center mb-5 font-pixel uppercase">
              ¿Confirmas este intercambio? Las piedras serán consumidas.
            </div>

            <div className="flex justify-between items-center">
              <button
                onClick={handleCancelConfirmQuantity}
                className="btn-pixel-gray text-[8px] py-2 px-4 uppercase"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmQuantity}
                className="btn-pixel-cyan text-[8px] py-2 px-6 uppercase shadow-pixel-sm"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
