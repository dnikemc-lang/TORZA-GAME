import * as THREE from 'three';

export interface ProceduralTextureSet {
  groundAlbedo: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  steelRoughness: THREE.CanvasTexture;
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
  // 1. Ground earth / stone path albedo + bump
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

  // Subtle organic earth pebbles, cracks & grit
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 950; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const rad = 1 + rand() * 5;
    const delta = (rand() - 0.5) * 34;
    const cr = Math.max(0, Math.min(255, Math.round(r + delta)));
    const cg = Math.max(0, Math.min(255, Math.round(g + delta * 0.9)));
    const cb = Math.max(0, Math.min(255, Math.round(b + delta * 0.8)));
    gCtx.fillStyle = `rgba(${cr},${cg},${cb},0.45)`;
    gCtx.beginPath();
    gCtx.arc(x, y, rad, 0, Math.PI * 2);
    gCtx.fill();

    const bv = Math.max(40, Math.min(220, Math.round(128 + delta * 2.1)));
    gbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.4)`;
    gbCtx.beginPath();
    gbCtx.arc(x, y, rad, 0, Math.PI * 2);
    gbCtx.fill();
  }

  // Flagstone / weathered seams
  gCtx.strokeStyle = `rgba(${Math.max(0, r - 35)},${Math.max(0, g - 35)},${Math.max(0, b - 35)},0.22)`;
  gCtx.lineWidth = 1.5;
  gbCtx.strokeStyle = 'rgba(65,65,65,0.45)';
  gbCtx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const y = i * 32;
    gCtx.beginPath();
    gCtx.moveTo(0, y);
    gCtx.lineTo(256, y + (rand() - 0.5) * 8);
    gCtx.stroke();
    gbCtx.beginPath();
    gbCtx.moveTo(0, y);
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

  // 2. Carved stone blocks (pillars, ruins, walls)
  const [sCanvas, sCtx] = makeCanvas(256);
  const [sbCanvas, sbCtx] = makeCanvas(256);
  sCtx.fillStyle = '#5a534c';
  sCtx.fillRect(0, 0, 256, 256);
  sbCtx.fillStyle = '#808080';
  sbCtx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    const offset = row % 2 === 0 ? 0 : 64;
    for (let col = -1; col < 3; col++) {
      const x = col * 128 + offset;
      const shade = 78 + Math.round(rand() * 24);
      sCtx.fillStyle = `rgb(${shade + 8},${shade + 2},${shade - 4})`;
      sCtx.fillRect(x + 3, y + 3, 122, 58);

      sbCtx.fillStyle = `rgb(${132 + Math.round(rand() * 20)},${132 + Math.round(rand() * 20)},${132 + Math.round(rand() * 20)})`;
      sbCtx.fillRect(x + 3, y + 3, 122, 58);
    }
  }
  for (let i = 0; i < 450; i++) {
    const v = 50 + Math.round(rand() * 60);
    sCtx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    sCtx.fillRect(rand() * 256, rand() * 256, 3, 3);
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

  // 3. Woven tunic fabric bump
  const [fCanvas, fCtx] = makeCanvas(128);
  fCtx.fillStyle = '#808080';
  fCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    fCtx.fillStyle = y % 8 === 0 ? '#9c9c9c' : '#686868';
    fCtx.fillRect(0, y, 128, 2);
  }
  for (let x = 0; x < 128; x += 4) {
    fCtx.fillStyle = 'rgba(200,200,200,0.28)';
    fCtx.fillRect(x, 0, 2, 128);
  }
  const fabricBump = new THREE.CanvasTexture(fCanvas);
  fabricBump.wrapS = THREE.RepeatWrapping;
  fabricBump.wrapT = THREE.RepeatWrapping;
  fabricBump.repeat.set(4, 4);

  // 4. Brushed hammered steel roughness
  const [mCanvas, mCtx] = makeCanvas(128);
  mCtx.fillStyle = '#484848';
  mCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 180; i++) {
    const shade = 40 + Math.round(rand() * 80);
    mCtx.fillStyle = `rgba(${shade},${shade},${shade},0.35)`;
    mCtx.fillRect(0, rand() * 128, 128, 1 + rand() * 2);
  }
  const steelRoughness = new THREE.CanvasTexture(mCanvas);
  steelRoughness.wrapS = THREE.RepeatWrapping;
  steelRoughness.wrapT = THREE.RepeatWrapping;

  return {
    groundAlbedo,
    groundBump,
    stoneAlbedo,
    stoneBump,
    fabricBump,
    steelRoughness,
    dispose: () => {
      groundAlbedo.dispose();
      groundBump.dispose();
      stoneAlbedo.dispose();
      stoneBump.dispose();
      fabricBump.dispose();
      steelRoughness.dispose();
    },
  };
}
