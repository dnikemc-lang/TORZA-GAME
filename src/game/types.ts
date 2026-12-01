export type DifficultyId = 'recrue' | 'commando' | 'veteran';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type EnemyArchetype = 'raider' | 'flanker' | 'brute' | 'boss';

export type AttackType = 'light' | 'heavy';

export type ArenaTheme =
  | 'village_ruins'
  | 'scorched_forest'
  | 'blood_river'
  | 'red_canyon'
  | 'pandal_outpost'
  | 'obsidian_bridge'
  | 'iron_courtyard'
  | 'gold_vault'
  | 'inner_sanctum'
  | 'atamaro_citadel';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  subtitle: string;
  enemyHpMultiplier: number;
  enemyDamageMultiplier: number;
  enemySpeedMultiplier: number;
  enemyAttackCooldownMultiplier: number;
  enemyTelegraphMultiplier: number;
  enemyBlockChance: number;
  maxConcurrentAttackers: number;
  playerHealPerWave: number;
}

export interface ChapterConfig {
  id: number;
  title: string;
  subtitle: string;
  location: string;
  bossName: string;
  bossTitle: string;
  theme: ArenaTheme;
  arenaRadius: number;
  waves: EnemyArchetype[][];
  bossSupport: EnemyArchetype[];
  bossHpBase: number;
  bossDamageBase: number;
  skyColor: string;
  fogColor: string;
  groundColor: string;
  accentColor: string;
  sunColor: string;
  isFinalChapter: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  chapterIndex: number; // 0..9
  chapterNumber: number; // 1..10
  chapterTitle: string;
  difficulty: DifficultyId;
  playerHp: number;
  playerMaxHp: number;
  playerStamina: number;
  playerMaxStamina: number;
  isGuarding: boolean;
  isParryWindow: boolean;
  comboCount: number;
  maxCombo: number;
  score: number;
  waveIndex: number;
  totalWaves: number;
  enemiesAlive: number;
  enemiesDefeated: number;
  totalChapterEnemies: number;
  bossActive: boolean;
  bossName: string;
  bossTitle: string;
  bossHp: number;
  bossMaxHp: number;
  elapsedSeconds: number;
  announcement: string;
}

export interface EndRunSummary {
  outcome: 'victory' | 'defeat';
  chapterNumber: number;
  chapterTitle: string;
  bossName: string;
  difficulty: DifficultyId;
  isFinalVictory: boolean;
  enemiesDefeated: number;
  maxCombo: number;
  score: number;
  elapsedSeconds: number;
  bossHpRemainingPercent: number;
}

export interface VirtualInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (-1 up/forward, +1 down/back)
  guardHeld: boolean;
  lightAttackQueued: boolean;
  heavyAttackQueued: boolean;
  dodgeQueued: boolean;
}
