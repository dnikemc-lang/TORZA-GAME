import React from 'react';
import { CHAPTERS, DIFFICULTY_CONFIGS } from '../game/chapters';
import type { DifficultyId } from '../game/types';

interface TitleScreenProps {
  selectedDifficulty: DifficultyId;
  onSelectDifficulty: (d: DifficultyId) => void;
  selectedChapterIdx: number;
  highestUnlockedChapter: number;
  onSelectChapter: (idx: number) => void;
  onStart: () => void;
  isMobileViewport: boolean;
}

const DIFFICULTIES: DifficultyId[] = ['recrue', 'commando', 'veteran'];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedDifficulty,
  onSelectDifficulty,
  selectedChapterIdx,
  highestUnlockedChapter,
  onSelectChapter,
  onStart,
  isMobileViewport,
}) => {
  const activeDiff = DIFFICULTY_CONFIGS[selectedDifficulty];
  const activeChapter = CHAPTERS[selectedChapterIdx];

  return (
    <div className="fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-8 lg:p-10 pointer-events-none bg-gradient-to-r from-[#0d0907]/90 via-[#0d0907]/62 to-transparent">
      {/* Main Left-Column Composition keeping right side open for 3D Kwadjo showcase */}
      <div className="w-full max-w-xl flex flex-col gap-4 sm:gap-5 pointer-events-auto my-auto">
        {/* Custom SVG Warrior Crest & Title Lockup */}
        <div className="flex items-start gap-3.5">
          <svg
            viewBox="0 0 64 64"
            className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 mt-1"
            aria-hidden="true"
          >
            <polygon
              points="32,3 58,18 58,46 32,61 6,46 6,18"
              fill="#1b120d"
              stroke="#d4a13c"
              strokeWidth="2.5"
            />
            <path
              d="M32 11 L36 39 L32 45 L28 39 Z"
              fill="#f3e8d2"
              stroke="#78350f"
              strokeWidth="1.2"
            />
            <rect x="21" y="38" width="22" height="4" rx="1.5" fill="#d4a13c" />
            <rect x="30" y="42" width="4" height="10" rx="1" fill="#8b4513" />
            <circle cx="32" cy="53" r="3" fill="#d4a13c" />
          </svg>
          <div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#f7efe2] leading-none text-balance">
              KWADJO
            </h1>
            <p className="font-display text-sm sm:text-lg font-semibold tracking-wider text-[#e3a841] mt-1">
              L’Ombre des Pandals
            </p>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-[#d6c9b8] leading-relaxed max-w-lg">
          Le clan des Pandals a rasé votre village et pillé ses richesses. Frayez-vous un chemin à l’épée sur 10 chapitres jusqu’à <strong className="text-[#f5c45e] font-semibold">Atamaro</strong> pour reprendre le trésor des ancêtres.
        </p>

        {/* Difficulty Selector */}
        <section aria-label="Niveau de difficulté" className="flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 text-xs text-[#b8a792]">
            <span className="font-semibold tracking-wide uppercase whitespace-nowrap shrink-0">
              Niveau de combat
            </span>
            <span className="text-[#e3a841] font-medium truncate">
              {activeDiff.subtitle}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {DIFFICULTIES.map((diffId) => {
              const cfg = DIFFICULTY_CONFIGS[diffId];
              const isSelected = diffId === selectedDifficulty;
              return (
                <button
                  key={diffId}
                  type="button"
                  onClick={() => onSelectDifficulty(diffId)}
                  aria-pressed={isSelected}
                  className={`px-3 py-2.5 rounded-md text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-[#b45309] border-[#f5c45e] text-[#fff8eb]'
                      : 'bg-[#19120e]/95 border-[#453224] text-[#cbbba6] hover:border-[#8f683a] hover:text-[#f7efe2]'
                  }`}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* 10-Chapter Selector */}
        <section aria-label="Sélection du chapitre" className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-[#b8a792]">
            <span className="font-semibold tracking-wide uppercase">
              Chapitre {activeChapter.id} / 10 · {activeChapter.title}
            </span>
            <span className="text-[#d6c9b8] hidden sm:inline">
              Chef : {activeChapter.bossName}
            </span>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {CHAPTERS.map((ch, idx) => {
              const locked = ch.id > highestUnlockedChapter;
              const isSelected = idx === selectedChapterIdx;
              return (
                <button
                  key={ch.id}
                  type="button"
                  disabled={locked}
                  onClick={() => onSelectChapter(idx)}
                  aria-label={`Chapitre ${ch.id} : ${ch.title}${locked ? ' (Verrouillé)' : ''}`}
                  aria-pressed={isSelected}
                  className={`h-10 rounded border font-mono-tabular text-xs font-bold transition-colors flex flex-col items-center justify-center ${
                    locked
                      ? 'bg-[#140e0b]/70 border-[#2b2018] text-[#5e4d3d] cursor-not-allowed'
                      : isSelected
                        ? 'bg-[#d97706] border-[#fde68a] text-[#140c06] cursor-pointer'
                        : 'bg-[#1b1410]/90 border-[#453224] text-[#e5d8c5] hover:border-[#d4a13c] cursor-pointer'
                  }`}
                >
                  <span>{ch.id}</span>
                  {ch.isFinalChapter && (
                    <span className="text-[9px] leading-none opacity-85">BOSS</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#b8a792] truncate">
            {activeChapter.location} — {activeChapter.subtitle}
          </p>
        </section>

        {/* Primary CTA */}
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-7 py-3.5 rounded-md bg-[#d97706] hover:bg-[#ea8c15] active:scale-[0.99] text-[#120b06] font-display font-extrabold text-sm sm:text-base tracking-wider uppercase border border-[#fcd34d] shadow-lg transition-all cursor-pointer whitespace-nowrap"
          >
            Combattre — Chapitre {activeChapter.id}
          </button>
        </div>
      </div>

      {/* Bottom Safe-Margin Control Hint */}
      <div className="w-full text-[11px] sm:text-xs text-[#a69580] hud-text-stroke truncate">
        {isMobileViewport
          ? 'Mobile : Joystick virtuel à gauche · Boutons d’épée, parade et esquive à droite'
          : 'Clavier : ZQSD / Flèches Déplacer · J / Clic Attaque · K / Maj Frappe Lourde · F Parade · Espace Esquive · P Pause'}
      </div>
    </div>
  );
};
