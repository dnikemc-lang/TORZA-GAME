/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { CHAPTERS } from './game/chapters';
import { getUnlockedChapterAfterVictory } from './game/combatLogic';
import { CombatEngine } from './game/CombatEngine';
import { soundFx } from './game/audio';
import type {
  DifficultyId,
  EndRunSummary,
  GamePhase,
  HudSnapshot,
  VirtualInputState,
} from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { EndRunModal, PauseModal } from './components/StatusModals';

const STORAGE_CHAPTER_KEY = 'kwadjo_unlocked_chapter_v1';
const STORAGE_DIFF_KEY = 'kwadjo_difficulty_v1';

function readInitialUnlockedChapter(): number {
  try {
    const raw = localStorage.getItem(STORAGE_CHAPTER_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(parsed) ? Math.max(1, Math.min(CHAPTERS.length, parsed)) : 1;
  } catch {
    return 1;
  }
}

function readInitialDifficulty(): DifficultyId {
  try {
    const raw = localStorage.getItem(STORAGE_DIFF_KEY);
    if (raw === 'recrue' || raw === 'commando' || raw === 'veteran') return raw;
  } catch {
    // ignore storage errors
  }
  return 'commando';
}

function detectMobileLayout(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || window.innerWidth <= 960;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  chapterIndex: 0,
  chapterNumber: 1,
  chapterTitle: CHAPTERS[0].title,
  difficulty: 'commando',
  playerHp: 120,
  playerMaxHp: 120,
  playerStamina: 100,
  playerMaxStamina: 100,
  isGuarding: false,
  isParryWindow: false,
  comboCount: 0,
  maxCombo: 0,
  score: 0,
  waveIndex: 0,
  totalWaves: CHAPTERS[0].waves.length,
  enemiesAlive: 0,
  enemiesDefeated: 0,
  totalChapterEnemies: 0,
  bossActive: false,
  bossName: CHAPTERS[0].bossName,
  bossTitle: CHAPTERS[0].bossTitle,
  bossHp: 0,
  bossMaxHp: 1,
  elapsedSeconds: 0,
  announcement: '',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CombatEngine | null>(null);

  const virtualInputRef = useRef<VirtualInputState>({
    moveX: 0,
    moveY: 0,
    guardHeld: false,
    lightAttackQueued: false,
    heavyAttackQueued: false,
    dodgeQueued: false,
  });

  const [phase, setPhase] = useState<GamePhase>('title');
  const [difficulty, setDifficulty] = useState<DifficultyId>(readInitialDifficulty);
  const [highestUnlockedChapter, setHighestUnlockedChapter] = useState<number>(
    readInitialUnlockedChapter
  );
  const [selectedChapterIdx, setSelectedChapterIdx] = useState<number>(0);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [endSummary, setEndSummary] = useState<EndRunSummary | null>(null);
  const [muted, setMuted] = useState(false);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(detectMobileLayout);
  const [desktopVirtualPad, setDesktopVirtualPad] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  // Sync body[data-state]
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Keep responsive mobile detection updated on resize/orientation change
  useEffect(() => {
    const onResize = () => setIsMobileViewport(detectMobileLayout());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const startChapter = useCallback(
    (chapIdx: number, diff: DifficultyId) => {
      soundFx.unlock();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setEndSummary(null);
      setSelectedChapterIdx(chapIdx);
      setPhase('playing');
      document.body.dataset.state = 'playing';
      engineRef.current?.startBattle(chapIdx, diff);
    },
    []
  );

  // Refs for stable engine callbacks
  const difficultyRef = useRef(difficulty);
  difficultyRef.current = difficulty;
  const selectedChapterIdxRef = useRef(selectedChapterIdx);
  selectedChapterIdxRef.current = selectedChapterIdx;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const handleRunEnd = useCallback((summary: EndRunSummary) => {
    setEndSummary(summary);
    setPhase('gameover');
    document.body.dataset.state = 'gameover';
    if (summary.outcome === 'victory') {
      setHighestUnlockedChapter((prev) => {
        const next = getUnlockedChapterAfterVictory(prev, summary.chapterNumber);
        try {
          localStorage.setItem(STORAGE_CHAPTER_KEY, String(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  }, []);

  // Mount Three.js engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let engine: CombatEngine;
    try {
      engine = new CombatEngine(
        mount,
        {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onRunEnd: handleRunEnd,
        },
        virtualInputRef.current
      );
    } catch (err) {
      setEngineError(
        err instanceof Error
          ? err.message
          : 'Impossible d’initialiser le moteur 3D WebGL sur ce navigateur.'
      );
      return;
    }
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const chapParam = Number.parseInt(params.get('chapter') ?? '1', 10);
      const startIdx = Number.isFinite(chapParam)
        ? Math.max(0, Math.min(CHAPTERS.length - 1, chapParam - 1))
        : 0;
      setSelectedChapterIdx(startIdx);
      setPhase('playing');
      document.body.dataset.state = 'playing';
      engine.startBattle(startIdx, difficultyRef.current);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleRunEnd]);

  const handleSelectDifficulty = (d: DifficultyId) => {
    setDifficulty(d);
    try {
      localStorage.setItem(STORAGE_DIFF_KEY, d);
    } catch {
      // ignore
    }
  };

  const handleSelectChapter = (idx: number) => {
    setSelectedChapterIdx(idx);
    engineRef.current?.previewChapterOnTitle(idx);
  };

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundFx.setMuted(next);
      return next;
    });
  }, []);

  const handlePause = useCallback(() => {
    if (phaseRef.current === 'playing') {
      setPhase('paused');
      document.body.dataset.state = 'paused';
      engineRef.current?.setPhase('paused');
    } else if (phaseRef.current === 'paused') {
      setPhase('playing');
      document.body.dataset.state = 'playing';
      engineRef.current?.setPhase('playing');
    }
  }, []);

  const handleReturnTitle = useCallback(() => {
    setEndSummary(null);
    setPhase('title');
    document.body.dataset.state = 'title';
    engineRef.current?.setPhase('title');
  }, []);

  // Global keyboard shortcuts (Title start, Pause, Mute, Restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          startChapter(selectedChapterIdxRef.current, difficultyRef.current);
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          e.preventDefault();
          handlePause();
        }
      } else if (e.code === 'KeyM') {
        handleToggleMute();
      } else if (e.code === 'KeyR' && phaseRef.current === 'playing') {
        startChapter(selectedChapterIdxRef.current, difficultyRef.current);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePause, handleToggleMute, startChapter]);

  const showVirtualPad = isMobileViewport || desktopVirtualPad;

  return (
    <main className="relative w-full h-full min-h-dvh overflow-hidden bg-[#0e0b09]">
      {/* Isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {engineError && (
        <div className="fixed inset-x-4 top-4 z-50 mx-auto max-w-lg rounded-md border border-[#b45309] bg-[#1a110c] px-4 py-3 text-sm text-[#fde68a] shadow-xl">
          Le rendu 3D WebGL n’a pas pu démarrer : {engineError}
        </div>
      )}

      {phase === 'title' && (
        <TitleScreen
          selectedDifficulty={difficulty}
          onSelectDifficulty={handleSelectDifficulty}
          selectedChapterIdx={selectedChapterIdx}
          highestUnlockedChapter={highestUnlockedChapter}
          onSelectChapter={handleSelectChapter}
          onStart={() => startChapter(selectedChapterIdx, difficulty)}
          isMobileViewport={isMobileViewport}
        />
      )}

      {(phase === 'playing' || phase === 'paused') && (
        <GameHud
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onRestart={() => startChapter(selectedChapterIdx, difficulty)}
          showVirtualPad={showVirtualPad}
          onToggleVirtualPad={() => setDesktopVirtualPad((v) => !v)}
          isMobileViewport={isMobileViewport}
          virtualInputRef={virtualInputRef}
        />
      )}

      {phase === 'paused' && (
        <PauseModal
          hud={hud}
          onResume={handlePause}
          onRestart={() => startChapter(selectedChapterIdx, difficulty)}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {phase === 'gameover' && endSummary && (
        <EndRunModal
          summary={endSummary}
          onPrimaryAction={() => {
            if (endSummary.outcome === 'victory' && endSummary.chapterNumber < CHAPTERS.length) {
              startChapter(endSummary.chapterNumber, difficulty);
            } else {
              startChapter(endSummary.chapterNumber - 1, difficulty);
            }
          }}
          onReplayChapter={() => startChapter(endSummary.chapterNumber - 1, difficulty)}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
