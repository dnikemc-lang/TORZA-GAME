import React from 'react';
import { CHAPTERS, DIFFICULTY_CONFIGS } from '../game/chapters';
import type { EndRunSummary, HudSnapshot } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  onResume,
  onRestart,
  onReturnTitle,
}) => (
  <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0a0705]/80">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      className="w-full max-w-md bg-[#17100b] border border-[#8f683a] rounded-lg p-6 shadow-2xl flex flex-col gap-5"
    >
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#e3a841]">
          Chapitre {hud.chapterNumber} / 10 · {DIFFICULTY_CONFIGS[hud.difficulty].label}
        </p>
        <h2 id="pause-title" className="font-display text-2xl font-bold text-[#f7efe2] mt-1">
          Jeu en Pause
        </h2>
        <p className="text-sm text-[#cbbba6] mt-1">{hud.chapterTitle}</p>
      </div>

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onResume}
          className="w-full py-3 rounded-md bg-[#d97706] hover:bg-[#ea8c15] text-[#140c06] font-display font-bold text-sm uppercase tracking-wider cursor-pointer"
        >
          Reprendre le combat
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="w-full py-2.5 rounded-md bg-[#261a12] hover:bg-[#332318] border border-[#543d29] text-[#f4efe6] font-semibold text-sm cursor-pointer"
        >
          Recommencer le chapitre
        </button>
        <button
          type="button"
          onClick={onReturnTitle}
          className="w-full py-2.5 rounded-md bg-transparent hover:bg-[#241810] border border-[#3f2d20] text-[#cbbba6] font-semibold text-sm cursor-pointer"
        >
          Retour au menu
        </button>
      </div>
    </div>
  </div>
);

interface EndRunModalProps {
  summary: EndRunSummary;
  onPrimaryAction: () => void;
  onReplayChapter: () => void;
  onReturnTitle: () => void;
}

export const EndRunModal: React.FC<EndRunModalProps> = ({
  summary,
  onPrimaryAction,
  onReplayChapter,
  onReturnTitle,
}) => {
  const isVictory = summary.outcome === 'victory';
  const hasNextChapter = isVictory && summary.chapterNumber < CHAPTERS.length;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0a0705]/82">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="endrun-title"
        className="w-full max-w-lg bg-[#17100b] border border-[#a87b43] rounded-lg p-6 shadow-2xl flex flex-col gap-5"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#e3a841]">
            Chapitre {summary.chapterNumber} / 10 · {DIFFICULTY_CONFIGS[summary.difficulty].label}
          </p>
          <h2 id="endrun-title" className="font-display text-2xl sm:text-3xl font-extrabold text-[#f7efe2] mt-1">
            {summary.isFinalVictory
              ? 'Trésor des Ancêtres Reconquis !'
              : isVictory
                ? `${summary.bossName} Vaincu`
                : 'Kwadjo est Tombé'}
          </h2>
          <p className="text-sm text-[#cbbba6] mt-1.5">
            {summary.isFinalVictory
              ? 'Atamaro est vaincu ! Kwadjo a vengé son village et repris l’or sacré de ses ancêtres.'
              : isVictory
                ? `Vous avez brisé la garde de ${summary.bossName} dans « ${summary.chapterTitle} ».`
                : `Les Pandals ont eu raison de vous dans « ${summary.chapterTitle} ». Relevez-vous et frappez plus juste.`}
          </p>
        </div>

        {/* Tabular Metrics */}
        <div className="grid grid-cols-3 gap-2.5 bg-[#100b08] border border-[#3c2b1e] rounded-md p-3">
          <div>
            <div className="text-[11px] text-[#a69580] uppercase">Ennemis</div>
            <div className="font-mono-tabular text-lg font-bold text-[#f7efe2]">
              {summary.enemiesDefeated}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#a69580] uppercase">Combo Max</div>
            <div className="font-mono-tabular text-lg font-bold text-[#f5c45e]">
              {summary.maxCombo}x
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#a69580] uppercase">
              {isVictory ? 'Temps' : 'PV du Chef'}
            </div>
            <div className="font-mono-tabular text-lg font-bold text-[#f7efe2]">
              {isVictory ? `${summary.elapsedSeconds}s` : `${summary.bossHpRemainingPercent}%`}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPrimaryAction}
            className="w-full py-3.5 rounded-md bg-[#d97706] hover:bg-[#ea8c15] text-[#140c06] font-display font-extrabold text-sm uppercase tracking-wider cursor-pointer"
          >
            {hasNextChapter
              ? `Chapitre ${summary.chapterNumber + 1} — Continuer`
              : isVictory
                ? 'Rejouer la Citadelle d’Atamaro'
                : 'Réessayer le chapitre'}
          </button>
          {hasNextChapter && (
            <button
              type="button"
              onClick={onReplayChapter}
              className="w-full py-2.5 rounded-md bg-[#261a12] hover:bg-[#332318] border border-[#543d29] text-[#f4efe6] font-semibold text-sm cursor-pointer"
            >
              Rejouer ce chapitre
            </button>
          )}
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2.5 rounded-md bg-transparent hover:bg-[#241810] border border-[#3f2d20] text-[#cbbba6] font-semibold text-sm cursor-pointer"
          >
            Menu principal
          </button>
        </div>
      </div>
    </div>
  );
};
