import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CHAPTERS, DIFFICULTY_CONFIGS } from './chapters';
import {
  clampToArena,
  evaluateMeleeStrike,
  getDifficultyMaxAttackers,
  getScaledEnemyStats,
} from './combatLogic';
import {
  animateHumanoid,
  buildHumanoidCharacter,
  type HumanoidPose,
  type HumanoidRig,
} from './characterBuilder';
import { buildChapterArena, type ArenaBuildResult } from './arenaBuilder';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { soundFx } from './audio';
import type {
  AttackType,
  DifficultyId,
  EndRunSummary,
  EnemyArchetype,
  GamePhase,
  HudSnapshot,
  VirtualInputState,
} from './types';

interface EnemyActor {
  id: number;
  archetype: EnemyArchetype;
  isBoss: boolean;
  isFinalBoss: boolean;
  rig: HumanoidRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  damage: number;
  moveSpeed: number;
  attackCooldownBase: number;
  telegraphDuration: number;
  blockChance: number;
  attackRange: number;
  aiState: 'approach' | 'strafe' | 'telegraph' | 'attack' | 'recover' | 'hurt' | 'ko';
  stateTimer: number;
  cooldownTimer: number;
  strafeDir: 1 | -1;
  walkPhase: number;
  hitFlash: number;
  didDealAttackDamage: boolean;
  attackKind: AttackType;
  koTimer: number;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const PARTICLE_POOL_SIZE = 96;
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scaleVec = new THREE.Vector3();
const _euler = new THREE.Euler();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunEnd: (summary: EndRunSummary) => void;
}

export class CombatEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private virtualInput: VirtualInputState;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private isSoftwareGl: boolean;

  private textures: ProceduralTextureSet | null = null;
  private arena: ArenaBuildResult | null = null;

  private playerRig: HumanoidRig;
  private enemies: EnemyActor[] = [];
  private nextEnemyId = 1;

  // Pooled particle system, rainstorm streaks, puddle ripples & surreal wisps
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private emberMesh: THREE.InstancedMesh;
  private emberSeeds: Array<{ angle: number; radius: number; yOffset: number; speed: number; scale: number }> = [];
  private rainMesh: THREE.InstancedMesh;
  private rainSeeds: Array<{ x: number; y: number; z: number; speed: number; len: number }> = [];
  private rippleMesh: THREE.InstancedMesh;
  private rippleSeeds: Array<{ x: number; z: number; phase: number; speed: number }> = [];

  // Game state
  private phase: GamePhase = 'title';
  private chapterIndex = 0;
  private difficulty: DifficultyId = 'commando';

  // Player combat state
  private playerX = 0;
  private playerZ = 7;
  private playerYaw = Math.PI;
  private playerVx = 0;
  private playerVz = 0;
  private playerHp = 120;
  private playerMaxHp = 120;
  private playerStamina = 100;
  private playerMaxStamina = 100;
  private playerWalkPhase = 0;
  private lastFootstepStep = 0;
  private playerHitFlash = 0;

  private playerAction: 'none' | 'attack_light' | 'attack_heavy' | 'dodge' | 'hurt' = 'none';
  private actionTimer = 0;
  private actionDuration = 0;
  private comboStep = 0;
  private comboResetTimer = 0;
  private didStrikeThisSwing = false;
  private bufferedLight = false;
  private bufferedHeavy = false;
  private bufferedDodge = false;

  private isGuarding = false;
  private guardElapsed = 0;
  private comboCount = 0;
  private maxCombo = 0;
  private score = 0;

  private waveIndex = 0;
  private bossActive = false;
  private enemiesDefeated = 0;
  private totalChapterEnemies = 0;
  private elapsedSeconds = 0;
  private announcement = '';
  private announcementTimer = 0;
  private pendingOutcome: 'victory' | 'defeat' | null = null;
  private endBeatTimer = 0;

  // Timing & juice
  private hitstopTimer = 0;
  private trauma = 0;
  private fovPunch = 0;
  private totalTime = 0;
  private lastTimestamp = 0;
  private hudSyncAccum = 0;
  private frameId = 0;
  private disposed = false;

  // Camera smoothing
  private camPos = new THREE.Vector3(0, 3.6, 10.5);
  private camTarget = new THREE.Vector3(0, 1.25, 0);

  // Keyboard input state
  private keys = new Set<string>();
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    virtualInput: VirtualInputState
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.virtualInput = virtualInput;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'combat-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 220);

    // Studio environment reflection (RoomEnvironment), guarded for strict mobile/GPU drivers
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // Fallback safely to scene lights only if PMREM fails on restricted WebGL driver
    }

    // Photorealistic storm lighting: cool rain-cloud sky vs damp earth, warm torch key, moonlight rim
    this.hemiLight = new THREE.HemisphereLight(0x6486ad, 0x161418, 0.72);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffb454, 2.75);
    this.keyLight.position.set(16, 26, 14);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 75;
    this.keyLight.shadow.camera.left = -26;
    this.keyLight.shadow.camera.right = 26;
    this.keyLight.shadow.camera.top = 26;
    this.keyLight.shadow.camera.bottom = -26;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x7cc4ff, 1.75);
    this.rimLight.position.set(-14, 14, -16);
    this.scene.add(this.rimLight);

    // Pooled particle InstancedMesh
    const partGeo = new THREE.OctahedronGeometry(0.08, 0);
    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, PARTICLE_POOL_SIZE);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        color: new THREE.Color(0xfbbf24),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, this.particles[i].color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Surreal bioluminescent wisps (alternating ancestral cyan & ember gold)
    const EMBER_COUNT = 36;
    const emberGeo = new THREE.OctahedronGeometry(0.052, 0);
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    });
    this.emberMesh = new THREE.InstancedMesh(emberGeo, emberMat, EMBER_COUNT);
    this.emberMesh.frustumCulled = false;
    const cGold = new THREE.Color(0xff9f2b);
    const cCyan = new THREE.Color(0x38bdf8);
    for (let i = 0; i < EMBER_COUNT; i++) {
      this.emberSeeds.push({
        angle: (i / EMBER_COUNT) * Math.PI * 2 + (i % 5) * 0.21,
        radius: 3.0 + ((i * 7) % 19),
        yOffset: (i * 0.37) % 7.5,
        speed: 0.55 + (i % 4) * 0.22,
        scale: 0.68 + (i % 3) * 0.36,
      });
      this.emberMesh.setColorAt(i, i % 2 === 0 ? cCyan : cGold);
    }
    if (this.emberMesh.instanceColor) this.emberMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.emberMesh);

    // Dynamic 3D Rainstorm Streaks
    const RAIN_COUNT = 320;
    const rainGeo = new THREE.CylinderGeometry(0.015, 0.009, 1.0, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xdbf0ff,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const a = ((i * 137.5) % 360) * (Math.PI / 180);
      const r = 1.2 + Math.sqrt((i % 97) / 97) * 26;
      this.rainSeeds.push({
        x: Math.cos(a) * r,
        y: (i * 0.73) % 18,
        z: Math.sin(a) * r,
        speed: 19 + (i % 7) * 2.1,
        len: 0.62 + (i % 5) * 0.14,
      });
    }
    this.scene.add(this.rainMesh);

    // Expanding Wet-Stone Rain Puddle Splash Ripples
    const RIPPLE_COUNT = 28;
    const rippleGeo = new THREE.RingGeometry(0.16, 0.23, 18);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, RIPPLE_COUNT);
    this.rippleMesh.frustumCulled = false;
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      const a = ((i * 97.3) % 360) * (Math.PI / 180);
      const r = 1.8 + ((i * 3.7) % 16);
      this.rippleSeeds.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        phase: (i / RIPPLE_COUNT) * 1.0,
        speed: 0.95 + (i % 4) * 0.22,
      });
    }
    this.scene.add(this.rippleMesh);

    // Build initial Chapter 1 textures & arena + Kwadjo
    this.textures = createProceduralTextures(
      CHAPTERS[0].groundColor,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.playerRig = buildHumanoidCharacter({
      role: 'kwadjo',
      scale: 1.04,
      fabricBump: this.textures.fabricBump,
      steelRoughness: this.textures.steelRoughness,
      armorAlbedo: this.textures.armorAlbedo,
      emberTrail: this.textures.emberTrail,
    });
    this.playerRig.root.position.set(0, 0, 0);
    this.scene.add(this.playerRig.root);

    this.loadChapterEnvironment(0);
    this.resetPlayerForTitleShowcase();

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Ignore non-fatal precompile driver quirks
      }
    }

    // Bind input, context-loss & resize listeners
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearHeldInputs);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.emitHud();
    this.lastTimestamp = performance.now();
    this.updateAmbientProps(0.016);
    this.animateAllCharacters(0.016);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private loadChapterEnvironment(chapterIdx: number) {
    const ch = CHAPTERS[chapterIdx];
    if (this.arena) {
      this.scene.remove(this.arena.group);
      this.arena.dispose();
      this.arena = null;
    }
    if (this.textures) {
      this.textures.dispose();
    }
    this.textures = createProceduralTextures(
      ch.groundColor,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.arena = buildChapterArena(ch, this.textures, this.isSoftwareGl);
    this.scene.add(this.arena.group);

    this.scene.background = new THREE.Color(ch.skyColor);
    this.scene.fog = new THREE.FogExp2(ch.fogColor, 0.02);
    this.keyLight.color.set(ch.sunColor);
  }

  private clearEnemies() {
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
    }
    this.enemies = [];
  }

  public setPhase(phase: GamePhase) {
    this.phase = phase;
    if (phase !== 'playing') {
      this.clearHeldInputs();
    }
    if (phase === 'paused') {
      soundFx.setMusicPaused(true);
    } else if (phase === 'playing') {
      soundFx.setMusicPaused(false);
    } else if (phase === 'title') {
      soundFx.stopCombatMusic();
      this.clearEnemies();
      this.resetPlayerForTitleShowcase();
    }
    this.emitHud();
  }

  public previewChapterOnTitle(chapterIdx: number) {
    const clamped = Math.max(0, Math.min(CHAPTERS.length - 1, chapterIdx));
    if (clamped !== this.chapterIndex) {
      this.chapterIndex = clamped;
      this.loadChapterEnvironment(clamped);
    }
    if (this.phase === 'title') {
      this.resetPlayerForTitleShowcase();
    }
    this.renderer.render(this.scene, this.camera);
    this.emitHud();
  }

  private resetPlayerForTitleShowcase() {
    this.playerX = 0;
    this.playerZ = 1.5;
    this.playerYaw = 0.25;
    this.playerRig.root.position.set(this.playerX, 0, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerHp = this.playerMaxHp;
    this.playerStamina = this.playerMaxStamina;
    this.camPos.set(1.85, 2.02, 5.2);
    this.camTarget.set(-0.55, 1.28, 1.35);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }

  public startBattle(chapterIdx: number, difficulty: DifficultyId) {
    this.chapterIndex = Math.max(0, Math.min(CHAPTERS.length - 1, chapterIdx));
    this.difficulty = difficulty;
    this.clearEnemies();
    this.loadChapterEnvironment(this.chapterIndex);

    const ch = CHAPTERS[this.chapterIndex];
    this.totalChapterEnemies =
      ch.waves.reduce((acc, w) => acc + w.length, 0) + 1 + ch.bossSupport.length;

    this.playerX = 0;
    this.playerZ = ch.arenaRadius * 0.48;
    this.playerYaw = Math.PI; // Facing north toward arena center & landmark
    this.playerVx = 0;
    this.playerVz = 0;
    this.playerHp = this.playerMaxHp;
    this.playerStamina = this.playerMaxStamina;
    this.playerAction = 'none';
    this.actionTimer = 0;
    this.comboStep = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.score = 0;
    this.waveIndex = 0;
    this.bossActive = false;
    this.enemiesDefeated = 0;
    this.elapsedSeconds = 0;
    this.pendingOutcome = null;
    this.endBeatTimer = 0;
    this.playerWalkPhase = 0;
    this.lastFootstepStep = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.fovPunch = 0;
    this.isGuarding = false;
    this.guardElapsed = 0;

    this.playerRig.root.position.set(this.playerX, 0, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;

    this.camPos.set(this.playerX, 3.65, this.playerZ + 6.0);
    this.camTarget.set(this.playerX, 1.25, this.playerZ - 2.2);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
    if (Math.abs(this.camera.fov - 48) > 0.05) {
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
    }

    this.phase = 'playing';
    this.spawnWave(0);
    soundFx.startCombatMusic(ch.isFinalChapter);
    this.showAnnouncement(`Chapitre ${ch.id} — ${ch.title}`, 2.4);
    this.clearHeldInputs();
    this.animateAllCharacters(0.016);
    this.renderer.render(this.scene, this.camera);
    this.emitHud();
  }

  private showAnnouncement(text: string, duration = 2.2) {
    this.announcement = text;
    this.announcementTimer = duration;
  }

  private spawnWave(waveIdx: number) {
    const ch = CHAPTERS[this.chapterIndex];
    const wave = ch.waves[waveIdx];
    const angleSpread = Math.PI * 0.85;
    const baseAngle = -Math.PI / 2;

    wave.forEach((archetype, i) => {
      const t = wave.length === 1 ? 0.5 : i / (wave.length - 1);
      const ang = baseAngle - angleSpread / 2 + t * angleSpread;
      const dist = ch.arenaRadius * 0.58;
      this.spawnEnemy(archetype, Math.cos(ang) * dist, Math.sin(ang) * dist, false);
    });
  }

  private spawnBossEncounter() {
    const ch = CHAPTERS[this.chapterIndex];
    this.bossActive = true;
    this.spawnEnemy('boss', 0, -ch.arenaRadius * 0.45, true);

    ch.bossSupport.forEach((archetype, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (4.5 + i * 1.8);
      const z = -ch.arenaRadius * 0.35;
      this.spawnEnemy(archetype, x, z, false);
    });

    soundFx.setMusicBossIntensity(true);
    soundFx.playTelegraph(true);
    this.showAnnouncement(
      ch.isFinalChapter ? `${ch.bossName} — Combat Final !` : `Chef Bandit : ${ch.bossName}`,
      3.0
    );
  }

  private spawnEnemy(archetype: EnemyArchetype, x: number, z: number, isBoss: boolean) {
    const ch = CHAPTERS[this.chapterIndex];
    const stats = getScaledEnemyStats(archetype, ch.id, this.difficulty);
    const isFinalBoss = isBoss && ch.isFinalChapter;

    const rig = buildHumanoidCharacter({
      role: archetype,
      isFinalBoss,
      scale: stats.scale,
      fabricBump: this.textures?.fabricBump,
      steelRoughness: this.textures?.steelRoughness,
      armorAlbedo: this.textures?.armorAlbedo,
      emberTrail: this.textures?.emberTrail,
    });
    rig.root.position.set(x, 0, z);
    const yaw = Math.atan2(this.playerX - x, this.playerZ - z);
    rig.root.rotation.y = yaw;
    this.scene.add(rig.root);

    this.enemies.push({
      id: this.nextEnemyId++,
      archetype,
      isBoss,
      isFinalBoss,
      rig,
      x,
      z,
      vx: 0,
      vz: 0,
      yaw,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      damage: stats.damage,
      moveSpeed: stats.moveSpeed,
      attackCooldownBase: stats.attackCooldown,
      telegraphDuration: stats.telegraphDuration,
      blockChance: stats.blockChance,
      attackRange: stats.attackRange,
      aiState: 'approach',
      stateTimer: 0,
      cooldownTimer: 0.6 + Math.random() * 0.7,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      walkPhase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      didDealAttackDamage: false,
      attackKind: 'light',
      koTimer: 0,
    });
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed = 5.5
  ) {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      const theta = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 0.85;
      const spd = speed * (0.4 + Math.random() * 0.8);
      slot.vx = Math.cos(theta) * spd;
      slot.vy = up * spd;
      slot.vz = Math.sin(theta) * spd;
      slot.maxLife = 0.25 + Math.random() * 0.28;
      slot.life = slot.maxLife;
      slot.scale = 0.65 + Math.random() * 0.85;
      slot.color.setHex(colorHex);
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.phase !== 'playing') return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    const wasHeld = this.keys.has(e.code);
    this.keys.add(e.code);
    if (wasHeld) return;

    soundFx.unlock();
    if (e.code === 'KeyJ' || e.code === 'KeyZ') {
      this.bufferedLight = true;
    } else if (e.code === 'KeyK' || e.code === 'KeyX' || e.code === 'ShiftLeft') {
      this.bufferedHeavy = true;
    } else if (e.code === 'Space') {
      this.bufferedDodge = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleCanvasPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    soundFx.unlock();
    if (e.button === 0) {
      this.bufferedLight = true;
    } else if (e.button === 2) {
      this.bufferedHeavy = true;
    }
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = () => {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.clearHeldInputs();
      soundFx.setMusicPaused(true);
    } else if (this.phase === 'playing') {
      soundFx.setMusicPaused(false);
    }
  };

  public clearHeldInputs = () => {
    this.keys.clear();
    this.virtualInput.moveX = 0;
    this.virtualInput.moveY = 0;
    this.virtualInput.guardHeld = false;
    this.virtualInput.lightAttackQueued = false;
    this.virtualInput.heavyAttackQueued = false;
    this.virtualInput.dodgeQueued = false;
  };

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.render(this.scene, this.camera);
  }

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext | null;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick() {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);
    this.totalTime += dt;

    this.updateAmbientProps(dt);
    this.updateParticles(dt);

    if (this.phase === 'title') {
      this.updateTitleShowcase(dt);
    } else if (this.phase === 'playing') {
      this.updatePlaying(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private updateAmbientProps(dt: number) {
    if (!this.arena) return;
    for (let i = 0; i < this.arena.flameMeshes.length; i++) {
      const f = this.arena.flameMeshes[i];
      const pulse = 0.88 + Math.sin(this.totalTime * 11 + i * 1.7) * 0.16;
      f.scale.set(pulse, 0.9 + Math.cos(this.totalTime * 14 + i) * 0.22, pulse);
    }
    for (let i = 0; i < this.arena.flameLights.length; i++) {
      this.arena.flameLights[i].intensity = 2.9 + Math.sin(this.totalTime * 10 + i * 2.1) * 0.55;
    }

    // Subtle distant lightning pulse illuminating storm clouds & wet puddles
    const stormCycle = this.totalTime % 8.5;
    const lightningBoost = stormCycle < 0.22 ? Math.sin((stormCycle / 0.22) * Math.PI) * 1.35 : 0;
    this.rimLight.intensity = 1.75 + lightningBoost;
    this.hemiLight.intensity = 0.72 + lightningBoost * 0.45;

    // Surreal floating monoliths & aurora mist veil
    for (let i = 0; i < this.arena.floatingMonoliths.length; i++) {
      const m = this.arena.floatingMonoliths[i];
      m.group.position.y = m.baseY + Math.sin(this.totalTime * 0.9 + m.phase) * 0.65;
      m.group.rotation.y += dt * 0.22;
    }
    this.arena.auroraRing.rotation.y += dt * 0.04;

    // Surreal bioluminescent wisps rising in the rain
    for (let i = 0; i < this.emberSeeds.length; i++) {
      const e = this.emberSeeds[i];
      const y = (e.yOffset + this.totalTime * e.speed) % 7.5;
      const sway = Math.sin(this.totalTime * 1.6 + i) * 0.52;
      _vecA.set(
        Math.cos(e.angle + this.totalTime * 0.08) * e.radius + sway,
        0.4 + y,
        Math.sin(e.angle + this.totalTime * 0.08) * e.radius
      );
      _euler.set(this.totalTime * 2 + i, this.totalTime * 1.5, 0);
      _quat.setFromEuler(_euler);
      const fade = Math.sin((y / 7.5) * Math.PI) * e.scale;
      _scaleVec.set(fade, fade, fade);
      _mat4.compose(_vecA, _quat, _scaleVec);
      this.emberMesh.setMatrixAt(i, _mat4);
    }
    this.emberMesh.instanceMatrix.needsUpdate = true;

    // Continuous 3D rain streaks falling with gentle wind slant
    _euler.set(0.08, 0, -0.11);
    _quat.setFromEuler(_euler);
    for (let i = 0; i < this.rainSeeds.length; i++) {
      const r = this.rainSeeds[i];
      const dropY = 18 - ((r.y + this.totalTime * r.speed) % 18);
      const windX = ((18 - dropY) * 0.11) % 2.4;
      _vecA.set(this.playerX * 0.45 + r.x + windX, dropY, this.playerZ * 0.45 + r.z);
      _scaleVec.set(1, r.len, 1);
      _mat4.compose(_vecA, _quat, _scaleVec);
      this.rainMesh.setMatrixAt(i, _mat4);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    // Expanding rain splash ripples on wet courtyard stone
    _quat.identity();
    for (let i = 0; i < this.rippleSeeds.length; i++) {
      const rp = this.rippleSeeds[i];
      const t = (rp.phase + this.totalTime * rp.speed) % 1.0;
      const s = 0.25 + t * 2.1;
      const fadeY = 1 - t * 0.4;
      _vecA.set(rp.x, 0.042, rp.z);
      _scaleVec.set(s * fadeY, 1, s * fadeY);
      _mat4.compose(_vecA, _quat, _scaleVec);
      this.rippleMesh.setMatrixAt(i, _mat4);
    }
    this.rippleMesh.instanceMatrix.needsUpdate = true;

    if (this.arena.treasureGroup) {
      const relic = this.arena.treasureGroup.children[this.arena.treasureGroup.children.length - 1];
      if (relic) {
        relic.rotation.y += 0.02;
      }
    }
  }

  private updateTitleShowcase(dt: number) {
    const orbitAngle = this.totalTime * 0.28;
    const targetCamX = Math.sin(orbitAngle) * 3.8 + 0.95;
    const targetCamZ = Math.cos(orbitAngle) * 4.1 + 1.5;
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, targetCamX, 3.5, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, 2.02, 3.5, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, targetCamZ, 3.5, dt);

    // Offset look target slightly left so Kwadjo sits cleanly on the right/center while title sits left
    this.camTarget.set(-0.55, 1.28, 1.35);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    animateHumanoid(
      this.playerRig,
      {
        pose: 'showcase',
        time: this.totalTime,
        walkPhase: 0,
        poseProgress: 0,
        hitFlash: 0,
        telegraphIntensity: 0,
      },
      dt
    );
  }

  private updatePlaying(dt: number) {
    if (this.announcementTimer > 0) {
      this.announcementTimer = Math.max(0, this.announcementTimer - dt);
      if (this.announcementTimer === 0) this.announcement = '';
    }

    // Handle end-of-run slow beat before modal
    if (this.pendingOutcome) {
      this.endBeatTimer -= dt;
      this.trauma = Math.max(0, this.trauma - dt * 1.4);
      this.updateCamera(dt);
      this.animateAllCharacters(dt);
      if (this.endBeatTimer <= 0) {
        this.finalizeRun(this.pendingOutcome);
        this.pendingOutcome = null;
      }
      return;
    }

    // Decay visual flashes, camera trauma & FOV punch even during hitstop
    this.playerHitFlash = Math.max(0, this.playerHitFlash - dt * 6.5);
    this.trauma = Math.max(0, this.trauma - dt * 2.1);
    this.fovPunch = Math.max(0, this.fovPunch - dt * 14);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      this.animateAllCharacters(dt);
      return;
    }

    this.elapsedSeconds += dt;
    this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.checkWaveProgress();
    this.updateCamera(dt);
    this.animateAllCharacters(dt);

    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.08) {
      this.hudSyncAccum = 0;
      this.emitHud();
    }
  }

  private consumeQueuedVirtualActions() {
    if (this.virtualInput.lightAttackQueued) {
      this.bufferedLight = true;
      this.virtualInput.lightAttackQueued = false;
    }
    if (this.virtualInput.heavyAttackQueued) {
      this.bufferedHeavy = true;
      this.virtualInput.heavyAttackQueued = false;
    }
    if (this.virtualInput.dodgeQueued) {
      this.bufferedDodge = true;
      this.virtualInput.dodgeQueued = false;
    }
  }

  private updatePlayer(dt: number) {
    this.consumeQueuedVirtualActions();

    // Movement vector from keyboard + virtual joystick
    let moveX = this.virtualInput.moveX;
    let moveZ = this.virtualInput.moveY;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const guardInput =
      this.virtualInput.guardHeld ||
      this.keys.has('KeyL') ||
      this.keys.has('KeyF');

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) {
        this.comboStep = 0;
      }
    }

    // Regenerate stamina when not dodging/heavy attacking/blocking hit
    if (this.playerAction === 'none' && !guardInput) {
      this.playerStamina = Math.min(this.playerMaxStamina, this.playerStamina + 26 * dt);
    }

    // Process buffered actions when idle
    if (this.playerAction === 'none') {
      if (this.bufferedDodge && this.playerStamina >= 24) {
        this.bufferedDodge = false;
        this.playerStamina -= 24;
        this.playerAction = 'dodge';
        this.actionTimer = 0;
        this.actionDuration = 0.34;
        this.isGuarding = false;
        if (len > 0.1) {
          this.playerYaw = Math.atan2(moveX, moveZ);
        }
        soundFx.playDodge();
        this.spawnParticles(this.playerX, 0.15, this.playerZ, 8, 0xbca485, 3.2);
      } else if (this.bufferedHeavy && this.playerStamina >= 28) {
        this.bufferedHeavy = false;
        this.playerStamina -= 28;
        this.playerAction = 'attack_heavy';
        this.actionTimer = 0;
        this.actionDuration = 0.62;
        this.didStrikeThisSwing = false;
        this.isGuarding = false;
        this.faceNearestThreatIfClose(moveX, moveZ, len);
        soundFx.playSwing(true);
      } else if (this.bufferedLight && this.playerStamina >= 10) {
        this.bufferedLight = false;
        this.playerStamina -= 10;
        this.playerAction = 'attack_light';
        this.actionTimer = 0;
        this.actionDuration = 0.36;
        this.comboStep = (this.comboStep % 3) + 1;
        this.comboResetTimer = 0.95;
        this.didStrikeThisSwing = false;
        this.isGuarding = false;
        this.faceNearestThreatIfClose(moveX, moveZ, len);
        soundFx.playSwing(false);
      }
    }

    // Guard state
    if (this.playerAction === 'none' && guardInput && this.playerStamina > 4) {
      if (!this.isGuarding) {
        this.isGuarding = true;
        this.guardElapsed = 0;
      } else {
        this.guardElapsed += dt;
      }
      this.playerStamina = Math.max(0, this.playerStamina - 6 * dt);
    } else {
      this.isGuarding = false;
      this.guardElapsed = 0;
    }

    // Execute current action
    if (this.playerAction !== 'none') {
      this.actionTimer += dt;
      const p = Math.min(1, this.actionTimer / this.actionDuration);

      if (this.playerAction === 'dodge') {
        const dashSpeed = 13.5 * (1 - p * 0.45);
        this.playerVx = Math.sin(this.playerYaw) * dashSpeed;
        this.playerVz = Math.cos(this.playerYaw) * dashSpeed;
      } else if (this.playerAction === 'attack_light') {
        const lunge = p < 0.45 ? 4.2 : 0.4;
        this.playerVx = Math.sin(this.playerYaw) * lunge;
        this.playerVz = Math.cos(this.playerYaw) * lunge;
        if (!this.didStrikeThisSwing && p >= 0.34) {
          this.didStrikeThisSwing = true;
          this.performPlayerStrike('light');
        }
      } else if (this.playerAction === 'attack_heavy') {
        const lunge = p > 0.25 && p < 0.65 ? 5.6 : 0.2;
        this.playerVx = Math.sin(this.playerYaw) * lunge;
        this.playerVz = Math.cos(this.playerYaw) * lunge;
        if (!this.didStrikeThisSwing && p >= 0.46) {
          this.didStrikeThisSwing = true;
          this.performPlayerStrike('heavy');
        }
      } else if (this.playerAction === 'hurt') {
        this.playerVx *= 0.85;
        this.playerVz *= 0.85;
      }

      if (this.actionTimer >= this.actionDuration) {
        this.playerAction = 'none';
      }
    } else {
      const speed = this.isGuarding ? 3.2 : 6.8;
      this.playerVx = moveX * speed;
      this.playerVz = moveZ * speed;
      if (len > 0.12) {
        const targetYaw = Math.atan2(moveX, moveZ);
        this.playerYaw = this.lerpAngle(this.playerYaw, targetYaw, 1 - Math.exp(-15 * dt));
        this.playerWalkPhase += Math.hypot(this.playerVx, this.playerVz) * dt * 1.95;
        const stepCount = Math.floor(this.playerWalkPhase / Math.PI);
        if (!this.isGuarding && stepCount !== this.lastFootstepStep) {
          this.lastFootstepStep = stepCount;
          soundFx.playFootstep();
          this.spawnParticles(this.playerX, 0.08, this.playerZ, 4, 0x93c5fd, 2.2);
        }
      }
    }

    this.playerX += this.playerVx * dt;
    this.playerZ += this.playerVz * dt;
    this.resolveObstacleCollisions(true);

    const ch = CHAPTERS[this.chapterIndex];
    const clamped = clampToArena(this.playerX, this.playerZ, ch.arenaRadius, 1.3);
    this.playerX = clamped.x;
    this.playerZ = clamped.z;

    this.playerRig.root.position.set(this.playerX, 0, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
  }

  private faceNearestThreatIfClose(moveX: number, moveZ: number, inputLen: number) {
    let nearest: EnemyActor | null = null;
    let bestDistSq = 4.6 * 4.6;
    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const d2 = (e.x - this.playerX) ** 2 + (e.z - this.playerZ) ** 2;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        nearest = e;
      }
    }
    if (nearest) {
      this.playerYaw = Math.atan2(nearest.x - this.playerX, nearest.z - this.playerZ);
    } else if (inputLen > 0.15) {
      this.playerYaw = Math.atan2(moveX, moveZ);
    }
  }

  private performPlayerStrike(type: AttackType) {
    const fwdX = Math.sin(this.playerYaw);
    const fwdZ = Math.cos(this.playerYaw);
    const reach = type === 'heavy' ? 3.1 : 2.65;
    const baseDamage = type === 'heavy' ? 30 : 22 + (this.comboStep === 3 ? 8 : 0);

    let landedAny = false;
    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const result = evaluateMeleeStrike({
        attackerPos: { x: this.playerX, z: this.playerZ },
        attackerForward: { x: fwdX, z: fwdZ },
        targetPos: { x: e.x, z: e.z },
        reach: reach + (e.isBoss ? 0.35 : 0),
        arcCosineThreshold: type === 'heavy' ? -0.1 : 0.05,
        baseDamage,
        attackType: type,
        comboCount: this.comboCount,
        targetDodging: false,
        targetGuarding: false,
        targetParryWindow: false,
        targetBlockChance: e.aiState === 'hurt' ? 0 : e.blockChance,
        rngValue: Math.random(),
      });

      if (!result.connected) continue;
      landedAny = true;

      const hitX = (this.playerX + e.x) * 0.5 + fwdX * 0.25;
      const hitZ = (this.playerZ + e.z) * 0.5 + fwdZ * 0.25;

      if (result.outcome === 'blocked') {
        e.hp = Math.max(0, e.hp - result.damageDealt);
        soundFx.playParry(false);
        this.spawnParticles(hitX, 1.32, hitZ, 12, 0xfef08a, 5.8);
      } else {
        e.hp = Math.max(0, e.hp - result.damageDealt);
        this.comboCount = result.nextComboCount;
        this.maxCombo = Math.max(this.maxCombo, this.comboCount);
        this.score += result.damageDealt * (1 + Math.floor(this.comboCount / 3));
        e.hitFlash = 1.0;

        // Knockback impulse
        const dx = e.x - this.playerX;
        const dz = e.z - this.playerZ;
        const d = Math.max(0.1, Math.hypot(dx, dz));
        const push = type === 'heavy' ? 6.8 : 3.6;
        e.vx = (dx / d) * push;
        e.vz = (dz / d) * push;

        if (e.hp <= 0) {
          this.handleEnemyKO(e, hitX, hitZ);
        } else {
          if (result.staggerTarget && (!e.isBoss || type === 'heavy')) {
            e.aiState = 'hurt';
            e.stateTimer = 0.34;
          }
          soundFx.playHit(type === 'heavy', false);
          this.spawnParticles(hitX, 1.28, hitZ, type === 'heavy' ? 20 : 12, 0xfbbf24, 6.8);
        }
      }
    }

    if (landedAny) {
      this.hitstopTimer = type === 'heavy' ? 0.062 : 0.036;
      this.trauma = Math.min(1, this.trauma + (type === 'heavy' ? 0.48 : 0.24));
      this.fovPunch = Math.min(4.2, this.fovPunch + (type === 'heavy' ? 3.5 : 1.8));
      this.emitHud();
    }
  }

  private handleEnemyKO(e: EnemyActor, hitX = e.x, hitZ = e.z) {
    e.aiState = 'ko';
    e.koTimer = 0;
    this.enemiesDefeated += 1;
    this.score += e.isBoss ? 500 : 120;
    soundFx.playHit(true, true);
    this.spawnParticles(hitX, 1.25, hitZ, 26, 0xf97316, 7.6);
    this.hitstopTimer = e.isBoss ? 0.085 : 0.05;
    this.trauma = Math.min(1, this.trauma + (e.isBoss ? 0.68 : 0.36));
    this.fovPunch = 4.2;

    if (e.isBoss) {
      // Clear any remaining support bandits with KO on boss defeat
      for (const other of this.enemies) {
        if (other.id !== e.id && other.aiState !== 'ko') {
          other.hp = 0;
          other.aiState = 'ko';
          other.koTimer = 0;
          this.enemiesDefeated += 1;
        }
      }
      this.pendingOutcome = 'victory';
      this.endBeatTimer = 0.75;
    }
  }

  private updateEnemies(dt: number) {
    const ch = CHAPTERS[this.chapterIndex];
    const maxAttackers = getDifficultyMaxAttackers(this.difficulty);

    let activeAttackers = 0;
    for (const e of this.enemies) {
      if (e.aiState === 'telegraph' || e.aiState === 'attack') {
        activeAttackers++;
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.hitFlash = Math.max(0, e.hitFlash - dt * 6);

      if (e.aiState === 'ko') {
        e.koTimer += dt;
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        e.vx *= 0.88;
        e.vz *= 0.88;
        if (e.koTimer > 1.2 && !e.isBoss) {
          this.scene.remove(e.rig.root);
          this.enemies.splice(i, 1);
        } else {
          e.rig.root.position.set(e.x, 0, e.z);
        }
        continue;
      }

      if (e.cooldownTimer > 0) e.cooldownTimer -= dt;

      const dx = this.playerX - e.x;
      const dz = this.playerZ - e.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      const toPlayerYaw = Math.atan2(dx, dz);

      if (e.aiState === 'hurt') {
        e.stateTimer -= dt;
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        e.vx *= 0.86;
        e.vz *= 0.86;
        if (e.stateTimer <= 0) {
          e.aiState = 'approach';
          e.cooldownTimer = Math.max(e.cooldownTimer, 0.45);
        }
      } else if (e.aiState === 'telegraph') {
        e.stateTimer -= dt;
        e.yaw = this.lerpAngle(e.yaw, toPlayerYaw, 1 - Math.exp(-10 * dt));
        if (e.stateTimer <= 0) {
          e.aiState = 'attack';
          e.stateTimer = e.attackKind === 'heavy' ? 0.36 : 0.28;
          e.didDealAttackDamage = false;
          soundFx.playSwing(e.attackKind === 'heavy');
        }
      } else if (e.aiState === 'attack') {
        e.stateTimer -= dt;
        const lunge = e.attackKind === 'heavy' ? 6.5 : 4.2;
        e.x += Math.sin(e.yaw) * lunge * dt;
        e.z += Math.cos(e.yaw) * lunge * dt;

        if (!e.didDealAttackDamage && e.stateTimer <= 0.18) {
          e.didDealAttackDamage = true;
          this.resolveEnemyStrike(e);
        }
        if (e.stateTimer <= 0) {
          e.aiState = 'recover';
          e.stateTimer = 0.28;
          e.cooldownTimer = e.attackCooldownBase;
        }
      } else if (e.aiState === 'recover') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.aiState = e.archetype === 'flanker' ? 'strafe' : 'approach';
          e.stateTimer = 1.1;
        }
      } else {
        // Approach / Strafe decision policies
        e.yaw = this.lerpAngle(e.yaw, toPlayerYaw, 1 - Math.exp(-9 * dt));

        if (dist <= e.attackRange && e.cooldownTimer <= 0 && activeAttackers < maxAttackers) {
          activeAttackers++;
          e.aiState = 'telegraph';
          const isHeavyBossBlow = e.isBoss && Math.random() < 0.42;
          e.attackKind = isHeavyBossBlow || e.archetype === 'brute' ? 'heavy' : 'light';
          e.stateTimer = e.telegraphDuration * (e.attackKind === 'heavy' ? 1.15 : 1.0);
          soundFx.playTelegraph(e.isBoss);
        } else if (e.archetype === 'flanker' && dist < 5.5 && dist > e.attackRange * 0.9) {
          // Orbit laterally around Kwadjo
          const tangX = -dz / dist;
          const tangZ = dx / dist;
          const radial = dist > 3.6 ? 0.45 : -0.25;
          const vx = (tangX * e.strafeDir * 0.92 + (dx / dist) * radial) * e.moveSpeed;
          const vz = (tangZ * e.strafeDir * 0.92 + (dz / dist) * radial) * e.moveSpeed;
          e.x += vx * dt;
          e.z += vz * dt;
          e.walkPhase += Math.hypot(vx, vz) * dt * 1.9;
        } else if (dist > e.attackRange * 0.85) {
          const speed = e.moveSpeed;
          e.x += (dx / dist) * speed * dt;
          e.z += (dz / dist) * speed * dt;
          e.walkPhase += speed * dt * 1.9;
        }
      }

      // Soft separation between enemies so crowds stay readable
      for (let j = 0; j < this.enemies.length; j++) {
        if (i === j || this.enemies[j].aiState === 'ko') continue;
        const o = this.enemies[j];
        const sx = e.x - o.x;
        const sz = e.z - o.z;
        const sd = Math.hypot(sx, sz);
        const minSep = 1.45;
        if (sd > 0.001 && sd < minSep) {
          const push = ((minSep - sd) / minSep) * 3.5 * dt;
          e.x += (sx / sd) * push;
          e.z += (sz / sd) * push;
        }
      }

      const clamped = clampToArena(e.x, e.z, ch.arenaRadius, 1.35);
      e.x = clamped.x;
      e.z = clamped.z;
      e.rig.root.position.set(e.x, 0, e.z);
      e.rig.root.rotation.y = e.yaw;
    }
  }

  private resolveEnemyStrike(e: EnemyActor) {
    const fwdX = Math.sin(e.yaw);
    const fwdZ = Math.cos(e.yaw);
    const parryWindow = this.isGuarding && this.guardElapsed <= 0.28;

    const result = evaluateMeleeStrike({
      attackerPos: { x: e.x, z: e.z },
      attackerForward: { x: fwdX, z: fwdZ },
      targetPos: { x: this.playerX, z: this.playerZ },
      reach: e.attackRange + 0.55,
      arcCosineThreshold: e.isBoss ? -0.15 : 0.15,
      baseDamage: e.damage,
      attackType: e.attackKind,
      comboCount: this.comboCount,
      targetDodging: this.playerAction === 'dodge',
      targetGuarding: this.isGuarding,
      targetParryWindow: parryWindow,
      targetBlockChance: 0,
      rngValue: 1,
    });

    if (!result.connected) return;

    const clashX = (this.playerX + e.x) * 0.5;
    const clashZ = (this.playerZ + e.z) * 0.5;

    if (result.outcome === 'parried') {
      // Perfect parry! Stagger attacker and refund stamina
      e.aiState = 'hurt';
      e.stateTimer = 0.85;
      e.hitFlash = 0.7;
      this.playerStamina = Math.min(this.playerMaxStamina, this.playerStamina + 25);
      this.score += 75;
      this.hitstopTimer = 0.065;
      this.trauma = Math.min(1, this.trauma + 0.3);
      this.fovPunch = 3.2;
      soundFx.playParry(true);
      this.spawnParticles(clashX, 1.32, clashZ, 22, 0x60a5fa, 7.0);
      this.showAnnouncement('Parade Parfaite !', 0.9);
      this.emitHud();
      return;
    }

    if (result.outcome === 'blocked') {
      this.playerHp = Math.max(0, this.playerHp - result.damageDealt);
      this.playerStamina = Math.max(0, this.playerStamina - 16);
      soundFx.playParry(false);
      this.spawnParticles(clashX, 1.28, clashZ, 11, 0xfef08a, 4.8);
    } else {
      this.playerHp = Math.max(0, this.playerHp - result.damageDealt);
      this.comboCount = 0;
      this.playerHitFlash = 1.0;
      this.playerAction = 'hurt';
      this.actionTimer = 0;
      this.actionDuration = 0.24;
      this.hitstopTimer = 0.045;
      this.trauma = Math.min(1, this.trauma + 0.48);
      this.fovPunch = 2.6;
      soundFx.playPlayerHurt();
      this.spawnParticles(clashX, 1.25, clashZ, 16, 0xef4444, 5.8);
    }

    if (this.playerHp <= 0 && !this.pendingOutcome) {
      this.pendingOutcome = 'defeat';
      this.endBeatTimer = 0.65;
    }
    this.emitHud();
  }

  private checkWaveProgress() {
    if (this.pendingOutcome) return;
    const alive = this.enemies.filter((e) => e.aiState !== 'ko').length;
    if (alive > 0) return;

    const ch = CHAPTERS[this.chapterIndex];
    if (this.waveIndex + 1 < ch.waves.length) {
      this.waveIndex += 1;
      const heal = DIFFICULTY_CONFIGS[this.difficulty].playerHealPerWave;
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + heal);
      this.spawnWave(this.waveIndex);
      this.showAnnouncement(`Vague ${this.waveIndex + 1}/${ch.waves.length}`, 1.8);
      this.emitHud();
    } else if (!this.bossActive) {
      const heal = DIFFICULTY_CONFIGS[this.difficulty].playerHealPerWave;
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + heal);
      this.spawnBossEncounter();
      this.emitHud();
    }
  }

  private finalizeRun(outcome: 'victory' | 'defeat') {
    const ch = CHAPTERS[this.chapterIndex];
    const boss = this.enemies.find((e) => e.isBoss);
    const bossHpRemainingPercent =
      outcome === 'victory'
        ? 0
        : boss
          ? Math.round((boss.hp / Math.max(1, boss.maxHp)) * 100)
          : 100;

    soundFx.stopCombatMusic();
    if (outcome === 'victory') {
      soundFx.playVictory(ch.isFinalChapter);
    } else {
      soundFx.playDefeat();
    }

    this.phase = 'gameover';
    this.clearHeldInputs();
    this.emitHud();
    this.callbacks.onRunEnd({
      outcome,
      chapterNumber: ch.id,
      chapterTitle: ch.title,
      bossName: ch.bossName,
      difficulty: this.difficulty,
      isFinalVictory: outcome === 'victory' && ch.isFinalChapter,
      enemiesDefeated: this.enemiesDefeated,
      maxCombo: this.maxCombo,
      score: this.score,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      bossHpRemainingPercent,
    });
  }

  private resolveObstacleCollisions(isPlayer: boolean) {
    if (!this.arena || !isPlayer) return;
    for (const obs of this.arena.obstacles) {
      const dx = this.playerX - obs.x;
      const dz = this.playerZ - obs.z;
      const minD = obs.radius + 0.55;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minD) {
        this.playerX = obs.x + (dx / d) * minD;
        this.playerZ = obs.z + (dz / d) * minD;
      }
    }
  }

  private updateCamera(dt: number) {
    const dampPos = 1 - Math.exp(-9.5 * dt);
    const dampLook = 1 - Math.exp(-12.5 * dt);

    // Close-quarters melee focus bias toward nearest active opponent
    let focusX = this.playerX;
    let focusZ = this.playerZ;
    let nearestDistSq = 81;
    let inCloseDuels = false;
    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const d2 = (e.x - this.playerX) ** 2 + (e.z - this.playerZ) ** 2;
      if (d2 < nearestDistSq) {
        nearestDistSq = d2;
        inCloseDuels = d2 < 24;
        focusX = this.playerX * 0.62 + e.x * 0.38;
        focusZ = this.playerZ * 0.62 + e.z * 0.38;
      }
    }

    const ch = CHAPTERS[this.chapterIndex];
    const desiredX = focusX * 0.88;
    const desiredY = inCloseDuels ? 3.25 : 3.75;
    const desiredZ = Math.min(ch.arenaRadius + 4.8, this.playerZ + (inCloseDuels ? 5.35 : 6.25));

    this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, desiredX, dampPos);
    this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, desiredY, dampPos);
    this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, desiredZ, dampPos);

    this.camTarget.x = THREE.MathUtils.lerp(this.camTarget.x, focusX, dampLook);
    this.camTarget.y = THREE.MathUtils.lerp(this.camTarget.y, 1.24, dampLook);
    this.camTarget.z = THREE.MathUtils.lerp(this.camTarget.z, focusZ - 0.35, dampLook);

    const targetFov = Math.max(42, 48 - this.fovPunch);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-16 * dt));
      this.camera.updateProjectionMatrix();
    }

    const shake = this.trauma * this.trauma * 0.44;
    this.camera.position.set(
      this.camPos.x + (Math.random() - 0.5) * shake,
      this.camPos.y + (Math.random() - 0.5) * shake,
      this.camPos.z + (Math.random() - 0.5) * shake
    );
    this.camera.lookAt(this.camTarget);
  }

  private animateAllCharacters(dt: number) {
    // Player pose
    let pPose: HumanoidPose = 'idle';
    let pProgress = 0;

    if (this.pendingOutcome === 'defeat') {
      pPose = 'ko';
      pProgress = Math.min(1, (0.65 - this.endBeatTimer) / 0.55);
    } else if (this.playerAction === 'attack_light') {
      pPose =
        this.comboStep === 1
          ? 'attack_light_1'
          : this.comboStep === 2
            ? 'attack_light_2'
            : 'attack_light_3';
      pProgress = Math.min(1, this.actionTimer / this.actionDuration);
    } else if (this.playerAction === 'attack_heavy') {
      pPose = 'attack_heavy';
      pProgress = Math.min(1, this.actionTimer / this.actionDuration);
    } else if (this.playerAction === 'dodge') {
      pPose = 'dodge';
      pProgress = Math.min(1, this.actionTimer / this.actionDuration);
    } else if (this.playerAction === 'hurt') {
      pPose = 'hurt';
    } else if (this.isGuarding) {
      pPose = 'guard';
    } else if (Math.hypot(this.playerVx, this.playerVz) > 0.6) {
      pPose = 'run';
    }

    animateHumanoid(
      this.playerRig,
      {
        pose: pPose,
        time: this.totalTime,
        walkPhase: this.playerWalkPhase,
        poseProgress: pProgress,
        hitFlash: this.playerHitFlash,
        telegraphIntensity: 0,
      },
      dt
    );

    // Enemy poses
    for (const e of this.enemies) {
      let ePose: HumanoidPose = 'idle';
      let eProgress = 0;
      let telegraph = 0;

      if (e.aiState === 'ko') {
        ePose = 'ko';
        eProgress = Math.min(1, e.koTimer / 0.45);
      } else if (e.aiState === 'hurt') {
        ePose = 'hurt';
      } else if (e.aiState === 'telegraph') {
        ePose = 'telegraph';
        telegraph = 1 - Math.max(0, e.stateTimer / Math.max(0.1, e.telegraphDuration)) * 0.35;
      } else if (e.aiState === 'attack') {
        ePose = e.attackKind === 'heavy' ? 'attack_heavy' : 'attack_light_1';
        eProgress = 1 - Math.max(0, e.stateTimer / 0.32);
      } else if (e.aiState === 'approach' || e.aiState === 'strafe') {
        ePose = 'run';
      }

      animateHumanoid(
        e.rig,
        {
          pose: ePose,
          time: this.totalTime + e.id,
          walkPhase: e.walkPhase,
          poseProgress: eProgress,
          hitFlash: e.hitFlash,
          telegraphIntensity: telegraph,
        },
        dt
      );
    }
  }

  private updateParticles(dt: number) {
    let anyActive = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.05, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const s = p.scale * (p.life / p.maxLife);
      _vecA.set(p.x, p.y, p.z);
      _euler.set(p.life * 8, p.life * 6, 0);
      _quat.setFromEuler(_euler);
      _scaleVec.set(s, s, s);
      _mat4.compose(_vecA, _quat, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  private emitHud() {
    const ch = CHAPTERS[this.chapterIndex];
    const boss = this.enemies.find((e) => e.isBoss);
    const alive = this.enemies.filter((e) => e.aiState !== 'ko').length;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      chapterIndex: this.chapterIndex,
      chapterNumber: ch.id,
      chapterTitle: ch.title,
      difficulty: this.difficulty,
      playerHp: Math.round(this.playerHp),
      playerMaxHp: this.playerMaxHp,
      playerStamina: Math.round(this.playerStamina),
      playerMaxStamina: this.playerMaxStamina,
      isGuarding: this.isGuarding,
      isParryWindow: this.isGuarding && this.guardElapsed <= 0.28,
      comboCount: this.comboCount,
      maxCombo: this.maxCombo,
      score: Math.round(this.score),
      waveIndex: this.waveIndex,
      totalWaves: ch.waves.length,
      enemiesAlive: alive,
      enemiesDefeated: this.enemiesDefeated,
      totalChapterEnemies: this.totalChapterEnemies,
      bossActive: this.bossActive,
      bossName: ch.bossName,
      bossTitle: ch.bossTitle,
      bossHp: boss ? Math.round(boss.hp) : 0,
      bossMaxHp: boss ? Math.round(boss.maxHp) : 1,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      announcement: this.announcement,
    });
  }

  public dispose() {
    this.disposed = true;
    soundFx.stopCombatMusic();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearHeldInputs);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.resizeObserver.disconnect();
    this.clearEnemies();
    this.arena?.dispose();
    this.textures?.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.emberMesh.geometry.dispose();
    (this.emberMesh.material as THREE.Material).dispose();
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
    this.rippleMesh.geometry.dispose();
    (this.rippleMesh.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
