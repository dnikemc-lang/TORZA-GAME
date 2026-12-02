import * as THREE from 'three';

export interface ProceduralTextureSet {
  groundAlbedo: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  steelRoughness: THREE.CanvasTexture;
  armorAlbedo: THREE.CanvasTexture;
  emberTrail: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(
  baseGroundHex: string,
  maxAnisotropy: number
): ProceduralTextureSet {
  // 1. Gritty PS2 scorched earth & weathered temple terrain
  const [gCanvas, gCtx] = makeCanvas(256);
  const [gbCanvas, gbCtx] = makeCanvas(256);

  const baseColor = new THREE.Color(baseGroundHex);
  const r = Math.round(baseColor.r * 255);
  const g = Math.round(baseColor.g * 255);
  const b = Math.round(baseColor.b * 255);

  gCtx.fillStyle = `rgb(${r},${g},${b})`;
  gCtx.fillRect(0, 0, 256, 256);
  gbCtx.fillStyle = 'rgb(128,128,128)';
  gbCtx.fillRect(0, 0, 256, 256);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // High-contrast painted ash/earth patches & stone grit
  for (let i = 0; i < 1100; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const rad = 1.2 + rand() * 6.5;
    const delta = (rand() - 0.54) * 52;
    const cr = Math.max(0, Math.min(255, Math.round(r + delta)));
    const cg = Math.max(0, Math.min(255, Math.round(g + delta * 0.88)));
    const cb = Math.max(0, Math.min(255, Math.round(b + delta * 0.78)));
    gCtx.fillStyle = `rgba(${cr},${cg},${cb},0.52)`;
    gCtx.beginPath();
    gCtx.arc(x, y, rad, 0, Math.PI * 2);
    gCtx.fill();

    const bv = Math.max(30, Math.min(230, Math.round(128 + delta * 2.3)));
    gbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.48)`;
    gbCtx.beginPath();
    gbCtx.arc(x, y, rad, 0, Math.PI * 2);
    gbCtx.fill();
  }

  // Deep jagged cracks & worn stone seams (PS2 temple grime)
  gCtx.strokeStyle = `rgba(${Math.max(0, r - 48)},${Math.max(0, g - 44)},${Math.max(0, b - 40)},0.48)`;
  gCtx.lineWidth = 2;
  gbCtx.strokeStyle = 'rgba(40,40,40,0.68)';
  gbCtx.lineWidth = 2.5;
  for (let i = 0; i < 16; i++) {
    const y = i * 32;
    const midX = 64 + rand() * 128;
    const midY = y + (rand() - 0.5) * 14;
    gCtx.beginPath();
    gCtx.moveTo(0, y);
    gCtx.lineTo(midX, midY);
    gCtx.lineTo(256, y + (rand() - 0.5) * 10);
    gCtx.stroke();

    gbCtx.beginPath();
    gbCtx.moveTo(0, y);
    gbCtx.lineTo(midX, midY);
    gbCtx.lineTo(256, y);
    gbCtx.stroke();
  }

  const groundAlbedo = new THREE.CanvasTexture(gCanvas);
  groundAlbedo.colorSpace = THREE.SRGBColorSpace;
  groundAlbedo.wrapS = THREE.RepeatWrapping;
  groundAlbedo.wrapT = THREE.RepeatWrapping;
  groundAlbedo.repeat.set(16, 16);
  groundAlbedo.anisotropy = maxAnisotropy;

  const groundBump = new THREE.CanvasTexture(gbCanvas);
  groundBump.wrapS = THREE.RepeatWrapping;
  groundBump.wrapT = THREE.RepeatWrapping;
  groundBump.repeat.set(16, 16);
  groundBump.anisotropy = maxAnisotropy;

  // 2. PS2 Mythic Temple Stone Blocks (heavy bevels, dark AO crevices, chiseled cracks)
  const [sCanvas, sCtx] = makeCanvas(256);
  const [sbCanvas, sbCtx] = makeCanvas(256);
  sCtx.fillStyle = '#231f1c';
  sCtx.fillRect(0, 0, 256, 256);
  sbCtx.fillStyle = '#404040';
  sbCtx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    const offset = row % 2 === 0 ? 0 : 64;
    for (let col = -1; col < 3; col++) {
      const x = col * 128 + offset;
      const shade = 64 + Math.round(rand() * 28);
      const grad = sCtx.createLinearGradient(x, y, x, y + 60);
      grad.addColorStop(0, `rgb(${shade + 22},${shade + 15},${shade + 8})`);
      grad.addColorStop(0.5, `rgb(${shade + 6},${shade},${shade - 6})`);
      grad.addColorStop(1, `rgb(${Math.max(0, shade - 18)},${Math.max(0, shade - 22)},${Math.max(0, shade - 24)})`);
      sCtx.fillStyle = grad;
      sCtx.fillRect(x + 4, y + 4, 120, 56);

      // Subtle painted edge highlight along top of stone block
      sCtx.fillStyle = 'rgba(215, 195, 168, 0.22)';
      sCtx.fillRect(x + 5, y + 4, 118, 3);

      sbCtx.fillStyle = `rgb(${145 + Math.round(rand() * 25)},${145 + Math.round(rand() * 25)},${145 + Math.round(rand() * 25)})`;
      sbCtx.fillRect(x + 4, y + 4, 120, 56);
    }
  }
  // Stone weathering pits & chisel scars
  for (let i = 0; i < 650; i++) {
    const v = 32 + Math.round(rand() * 68);
    sCtx.fillStyle = `rgba(${v},${v - 4},${v - 8},0.28)`;
    sCtx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 3, 2 + rand() * 3);
  }
  sCtx.strokeStyle = 'rgba(20, 16, 14, 0.52)';
  sCtx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const cx = rand() * 256;
    const cy = rand() * 256;
    sCtx.beginPath();
    sCtx.moveTo(cx, cy);
    sCtx.lineTo(cx + (rand() - 0.5) * 32, cy + (rand() - 0.5) * 28);
    sCtx.stroke();
  }

  const stoneAlbedo = new THREE.CanvasTexture(sCanvas);
  stoneAlbedo.colorSpace = THREE.SRGBColorSpace;
  stoneAlbedo.wrapS = THREE.RepeatWrapping;
  stoneAlbedo.wrapT = THREE.RepeatWrapping;
  stoneAlbedo.repeat.set(2, 2);
  stoneAlbedo.anisotropy = maxAnisotropy;

  const stoneBump = new THREE.CanvasTexture(sbCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.repeat.set(2, 2);
  stoneBump.anisotropy = maxAnisotropy;

  // 3. Coarse woven tunic fabric bump
  const [fCanvas, fCtx] = makeCanvas(128);
  fCtx.fillStyle = '#808080';
  fCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    fCtx.fillStyle = y % 8 === 0 ? '#a8a8a8' : '#585858';
    fCtx.fillRect(0, y, 128, 2);
  }
  for (let x = 0; x < 128; x += 4) {
    fCtx.fillStyle = 'rgba(215,215,215,0.32)';
    fCtx.fillRect(x, 0, 2, 128);
  }
  const fabricBump = new THREE.CanvasTexture(fCanvas);
  fabricBump.wrapS = THREE.RepeatWrapping;
  fabricBump.wrapT = THREE.RepeatWrapping;
  fabricBump.repeat.set(4, 4);

  // 4. Hammered & scarred PS2 steel roughness
  const [mCanvas, mCtx] = makeCanvas(128);
  mCtx.fillStyle = '#525252';
  mCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 240; i++) {
    const shade = 34 + Math.round(rand() * 96);
    mCtx.fillStyle = `rgba(${shade},${shade},${shade},0.4)`;
    mCtx.fillRect(0, rand() * 128, 128, 1 + rand() * 2);
  }
  const steelRoughness = new THREE.CanvasTexture(mCanvas);
  steelRoughness.wrapS = THREE.RepeatWrapping;
  steelRoughness.wrapT = THREE.RepeatWrapping;

  // 5. Painted hammered armor plate map (grime, rivets, battle scratches)
  const [aCanvas, aCtx] = makeCanvas(128);
  const aGrad = aCtx.createLinearGradient(0, 0, 0, 128);
  aGrad.addColorStop(0, '#f2eee9');
  aGrad.addColorStop(0.45, '#d6cfc7');
  aGrad.addColorStop(1, '#857d76');
  aCtx.fillStyle = aGrad;
  aCtx.fillRect(0, 0, 128, 128);

  // Dark armor seam bands & rivets
  aCtx.fillStyle = 'rgba(28, 22, 18, 0.55)';
  aCtx.fillRect(0, 58, 128, 6);
  aCtx.fillRect(0, 114, 128, 8);
  for (let rx = 8; rx < 128; rx += 20) {
    aCtx.fillStyle = 'rgba(255,245,225,0.5)';
    aCtx.beginPath();
    aCtx.arc(rx, 50, 2.5, 0, Math.PI * 2);
    aCtx.fill();
  }
  // Scratches
  aCtx.strokeStyle = 'rgba(255,255,255,0.35)';
  aCtx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const sx = rand() * 128;
    const sy = rand() * 128;
    aCtx.beginPath();
    aCtx.moveTo(sx, sy);
    aCtx.lineTo(sx + (rand() - 0.5) * 28, sy + (rand() - 0.5) * 18);
    aCtx.stroke();
  }
  const armorAlbedo = new THREE.CanvasTexture(aCanvas);
  armorAlbedo.colorSpace = THREE.SRGBColorSpace;
  armorAlbedo.wrapS = THREE.RepeatWrapping;
  armorAlbedo.wrapT = THREE.RepeatWrapping;

  // 6. Fiery God of War sword smear trail
  const [eCanvas, eCtx] = makeCanvas(64);
  const eGrad = eCtx.createLinearGradient(0, 0, 64, 0);
  eGrad.addColorStop(0.0, 'rgba(255, 60, 0, 0)');
  eGrad.addColorStop(0.45, 'rgba(255, 95, 10, 0.45)');
  eGrad.addColorStop(0.82, 'rgba(255, 195, 50, 0.92)');
  eGrad.addColorStop(1.0, 'rgba(255, 250, 210, 1)');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 0, 64, 64);
  const emberTrail = new THREE.CanvasTexture(eCanvas);
  emberTrail.colorSpace = THREE.SRGBColorSpace;

  return {
    groundAlbedo,
    groundBump,
    stoneAlbedo,
    stoneBump,
    fabricBump,
    steelRoughness,
    armorAlbedo,
    emberTrail,
    dispose: () => {
      groundAlbedo.dispose();
      groundBump.dispose();
      stoneAlbedo.dispose();
      stoneBump.dispose();
      fabricBump.dispose();
      steelRoughness.dispose();
      armorAlbedo.dispose();
      emberTrail.dispose();
    },
  };
}
