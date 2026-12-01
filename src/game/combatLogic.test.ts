import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, DIFFICULTY_CONFIGS } from './chapters';
import {
  clampToArena,
  evaluateMeleeStrike,
  getDifficultyMaxAttackers,
  getScaledEnemyStats,
  getUnlockedChapterAfterVictory,
} from './combatLogic';

test('campaign has 10 chapters and Chapter 10 features Atamaro and final treasure', () => {
  assert.equal(CHAPTERS.length, 10);
  const ch10 = CHAPTERS[9];
  assert.equal(ch10.id, 10);
  assert.equal(ch10.bossName, 'Atamaro');
  assert.equal(ch10.isFinalChapter, true);
  assert.ok(CHAPTERS.slice(0, 9).every((c) => !c.isFinalChapter && c.bossName.length > 0));
});

test('difficulty scaling makes enemies progressively more formidable from recrue to veteran', () => {
  const recrue = getScaledEnemyStats('raider', 1, 'recrue');
  const commando = getScaledEnemyStats('raider', 1, 'commando');
  const veteran = getScaledEnemyStats('raider', 1, 'veteran');

  assert.ok(commando.maxHp > recrue.maxHp);
  assert.ok(veteran.maxHp > commando.maxHp);
  assert.ok(commando.damage > recrue.damage);
  assert.ok(veteran.damage > commando.damage);
  assert.ok(veteran.moveSpeed > commando.moveSpeed && commando.moveSpeed > recrue.moveSpeed);
  assert.ok(veteran.attackCooldown < commando.attackCooldown && commando.attackCooldown < recrue.attackCooldown);
  assert.ok(veteran.blockChance > commando.blockChance && commando.blockChance > recrue.blockChance);
  assert.ok(getDifficultyMaxAttackers('veteran') > getDifficultyMaxAttackers('recrue'));
  assert.equal(Object.keys(DIFFICULTY_CONFIGS).length, 3);
});

test('Atamaro in Chapter 10 is significantly stronger than Chapter 1 boss', () => {
  const boss1 = getScaledEnemyStats('boss', 1, 'commando');
  const atamaro = getScaledEnemyStats('boss', 10, 'commando');
  assert.ok(atamaro.maxHp > boss1.maxHp * 2);
  assert.ok(atamaro.damage > boss1.damage);
  assert.ok(atamaro.scale > boss1.scale);
});

test('melee strike evaluates hits, dodges, parries, blocks, and heavy shield breaks accurately', () => {
  const baseInput = {
    attackerPos: { x: 0, z: 0 },
    attackerForward: { x: 0, z: 1 },
    targetPos: { x: 0, z: 1.5 },
    reach: 2.4,
    arcCosineThreshold: 0.2,
    baseDamage: 20,
    attackType: 'light' as const,
    comboCount: 0,
    targetDodging: false,
    targetGuarding: false,
    targetParryWindow: false,
    targetBlockChance: 0.3,
    rngValue: 0.9,
  };

  const hit = evaluateMeleeStrike(baseInput);
  assert.equal(hit.connected, true);
  assert.equal(hit.outcome, 'hit');
  assert.equal(hit.damageDealt, 20);
  assert.equal(hit.nextComboCount, 1);

  const heavyHit = evaluateMeleeStrike({ ...baseInput, attackType: 'heavy', comboCount: 2 });
  assert.equal(heavyHit.outcome, 'hit');
  assert.ok(heavyHit.damageDealt > hit.damageDealt);
  assert.equal(heavyHit.staggerTarget, true);

  const dodged = evaluateMeleeStrike({ ...baseInput, targetDodging: true });
  assert.equal(dodged.connected, false);
  assert.equal(dodged.outcome, 'dodged');

  const parried = evaluateMeleeStrike({ ...baseInput, targetParryWindow: true });
  assert.equal(parried.outcome, 'parried');
  assert.equal(parried.staggerAttacker, true);
  assert.equal(parried.damageDealt, 0);

  const enemyBlockedLight = evaluateMeleeStrike({ ...baseInput, rngValue: 0.1 });
  assert.equal(enemyBlockedLight.outcome, 'blocked');
  assert.ok(enemyBlockedLight.damageDealt < 20);

  const outOfRange = evaluateMeleeStrike({ ...baseInput, targetPos: { x: 0, z: 5 } });
  assert.equal(outOfRange.connected, false);
  assert.equal(outOfRange.outcome, 'miss');
});

test('arena clamping and chapter unlocking stay within valid bounds', () => {
  const clamped = clampToArena(30, 0, 20, 1.5);
  assert.ok(Math.abs(clamped.x - 18.5) < 0.001);
  assert.equal(clamped.z, 0);

  assert.equal(getUnlockedChapterAfterVictory(1, 1), 2);
  assert.equal(getUnlockedChapterAfterVictory(5, 2), 5);
  assert.equal(getUnlockedChapterAfterVictory(10, 10), 10);
});
