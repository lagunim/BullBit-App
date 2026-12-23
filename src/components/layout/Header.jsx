/**
 * Header - Componente de encabezado principal de la aplicación
 * 
 * Muestra el logo y efectos activos.
 * Se mantiene fijo en la parte superior de la pantalla (sticky).
 * 
 * @component
 * @returns {JSX.Element} Barra de navegación superior con información del jugador
 */
import { useState } from "react";
import useGameStore from "../../store/gameStore.js";
import { supabase } from "../../lib/supabase.js";
import { findItemByEffect } from "../../lib/itemsCatalog.js";
import { useActiveEffects } from "../../utils/useActiveEffects.js";
import ActiveEffectModal from "../inventory/ActiveEffectModal.jsx";
import NotificationsModal from "../ui/NotificationsModal.jsx";
import { SynergyEffectButton } from "../progress/MultiplierIcons.jsx";

export default function Header({ onNavigate }) {
  const { activeEffects } = useActiveEffects();
  const catalog = useGameStore(s => s.itemsCatalog);
  const savedNotifications = useGameStore((s) => s.savedNotifications || []);
  const [selectedEffect, setSelectedEffect] = useState(null);
  const [showNotifications, setShowNotifications] = useState(false);

  const currentEffect = selectedEffect && activeEffects.find(e =>
    e.key === selectedEffect.key && e.targetHabitId === selectedEffect.targetHabitId
    && e.expiresAt === selectedEffect.expiresAt
  );
  const synergyEffect = activeEffects.find(e => e.key === 'synergy');
  const otherEffects = activeEffects.filter(e => e.key !== 'synergy');

  return (
    <header className="sticky top-0 z-[100] bg-quest-bg border-b-2 border-quest-border">
      {/* Title bar */}
      <div className="flex items-center justify-between gap-2 p-2 px-3 sm:px-4">
        <div className="flex items-center gap-2">
          <img
            src="/logo.png"
            alt="HabitQuest"
            className="w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 object-contain"
            style={{ imageRendering: 'pixelated' }}
          />
          <div className="text-[10px] sm:text-xs text-quest-green font-pixel tracking-widest drop-shadow-[0_0_8px_theme(colors.quest.green)] uppercase">
            Habit<span className="text-quest-gold">Quest</span>
          </div>
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:gap-6">
          {/* Sinergia visible también en móvil: el icono abre el panel de progreso. */}
          {synergyEffect && (
            <SynergyEffectButton
              effect={synergyEffect}
              onOpen={() => setSelectedEffect(synergyEffect)}
            />
          )}

          {/* Active effects (compact) */}
          <div className="hidden sm:flex gap-2 overflow-x-auto">
            {otherEffects.map((eff, i) => (
              <div key={i} className="tooltip-wrap relative">
                <button type="button"
                  onClick={() => setSelectedEffect(eff)}
                  className="flex items-center gap-1 whitespace-nowrap bg-quest-panel border border-quest-cyan px-1.5 py-0.5 text-[6px] text-quest-cyan cursor-pointer hover:bg-quest-cyan/20 transition-colors"
                >
                  <span>{findItemByEffect(catalog, eff)?.name ?? eff.itemName}</span>
                  {eff.usesRemaining != null && <span>· {eff.usesRemaining} usos</span>}
                </button>
              </div>
            ))}
          </div>

          {/* Notifications Button */}
          <button
            onClick={() => setShowNotifications(true)}
            className="btn-pixel-gray p-3 sm:p-1.5 relative"
            title="Notificaciones"
          >
            <span className="text-xs">🔔</span>
            {savedNotifications.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-quest-red text-white text-[8px] font-pixel px-1 rounded-full border border-quest-border">
                {savedNotifications.length}
              </span>
            )}
          </button>

          {/* Logout Button */}
          <button
            onClick={() => supabase.auth.signOut()}
            className="btn-pixel-red p-3 sm:p-1.5"
            title="Sal a menú principal"
          >
            <span className="text-xs">🚪</span>
          </button>
        </div>
      </div>

      {currentEffect && (
        <ActiveEffectModal effect={currentEffect} onClose={() => setSelectedEffect(null)} />
      )}

      {showNotifications && (
        <NotificationsModal
          onClose={() => setShowNotifications(false)}
          onNavigateTab={onNavigate}
        />
      )}
    </header>
  );
}
