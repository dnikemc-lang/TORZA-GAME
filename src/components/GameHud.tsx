import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Pause, RotateCcw, Gamepad2 } from 'lucide-react';
import { DIFFICULTY_CONFIGS } from '../game/chapters';
import type { HudSnapshot, VirtualInputState } from '../game/types';
import { VirtualGamepad } from './VirtualGamepad';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  showVirtualPad: boolean;
  onToggleVirtualPad: () => void;
  isMobileViewport: boolean;
  virtualInputRef: React.MutableRefObject<VirtualInputState>;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onToggleMute,
  onPause,
  onRestart,
  showVirtualPad,
  onToggleVirtualPad,
  isMobileViewport,
  virtualInputRef,
}) => {
  const hpPct = Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const stamPct = Math.max(0, Math.min(100, (hud.playerStamina / Math.max(1, hud.playerMaxStamina)) * 100));
  const bossPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));

  const [ghostHpPct, setGhostHpPct] = useState(hpPct);
  useEffect(() => {
    const t = window.setTimeout(() => setGhostHpPct(hpPct), 260);
    return () => window.clearTimeout(t);
  }, [hpPct]);

  const lowHp = hpPct > 0 && hpPct <= 30;

  return (
    <>
      {/* Low HP peripheral vignette */}
      {lowHp && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-10 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 90px rgba(185, 28, 28, 0.55)',
          }}
        />
      )}

      <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
        {/* Top Row: 3 compact corner/edge clusters */}
        <div className="flex items-start justify-between gap-3">
          {/* Top-Left: Kwadjo Vitality & Stamina */}
          <div className="w-44 sm:w-64 bg-[#140e0a]/90 border border-[#543d29] rounded-md px-2.5 sm:px-3 py-2 sm:py-2.5 shadow-lg">
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <span className="font-display text-xs sm:text-sm font-bold text-[#f7efe2] tracking-wide">
                KWADJO
              </span>
              <span className="font-mono-tabular text-xs text-[#e5d8c5]">
                {hud.playerHp} / {hud.playerMaxHp}
              </span>
            </div>

            {/* HP Bar with delayed damage ghost */}
            <div className="relative h-2.5 w-full bg-[#2a1d15] rounded-sm overflow-hidden border border-[#3f2c1e]">
              <div
                className="absolute inset-y-0 left-0 bg-[#f59e0b]/80 transition-all duration-300"
                style={{ width: `${ghostHpPct}%` }}
              />
              <div
                className={`absolute inset-y-0 left-0 transition-all duration-100 ${
                  lowHp ? 'bg-[#ef4444]' : 'bg-[#c83e2b]'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>

            {/* Stamina Bar */}
            <div className="mt-1.5 h-1.5 w-full bg-[#241a13] rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#e3a841] transition-all duration-75"
                style={{ width: `${stamPct}%` }}
              />
            </div>

            {/* Difficulty & Combo readout (unboxed typography) */}
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#cbbba6]">
              <span>{DIFFICULTY_CONFIGS[hud.difficulty].label}</span>
              <span className="font-mono-tabular text-[#f5c45e]">
                {hud.comboCount > 1 ? `${hud.comboCount}x Combo` : `Score ${hud.score}`}
              </span>
            </div>
          </div>

          {/* Top-Center: Chapter Progress & Boss Bar */}
          <div className="hidden md:flex flex-col items-center gap-1.5 max-w-md flex-1">
            <div className="bg-[#140e0a]/90 border border-[#543d29] rounded-md px-4 py-1.5 text-center shadow-lg">
              <div className="font-display text-xs font-bold text-[#f5c45e] tracking-wider uppercase">
                Chapitre {hud.chapterNumber} / 10 · {hud.chapterTitle}
              </div>
              <div className="text-[11px] text-[#d6c9b8] font-mono-tabular">
                {hud.bossActive
                  ? `Chef Bandit : ${hud.bossName}`
                  : `Vague ${hud.waveIndex + 1}/${hud.totalWaves} · Bandits restants : ${hud.enemiesAlive}`}
              </div>
            </div>

            {hud.bossActive && (
              <div className="w-80 bg-[#140e0a]/95 border border-[#b45309] rounded-md px-3 py-2 shadow-xl">
                <div className="flex items-baseline justify-between text-xs mb-1">
                  <span className="font-display font-bold text-[#fde68a]">
                    {hud.bossName}
                  </span>
                  <span className="text-[11px] text-[#d6c9b8]">{hud.bossTitle}</span>
                </div>
                <div className="h-2.5 w-full bg-[#2a1512] rounded-sm overflow-hidden border border-[#5c251c]">
                  <div
                    className="h-full bg-[#dc2626] transition-all duration-150"
                    style={{ width: `${bossPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Top-Right: Utility Controls */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            {!isMobileViewport && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleVirtualPad();
                }}
                aria-label="Afficher ou masquer la manette tactile"
                title="Manette tactile"
                className={`w-10 h-10 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                  showVirtualPad
                    ? 'bg-[#b45309] border-[#fbbf24] text-white'
                    : 'bg-[#140e0a]/90 border-[#543d29] text-[#e5d8c5] hover:border-[#d4a13c]'
                }`}
              >
                <Gamepad2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Activer le son' : 'Couper le son'}
              className="w-10 h-10 rounded-md bg-[#140e0a]/90 border border-[#543d29] text-[#e5d8c5] hover:border-[#d4a13c] flex items-center justify-center cursor-pointer transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              aria-label="Recommencer le chapitre"
              className="w-10 h-10 rounded-md bg-[#140e0a]/90 border border-[#543d29] text-[#e5d8c5] hover:border-[#d4a13c] flex items-center justify-center cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause"
              className="w-10 h-10 rounded-md bg-[#140e0a]/90 border border-[#543d29] text-[#e5d8c5] hover:border-[#d4a13c] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Compact Boss/Chapter Strip */}
        <div className="md:hidden flex flex-col items-center gap-1 mt-1">
          <div className="bg-[#140e0a]/90 border border-[#543d29] rounded px-3 py-1 text-[11px] font-display text-[#f5c45e]">
            Ch. {hud.chapterNumber}/10 · {hud.bossActive ? hud.bossName : `Bandits : ${hud.enemiesAlive}`}
          </div>
          {hud.bossActive && (
            <div className="w-56 h-2 bg-[#2a1512] rounded-sm overflow-hidden border border-[#b45309]">
              <div
                className="h-full bg-[#dc2626] transition-all duration-150"
                style={{ width: `${bossPct}%` }}
              />
            </div>
          )}
        </div>

        {/* Upper-Third Transient Announcement (keeps center playfield unobstructed) */}
        <div className="mt-3 sm:mt-4 mb-auto flex flex-col items-center justify-start pointer-events-none">
          {hud.announcement && (
            <div className="px-4 py-1.5 rounded-md bg-[#120b07]/90 border border-[#d4a13c] font-display text-sm sm:text-lg font-bold text-[#fde68a] tracking-wide shadow-xl text-center">
              {hud.announcement}
            </div>
          )}
        </div>

        {/* Bottom spacer or desktop hint */}
        {!showVirtualPad && (
          <div className="hidden md:block text-center text-[11px] text-[#cbbba6] hud-text-stroke">
            ZQSD / Flèches Déplacer · J / Clic Coup · K / Maj Frappe Lourde · F Parade · Espace Esquive · P Pause
          </div>
        )}
      </div>

      {/* Virtual Gamepad (auto-enabled on mobile/touch or toggled on desktop) */}
      {showVirtualPad && <VirtualGamepad virtualInputRef={virtualInputRef} />}
    </>
  );
};
