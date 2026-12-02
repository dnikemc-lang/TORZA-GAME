import * as THREE from 'three';

export interface ProceduralTextureSet {
  groundAlbedo: THREE.CanvasTexture;
  groundNormal: THREE.DataTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneNormal: THREE.DataTexture;
  wetRoughness: THREE.CanvasTexture;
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

// Converts a grayscale height canvas into a true tangent-space RGB normal map (Linear space)
function heightCanvasToNormalTexture(
  canvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.DataTexture {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sampleH = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return img[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(
  baseGroundHex: string,
  maxAnisotropy: number
): ProceduralTextureSet {
  const safeAnisotropy = Math.max(1, maxAnisotropy || 1);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Photorealistic Rain-Slicked Earth & Basalt Ground (512x512 + Sobel Normal Map)
  const [gCanvas, gCtx] = makeCanvas(512);
  const [ghCanvas, ghCtx] = makeCanvas(512);

  const baseColor = new THREE.Color(baseGroundHex).multiplyScalar(0.72); // wet earth is darker!
  const r = Math.round(baseColor.r * 255);
  const g = Math.round(baseColor.g * 255);
  const b = Math.round(baseColor.b * 255);

  gCtx.fillStyle = `rgb(${r},${g},${b})`;
  gCtx.fillRect(0, 0, 512, 512);
  ghCtx.fillStyle = 'rgb(128,128,128)';
  ghCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3600; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rad = 1.0 + rand() * 7.5;
    const delta = (rand() - 0.52) * 38;
    const cr = Math.max(0, Math.min(255, Math.round(r + delta)));
    const cg = Math.max(0, Math.min(255, Math.round(g + delta * 0.92)));
    const cb = Math.max(0, Math.min(255, Math.round(b + delta * 0.88)));
    gCtx.fillStyle = `rgba(${cr},${cg},${cb},0.36)`;
    gCtx.beginPath();
    gCtx.arc(x, y, rad, 0, Math.PI * 2);
    gCtx.fill();

    const bv = Math.max(20, Math.min(235, Math.round(128 + delta * 2.5)));
    ghCtx.fillStyle = `rgba(${bv},${bv},${bv},0.42)`;
    ghCtx.beginPath();
    ghCtx.arc(x, y, rad, 0, Math.PI * 2);
    ghCtx.fill();
  }

  const groundAlbedo = new THREE.CanvasTexture(gCanvas);
  groundAlbedo.colorSpace = THREE.SRGBColorSpace;
  groundAlbedo.wrapS = THREE.RepeatWrapping;
  groundAlbedo.wrapT = THREE.RepeatWrapping;
  groundAlbedo.repeat.set(16, 16);
  groundAlbedo.anisotropy = safeAnisotropy;

  const groundNormal = heightCanvasToNormalTexture(ghCanvas, 2.2, 16, 16, safeAnisotropy);

  // 2. Photorealistic Wet Basalt & Temple Flagstones (512x512 + Sobel Normal Map + Wet Puddle Map)
  const [sCanvas, sCtx] = makeCanvas(512);
  const [shCanvas, shCtx] = makeCanvas(512);
  const [wCanvas, wCtx] = makeCanvas(512);

  sCtx.fillStyle = '#181a1e';
  sCtx.fillRect(0, 0, 512, 512);
  shCtx.fillStyle = '#242424';
  shCtx.fillRect(0, 0, 512, 512);
  // Roughness base: damp stone ~0.68 (value ~175)
  wCtx.fillStyle = 'rgb(175,175,175)';
  wCtx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    const offset = row % 2 === 0 ? 0 : 128;
    for (let col = -1; col < 5; col++) {
      const x = col * 256 + offset;
      const tone = 44 + Math.round(rand() * 26);
      const grad = sCtx.createLinearGradient(x, y, x + 240, y + 120);
      grad.addColorStop(0, `rgb(${tone + 14},${tone + 15},${tone + 18})`);
      grad.addColorStop(0.5, `rgb(${tone + 4},${tone + 4},${tone + 7})`);
      grad.addColorStop(1, `rgb(${Math.max(0, tone - 12)},${Math.max(0, tone - 10)},${Math.max(0, tone - 6)})`);
      sCtx.fillStyle = grad;
      sCtx.fillRect(x + 5, y + 5, 246, 118);

      // Stone slab elevation in heightmap
      const hv = 165 + Math.round(rand() * 45);
      shCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      shCtx.fillRect(x + 6, y + 6, 244, 116);
    }
  }

  // Subtle organic mineral pitting & smooth weathering (avoid square dot artifacts)
  for (let i = 0; i < 1400; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const rad = 1.5 + rand() * 5;
    const v = 32 + Math.round(rand() * 44);
    sCtx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.16)`;
    sCtx.beginPath();
    sCtx.arc(px, py, rad, 0, Math.PI * 2);
    sCtx.fill();

    const h = 152 + Math.round((rand() - 0.5) * 24);
    shCtx.fillStyle = `rgba(${h},${h},${h},0.14)`;
    shCtx.beginPath();
    shCtx.arc(px, py, rad, 0, Math.PI * 2);
    shCtx.fill();
  }

  sCtx.strokeStyle = 'rgba(12, 14, 18, 0.55)';
  sCtx.lineWidth = 2;
  shCtx.strokeStyle = 'rgba(30, 30, 30, 0.75)';
  shCtx.lineWidth = 2.5;
  for (let i = 0; i < 22; i++) {
    const cx = rand() * 512;
    const cy = rand() * 512;
    const nx = cx + (rand() - 0.5) * 68;
    const ny = cy + (rand() - 0.5) * 58;
    sCtx.beginPath();
    sCtx.moveTo(cx, cy);
    sCtx.lineTo(nx, ny);
    sCtx.stroke();
    shCtx.beginPath();
    shCtx.moveTo(cx, cy);
    shCtx.lineTo(nx, ny);
    shCtx.stroke();
  }

  // Mirror-glossy rain puddles baked into roughness map (dark = very glossy ~0.07)
  for (let i = 0; i < 18; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const pr = 24 + rand() * 58;
    const pGrad = wCtx.createRadialGradient(px, py, pr * 0.15, px, py, pr);
    pGrad.addColorStop(0, 'rgba(18, 18, 18, 0.96)');
    pGrad.addColorStop(0.68, 'rgba(36, 36, 36, 0.78)');
    pGrad.addColorStop(1, 'rgba(175, 175, 175, 0)');
    wCtx.fillStyle = pGrad;
    wCtx.beginPath();
    wCtx.arc(px, py, pr, 0, Math.PI * 2);
    wCtx.fill();

    // Subtle dark wet stain in albedo under puddles
    sCtx.fillStyle = 'rgba(10, 14, 22, 0.24)';
    sCtx.beginPath();
    sCtx.arc(px, py, pr * 0.85, 0, Math.PI * 2);
    sCtx.fill();
  }

  const stoneAlbedo = new THREE.CanvasTexture(sCanvas);
  stoneAlbedo.colorSpace = THREE.SRGBColorSpace;
  stoneAlbedo.wrapS = THREE.RepeatWrapping;
  stoneAlbedo.wrapT = THREE.RepeatWrapping;
  stoneAlbedo.repeat.set(3, 3);
  stoneAlbedo.anisotropy = safeAnisotropy;

  const stoneNormal = heightCanvasToNormalTexture(shCanvas, 1.35, 3, 3, safeAnisotropy);

  const wetRoughness = new THREE.CanvasTexture(wCanvas);
  wetRoughness.wrapS = THREE.RepeatWrapping;
  wetRoughness.wrapT = THREE.RepeatWrapping;
  wetRoughness.repeat.set(3, 3);
  wetRoughness.anisotropy = safeAnisotropy;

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

  // 4. Brushed steel roughness
  const [mCanvas, mCtx] = makeCanvas(128);
  mCtx.fillStyle = '#484848';
  mCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 240; i++) {
    const shade = 28 + Math.round(rand() * 88);
    mCtx.fillStyle = `rgba(${shade},${shade},${shade},0.4)`;
    mCtx.fillRect(0, rand() * 128, 128, 1 + rand() * 2);
  }
  const steelRoughness = new THREE.CanvasTexture(mCanvas);
  steelRoughness.wrapS = THREE.RepeatWrapping;
  steelRoughness.wrapT = THREE.RepeatWrapping;

  // 5. Hammered & rain-weathered metal plate map
  const [aCanvas, aCtx] = makeCanvas(128);
  const aGrad = aCtx.createLinearGradient(0, 0, 0, 128);
  aGrad.addColorStop(0, '#f0eee9');
  aGrad.addColorStop(0.5, '#d0cac2');
  aGrad.addColorStop(1, '#7c7874');
  aCtx.fillStyle = aGrad;
  aCtx.fillRect(0, 0, 128, 128);

  aCtx.fillStyle = 'rgba(22, 22, 26, 0.45)';
  aCtx.fillRect(0, 58, 128, 5);
  aCtx.fillRect(0, 114, 128, 7);
  for (let rx = 8; rx < 128; rx += 20) {
    aCtx.fillStyle = 'rgba(255,250,240,0.55)';
    aCtx.beginPath();
    aCtx.arc(rx, 50, 2.2, 0, Math.PI * 2);
    aCtx.fill();
  }
  aCtx.strokeStyle = 'rgba(255,255,255,0.38)';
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

  // 6. Luminous surreal cyan-amber sword smear trail
  const [eCanvas, eCtx] = makeCanvas(64);
  const eGrad = eCtx.createLinearGradient(0, 0, 64, 0);
  eGrad.addColorStop(0.0, 'rgba(56, 189, 248, 0)');
  eGrad.addColorStop(0.45, 'rgba(245, 158, 11, 0.45)');
  eGrad.addColorStop(0.84, 'rgba(253, 224, 71, 0.92)');
  eGrad.addColorStop(1.0, 'rgba(255, 255, 255, 1)');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 0, 64, 64);
  const emberTrail = new THREE.CanvasTexture(eCanvas);
  emberTrail.colorSpace = THREE.SRGBColorSpace;

  return {
    groundAlbedo,
    groundNormal,
    stoneAlbedo,
    stoneNormal,
    wetRoughness,
    fabricBump,
    steelRoughness,
    armorAlbedo,
    emberTrail,
    dispose: () => {
      groundAlbedo.dispose();
      groundNormal.dispose();
      stoneAlbedo.dispose();
      stoneNormal.dispose();
      wetRoughness.dispose();
      fabricBump.dispose();
      steelRoughness.dispose();
      armorAlbedo.dispose();
      emberTrail.dispose();
    },
  };
}
