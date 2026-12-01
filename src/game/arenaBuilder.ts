import * as THREE from 'three';
import type { ChapterConfig } from './types';
import type { ProceduralTextureSet } from './textures';

export interface ArenaBuildResult {
  group: THREE.Group;
  obstacles: Array<{ x: number; z: number; radius: number }>;
  flameMeshes: THREE.Mesh[];
  flameLights: THREE.PointLight[];
  treasureGroup: THREE.Group | null;
  dispose: () => void;
}

export function buildChapterArena(
  chapter: ChapterConfig,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): ArenaBuildResult {
  const group = new THREE.Group();
  const obstacles: Array<{ x: number; z: number; radius: number }> = [];
  const flameMeshes: THREE.Mesh[] = [];
  const flameLights: THREE.PointLight[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // 1. Extended continuous outdoor terrain (prevents floating box void)
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.groundAlbedo,
      bumpMap: textures.groundBump,
      bumpScale: 0.08,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const terrain = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(140, 48)), terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.receiveShadow = !isSoftwareGl;
  group.add(terrain);

  // Inner combat courtyard stone ring (offset >= 0.02 on Y to prevent Z-fighting)
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.06,
      roughness: 0.84,
      metalness: 0.06,
    })
  );

  const arenaFloor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(chapter.arenaRadius, chapter.arenaRadius + 0.6, 0.16, 40)),
    stoneMat
  );
  arenaFloor.position.y = -0.06; // top surface at y = +0.02
  arenaFloor.receiveShadow = !isSoftwareGl;
  group.add(arenaFloor);

  // Decorative combat ring border
  const borderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: chapter.isFinalChapter ? 0xd97706 : 0x4b433b,
      roughness: chapter.isFinalChapter ? 0.3 : 0.72,
      metalness: chapter.isFinalChapter ? 0.82 : 0.18,
    })
  );
  const borderRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(chapter.arenaRadius - 0.15, 0.24, 10, 48)),
    borderMat
  );
  borderRing.rotation.x = Math.PI / 2;
  borderRing.position.y = 0.06;
  group.add(borderRing);

  // Center ancestral crest inlay (offset at y = 0.04)
  const centerInlay = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(2.6, 3.1, 32)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: chapter.accentColor,
        roughness: 0.45,
        metalness: 0.55,
        side: THREE.DoubleSide,
      })
    )
  );
  centerInlay.rotation.x = -Math.PI / 2;
  centerInlay.position.y = 0.032;
  group.add(centerInlay);

  // 2. Perimeter pillars & burning braziers (composite multi-part props)
  const pillarCount = 8;
  const brazierBaseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a2521, roughness: 0.45, metalness: 0.78 })
  );
  const flameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: chapter.isFinalChapter ? 0xfbbf24 : 0xf97316,
    })
  );

  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.54, 4.2, 8));
  const capGeo = trackGeo(new THREE.BoxGeometry(1.25, 0.36, 1.25));
  const bowlGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.22, 0.35, 10));
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.28, 0.72, 8));

  for (let i = 0; i < pillarCount; i++) {
    const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
    const dist = chapter.arenaRadius - 1.4;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;

    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(px, 0, pz);

    const base = new THREE.Mesh(capGeo, stoneMat);
    base.position.y = 0.18;
    base.castShadow = !isSoftwareGl;
    pillarGroup.add(base);

    const shaft = new THREE.Mesh(pillarGeo, stoneMat);
    shaft.position.y = 2.25;
    shaft.castShadow = !isSoftwareGl;
    pillarGroup.add(shaft);

    const topCap = new THREE.Mesh(capGeo, borderMat);
    topCap.position.y = 4.45;
    pillarGroup.add(topCap);

    // Brazier on alternate pillars
    if (i % 2 === 0) {
      const bowl = new THREE.Mesh(bowlGeo, brazierBaseMat);
      bowl.position.set(-Math.cos(angle) * 1.1, 0.7, -Math.sin(angle) * 1.1);
      pillarGroup.add(bowl);

      const stand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.2, 0.6, 8)), brazierBaseMat);
      stand.position.set(-Math.cos(angle) * 1.1, 0.3, -Math.sin(angle) * 1.1);
      pillarGroup.add(stand);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(-Math.cos(angle) * 1.1, 1.12, -Math.sin(angle) * 1.1);
      pillarGroup.add(flame);
      flameMeshes.push(flame);

      if (flameLights.length < 4) {
        const pt = new THREE.PointLight(chapter.accentColor, 2.2, 16, 1.8);
        pt.position.set(px - Math.cos(angle) * 1.1, 1.55, pz - Math.sin(angle) * 1.1);
        group.add(pt);
        flameLights.push(pt);
      }
    }

    group.add(pillarGroup);
    obstacles.push({ x: px, z: pz, radius: 0.9 });
  }

  // 3. Natural outer perimeter rocks & trees (InstancedMesh > 20 items)
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.6, 0));
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x524943,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const rockCount = 42;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.07;
    const r = chapter.arenaRadius + 3.8 + (i % 5) * 3.4;
    dummy.position.set(Math.cos(a) * r, 0.5 + (i % 3) * 0.4, Math.sin(a) * r);
    dummy.rotation.set((i % 4) * 0.3, a, (i % 2) * 0.25);
    const sx = 1.0 + (i % 4) * 0.55;
    const sy = 0.85 + (i % 5) * 0.65;
    dummy.scale.set(sx, sy, sx * 0.9);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    const shade = 0.72 + (i % 5) * 0.08;
    tint.setRGB(shade, shade * 0.94, shade * 0.88);
    rockInst.setColorAt(i, tint);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // Outer stylized African acacia / charred trees (trunks + canopy crowns via InstancedMesh)
  const treeCount = 26;
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 4.8, 7));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.92 }));
  const crownGeo = trackGeo(new THREE.CylinderGeometry(2.6, 0.9, 1.3, 9));
  const crownColor = chapter.theme === 'scorched_forest' || chapter.theme === 'village_ruins' ? 0x3b3528 : 0x2f4b2a;
  const crownMat = trackMat(new THREE.MeshStandardMaterial({ color: crownColor, roughness: 0.86 }));

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

  for (let i = 0; i < treeCount; i++) {
    const a = (i / treeCount) * Math.PI * 2 + 0.14;
    const r = chapter.arenaRadius + 7.5 + (i % 4) * 4.5;
    const scale = 0.85 + (i % 4) * 0.22;
    dummy.position.set(Math.cos(a) * r, 2.3 * scale, Math.sin(a) * r);
    dummy.rotation.set(0, a, (i % 3 - 1) * 0.05);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(a) * r, 4.9 * scale, Math.sin(a) * r);
    dummy.scale.set(scale * 1.15, scale, scale * 1.15);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  group.add(trunkInst, crownInst);

  // 4. Chapter-specific hero monument / landmark
  let treasureGroup: THREE.Group | null = null;
  if (chapter.isFinalChapter) {
    // Chapter 10: Ancestral Golden Treasure Chest on raised dais behind Atamaro
    treasureGroup = new THREE.Group();
    treasureGroup.position.set(0, 0, -chapter.arenaRadius + 5.2);

    const dais = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 3.1, 0.55, 8)), stoneMat);
    dais.position.y = 0.275;
    treasureGroup.add(dais);

    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        metalness: 0.92,
        roughness: 0.18,
        emissive: 0x78350f,
        emissiveIntensity: 0.45,
      })
    );
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b1f10, roughness: 0.72 }));

    const chestBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.65, 0.85, 1.05)), woodMat);
    chestBase.position.y = 0.98;
    treasureGroup.add(chestBase);

    const chestLid = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.525, 0.525, 1.65, 12, 1, false, 0, Math.PI)),
      goldMat
    );
    chestLid.rotation.z = Math.PI / 2;
    chestLid.position.y = 1.4;
    treasureGroup.add(chestLid);

    const goldTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 0.16, 1.12)), goldMat);
    goldTrim.position.y = 1.32;
    treasureGroup.add(goldTrim);

    // Ancestral Relic Crown floating above chest
    const relic = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.36, 0)), goldMat);
    relic.position.y = 2.35;
    treasureGroup.add(relic);

    group.add(treasureGroup);
    obstacles.push({ x: 0, z: -chapter.arenaRadius + 5.2, radius: 2.6 });
  } else {
    // Tall silhouette landmark on north edge so spawn camera always frames an authentic landmark
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -chapter.arenaRadius + 2.4);

    const leftCol = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 6.2, 1.3)), stoneMat);
    leftCol.position.set(-2.6, 3.1, 0);
    const rightCol = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 6.2, 1.3)), stoneMat);
    rightCol.position.set(2.6, 3.1, 0);
    const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 1.1, 1.6)), borderMat);
    lintel.position.set(0, 6.5, 0);
    const crest = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.75, 0)),
      trackMat(new THREE.MeshStandardMaterial({ color: chapter.accentColor, metalness: 0.75, roughness: 0.28 }))
    );
    crest.position.set(0, 7.6, 0);
    archGroup.add(leftCol, rightCol, lintel, crest);
    group.add(archGroup);
  }

  return {
    group,
    obstacles,
    flameMeshes,
    flameLights,
    treasureGroup,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
