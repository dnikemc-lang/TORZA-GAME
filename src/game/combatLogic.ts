import { CHAPTERS, DIFFICULTY_CONFIGS } from './chapters';
import type { AttackType, DifficultyId, EnemyArchetype } from './types';

export interface ScaledEnemyStats {
  maxHp: number;
  damage: number;
  moveSpeed: number;
  attackCooldown: number;
  telegraphDuration: number;
  blockChance: number;
  attackRange: number;
  scale: number;
}

const ARCHETYPE_BASE: Record<
  EnemyArchetype,
  {
    hp: number;
    damage: number;
    speed: number;
    cooldown: number;
    telegraph: number;
    range: number;
    scale: number;
  }
> = {
  raider: {
    hp: 65,
    damage: 12,
    speed: 4.3,
    cooldown: 1.55,
    telegraph: 0.48,
    range: 2.15,
    scale: 1.0,
  },
  flanker: {
    hp: 52,
    damage: 11,
    speed: 5.8,
    cooldown: 1.22,
    telegraph: 0.36,
    range: 2.0,
    scale: 0.94,
  },
  brute: {
    hp: 115,
    damage: 20,
    speed: 3.35,
    cooldown: 2.05,
    telegraph: 0.65,
    range: 2.55,
    scale: 1.18,
  },
  boss: {
    hp: 210,
    damage: 20,
    speed: 4.5,
    cooldown: 1.35,
    telegraph: 0.55,
    range: 2.9,
    scale: 1.34,
  },
};

export function getScaledEnemyStats(
  archetype: EnemyArchetype,
  chapterNumber: number,
  difficultyId: DifficultyId
): ScaledEnemyStats {
  const diff = DIFFICULTY_CONFIGS[difficultyId];
  const chapter = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, chapterNumber - 1))];
  const base = ARCHETYPE_BASE[archetype];
  const chapterProgress = 1 + (chapter.id - 1) * 0.085;

  const rawHp =
    archetype === 'boss' ? chapter.bossHpBase : base.hp * chapterProgress;
  const rawDamage =
    archetype === 'boss' ? chapter.bossDamageBase : base.damage * (1 + (chapter.id - 1) * 0.055);

  return {
    maxHp: Math.round(rawHp * diff.enemyHpMultiplier),
    damage: Math.round(rawDamage * diff.enemyDamageMultiplier),
    moveSpeed: Number((base.speed * diff.enemySpeedMultiplier * (archetype === 'boss' ? 1.05 : 1)).toFixed(2)),
    attackCooldown: Math.max(0.55, Number((base.cooldown * diff.enemyAttackCooldownMultiplier).toFixed(2))),
    telegraphDuration: Math.max(0.24, Number((base.telegraph * diff.enemyTelegraphMultiplier).toFixed(2))),
    blockChance:
      archetype === 'boss'
        ? Math.min(0.65, diff.enemyBlockChance + 0.14)
        : archetype === 'brute'
          ? Math.min(0.55, diff.enemyBlockChance + 0.08)
          : diff.enemyBlockChance,
    attackRange: base.range,
    scale: archetype === 'boss' && chapter.isFinalChapter ? 1.46 : base.scale,
  };
}

export interface StrikeEvaluationInput {
  attackerPos: { x: number; z: number };
  attackerForward: { x: number; z: number };
  targetPos: { x: number; z: number };
  reach: number;
  arcCosineThreshold: number;
  baseDamage: number;
  attackType: AttackType;
  comboCount: number;
  targetDodging: boolean;
  targetGuarding: boolean;
  targetParryWindow: boolean;
  targetBlockChance: number;
  rngValue: number;
}

export interface StrikeEvaluationResult {
  connected: boolean;
  outcome: 'miss' | 'dodged' | 'parried' | 'blocked' | 'hit';
  damageDealt: number;
  nextComboCount: number;
  staggerTarget: boolean;
  staggerAttacker: boolean;
}

export function evaluateMeleeStrike(input: StrikeEvaluationInput): StrikeEvaluationResult {
  const dx = input.targetPos.x - input.attackerPos.x;
  const dz = input.targetPos.z - input.attackerPos.z;
  const distSq = dx * dx + dz * dz;
  if (distSq > input.reach * input.reach) {
    return {
      connected: false,
      outcome: 'miss',
      damageDealt: 0,
      nextComboCount: input.comboCount,
      staggerTarget: false,
      staggerAttacker: false,
    };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 0.001) {
    const nx = dx / dist;
    const nz = dz / dist;
    const dot = nx * input.attackerForward.x + nz * input.attackerForward.z;
    if (dot < input.arcCosineThreshold) {
      return {
        connected: false,
        outcome: 'miss',
        damageDealt: 0,
        nextComboCount: input.comboCount,
        staggerTarget: false,
        staggerAttacker: false,
      };
    }
  }

  if (input.targetDodging) {
    return {
      connected: false,
      outcome: 'dodged',
      damageDealt: 0,
      nextComboCount: input.comboCount,
      staggerTarget: false,
      staggerAttacker: false,
    };
  }

  if (input.targetParryWindow) {
    return {
      connected: true,
      outcome: 'parried',
      damageDealt: 0,
      nextComboCount: input.comboCount,
      staggerTarget: false,
      staggerAttacker: true,
    };
  }

  const blockedByPlayer = input.targetGuarding;
  const blockedByEnemy = !input.targetGuarding && input.attackType === 'light' && input.rngValue < input.targetBlockChance;

  if (blockedByPlayer || blockedByEnemy) {
    const chip = input.attackType === 'heavy' ? Math.round(input.baseDamage * 0.35) : Math.max(2, Math.round(input.baseDamage * 0.2));
    return {
      connected: true,
      outcome: 'blocked',
      damageDealt: chip,
      nextComboCount: input.comboCount,
      staggerTarget: input.attackType === 'heavy',
      staggerAttacker: false,
    };
  }

  const nextCombo = input.comboCount + 1;
  const comboMultiplier = 1 + Math.min(0.6, (nextCombo - 1) * 0.08);
  const typeMultiplier = input.attackType === 'heavy' ? 1.65 : 1.0;
  const damageDealt = Math.max(1, Math.round(input.baseDamage * typeMultiplier * comboMultiplier));

  return {
    connected: true,
    outcome: 'hit',
    damageDealt,
    nextComboCount: nextCombo,
    staggerTarget: input.attackType === 'heavy' || nextCombo % 3 === 0,
    staggerAttacker: false,
  };
}

export function clampToArena(
  x: number,
  z: number,
  arenaRadius: number,
  margin = 1.2
): { x: number; z: number } {
  const maxR = Math.max(2, arenaRadius - margin);
  const distSq = x * x + z * z;
  if (distSq <= maxR * maxR) {
    return { x, z };
  }
  const dist = Math.sqrt(distSq);
  return {
    x: (x / dist) * maxR,
    z: (z / dist) * maxR,
  };
}

export function getUnlockedChapterAfterVictory(
  currentUnlocked: number,
  clearedChapterNumber: number,
  totalChapters = CHAPTERS.length
): number {
  const next = Math.min(totalChapters, clearedChapterNumber + 1);
  return Math.max(currentUnlocked, next);
}

export function getDifficultyMaxAttackers(difficultyId: DifficultyId): number {
  return DIFFICULTY_CONFIGS[difficultyId].maxConcurrentAttackers;
}
