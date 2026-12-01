import * as THREE from 'three';
import type { EnemyArchetype } from './types';

export type HumanoidPose =
  | 'showcase'
  | 'idle'
  | 'run'
  | 'attack_light_1'
  | 'attack_light_2'
  | 'attack_light_3'
  | 'attack_heavy'
  | 'guard'
  | 'dodge'
  | 'telegraph'
  | 'hurt'
  | 'ko';

export interface HumanoidRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  weaponPivot: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  cape: THREE.Mesh | null;
  shadowDisc: THREE.Mesh;
  telegraphRing: THREE.Mesh | null;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  swordGlowMesh: THREE.Mesh;
}

export interface CharacterBuildOptions {
  role: 'kwadjo' | EnemyArchetype;
  isFinalBoss?: boolean;
  scale?: number;
  fabricBump?: THREE.Texture;
  steelRoughness?: THREE.Texture;
}

function createSwordGeometry(length: number, width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw * 0.85, length * 0.82);
  shape.lineTo(0, length);
  shape.lineTo(-hw * 0.85, length * 0.82);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.011);
  return geo;
}

function createCapeGeometry(width: number, height: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 4, 6);
  // Shift pivot to top edge
  geo.translate(0, -height * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.abs(y) / height;
    // Taper wider at bottom + gentle curve away from back
    pos.setX(i, pos.getX(i) * (0.72 + t * 0.55));
    pos.setZ(i, -0.08 * Math.sin(t * Math.PI) - t * 0.14);
  }
  geo.computeVertexNormals();
  return geo;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

function getSharedShadowTex(): THREE.CanvasTexture {
  if (!sharedShadowTex) {
    sharedShadowTex = createContactShadowTexture();
  }
  return sharedShadowTex;
}

export function buildHumanoidCharacter(opts: CharacterBuildOptions): HumanoidRig {
  const isKwadjo = opts.role === 'kwadjo';
  const isBoss = opts.role === 'boss';
  const isFinal = Boolean(opts.isFinalBoss);
  const isBrute = opts.role === 'brute';
  const isFlanker = opts.role === 'flanker';

  const root = new THREE.Group();
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissives: THREE.Color[] = [];

  const registerMat = (mat: THREE.MeshStandardMaterial) => {
    flashMaterials.push(mat);
    baseEmissives.push(mat.emissive.clone());
    return mat;
  };

  // Palette per role
  const skinColor = isKwadjo
    ? 0x4b2c1a
    : isFinal
      ? 0x7a5746
      : isBrute
        ? 0x8f6b56
        : 0xa6836d;

  const tunicColor = isKwadjo
    ? 0x1d3557 // Deep ancestral indigo
    : isFinal
      ? 0x1a0b0e // Obsidian crimson for Atamaro
      : isBoss
        ? 0x5c1414
        : isFlanker
          ? 0x222730
          : isBrute
            ? 0x4a3123
            : 0x6b2c24;

  const armorColor = isKwadjo
    ? 0xd4a13c // Ancestral brass/gold
    : isFinal
      ? 0xf5b324 // Plundered royal gold for Atamaro
      : isBoss
        ? 0x9ca3af
        : isBrute
          ? 0x52525b
          : 0x3f3f46;

  const leatherColor = isKwadjo ? 0x3b2214 : 0x261a14;
  const accentClothColor = isKwadjo ? 0xc83e2b : isFinal ? 0x991b1b : isBoss ? 0xb45309 : 0x7c2d12;

  const skinMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: skinColor,
      roughness: 0.62,
      metalness: 0.04,
    })
  );

  const tunicMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: tunicColor,
      roughness: 0.85,
      metalness: 0.05,
      bumpMap: opts.fabricBump ?? null,
      bumpScale: 0.015,
    })
  );

  const leatherMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: leatherColor,
      roughness: 0.56,
      metalness: 0.08,
    })
  );

  const armorMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: armorColor,
      roughness: isKwadjo || isFinal ? 0.24 : 0.36,
      metalness: isKwadjo || isFinal ? 0.88 : 0.72,
      roughnessMap: opts.steelRoughness ?? null,
    })
  );

  const accentMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: accentClothColor,
      roughness: 0.8,
      metalness: 0.06,
      side: THREE.DoubleSide,
    })
  );

  const steelMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: isFinal ? 0xffe4a0 : 0xdde3ec,
      roughness: 0.16,
      metalness: 0.94,
      roughnessMap: opts.steelRoughness ?? null,
    })
  );

  const darkEyeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({
    color: isFinal ? 0xff4433 : 0xf2ece1,
    emissive: isFinal ? 0xaa1100 : 0x000000,
    emissiveIntensity: isFinal ? 0.8 : 0,
    roughness: 0.3,
  });

  // Contact shadow grounded at y=0.015
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.75),
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.018;
  root.add(shadowDisc);

  // Enemy telegraph ground ring (hidden unless telegraphing)
  let telegraphRing: THREE.Mesh | null = null;
  if (!isKwadjo) {
    const ringGeo = new THREE.RingGeometry(0.68, 0.94, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: isBoss ? 0xf97316 : 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    telegraphRing = new THREE.Mesh(ringGeo, ringMat);
    telegraphRing.rotation.x = -Math.PI / 2;
    telegraphRing.position.y = 0.028;
    root.add(telegraphRing);
  }

  // Hips / Pelvis (center of mass at y = 0.95)
  const hips = new THREE.Group();
  hips.position.y = 0.96;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.2, 12), leatherMat);
  pelvisMesh.scale.set(1.15, 1, 0.82);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  // Waist belt + buckle + loincloth/tasset
  const beltMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.08, 14), armorMat);
  beltMesh.scale.set(1.12, 1, 0.84);
  beltMesh.position.y = 0.06;
  hips.add(beltMesh);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.05), armorMat);
  buckle.position.set(0, 0.06, 0.17);
  hips.add(buckle);

  const frontTasset = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.03), accentMat);
  frontTasset.position.set(0, -0.14, 0.16);
  hips.add(frontTasset);

  // Torso & Ribcage
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  hips.add(torso);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.24, 12), tunicMat);
  abdomen.scale.set(1.14, 1, 0.78);
  abdomen.position.y = 0.12;
  abdomen.castShadow = true;
  torso.add(abdomen);

  const chest = new THREE.Group();
  chest.position.y = 0.24;
  torso.add(chest);

  const chestWidth = isBrute || isBoss ? 1.32 : isFlanker ? 1.06 : 1.2;
  const ribcage = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.32, 14), tunicMat);
  ribcage.scale.set(chestWidth, 1, 0.82);
  ribcage.position.y = 0.14;
  ribcage.castShadow = true;
  chest.add(ribcage);

  // Chest armor plate / sash
  if (isKwadjo) {
    // Diagonal warrior sash & pectoral medallion
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 8, 18), accentMat);
    sash.rotation.set(Math.PI * 0.35, 0.3, 0.55);
    sash.position.set(0, 0.14, 0.01);
    sash.scale.set(1.1, 1.25, 0.85);
    chest.add(sash);

    const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.12, 6), armorMat);
    chestPlate.rotation.x = Math.PI / 2;
    chestPlate.scale.set(1.1, 0.32, 1.0);
    chestPlate.position.set(0, 0.18, 0.18);
    chest.add(chestPlate);
  } else {
    const cuirass = new THREE.Mesh(new THREE.BoxGeometry(0.38 * chestWidth, 0.26, 0.31), armorMat);
    cuirass.position.set(0, 0.15, 0.02);
    cuirass.castShadow = true;
    chest.add(cuirass);
  }

  // Cape / Cloak for Kwadjo, Bosses & Atamaro
  let cape: THREE.Mesh | null = null;
  if (isKwadjo || isBoss || isFlanker) {
    const capeGeo = createCapeGeometry(isBoss ? 0.72 : 0.54, isBoss ? 1.15 : 0.92);
    cape = new THREE.Mesh(capeGeo, accentMat);
    cape.position.set(0, 0.28, -0.17);
    cape.castShadow = true;
    chest.add(cape);
  }

  // Neck + Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.088, 0.12, 10), skinMat);
  neck.position.y = 0.33;
  chest.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.44;
  chest.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.138, 16, 14), skinMat);
  cranium.scale.set(0.92, 1.12, 1.0);
  cranium.castShadow = true;
  head.add(cranium);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.14), skinMat);
  jaw.position.set(0, -0.06, 0.03);
  head.add(jaw);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.06, 0.05), skinMat);
  nose.position.set(0, -0.01, 0.13);
  head.add(nose);

  const browRidge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.05), skinMat);
  browRidge.position.set(0, 0.042, 0.118);
  head.add(browRidge);

  // Eyes (realistic proportions under brow)
  [-0.042, 0.042].forEach((ex) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), eyeWhiteMat);
    sclera.scale.set(1.15, 0.72, 0.7);
    sclera.position.set(ex, 0.018, 0.12);
    head.add(sclera);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), darkEyeMat);
    pupil.position.set(ex, 0.018, 0.129);
    head.add(pupil);
  });

  // Headgear / Hair / War Paint
  if (isKwadjo) {
    // Sculpted warrior locs / crown + crimson headband
    const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.134, 0.134, 0.045, 16), accentMat);
    headband.position.y = 0.06;
    head.add(headband);

    for (let i = 0; i < 7; i++) {
      const ang = -0.9 + (i / 6) * 1.8;
      const loc = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.022, 0.13, 4, 6),
        new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.9 })
      );
      loc.position.set(Math.sin(ang) * 0.11, 0.08, -Math.cos(ang) * 0.09 - 0.03);
      loc.rotation.x = -0.35;
      head.add(loc);
    }

    // Gold war markings on cheeks
    [-0.065, 0.065].forEach((cx) => {
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, 0.01), armorMat);
      mark.position.set(cx, -0.025, 0.12);
      head.add(mark);
    });
  } else if (isBoss) {
    // Imposing war-helm with horns/crest
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), armorMat);
    helm.position.y = 0.02;
    head.add(helm);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.08), armorMat);
    visor.position.set(0, 0.055, 0.1);
    head.add(visor);

    [-1, 1].forEach((side) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, isFinal ? 0.26 : 0.18, 8), isFinal ? armorMat : steelMat);
      horn.position.set(side * 0.13, 0.14, 0);
      horn.rotation.z = -side * 0.55;
      head.add(horn);
    });

    if (isFinal) {
      // Atamaro royal crimson plume
      const plume = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.26), accentMat);
      plume.position.set(0, 0.18, -0.02);
      head.add(plume);
    }
  } else if (isFlanker) {
    // Hood + mask
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), tunicMat);
    hood.position.set(0, 0.02, -0.01);
    head.add(hood);
    const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.1, 12), accentMat);
    mask.position.set(0, -0.05, 0.02);
    head.add(mask);
  } else {
    // Colonial/mercenary iron cap or wide brimmed helmet
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.155, 0.09, 14), armorMat);
    cap.position.y = 0.08;
    head.add(cap);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 16), armorMat);
    brim.position.y = 0.045;
    head.add(brim);
  }

  // Arms builder helper
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (0.28 * (chestWidth > 1.2 ? 1.06 : 1)), 0.25, 0);
    chest.add(shoulder);

    // Shoulder pauldron
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(isBoss || isKwadjo ? 0.115 : 0.092, 10, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
      isKwadjo || isBoss || isBrute ? armorMat : tunicMat
    );
    pauldron.rotation.z = -side * 0.35;
    shoulder.add(pauldron);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 6, 10), skinMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.18, 6, 10), skinMat);
    forearm.position.y = -0.12;
    forearm.castShadow = true;
    elbow.add(forearm);

    const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.055, 0.16, 10), armorMat);
    bracer.position.y = -0.14;
    elbow.add(bracer);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), skinMat);
    hand.position.y = -0.25;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Weapon attached to right hand
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0, -0.26, 0.03);
  weaponPivot.rotation.x = Math.PI * 0.45;
  rightArm.elbow.add(weaponPivot);

  const swordScale = isFinal ? 1.38 : isBoss ? 1.24 : isBrute ? 1.12 : 1.0;

  // Pommel + Grip + Crossguard
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.036 * swordScale, 0), armorMat);
  pommel.position.y = -0.13 * swordScale;
  weaponPivot.add(pommel);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.2 * swordScale, 8), leatherMat);
  grip.position.y = -0.02 * swordScale;
  weaponPivot.add(grip);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24 * swordScale, 0.032 * swordScale, 0.045 * swordScale), armorMat);
  guard.position.y = 0.09 * swordScale;
  weaponPivot.add(guard);

  const bladeLen = (isKwadjo ? 1.05 : isFlanker ? 0.84 : 0.98) * swordScale;
  const bladeWidth = (isBrute ? 0.12 : 0.085) * swordScale;
  const bladeGeo = createSwordGeometry(bladeLen, bladeWidth);
  const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
  bladeMesh.position.y = 0.1 * swordScale;
  bladeMesh.castShadow = true;
  weaponPivot.add(bladeMesh);

  // Subtle slash arc / weapon glint mesh (active during swings)
  const swordGlowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22 * swordScale, bladeLen * 1.05),
    new THREE.MeshBasicMaterial({
      color: isKwadjo ? 0xfbbf24 : 0xef4444,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  swordGlowMesh.position.set(0, 0.1 * swordScale + bladeLen * 0.5, -0.06);
  swordGlowMesh.rotation.y = Math.PI / 2;
  weaponPivot.add(swordGlowMesh);

  // Flanker gets off-hand dagger
  if (isFlanker) {
    const offDagger = new THREE.Mesh(createSwordGeometry(0.55, 0.055), steelMat);
    offDagger.position.set(0, -0.26, 0.03);
    offDagger.rotation.x = Math.PI * 0.5;
    leftArm.elbow.add(offDagger);
  }

  // Legs builder helper
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, -0.06, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.28, 6, 10), tunicMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 8), armorMat);
    kneePad.position.z = 0.03;
    knee.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.28, 6, 10), leatherMat);
    shin.position.y = -0.2;
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.25), leatherMat);
    boot.position.set(0, -0.43, 0.05);
    boot.castShadow = true;
    knee.add(boot);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const finalScale = opts.scale ?? 1.0;
  root.scale.setScalar(finalScale);

  return {
    root,
    hips,
    torso,
    chest,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    weaponPivot,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    cape,
    shadowDisc,
    telegraphRing,
    flashMaterials,
    baseEmissives,
    swordGlowMesh,
  };
}

export interface PoseAnimationState {
  pose: HumanoidPose;
  time: number;
  walkPhase: number;
  poseProgress: number; // 0..1 within attack/dodge/ko
  hitFlash: number; // 0..1
  telegraphIntensity: number; // 0..1
}

export function animateHumanoid(rig: HumanoidRig, state: PoseAnimationState, dt: number) {
  const lerpAlpha = 1 - Math.exp(-16 * dt);

  let hipsY = 0.96;
  let hipsRotX = 0;
  let hipsRotZ = 0;
  let torsoRotX = 0.06;
  let torsoRotY = 0;
  let headRotX = 0;
  let headRotY = 0;

  let lShX = 0.15;
  let lShZ = 0.18;
  let lElX = -0.45;

  let rShX = -0.25;
  let rShZ = -0.22;
  let rElX = -0.65;
  let wpnRotX = Math.PI * 0.44;
  let wpnRotZ = 0;

  let lHipX = -0.08;
  let lKneeX = 0.15;
  let rHipX = 0.08;
  let rKneeX = 0.15;
  let capeRotX = 0.12;
  let glowOpacity = 0;

  const p = state.poseProgress;

  switch (state.pose) {
    case 'showcase': {
      const breath = Math.sin(state.time * 2.1);
      hipsY = 0.96 + breath * 0.015;
      torsoRotY = -0.24;
      headRotY = 0.24;
      rShX = -0.32 + breath * 0.04;
      rShZ = -0.62;
      rElX = -0.58;
      wpnRotX = Math.PI * 0.44;
      wpnRotZ = -0.28;
      lShX = 0.18;
      lShZ = 0.24;
      lElX = -0.55;
      lHipX = -0.18;
      lKneeX = 0.28;
      rHipX = 0.22;
      rKneeX = 0.16;
      capeRotX = 0.18 + Math.sin(state.time * 2.7) * 0.08;
      break;
    }
    case 'idle': {
      const breath = Math.sin(state.time * 3.0);
      hipsY = 0.94 + breath * 0.018;
      torsoRotX = 0.12;
      torsoRotY = -0.18;
      headRotY = 0.18;
      rShX = -0.45 + breath * 0.05;
      rShZ = -0.28;
      rElX = -0.82;
      lShX = -0.22;
      lShZ = 0.3;
      lElX = -0.75;
      lHipX = -0.22;
      lKneeX = 0.34;
      rHipX = 0.24;
      rKneeX = 0.2;
      capeRotX = 0.15 + Math.sin(state.time * 3.2) * 0.06;
      break;
    }
    case 'run': {
      const s = Math.sin(state.walkPhase);
      const c = Math.cos(state.walkPhase);
      hipsY = 0.93 + Math.abs(c) * 0.065;
      torsoRotX = 0.24;
      torsoRotY = s * 0.18;
      lHipX = s * 0.78;
      lKneeX = Math.max(0.08, -c * 0.85 + 0.25);
      rHipX = -s * 0.78;
      rKneeX = Math.max(0.08, c * 0.85 + 0.25);
      lShX = -s * 0.65;
      lElX = -0.8;
      rShX = s * 0.45 - 0.35;
      rShZ = -0.3;
      rElX = -0.7;
      wpnRotX = Math.PI * 0.52;
      capeRotX = 0.55 + Math.sin(state.time * 10) * 0.14;
      break;
    }
    case 'attack_light_1': {
      // Windup (0..0.28), slash (0.28..0.65), follow-through
      const swing = p < 0.25 ? -p * 4 : Math.sin(Math.min(1, (p - 0.25) / 0.55) * Math.PI);
      torsoRotX = 0.22;
      torsoRotY = p < 0.25 ? -0.65 : -0.65 + Math.min(1, (p - 0.25) / 0.45) * 1.45;
      rShX = -1.1 + swing * 0.4;
      rShZ = p < 0.25 ? -0.9 : 0.65;
      rElX = -0.35;
      wpnRotX = Math.PI * 0.6;
      wpnRotZ = 0.45;
      lShX = 0.35;
      lShZ = 0.45;
      lHipX = -0.4;
      lKneeX = 0.55;
      rHipX = 0.35;
      glowOpacity = p > 0.2 && p < 0.72 ? 0.75 : 0;
      capeRotX = 0.45;
      break;
    }
    case 'attack_light_2': {
      // Reverse backhand sweep
      const t = Math.min(1, p / 0.65);
      torsoRotX = 0.24;
      torsoRotY = 0.75 - t * 1.5;
      rShX = -0.95;
      rShZ = 0.75 - t * 1.65;
      rElX = -0.3;
      wpnRotX = Math.PI * 0.55;
      wpnRotZ = -0.5;
      lHipX = 0.3;
      rHipX = -0.38;
      rKneeX = 0.5;
      glowOpacity = p > 0.15 && p < 0.75 ? 0.78 : 0;
      capeRotX = 0.48;
      break;
    }
    case 'attack_light_3': {
      // Lunging diagonal finisher
      const t = Math.min(1, p / 0.6);
      hipsY = 0.86;
      torsoRotX = 0.38;
      torsoRotY = -0.8 + t * 1.6;
      rShX = -1.65 + t * 1.45;
      rShZ = -0.4 + t * 0.75;
      rElX = -0.2;
      wpnRotX = Math.PI * 0.62;
      lHipX = -0.58;
      lKneeX = 0.8;
      rHipX = 0.52;
      glowOpacity = p > 0.18 && p < 0.78 ? 0.9 : 0;
      capeRotX = 0.62;
      break;
    }
    case 'attack_heavy': {
      // Overhead leap & crushing downward cleave
      if (p < 0.38) {
        const w = p / 0.38;
        hipsY = 0.96 + w * 0.22;
        torsoRotX = -0.25 * w;
        rShX = -2.5 * w;
        rElX = -0.4;
        lShX = -2.1 * w;
        lElX = -0.5;
      } else {
        const s = Math.min(1, (p - 0.38) / 0.34);
        hipsY = 1.18 - s * 0.32;
        torsoRotX = -0.25 + s * 0.72;
        rShX = -2.5 + s * 2.15;
        rElX = -0.25;
        lShX = -2.1 + s * 1.9;
        wpnRotX = Math.PI * 0.58;
        glowOpacity = p < 0.78 ? 0.95 : 0;
      }
      lHipX = -0.45;
      lKneeX = 0.65;
      rHipX = 0.42;
      capeRotX = 0.72;
      break;
    }
    case 'guard': {
      hipsY = 0.88;
      torsoRotX = 0.14;
      torsoRotY = -0.28;
      rShX = -1.05;
      rShZ = 0.42;
      rElX = -1.05;
      wpnRotX = Math.PI * 0.2;
      wpnRotZ = 0.85;
      lShX = -0.75;
      lShZ = 0.2;
      lElX = -1.1;
      lHipX = -0.28;
      lKneeX = 0.45;
      rHipX = 0.28;
      rKneeX = 0.32;
      break;
    }
    case 'dodge': {
      hipsY = 0.74;
      hipsRotX = 0.45;
      torsoRotX = 0.55;
      rShX = 0.55;
      lShX = 0.55;
      lHipX = -0.65;
      lKneeX = 0.95;
      rHipX = 0.35;
      rKneeX = 0.75;
      capeRotX = 0.85;
      break;
    }
    case 'telegraph': {
      const pulse = Math.sin(state.time * 18) * 0.06;
      hipsY = 0.89;
      torsoRotX = -0.14;
      torsoRotY = -0.55;
      rShX = -2.15 + pulse;
      rShZ = -0.55;
      rElX = -0.45;
      lShX = -0.4;
      lShZ = 0.45;
      lHipX = -0.3;
      lKneeX = 0.48;
      rHipX = 0.32;
      break;
    }
    case 'hurt': {
      hipsY = 0.9;
      torsoRotX = -0.38;
      headRotX = -0.3;
      rShX = 0.25;
      rShZ = -0.6;
      lShX = 0.25;
      lShZ = 0.6;
      break;
    }
    case 'ko': {
      const fall = Math.min(1, p * 1.4);
      hipsY = 0.96 - fall * 0.78;
      hipsRotX = -fall * (Math.PI * 0.48);
      hipsRotZ = fall * 0.22;
      rShX = -0.4;
      rShZ = -0.8;
      lShX = -0.3;
      lShZ = 0.8;
      lKneeX = 0.2;
      rKneeX = 0.35;
      capeRotX = 0.05;
      break;
    }
  }

  rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, hipsY, lerpAlpha);
  rig.hips.rotation.x = THREE.MathUtils.lerp(rig.hips.rotation.x, hipsRotX, lerpAlpha);
  rig.hips.rotation.z = THREE.MathUtils.lerp(rig.hips.rotation.z, hipsRotZ, lerpAlpha);

  rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, torsoRotX, lerpAlpha);
  rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, torsoRotY, lerpAlpha);

  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, headRotX, lerpAlpha);
  rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, headRotY, lerpAlpha);

  rig.leftShoulder.rotation.x = THREE.MathUtils.lerp(rig.leftShoulder.rotation.x, lShX, lerpAlpha);
  rig.leftShoulder.rotation.z = THREE.MathUtils.lerp(rig.leftShoulder.rotation.z, lShZ, lerpAlpha);
  rig.leftElbow.rotation.x = THREE.MathUtils.lerp(rig.leftElbow.rotation.x, lElX, lerpAlpha);

  rig.rightShoulder.rotation.x = THREE.MathUtils.lerp(rig.rightShoulder.rotation.x, rShX, lerpAlpha);
  rig.rightShoulder.rotation.z = THREE.MathUtils.lerp(rig.rightShoulder.rotation.z, rShZ, lerpAlpha);
  rig.rightElbow.rotation.x = THREE.MathUtils.lerp(rig.rightElbow.rotation.x, rElX, lerpAlpha);

  rig.weaponPivot.rotation.x = THREE.MathUtils.lerp(rig.weaponPivot.rotation.x, wpnRotX, lerpAlpha);
  rig.weaponPivot.rotation.z = THREE.MathUtils.lerp(rig.weaponPivot.rotation.z, wpnRotZ, lerpAlpha);

  rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, lHipX, lerpAlpha);
  rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, lKneeX, lerpAlpha);
  rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, rHipX, lerpAlpha);
  rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, rKneeX, lerpAlpha);

  if (rig.cape) {
    rig.cape.rotation.x = THREE.MathUtils.lerp(rig.cape.rotation.x, capeRotX, lerpAlpha);
  }

  const glowMat = rig.swordGlowMesh.material as THREE.MeshBasicMaterial;
  glowMat.opacity = glowOpacity;

  // Hit flash & telegraph emissive glow
  for (let i = 0; i < rig.flashMaterials.length; i++) {
    const mat = rig.flashMaterials[i];
    const base = rig.baseEmissives[i];
    if (state.hitFlash > 0.01) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = state.hitFlash * 1.4;
    } else if (state.telegraphIntensity > 0.01) {
      mat.emissive.setHex(0xff5500);
      mat.emissiveIntensity = state.telegraphIntensity * 0.55;
    } else {
      mat.emissive.copy(base);
      mat.emissiveIntensity = base.r > 0 || base.g > 0 || base.b > 0 ? 0.5 : 0;
    }
  }

  if (rig.telegraphRing) {
    const ringMat = rig.telegraphRing.material as THREE.MeshBasicMaterial;
    ringMat.opacity = state.telegraphIntensity * 0.85;
    const s = 0.85 + state.telegraphIntensity * 0.4;
    rig.telegraphRing.scale.set(s, s, 1);
  }
}
