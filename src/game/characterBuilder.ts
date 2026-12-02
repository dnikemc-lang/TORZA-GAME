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
  armorAlbedo?: THREE.Texture;
  emberTrail?: THREE.Texture;
}

// --- Shared Organic Lathe Geometries (built once, reused across all characters) ---
let cachedGeo: {
  torso: THREE.LatheGeometry;
  pelvis: THREE.LatheGeometry;
  upperArm: THREE.LatheGeometry;
  forearm: THREE.LatheGeometry;
  thigh: THREE.LatheGeometry;
  calf: THREE.LatheGeometry;
  tunicSkirt: THREE.LatheGeometry;
  pauldron: THREE.SphereGeometry;
} | null = null;

function getAnatomicalGeometries() {
  if (cachedGeo) return cachedGeo;

  // Athletic human torso from waist (y=0) to collar/neck base (y=0.52)
  const torso = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.155, 0.02),
      new THREE.Vector2(0.15, 0.1), // waist
      new THREE.Vector2(0.175, 0.2), // obliques / lats
      new THREE.Vector2(0.215, 0.34), // ribcage / pectorals
      new THREE.Vector2(0.205, 0.43), // upper chest
      new THREE.Vector2(0.14, 0.49), // trapezius slope
      new THREE.Vector2(0.08, 0.52), // neck socket
    ],
    18
  );
  torso.computeVertexNormals();

  // Pelvis / hips
  const pelvis = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, -0.11),
      new THREE.Vector2(0.165, -0.08),
      new THREE.Vector2(0.185, 0.0),
      new THREE.Vector2(0.165, 0.09),
      new THREE.Vector2(0.01, 0.11),
    ],
    16
  );
  pelvis.computeVertexNormals();

  // Deltoid-to-bicep upper arm (pivot at shoulder y=0, elbow at y=-0.29)
  const upperArm = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, 0.04),
      new THREE.Vector2(0.072, 0.01), // deltoid cap
      new THREE.Vector2(0.068, -0.07),
      new THREE.Vector2(0.064, -0.16), // bicep belly
      new THREE.Vector2(0.052, -0.27), // elbow taper
      new THREE.Vector2(0.01, -0.295),
    ],
    14
  );
  upperArm.computeVertexNormals();

  // Muscular forearm tapering to wrist (pivot at elbow y=0, wrist at y=-0.26)
  const forearm = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, 0.02),
      new THREE.Vector2(0.054, -0.01),
      new THREE.Vector2(0.058, -0.07), // brachioradialis muscle
      new THREE.Vector2(0.044, -0.18),
      new THREE.Vector2(0.036, -0.25), // wrist
      new THREE.Vector2(0.01, -0.265),
    ],
    14
  );
  forearm.computeVertexNormals();

  // Quadriceps / hamstring thigh (pivot at hip y=0, knee at y=-0.42)
  const thigh = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, 0.04),
      new THREE.Vector2(0.098, -0.02),
      new THREE.Vector2(0.102, -0.13), // upper quad
      new THREE.Vector2(0.086, -0.27),
      new THREE.Vector2(0.068, -0.4), // knee joint
      new THREE.Vector2(0.01, -0.43),
    ],
    14
  );
  thigh.computeVertexNormals();

  // Gastrocnemius calf tapering to ankle (pivot at knee y=0, ankle at y=-0.42)
  const calf = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, 0.03),
      new THREE.Vector2(0.068, -0.02),
      new THREE.Vector2(0.078, -0.12), // calf muscle belly
      new THREE.Vector2(0.056, -0.27),
      new THREE.Vector2(0.044, -0.4), // ankle
      new THREE.Vector2(0.01, -0.42),
    ],
    14
  );
  calf.computeVertexNormals();

  // Layered warrior kilt / tunic skirt
  const tunicSkirt = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.175, 0.04),
      new THREE.Vector2(0.205, -0.1),
      new THREE.Vector2(0.235, -0.28),
    ],
    18
  );
  tunicSkirt.computeVertexNormals();

  // Sleek curved pauldron shell (not a giant round ball)
  const pauldron = new THREE.SphereGeometry(0.095, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);

  cachedGeo = {
    torso,
    pelvis,
    upperArm,
    forearm,
    thigh,
    calf,
    tunicSkirt,
    pauldron,
  };
  return cachedGeo;
}

// Subtle procedural skin texture with warm pore micro-contrast & tonal depth
const skinTexCache = new Map<number, THREE.CanvasTexture>();

function getSkinTexture(baseHex: number, isKwadjo = false): THREE.CanvasTexture {
  const cacheKey = baseHex + (isKwadjo ? 1 : 0);
  const existing = skinTexCache.get(cacheKey);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  // PS2 painted character skin shading: warm upper highlight, deeper crevice shadow
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, `rgb(${Math.min(255, r + 24)},${Math.min(255, g + 16)},${Math.min(255, b + 12)})`);
  grad.addColorStop(0.45, `rgb(${r},${g},${b})`);
  grad.addColorStop(1, `rgb(${Math.max(0, r - 30)},${Math.max(0, g - 24)},${Math.max(0, b - 20)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Gritty PS2 texture grain & subtle battle ash smudge
  let s = baseHex & 0xffff;
  for (let i = 0; i < 650; i++) {
    s = (s * 16807 + 17) % 2147483647;
    const x = s % 128;
    const y = (s >> 7) % 128;
    const delta = ((s >> 14) % 24) - 12;
    ctx.fillStyle = `rgba(${Math.max(0, Math.min(255, r + delta))},${Math.max(0, Math.min(255, g + delta))},${Math.max(0, Math.min(255, b + delta))},0.34)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle battle scar & ash contrast lines for God of War grit
  ctx.strokeStyle = `rgba(${Math.max(0, r - 45)},${Math.max(0, g - 35)},${Math.max(0, b - 30)},0.42)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, 38);
  ctx.lineTo(54, 62);
  ctx.stroke();

  if (isKwadjo) {
    // Kratos-inspired crimson war-paint streaks baked into warrior skin texture
    ctx.fillStyle = 'rgba(158, 28, 22, 0.32)';
    ctx.fillRect(0, 88, 128, 16);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  skinTexCache.set(cacheKey, tex);
  return tex;
}

function createSwordGeometry(length: number, width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw * 1.08, length * 0.68);
  shape.lineTo(hw * 0.86, length * 0.86);
  shape.lineTo(0, length);
  shape.lineTo(-hw * 0.86, length * 0.86);
  shape.lineTo(-hw * 1.08, length * 0.68);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.011);
  return geo;
}

function createCapeGeometry(width: number, height: number, tattered = true): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 6, 8);
  geo.translate(0, -height * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const t = Math.abs(y) / height;
    const fold = Math.sin((x / width) * Math.PI * 3) * 0.034 * t;
    if (tattered && t > 0.82) {
      // Jagged notched PS2 battle cloak hem
      const notch = Math.abs(Math.sin((x / width) * Math.PI * 3.5)) * 0.11;
      y += notch;
      pos.setY(i, y);
    }
    pos.setX(i, x * (0.66 + t * 0.54));
    pos.setZ(i, -0.075 * Math.sin(t * Math.PI) - t * 0.15 + fold);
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
  const geo = getAnatomicalGeometries();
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

  const skinColor = isKwadjo
    ? 0x7a4b31
    : isFinal
      ? 0x8a6450
      : isBrute
        ? 0x9c7862
        : 0xb28f78;

  const tunicColor = isKwadjo
    ? 0x1d3557
    : isFinal
      ? 0x1a0b0e
      : isBoss
        ? 0x5c1414
        : isFlanker
          ? 0x222730
          : isBrute
            ? 0x4a3123
            : 0x6b2c24;

  const armorColor = isKwadjo
    ? 0xd4a13c
    : isFinal
      ? 0xf5b324
      : isBoss
        ? 0x9ca3af
        : isBrute
          ? 0x52525b
          : 0x3f3f46;

  const leatherColor = isKwadjo ? 0x3b2214 : 0x261a14;
  const accentClothColor = isKwadjo ? 0x96241b : isFinal ? 0x881313 : isBoss ? 0x9a3412 : 0x6b2210;

  const skinMat = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: getSkinTexture(skinColor, isKwadjo),
      roughness: 0.56,
      metalness: 0.02,
      clearcoat: 0.32,
      clearcoatRoughness: 0.36,
    })
  );

  const lipMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(skinColor).multiplyScalar(0.78),
      roughness: 0.55,
      metalness: 0.0,
    })
  );

  const tunicMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: tunicColor,
      roughness: 0.82,
      metalness: 0.06,
      map: opts.armorAlbedo ?? null,
      bumpMap: opts.fabricBump ?? null,
      bumpScale: 0.02,
      side: THREE.DoubleSide,
    })
  );

  const leatherMat = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: leatherColor,
      roughness: 0.46,
      metalness: 0.1,
      clearcoat: 0.38,
      clearcoatRoughness: 0.3,
      map: opts.armorAlbedo ?? null,
    })
  );

  const armorMat = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: armorColor,
      roughness: isKwadjo || isFinal ? 0.22 : 0.34,
      metalness: isKwadjo || isFinal ? 0.88 : 0.76,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
      map: opts.armorAlbedo ?? null,
      roughnessMap: opts.steelRoughness ?? null,
    })
  );

  const accentMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: accentClothColor,
      roughness: 0.84,
      metalness: 0.02,
      bumpMap: opts.fabricBump ?? null,
      bumpScale: 0.018,
      side: THREE.DoubleSide,
    })
  );

  const steelMat = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: isFinal ? 0xffe4a0 : 0xe2e8f0,
      roughness: 0.14,
      metalness: 0.94,
      clearcoat: 0.75,
      clearcoatRoughness: 0.12,
      roughnessMap: opts.steelRoughness ?? null,
    })
  );

  const hairMat = new THREE.MeshStandardMaterial({ color: 0x16110e, roughness: 0.88 });
  const irisMat = new THREE.MeshStandardMaterial({
    color: isFinal || isBoss ? 0xff4500 : 0x26150c,
    emissive: isFinal ? 0xcc2200 : isBoss ? 0x661100 : 0x000000,
    emissiveIntensity: isFinal ? 1.15 : isBoss ? 0.5 : 0,
    roughness: 0.2,
  });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.35 });

  // Contact shadow disc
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

  // Telegraph ring for enemies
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

  // --- Pelvis / Hips ---
  const hips = new THREE.Group();
  hips.position.y = 0.96;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(geo.pelvis, leatherMat);
  pelvisMesh.scale.set(1.14, 1, 0.82);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  // Draped tunic skirt / belt
  const skirtMesh = new THREE.Mesh(geo.tunicSkirt, tunicMat);
  skirtMesh.scale.set(1.12, 1, 0.86);
  skirtMesh.position.y = 0.02;
  skirtMesh.castShadow = true;
  hips.add(skirtMesh);

  const beltMesh = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.022, 8, 22), leatherMat);
  beltMesh.rotation.x = Math.PI / 2;
  beltMesh.scale.set(1.06, 0.82, 1);
  beltMesh.position.y = 0.075;
  hips.add(beltMesh);

  const buckle = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 8), armorMat);
  buckle.rotation.x = Math.PI / 2;
  buckle.position.set(0, 0.075, 0.145);
  hips.add(buckle);

  const frontTabard = new THREE.Mesh(createCapeGeometry(0.16, 0.32), accentMat);
  frontTabard.position.set(0, 0.05, 0.148);
  frontTabard.rotation.x = -0.05;
  hips.add(frontTabard);

  // --- Sculpted Torso & Chest ---
  const torso = new THREE.Group();
  torso.position.y = 0.07;
  hips.add(torso);

  const chest = new THREE.Group();
  chest.position.y = 0.02;
  torso.add(chest);

  const chestWidthScale = isBrute || isBoss ? 1.28 : isFlanker ? 1.05 : 1.16;
  const torsoMesh = new THREE.Mesh(geo.torso, isKwadjo ? tunicMat : armorMat);
  torsoMesh.scale.set(chestWidthScale, 1.0, 0.79);
  torsoMesh.castShadow = true;
  chest.add(torsoMesh);

  if (isKwadjo) {
    // Flush bronze collar gorget & slim woven shoulder sash hugging the torso
    const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.016, 8, 20), armorMat);
    collarRim.rotation.x = Math.PI / 2 + 0.12;
    collarRim.position.set(0, 0.485, 0.01);
    chest.add(collarRim);

    const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.185, 0.065, 18, 1, true), accentMat);
    sash.rotation.z = -0.62;
    sash.scale.set(1.02, 1.0, 0.82);
    sash.position.set(0, 0.25, 0);
    chest.add(sash);
  } else {
    // Flush chest strap hugging bandit cuirass
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.195, 0.045, 16, 1, true), leatherMat);
    strap.rotation.z = -0.6;
    strap.scale.set(chestWidthScale * 0.88, 1.0, 0.8);
    strap.position.set(0, 0.26, 0);
    chest.add(strap);
  }

  // Cape / Cloak
  let cape: THREE.Mesh | null = null;
  if (isKwadjo || isBoss || isFlanker) {
    const capeGeo = createCapeGeometry(isBoss ? 0.68 : 0.5, isBoss ? 1.12 : 0.9);
    cape = new THREE.Mesh(capeGeo, accentMat);
    cape.position.set(0, 0.45, -0.155);
    cape.castShadow = true;
    chest.add(cape);
  }

  // --- Realistic Neck & Sculpted Human Head ---
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.074, 0.12, 12), skinMat);
  neck.position.y = 0.52;
  chest.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.635;
  chest.add(head);

  // Cranium + cheekbones + tapered chin (no boxy jaw!)
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 18, 16), skinMat);
  cranium.scale.set(0.86, 1.06, 0.96);
  cranium.position.y = 0.025;
  cranium.castShadow = true;
  head.add(cranium);

  const faceLower = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 12), skinMat);
  faceLower.scale.set(0.84, 0.98, 0.92);
  faceLower.position.set(0, -0.042, 0.022);
  head.add(faceLower);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), skinMat);
  chin.scale.set(0.95, 0.72, 0.9);
  chin.position.set(0, -0.105, 0.052);
  head.add(chin);

  // Subtle cheekbones blended into facial contour
  [-0.044, 0.044].forEach((cx) => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), skinMat);
    cheek.scale.set(1.0, 0.8, 0.65);
    cheek.position.set(cx, -0.015, 0.068);
    head.add(cheek);
  });

  // Sculpted Ears
  [-0.098, 0.098].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
    ear.scale.set(0.42, 1.2, 0.72);
    ear.position.set(ex, 0.0, -0.006);
    head.add(ear);
  });

  // Sculpted Nose bridge + rounded tip
  const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.044, 8), skinMat);
  noseBridge.rotation.x = -0.26;
  noseBridge.position.set(0, -0.005, 0.102);
  head.add(noseBridge);

  // Lips
  const lips = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), lipMat);
  lips.scale.set(1.35, 0.4, 0.55);
  lips.position.set(0, -0.062, 0.091);
  head.add(lips);

  // Subtle eyebrow arches + recessed natural eyes
  [-0.034, 0.034].forEach((ex) => {
    const eyebrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, 0.028, 4, 6), hairMat);
    eyebrow.rotation.z = Math.PI / 2 + (ex < 0 ? 0.08 : -0.08);
    eyebrow.position.set(ex, 0.034, 0.097);
    head.add(eyebrow);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), eyeWhiteMat);
    sclera.scale.set(1.15, 0.62, 0.45);
    sclera.position.set(ex, 0.016, 0.096);
    head.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), irisMat);
    iris.scale.set(1, 1, 0.6);
    iris.position.set(ex, 0.016, 0.101);
    head.add(iris);
  });

  // Hair / Beard / Helmets
  if (isKwadjo) {
    // Tapered hair cap + woven warrior headband + sculpted locs + short chin beard
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairCap.scale.set(0.88, 1.05, 0.98);
    hairCap.position.set(0, 0.032, -0.005);
    head.add(hairCap);

    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.014, 8, 22), accentMat);
    headband.rotation.x = Math.PI / 2 - 0.1;
    headband.scale.set(0.92, 1.02, 1);
    headband.position.set(0, 0.065, -0.004);
    head.add(headband);

    for (let i = 0; i < 9; i++) {
      const ang = -1.05 + (i / 8) * 2.1;
      const loc = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.11, 4, 6), hairMat);
      loc.position.set(Math.sin(ang) * 0.095, 0.075, -Math.cos(ang) * 0.085 - 0.025);
      loc.rotation.x = -0.38;
      head.add(loc);
    }

    // Short warrior goatee/beard along jawline
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), hairMat);
    beard.scale.set(1.1, 0.7, 0.88);
    beard.position.set(0, -0.096, 0.044);
    head.add(beard);

    // Kratos-inspired crimson war-paint vertical mark over right eye
    const warMark = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.068, 0.012), accentMat);
    warMark.position.set(0.036, 0.022, 0.098);
    head.add(warMark);
  } else if (isBoss) {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      armorMat
    );
    helm.scale.set(0.9, 1.05, 1.0);
    helm.position.y = 0.032;
    head.add(helm);

    const browGuard = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.014, 6, 18), armorMat);
    browGuard.rotation.x = Math.PI / 2;
    browGuard.position.set(0, 0.048, 0.005);
    head.add(browGuard);

    [-1, 1].forEach((side) => {
      const horn = new THREE.Mesh(
        new THREE.ConeGeometry(0.026, isFinal ? 0.22 : 0.15, 8),
        isFinal ? armorMat : steelMat
      );
      horn.position.set(side * 0.11, 0.13, 0);
      horn.rotation.z = -side * 0.55;
      head.add(horn);
    });

    if (isFinal) {
      // Atamaro sculpted crimson crest & beard
      const plume = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.18, 4, 8), accentMat);
      plume.rotation.x = Math.PI / 2 - 0.2;
      plume.position.set(0, 0.16, -0.01);
      head.add(plume);

      const beard = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.11, 8), hairMat);
      beard.rotation.x = Math.PI;
      beard.position.set(0, -0.11, 0.05);
      head.add(beard);
    }
  } else if (isFlanker) {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.134, 14, 12), tunicMat);
    hood.scale.set(0.92, 1.08, 1.04);
    hood.position.set(0, 0.03, -0.012);
    head.add(hood);
    const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.085, 12), accentMat);
    mask.position.set(0, -0.055, 0.024);
    head.add(mask);
  } else {
    // Mercenary iron helmet with curved brim
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.126, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      armorMat
    );
    helm.position.y = 0.045;
    head.add(helm);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.182, 0.018, 16), armorMat);
    brim.position.y = 0.048;
    head.add(brim);
  }

  // --- Articulated Muscular Arms + Hands with Fingers ---
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (0.245 * (chestWidthScale > 1.2 ? 1.06 : 1)), 0.42, 0);
    chest.add(shoulder);

    // Shoulder joint cap + sleek contoured pauldron (never a giant ball)
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), skinMat);
    shoulder.add(deltoid);

    if (isKwadjo || isBoss || isBrute) {
      const pauldron = new THREE.Mesh(geo.pauldron, armorMat);
      pauldron.scale.set(1.05, 0.72, 1.08);
      pauldron.position.set(side * 0.015, 0.025, 0);
      pauldron.rotation.z = -side * 0.45;
      pauldron.castShadow = true;
      shoulder.add(pauldron);
    }

    const upperArm = new THREE.Mesh(geo.upperArm, skinMat);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.285;
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), skinMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(geo.forearm, skinMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.145, 10), armorMat);
    bracer.position.y = -0.155;
    elbow.add(bracer);

    // Sculpted palm + curled fingers + thumb
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.265, 0.01);
    elbow.add(handGroup);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), skinMat);
    palm.scale.set(0.75, 1.15, 1.0);
    handGroup.add(palm);

    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.048, 4, 6), skinMat);
    fingers.rotation.z = Math.PI / 2;
    fingers.position.set(0, -0.028, 0.02);
    handGroup.add(fingers);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.032, 4, 6), skinMat);
    thumb.rotation.x = Math.PI / 3;
    thumb.position.set(-side * 0.026, -0.01, 0.034);
    handGroup.add(thumb);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Sword in right hand
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0, -0.275, 0.035);
  weaponPivot.rotation.x = Math.PI * 0.45;
  rightArm.elbow.add(weaponPivot);

  const swordScale = isFinal ? 1.38 : isBoss ? 1.24 : isBrute ? 1.12 : 1.0;

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.032 * swordScale, 0), armorMat);
  pommel.position.y = -0.12 * swordScale;
  weaponPivot.add(pommel);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.19 * swordScale, 8), leatherMat);
  grip.position.y = -0.015 * swordScale;
  weaponPivot.add(grip);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22 * swordScale, 0.028 * swordScale, 0.042 * swordScale), armorMat);
  guard.position.y = 0.085 * swordScale;
  weaponPivot.add(guard);

  const bladeLen = (isKwadjo ? 1.12 : isFlanker ? 0.84 : 1.0) * swordScale;
  const bladeWidth = (isKwadjo ? 0.1 : isBrute ? 0.12 : 0.085) * swordScale;
  const bladeGeo = createSwordGeometry(bladeLen, bladeWidth);
  const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
  bladeMesh.position.y = 0.095 * swordScale;
  bladeMesh.castShadow = true;
  weaponPivot.add(bladeMesh);

  // Fiery runic fuller channel along blade center (God of War signature edge)
  const runeStrip = new THREE.Mesh(
    new THREE.BoxGeometry(bladeWidth * 0.22, bladeLen * 0.66, 0.026),
    new THREE.MeshBasicMaterial({
      color: isKwadjo ? 0xff9a1f : isBoss ? 0xff4500 : 0x7c2d12,
    })
  );
  runeStrip.position.y = 0.095 * swordScale + bladeLen * 0.4;
  weaponPivot.add(runeStrip);

  const swordGlowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36 * swordScale, bladeLen * 1.18),
    new THREE.MeshBasicMaterial({
      color: isKwadjo ? 0xffaa2b : 0xff3b1f,
      map: opts.emberTrail ?? null,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  swordGlowMesh.position.set(0, 0.095 * swordScale + bladeLen * 0.54, -0.14);
  swordGlowMesh.rotation.y = Math.PI / 2;
  weaponPivot.add(swordGlowMesh);

  if (isFlanker) {
    const offDagger = new THREE.Mesh(createSwordGeometry(0.52, 0.05), steelMat);
    offDagger.position.set(0, -0.275, 0.035);
    offDagger.rotation.x = Math.PI * 0.5;
    leftArm.elbow.add(offDagger);
  }

  // --- Sculpted Legs + Anatomically Contoured Boots ---
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.125, -0.05, 0);
    hips.add(hip);

    const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 10), tunicMat);
    hip.add(hipJoint);

    const thigh = new THREE.Mesh(geo.thigh, tunicMat);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);

    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 10), leatherMat);
    knee.add(kneeJoint);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), armorMat);
    kneePad.scale.set(0.95, 1.0, 0.65);
    kneePad.position.set(0, 0.01, 0.036);
    knee.add(kneePad);

    const calf = new THREE.Mesh(geo.calf, leatherMat);
    calf.castShadow = true;
    knee.add(calf);

    // Sculpted boot (heel + vamp + rounded toe, no plain rectangle)
    const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.08, 10), leatherMat);
    ankle.position.set(0, -0.4, 0.01);
    knee.add(ankle);

    const bootVamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.12, 6, 8), leatherMat);
    bootVamp.rotation.x = Math.PI / 2;
    bootVamp.scale.set(1.12, 1.0, 0.78);
    bootVamp.position.set(0, -0.445, 0.055);
    bootVamp.castShadow = true;
    knee.add(bootVamp);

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
  poseProgress: number;
  hitFlash: number;
  telegraphIntensity: number;
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function animateHumanoid(rig: HumanoidRig, state: PoseAnimationState, dt: number) {
  const isSnapPose =
    state.pose.startsWith('attack_') ||
    state.pose === 'hurt' ||
    state.pose === 'dodge' ||
    state.pose === 'guard';
  const lerpAlpha = 1 - Math.exp((isSnapPose ? -22 : -14) * dt);

  let hipsY = 0.94;
  let hipsRotX = 0;
  let hipsRotY = 0;
  let hipsRotZ = 0;
  let torsoRotX = 0.08;
  let torsoRotY = 0;
  let torsoRotZ = 0;
  let headRotX = 0;
  let headRotY = 0;

  let lShX = 0.12;
  let lShZ = 0.22;
  let lElX = -0.58;

  let rShX = -0.3;
  let rShZ = -0.24;
  let rElX = -0.74;
  let wpnRotX = Math.PI * 0.44;
  let wpnRotZ = 0;

  let lHipX = -0.14;
  let lKneeX = 0.24;
  let rHipX = 0.16;
  let rKneeX = 0.2;
  let capeRotX = 0.12;
  let glowOpacity = 0;

  const p = state.poseProgress;

  switch (state.pose) {
    case 'showcase': {
      const breath = Math.sin(state.time * 2.0);
      const sway = Math.sin(state.time * 1.15);
      hipsY = 0.94 + breath * 0.012;
      hipsRotY = 0.14 + sway * 0.03;
      torsoRotX = 0.06 + breath * 0.025;
      torsoRotY = -0.32;
      headRotY = 0.2;
      headRotX = -0.04 + breath * 0.015;
      rShX = -0.3 + breath * 0.04;
      rShZ = -0.58;
      rElX = -0.62;
      wpnRotX = Math.PI * 0.44;
      wpnRotZ = -0.26;
      lShX = 0.16;
      lShZ = 0.26;
      lElX = -0.58;
      lHipX = -0.18;
      lKneeX = 0.3;
      rHipX = 0.22;
      rKneeX = 0.16;
      capeRotX = 0.18 + Math.sin(state.time * 2.7) * 0.07;
      break;
    }
    case 'idle': {
      // Grounded athletic swordfighter guard stance with subtle weight shift & breathing
      const breath = Math.sin(state.time * 3.1);
      const shift = Math.sin(state.time * 1.55);
      hipsY = 0.91 + breath * 0.014;
      hipsRotY = 0.22 + shift * 0.04;
      hipsRotZ = shift * 0.025;
      torsoRotX = 0.14 + breath * 0.025;
      torsoRotY = -0.34 - shift * 0.03;
      headRotY = 0.14;
      headRotX = -0.06;
      rShX = -0.48 + breath * 0.045;
      rShZ = -0.22;
      rElX = -0.92;
      wpnRotX = Math.PI * 0.38;
      wpnRotZ = 0.12;
      lShX = -0.32 + shift * 0.04;
      lShZ = 0.34;
      lElX = -0.88;
      lHipX = -0.28 + shift * 0.03;
      lKneeX = 0.42;
      rHipX = 0.26 - shift * 0.03;
      rKneeX = 0.28;
      capeRotX = 0.16 + Math.sin(state.time * 3.4) * 0.05;
      break;
    }
    case 'run': {
      // Natural human sprint biomechanics:
      // double-frequency vertical stride impulse, opposite hip/torso counter-rotation,
      // bent-elbow athletic arm pump, knee drive & push-off extension.
      const s = Math.sin(state.walkPhase);
      const c = Math.cos(state.walkPhase);
      const doubleBounce = Math.abs(c);

      hipsY = 0.89 + doubleBounce * 0.078;
      hipsRotX = 0.12;
      hipsRotY = s * 0.22;
      hipsRotZ = c * 0.045;

      torsoRotX = 0.28 + (1 - doubleBounce) * 0.04;
      torsoRotY = -s * 0.26; // Counter-rotates against pelvis naturally
      torsoRotZ = -c * 0.04;
      headRotX = -0.24; // Keeps gaze level ahead despite forward torso lean
      headRotY = s * 0.06;

      // Legs: knee bends deeply on forward swing recovery, extends on push-off
      lHipX = s * 0.86;
      lKneeX = s > 0 ? 0.18 + s * 0.28 : 0.24 + (-s) * 0.95;
      rHipX = -s * 0.86;
      rKneeX = -s > 0 ? 0.18 + (-s) * 0.28 : 0.24 + s * 0.95;

      // Arms swing opposite legs; right arm keeps blade angled safely back-right
      lShX = -s * 0.78 + 0.1;
      lShZ = 0.22;
      lElX = -1.18 + Math.max(0, s) * 0.25;

      rShX = s * 0.56 - 0.28;
      rShZ = -0.34;
      rElX = -1.02;
      wpnRotX = Math.PI * 0.54;
      wpnRotZ = -0.22;

      capeRotX = 0.58 + doubleBounce * 0.14;
      break;
    }
    case 'attack_light_1': {
      // Right-to-left diagonal forehand slash: 3-phase kinetic chain (coil -> whip -> follow-through)
      if (p < 0.22) {
        const w = easeInOutQuad(p / 0.22);
        hipsY = 0.92 - w * 0.05;
        hipsRotY = -0.28 * w;
        torsoRotX = 0.08;
        torsoRotY = -0.62 * w;
        headRotY = 0.45 * w;
        rShX = -0.55 - w * 0.72;
        rShZ = -0.25 - w * 0.75;
        rElX = -1.05 + w * 0.35;
        lShX = -0.15 + w * 0.45;
        lShZ = 0.4;
        lElX = -0.85;
        lHipX = -0.25;
        lKneeX = 0.44;
        rHipX = 0.28;
        rKneeX = 0.36;
      } else if (p < 0.56) {
        const s = easeOutCubic((p - 0.22) / 0.34);
        hipsY = 0.87 - Math.sin(s * Math.PI) * 0.05;
        hipsRotY = -0.28 + s * 0.78;
        torsoRotX = 0.18 + s * 0.18;
        torsoRotY = -0.62 + s * 1.48;
        torsoRotZ = -0.1 * s;
        headRotY = 0.45 - s * 0.72;
        rShX = -1.27 + s * 0.48;
        rShZ = -1.0 + s * 1.72;
        rElX = -0.7 + s * 0.44;
        wpnRotX = Math.PI * 0.56;
        wpnRotZ = 0.52 * s;
        lShX = 0.3 + s * 0.22;
        lShZ = 0.5;
        lElX = -0.65;
        lHipX = -0.48;
        lKneeX = 0.68;
        rHipX = 0.42;
        rKneeX = 0.26;
        glowOpacity = 0.85;
      } else {
        const r = easeOutCubic((p - 0.56) / 0.44);
        hipsY = THREE.MathUtils.lerp(0.87, 0.91, r);
        hipsRotY = THREE.MathUtils.lerp(0.5, 0.2, r);
        torsoRotX = THREE.MathUtils.lerp(0.36, 0.14, r);
        torsoRotY = THREE.MathUtils.lerp(0.86, -0.25, r);
        rShX = THREE.MathUtils.lerp(-0.79, -0.45, r);
        rShZ = THREE.MathUtils.lerp(0.72, -0.22, r);
        rElX = THREE.MathUtils.lerp(-0.26, -0.88, r);
        wpnRotX = THREE.MathUtils.lerp(Math.PI * 0.56, Math.PI * 0.4, r);
        wpnRotZ = THREE.MathUtils.lerp(0.52, 0.1, r);
        lHipX = THREE.MathUtils.lerp(-0.48, -0.24, r);
        lKneeX = THREE.MathUtils.lerp(0.68, 0.38, r);
        rHipX = THREE.MathUtils.lerp(0.42, 0.24, r);
        glowOpacity = (1 - r) * 0.45;
      }
      capeRotX = 0.46;
      break;
    }
    case 'attack_light_2': {
      // Backhand horizontal riposte flowing directly from strike 1 follow-through
      if (p < 0.2) {
        const w = easeInOutQuad(p / 0.2);
        hipsY = 0.89;
        hipsRotY = 0.45 * w;
        torsoRotX = 0.22;
        torsoRotY = 0.72;
        rShX = -0.9;
        rShZ = 0.78;
        rElX = -0.45;
        wpnRotZ = -0.42;
      } else if (p < 0.58) {
        const s = easeOutCubic((p - 0.2) / 0.38);
        hipsY = 0.86;
        hipsRotY = 0.45 - s * 0.92;
        torsoRotX = 0.24;
        torsoRotY = 0.72 - s * 1.56;
        torsoRotZ = 0.12 * s;
        headRotY = -0.3 + s * 0.55;
        rShX = -0.92 - s * 0.18;
        rShZ = 0.78 - s * 1.78;
        rElX = -0.45 + s * 0.24;
        wpnRotX = Math.PI * 0.54;
        wpnRotZ = -0.58;
        lShX = 0.25;
        lShZ = 0.45;
        lHipX = 0.34;
        rHipX = -0.44;
        rKneeX = 0.58;
        glowOpacity = 0.88;
      } else {
        const r = easeOutCubic((p - 0.58) / 0.42);
        hipsY = THREE.MathUtils.lerp(0.86, 0.91, r);
        hipsRotY = THREE.MathUtils.lerp(-0.47, 0.2, r);
        torsoRotY = THREE.MathUtils.lerp(-0.84, -0.25, r);
        rShZ = THREE.MathUtils.lerp(-1.0, -0.22, r);
        rElX = THREE.MathUtils.lerp(-0.21, -0.88, r);
        wpnRotZ = THREE.MathUtils.lerp(-0.58, 0.1, r);
        lHipX = THREE.MathUtils.lerp(0.34, -0.24, r);
        rHipX = THREE.MathUtils.lerp(-0.44, 0.24, r);
        glowOpacity = (1 - r) * 0.45;
      }
      capeRotX = 0.5;
      break;
    }
    case 'attack_light_3': {
      // Finisher stepping lunge + rotating cleave
      if (p < 0.24) {
        const w = easeInOutQuad(p / 0.24);
        hipsY = 0.92 - w * 0.08;
        hipsRotY = -0.4 * w;
        torsoRotX = -0.05;
        torsoRotY = -0.85 * w;
        rShX = -1.65 * w;
        rShZ = -0.48;
        rElX = -0.65;
        lHipX = -0.3;
        lKneeX = 0.52;
      } else if (p < 0.62) {
        const s = easeOutCubic((p - 0.24) / 0.38);
        hipsY = 0.82;
        hipsRotX = 0.12;
        hipsRotY = -0.4 + s * 0.95;
        torsoRotX = 0.42;
        torsoRotY = -0.85 + s * 1.72;
        headRotX = -0.25;
        rShX = -1.65 + s * 1.48;
        rShZ = -0.48 + s * 1.02;
        rElX = -0.65 + s * 0.45;
        wpnRotX = Math.PI * 0.62;
        lShX = 0.48;
        lShZ = 0.45;
        lHipX = -0.64;
        lKneeX = 0.88;
        rHipX = 0.56;
        rKneeX = 0.22;
        glowOpacity = 0.95;
      } else {
        const r = easeOutCubic((p - 0.62) / 0.38);
        hipsY = THREE.MathUtils.lerp(0.82, 0.91, r);
        hipsRotY = THREE.MathUtils.lerp(0.55, 0.2, r);
        torsoRotX = THREE.MathUtils.lerp(0.42, 0.14, r);
        torsoRotY = THREE.MathUtils.lerp(0.87, -0.25, r);
        rShX = THREE.MathUtils.lerp(-0.17, -0.45, r);
        rShZ = THREE.MathUtils.lerp(0.54, -0.22, r);
        lHipX = THREE.MathUtils.lerp(-0.64, -0.24, r);
        lKneeX = THREE.MathUtils.lerp(0.88, 0.38, r);
        rHipX = THREE.MathUtils.lerp(0.56, 0.24, r);
        glowOpacity = (1 - r) * 0.5;
      }
      capeRotX = 0.65;
      break;
    }
    case 'attack_heavy': {
      // Two-handed overhead coil with leg load -> explosive downward cleave -> heavy ground settle
      if (p < 0.36) {
        const w = easeInOutQuad(p / 0.36);
        hipsY = 0.94 + w * 0.14;
        hipsRotX = -0.08 * w;
        hipsRotY = -0.22 * w;
        torsoRotX = -0.32 * w;
        torsoRotY = -0.26 * w;
        headRotX = 0.14 * w;
        rShX = -2.45 * w;
        rShZ = -0.18 * w;
        rElX = -0.48;
        lShX = -2.05 * w;
        lShZ = 0.22 * w;
        lElX = -0.58;
        wpnRotX = Math.PI * 0.42;
        lHipX = -0.28;
        lKneeX = 0.46;
        rHipX = 0.32;
        rKneeX = 0.36;
      } else if (p < 0.66) {
        const s = easeOutCubic((p - 0.36) / 0.3);
        hipsY = 1.08 - s * 0.29;
        hipsRotX = -0.08 + s * 0.26;
        hipsRotY = -0.22 + s * 0.54;
        torsoRotX = -0.32 + s * 0.82;
        torsoRotY = -0.26 + s * 0.62;
        headRotX = -0.28 * s;
        rShX = -2.45 + s * 2.28;
        rShZ = -0.18 + s * 0.35;
        rElX = -0.48 + s * 0.26;
        lShX = -2.05 + s * 2.15;
        lElX = -0.58 + s * 0.2;
        wpnRotX = Math.PI * 0.6;
        lHipX = -0.56;
        lKneeX = 0.78;
        rHipX = 0.52;
        rKneeX = 0.26;
        glowOpacity = 0.96;
      } else {
        const r = easeOutCubic((p - 0.66) / 0.34);
        hipsY = THREE.MathUtils.lerp(0.79, 0.91, r);
        hipsRotX = THREE.MathUtils.lerp(0.18, 0, r);
        hipsRotY = THREE.MathUtils.lerp(0.32, 0.2, r);
        torsoRotX = THREE.MathUtils.lerp(0.5, 0.14, r);
        torsoRotY = THREE.MathUtils.lerp(0.36, -0.25, r);
        rShX = THREE.MathUtils.lerp(-0.17, -0.45, r);
        lShX = THREE.MathUtils.lerp(0.1, -0.3, r);
        lHipX = THREE.MathUtils.lerp(-0.56, -0.24, r);
        lKneeX = THREE.MathUtils.lerp(0.78, 0.38, r);
        rHipX = THREE.MathUtils.lerp(0.52, 0.24, r);
        glowOpacity = (1 - r) * 0.45;
      }
      capeRotX = 0.74;
      break;
    }
    case 'guard': {
      // Compact braced defensive crouch with off-hand forearm supporting blade spine
      const breath = Math.sin(state.time * 4.2) * 0.01;
      hipsY = 0.84 + breath;
      hipsRotY = 0.28;
      torsoRotX = 0.18;
      torsoRotY = -0.36;
      headRotX = -0.1;
      headRotY = 0.12;
      rShX = -1.08;
      rShZ = 0.46;
      rElX = -1.08;
      wpnRotX = Math.PI * 0.18;
      wpnRotZ = 0.88;
      lShX = -0.82;
      lShZ = 0.24;
      lElX = -1.16;
      lHipX = -0.36;
      lKneeX = 0.56;
      rHipX = 0.32;
      rKneeX = 0.42;
      break;
    }
    case 'dodge': {
      // Low athletic sprint dash / evasive lunge
      const arc = Math.sin(p * Math.PI);
      hipsY = 0.76 - arc * 0.08;
      hipsRotX = 0.42;
      hipsRotY = 0.18;
      torsoRotX = 0.52;
      headRotX = -0.36;
      rShX = 0.62;
      rShZ = -0.32;
      rElX = -0.65;
      lShX = 0.52;
      lShZ = 0.32;
      lElX = -0.95;
      lHipX = -0.72;
      lKneeX = 1.02;
      rHipX = 0.44;
      rKneeX = 0.78;
      capeRotX = 0.88;
      break;
    }
    case 'telegraph': {
      // Visibly coiled heavy strike preparation with human breathing tension
      const tremor = Math.sin(state.time * 22) * 0.045;
      hipsY = 0.86;
      hipsRotY = -0.26;
      torsoRotX = -0.14;
      torsoRotY = -0.58;
      headRotY = 0.62;
      rShX = -2.18 + tremor;
      rShZ = -0.56;
      rElX = -0.52;
      lShX = -0.48;
      lShZ = 0.46;
      lElX = -0.92;
      lHipX = -0.34;
      lKneeX = 0.52;
      rHipX = 0.36;
      rKneeX = 0.34;
      break;
    }
    case 'hurt': {
      // Realistic impact recoil with neck/head snap lag and knee buckle
      hipsY = 0.87;
      hipsRotX = -0.14;
      hipsRotY = 0.16;
      torsoRotX = -0.42;
      torsoRotY = -0.22;
      torsoRotZ = -0.12;
      headRotX = -0.38;
      rShX = 0.28;
      rShZ = -0.68;
      lShX = 0.28;
      lShZ = 0.68;
      lHipX = -0.24;
      lKneeX = 0.46;
      rHipX = 0.18;
      rKneeX = 0.38;
      break;
    }
    case 'ko': {
      const fall = easeOutCubic(Math.min(1, p * 1.35));
      hipsY = 0.94 - fall * 0.77;
      hipsRotX = -fall * (Math.PI * 0.48);
      hipsRotZ = fall * 0.24;
      torsoRotX = fall * 0.14;
      headRotX = -fall * 0.22;
      rShX = -0.4;
      rShZ = -0.82;
      lShX = -0.3;
      lShZ = 0.82;
      lKneeX = 0.22;
      rKneeX = 0.38;
      capeRotX = 0.05;
      break;
    }
  }

  rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, hipsY, lerpAlpha);
  rig.hips.rotation.x = THREE.MathUtils.lerp(rig.hips.rotation.x, hipsRotX, lerpAlpha);
  rig.hips.rotation.y = THREE.MathUtils.lerp(rig.hips.rotation.y, hipsRotY, lerpAlpha);
  rig.hips.rotation.z = THREE.MathUtils.lerp(rig.hips.rotation.z, hipsRotZ, lerpAlpha);

  rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, torsoRotX, lerpAlpha);
  rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, torsoRotY, lerpAlpha);
  rig.torso.rotation.z = THREE.MathUtils.lerp(rig.torso.rotation.z, torsoRotZ, lerpAlpha);

  // Subtle ribcage breathing depth
  const chestPulse = 1 + Math.sin(state.time * 3.1) * 0.016;
  rig.chest.scale.set(1, 1, chestPulse);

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
