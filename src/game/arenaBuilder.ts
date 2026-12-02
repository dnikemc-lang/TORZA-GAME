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

  // 1. Continuous scorched wasteland terrain extending into smoky horizon fog
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.groundAlbedo,
      bumpMap: textures.groundBump,
      bumpScale: 0.12,
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  const terrain = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(140, 48)), terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.receiveShadow = !isSoftwareGl;
  group.add(terrain);

  // Inner weathered mythic temple arena stone disc
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.09,
      roughness: 0.82,
      metalness: 0.08,
    })
  );

  const arenaFloor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(chapter.arenaRadius, chapter.arenaRadius + 0.75, 0.18, 36)),
    stoneMat
  );
  arenaFloor.position.y = -0.07; // top surface at y = +0.02
  arenaFloor.receiveShadow = !isSoftwareGl;
  group.add(arenaFloor);

  // Heavy bronze-iron combat ring border
  const borderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: chapter.isFinalChapter ? 0xd97706 : 0x5c4738,
      map: textures.armorAlbedo,
      roughness: chapter.isFinalChapter ? 0.28 : 0.52,
      metalness: chapter.isFinalChapter ? 0.84 : 0.56,
    })
  );
  const borderRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(chapter.arenaRadius - 0.15, 0.28, 8, 42)),
    borderMat
  );
  borderRing.rotation.x = Math.PI / 2;
  borderRing.position.y = 0.06;
  group.add(borderRing);

  // Center mythic God of War style carved crest rings (concentric bronze inlay)
  const crestMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: chapter.accentColor,
      emissive: new THREE.Color(chapter.accentColor),
      emissiveIntensity: 0.28,
      roughness: 0.38,
      metalness: 0.68,
      side: THREE.DoubleSide,
    })
  );
  const centerInlay = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(2.55, 3.05, 32)),
    crestMat
  );
  centerInlay.rotation.x = -Math.PI / 2;
  centerInlay.position.y = 0.032;
  group.add(centerInlay);

  const innerRuneRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(1.15, 1.32, 8)),
    crestMat
  );
  innerRuneRing.rotation.x = -Math.PI / 2;
  innerRuneRing.position.y = 0.034;
  group.add(innerRuneRing);

  // 2. Ruined monolithic columns & dual-core blazing braziers
  const pillarCount = 8;
  const brazierBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26211e,
      map: textures.armorAlbedo,
      roughness: 0.42,
      metalness: 0.82,
    })
  );
  const flameOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: chapter.isFinalChapter ? 0xff9f1c : 0xff5400,
    })
  );
  const flameCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
    })
  );

  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.44, 0.58, 4.6, 8));
  const brokenPillarGeo = trackGeo(new THREE.CylinderGeometry(0.48, 0.58, 2.7, 8));
  const capGeo = trackGeo(new THREE.BoxGeometry(1.36, 0.42, 1.36));
  const bowlGeo = trackGeo(new THREE.CylinderGeometry(0.52, 0.22, 0.4, 10));
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.88, 7));
  const flameCoreGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.54, 6));

  for (let i = 0; i < pillarCount; i++) {
    const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
    const dist = chapter.arenaRadius - 1.4;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    const isBroken = i % 3 === 1;

    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(px, 0, pz);

    const base = new THREE.Mesh(capGeo, stoneMat);
    base.position.y = 0.21;
    base.castShadow = !isSoftwareGl;
    pillarGroup.add(base);

    if (isBroken) {
      const brokenShaft = new THREE.Mesh(brokenPillarGeo, stoneMat);
      brokenShaft.position.y = 1.55;
      brokenShaft.rotation.z = 0.08 * (i % 2 === 0 ? 1 : -1);
      brokenShaft.castShadow = !isSoftwareGl;
      pillarGroup.add(brokenShaft);
    } else {
      const shaft = new THREE.Mesh(pillarGeo, stoneMat);
      shaft.position.y = 2.45;
      shaft.castShadow = !isSoftwareGl;
      pillarGroup.add(shaft);

      const topCap = new THREE.Mesh(capGeo, borderMat);
      topCap.position.y = 4.88;
      pillarGroup.add(topCap);
    }

    // Blazing God of War brazier on alternate pillars
    if (i % 2 === 0) {
      const bx = -Math.cos(angle) * 1.18;
      const bz = -Math.sin(angle) * 1.18;

      const stand = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.14, 0.24, 0.72, 8)),
        brazierBaseMat
      );
      stand.position.set(bx, 0.36, bz);
      pillarGroup.add(stand);

      const bowl = new THREE.Mesh(bowlGeo, brazierBaseMat);
      bowl.position.set(bx, 0.82, bz);
      pillarGroup.add(bowl);

      const flame = new THREE.Mesh(flameGeo, flameOuterMat);
      flame.position.set(bx, 1.34, bz);
      pillarGroup.add(flame);
      flameMeshes.push(flame);

      const core = new THREE.Mesh(flameCoreGeo, flameCoreMat);
      core.position.set(bx, 1.24, bz);
      pillarGroup.add(core);
      flameMeshes.push(core);

      if (flameLights.length < 4) {
        const pt = new THREE.PointLight(chapter.accentColor, 3.2, 18, 1.7);
        pt.position.set(px + bx, 1.75, pz + bz);
        group.add(pt);
        flameLights.push(pt);
      }
    }

    group.add(pillarGroup);
    obstacles.push({ x: px, z: pz, radius: 0.95 });
  }

  // 3. Towering jagged basalt/obsidian perimeter monoliths (PS2 epic mountain crags)
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.75, 0));
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b3430,
      roughness: 0.9,
      metalness: 0.08,
      flatShading: true,
    })
  );
  const rockCount = 44;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.07;
    const r = chapter.arenaRadius + 4.2 + (i % 5) * 3.8;
    const sx = 1.15 + (i % 4) * 0.65;
    const sy = 1.45 + (i % 5) * 1.05; // tall craggy monoliths
    dummy.position.set(Math.cos(a) * r, sy * 0.55, Math.sin(a) * r);
    dummy.rotation.set((i % 4) * 0.25, a, ((i % 3) - 1) * 0.18);
    dummy.scale.set(sx, sy, sx * 0.85);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    const shade = 0.58 + (i % 5) * 0.1;
    tint.setRGB(shade, shade * 0.92, shade * 0.86);
    rockInst.setColorAt(i, tint);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // Charred silhouettes of acacia / dead war-trees beyond the crags
  const treeCount = 26;
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.44, 5.2, 6));
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x261a14, roughness: 0.94, flatShading: true })
  );
  const crownGeo = trackGeo(new THREE.CylinderGeometry(2.7, 0.85, 1.25, 8));
  const crownColor =
    chapter.theme === 'scorched_forest' || chapter.theme === 'village_ruins'
      ? 0x28231c
      : 0x233620;
  const crownMat = trackMat(
    new THREE.MeshStandardMaterial({ color: crownColor, roughness: 0.88, flatShading: true })
  );

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

  for (let i = 0; i < treeCount; i++) {
    const a = (i / treeCount) * Math.PI * 2 + 0.14;
    const r = chapter.arenaRadius + 8.5 + (i % 4) * 4.5;
    const scale = 0.88 + (i % 4) * 0.24;
    dummy.position.set(Math.cos(a) * r, 2.4 * scale, Math.sin(a) * r);
    dummy.rotation.set(0, a, ((i % 3) - 1) * 0.06);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(a) * r, 5.1 * scale, Math.sin(a) * r);
    dummy.scale.set(scale * 1.15, scale, scale * 1.15);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  group.add(trunkInst, crownInst);

  // 4. Hero Landmark (Chapter 10 Treasure Altar OR Grand Citadel Arch)
  let treasureGroup: THREE.Group | null = null;
  if (chapter.isFinalChapter) {
    treasureGroup = new THREE.Group();
    treasureGroup.position.set(0, 0, -chapter.arenaRadius + 5.2);

    const dais = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.8, 3.4, 0.65, 8)), stoneMat);
    dais.position.y = 0.325;
    treasureGroup.add(dais);

    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        metalness: 0.92,
        roughness: 0.18,
        emissive: 0x9a3412,
        emissiveIntensity: 0.55,
      })
    );
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2e170c, roughness: 0.72 }));

    const chestBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.9, 1.1)), woodMat);
    chestBase.position.y = 1.08;
    treasureGroup.add(chestBase);

    const chestLid = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 1.75, 12, 1, false, 0, Math.PI)),
      goldMat
    );
    chestLid.rotation.z = Math.PI / 2;
    chestLid.position.y = 1.52;
    treasureGroup.add(chestLid);

    const goldTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.82, 0.18, 1.18)), goldMat);
    goldTrim.position.y = 1.42;
    treasureGroup.add(goldTrim);

    const relic = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.4, 0)), goldMat);
    relic.position.y = 2.55;
    treasureGroup.add(relic);

    group.add(treasureGroup);
    obstacles.push({ x: 0, z: -chapter.arenaRadius + 5.2, radius: 2.7 });
  } else {
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -chapter.arenaRadius + 2.4);

    const leftCol = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 6.8, 1.45)), stoneMat);
    leftCol.position.set(-2.75, 3.4, 0);
    const rightCol = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 6.8, 1.45)), stoneMat);
    rightCol.position.set(2.75, 3.4, 0);
    const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.8, 1.25, 1.75)), borderMat);
    lintel.position.set(0, 7.1, 0);

    // Bronze war-horns / spikes flanking the temple arch
    const spikeGeo = trackGeo(new THREE.ConeGeometry(0.26, 1.25, 6));
    [-3.1, -1.6, 1.6, 3.1].forEach((sx) => {
      const spike = new THREE.Mesh(spikeGeo, brazierBaseMat);
      spike.position.set(sx, 8.2, 0);
      archGroup.add(spike);
    });

    const crest = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.85, 0)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: chapter.accentColor,
          emissive: new THREE.Color(chapter.accentColor),
          emissiveIntensity: 0.48,
          metalness: 0.8,
          roughness: 0.24,
        })
      )
    );
    crest.position.set(0, 8.5, 0);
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
