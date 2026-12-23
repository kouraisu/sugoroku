import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BoardCourseId } from '../game/types';

/**
 * Stylized sunlit sky dome using a crisp procedural gradient CanvasTexture
 * mapped onto a low-segment MeshBasicMaterial sphere for rich color with zero shader cost.
 */
export function createSkyDome(courseId: BoardCourseId): THREE.Mesh {
  const geo = new THREE.SphereGeometry(280, 18, 12);
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (courseId === 'short') {
    grad.addColorStop(0.0, '#0284C7');
    grad.addColorStop(0.38, '#38BDF8');
    grad.addColorStop(0.56, '#E0F7FF');
    grad.addColorStop(0.66, '#BAE6FD');
    grad.addColorStop(1.0, '#0EA5E9');
  } else if (courseId === 'ocean') {
    grad.addColorStop(0.0, '#042F49');
    grad.addColorStop(0.28, '#0369A1');
    grad.addColorStop(0.46, '#22D3EE');
    grad.addColorStop(0.62, '#0E7490');
    grad.addColorStop(0.82, '#0C4A6E');
    grad.addColorStop(1.0, '#022C42');
  } else if (courseId === 'volcano') {
    grad.addColorStop(0.0, '#1C0D12');
    grad.addColorStop(0.32, '#581C1C');
    grad.addColorStop(0.52, '#DC2626');
    grad.addColorStop(0.62, '#F97316');
    grad.addColorStop(0.76, '#7C2D12');
    grad.addColorStop(1.0, '#1E110E');
  } else if (courseId === 'cloud') {
    grad.addColorStop(0.0, '#6366F1');
    grad.addColorStop(0.32, '#A5B4FC');
    grad.addColorStop(0.52, '#FDE68A');
    grad.addColorStop(0.65, '#FDF2F8');
    grad.addColorStop(1.0, '#BAE6FD');
  } else if (courseId === 'snow') {
    grad.addColorStop(0.0, '#1E3A8A');
    grad.addColorStop(0.35, '#60A5FA');
    grad.addColorStop(0.56, '#EFF6FF');
    grad.addColorStop(0.7, '#DBEAFE');
    grad.addColorStop(1.0, '#93C5FD');
  } else {
    grad.addColorStop(0.0, '#1D6FA5');
    grad.addColorStop(0.36, '#67B7DC');
    grad.addColorStop(0.55, '#FEF3C7');
    grad.addColorStop(0.66, '#E0F2FE');
    grad.addColorStop(1.0, '#38BDF8');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Composite multi-part tropical Palm Tree for おてがる縁日リゾート島.
 */
export function createPalmTreeGroup(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.88 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.62,
  });
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x713f12, roughness: 0.7 });

  // Slightly curved trunk built from 4 tapered segments
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < 4; i++) {
    const segH = 0.9;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 - i * 0.025, 0.23 - i * 0.025, segH, 8),
      trunkMat,
    );
    seg.position.set(cx, cy + segH * 0.5, 0);
    seg.rotation.z = -0.09 * (i + 1);
    seg.castShadow = true;
    group.add(seg);
    cx += 0.08 * (i + 1);
    cy += segH - 0.04;
  }

  // Crown coconuts
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), nutMat);
    nut.position.set(cx + Math.cos(a) * 0.22, cy - 0.08, Math.sin(a) * 0.22);
    group.add(nut);
  }

  // 6 arched fronds
  const frondGeo = new THREE.ConeGeometry(0.45, 2.25, 6);
  frondGeo.scale(1, 1, 0.22);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const frondPivot = new THREE.Group();
    frondPivot.position.set(cx, cy + 0.05, 0);
    frondPivot.rotation.y = a;
    const frond = new THREE.Mesh(frondGeo, leafMat);
    frond.position.set(0.95, 0.08, 0);
    frond.rotation.z = -1.25;
    frond.castShadow = true;
    frondPivot.add(frond);
    group.add(frondPivot);
  }

  group.scale.setScalar(scale);
  return group;
}

/**
 * Composite multi-cluster Cherry Blossom (桜) Tree for 大江戸リゾート島 & 桜の湯けむり村.
 */
export function createSakuraTreeGroup(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 });
  const petalMatA = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.72 });
  const petalMatB = new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.75 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 2.1, 10), trunkMat);
  trunk.position.y = 1.05;
  trunk.castShadow = true;
  group.add(trunk);

  const puffs: [number, number, number, number, boolean][] = [
    [0, 2.65, 0, 1.35, true],
    [-0.95, 2.35, 0.45, 0.98, false],
    [0.95, 2.3, -0.35, 0.95, false],
    [0.35, 2.95, 0.55, 0.88, false],
    [-0.45, 2.9, -0.65, 0.85, true],
  ];
  for (const [px, py, pz, r, isA] of puffs) {
    const puff = new THREE.Mesh(
      new THREE.DodecahedronGeometry(r, 0),
      isA ? petalMatA : petalMatB,
    );
    puff.position.set(px, py, pz);
    puff.scale.set(1.15, 0.78, 1.1);
    puff.castShadow = true;
    group.add(puff);
  }

  group.scale.setScalar(scale);
  return group;
}

/**
 * Striped Beach Parasol + Lounge Chair vignette for the sandy resort shore.
 */
export function createBeachParasolGroup(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.55 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.7 });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.4, 8), poleMat);
  pole.position.y = 1.2;
  group.add(pole);

  const umbrella = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.62, 10), canopyMat);
  umbrella.position.y = 2.25;
  umbrella.castShadow = true;
  group.add(umbrella);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), whiteMat);
  cap.position.y = 2.58;
  group.add(cap);

  const chair = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.22, 1.4, 2, 0.05), chairMat);
  chair.position.set(0.85, 0.14, 0.2);
  chair.rotation.y = 0.25;
  group.add(chair);

  return group;
}

/**
 * Traditional glowing stone lantern (石灯籠) for shrine paths & onsen gardens.
 */
export function createStoneLanternGroup(): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.28, 6), stoneMat);
  base.position.y = 0.14;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.9, 8), stoneMat);
  shaft.position.y = 0.72;
  const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.36, 6), glowMat);
  chamber.position.y = 1.32;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.36, 6), stoneMat);
  roof.position.y = 1.66;
  const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), stoneMat);
  jewel.position.y = 1.88;
  group.add(base, shaft, chamber, roof, jewel);
  return group;
}

/**
 * Iconic Ennichi Festival Taiko Yagura Tower (お祭り太鼓やぐら) for おてがる縁日リゾート島.
 * Features red-and-white bunting, stacked scaffold, Taiko drum, roof, and radial glowing lantern strings.
 */
export function createYaguraTowerGroup(buntingTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const buntingMat = new THREE.MeshStandardMaterial({
    map: buntingTex,
    color: 0xffffff,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const drumSkinMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 });
  const lanternRedMat = new THREE.MeshStandardMaterial({
    color: 0xf87171,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const lanternGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.6,
    roughness: 0.35,
  });

  // Base festival platform + red/white bunting skirt
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(5.6, 0.4, 5.6, 2, 0.08), woodMat);
  plinth.position.y = 0.2;
  plinth.receiveShadow = true;
  group.add(plinth);

  const stage = new THREE.Mesh(new RoundedBoxGeometry(4.4, 2.1, 4.4, 2, 0.06), buntingMat);
  stage.position.y = 1.45;
  stage.castShadow = true;
  group.add(stage);

  const upperDeck = new THREE.Mesh(new RoundedBoxGeometry(4.8, 0.26, 4.8, 2, 0.05), woodMat);
  upperDeck.position.y = 2.6;
  group.add(upperDeck);

  // Corner pillars holding upper roof
  [-1.85, 1.85].forEach((px) => {
    [-1.85, 1.85].forEach((pz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.0, 10), redMat);
      post.position.set(px, 4.1, pz);
      post.castShadow = true;
      group.add(post);
    });
  });

  // Taiko drum perched on top deck
  const drumBody = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.05, 16), redMat);
  drumBody.rotation.z = Math.PI / 2;
  drumBody.position.set(0, 3.55, 0);
  group.add(drumBody);
  [-0.54, 0.54].forEach((dx) => {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.72, 16), drumSkinMat);
    face.rotation.y = dx < 0 ? -Math.PI / 2 : Math.PI / 2;
    face.position.set(dx, 3.55, 0);
    group.add(face);
  });

  // Layered festive roof canopy
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.3, 1.55, 4), redMat);
  roof.position.y = 6.2;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);

  const roofTrim = new THREE.Mesh(
    new RoundedBoxGeometry(5.6, 0.24, 5.6, 2, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.65 }),
  );
  roofTrim.position.y = 5.48;
  group.add(roofTrim);

  // 4 radiating festival chochin lantern garlands (low-poly fast spheres)
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const lanternGeo = new THREE.SphereGeometry(0.28, 7, 6);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const endX = Math.cos(ang) * 9.5;
    const endZ = Math.sin(ang) * 8.0;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.4, 6), woodMat);
    post.position.set(endX, 1.7, endZ);
    group.add(post);

    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(Math.cos(ang) * 2.2, 5.1, Math.sin(ang) * 2.2),
      new THREE.Vector3(endX * 0.6, 3.4, endZ * 0.6),
      new THREE.Vector3(endX, 3.2, endZ),
    );
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.035, 4, false), ropeMat);
    group.add(wire);

    for (let j = 1; j <= 4; j++) {
      const p = curve.getPoint(j / 5);
      const bulb = new THREE.Mesh(lanternGeo, (i + j) % 2 === 0 ? lanternRedMat : lanternGoldMat);
      bulb.scale.set(0.85, 1.25, 0.85);
      bulb.position.copy(p).add(new THREE.Vector3(0, -0.26, 0));
      group.add(bulb);
    }
  }

  return group;
}

/**
 * Cheerful turquoise Tropical Resort Pool with wooden mini-deck for おてがる縁日リゾート島.
 */
export function createTropicalPoolGroup(): THREE.Group {
  const group = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.14,
    metalness: 0.18,
  });
  const floatMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3 });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.42, 12, 32), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.25;
  rim.scale.set(1.25, 0.85, 1);
  group.add(rim);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.1, 0.32, 32), waterMat);
  water.position.y = 0.16;
  water.scale.set(1.25, 1, 0.85);
  group.add(water);

  // Cute inflatable flamingo/donut ring bobbing in pool
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.22, 10, 18), floatMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(1.2, 0.42, 0.3);
  group.add(ring);

  group.userData.floatRing = ring;
  return group;
}

/**
 * Grand Multi-Tiered Edo Castle Keep (天守閣) for 2大分岐！大江戸リゾート島.
 * White plaster keeps, stone base (石垣), dark kawara tiered roofs, and golden shachihoko!
 */
export function createEdoCastleKeepGroup(
  stoneTex: THREE.CanvasTexture,
  roofTex: THREE.CanvasTexture,
): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0xffffff,
    roughness: 0.85,
  });
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0.12,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.22,
    metalness: 0.88,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.72 });

  // Stone castle foundation (石垣台)
  const foundation = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.8, 2.8, 4), stoneMat);
  foundation.position.y = 1.4;
  foundation.rotation.y = Math.PI / 4;
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  group.add(foundation);

  // 4 stepped castle tiers
  const tiers = [
    { w: 4.5, h: 1.9, rw: 4.2, rh: 1.15 },
    { w: 3.4, h: 1.65, rw: 3.3, rh: 1.0 },
    { w: 2.5, h: 1.5, rw: 2.55, rh: 0.9 },
    { w: 1.75, h: 1.35, rw: 1.95, rh: 1.05 },
  ];
  let curY = 2.8;
  tiers.forEach((t, idx) => {
    const body = new THREE.Mesh(new RoundedBoxGeometry(t.w, t.h, t.w, 1, 0.04), plasterMat);
    body.position.y = curY + t.h * 0.5;
    body.castShadow = true;
    group.add(body);

    // Dark wooden window lattice band
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.08, 0.34, t.w + 0.08), woodMat);
    winBand.position.y = curY + t.h * 0.58;
    group.add(winBand);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(t.rw, t.rh, 4), roofMat);
    roof.position.y = curY + t.h + t.rh * 0.38;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(roof);

    curY += t.h + (idx < tiers.length - 1 ? 0.25 : t.rh * 0.85);
  });

  // Golden ridge beam & twin iconic Shachihoko ornaments
  const ridge = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.2, 0.24, 1, 0.04), goldMat);
  ridge.position.y = curY + 0.05;
  group.add(ridge);

  [-0.72, 0.72].forEach((sx) => {
    const shachi = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 8), goldMat);
    shachi.position.set(sx, curY + 0.4, 0);
    shachi.rotation.z = sx < 0 ? 0.28 : -0.28;
    group.add(shachi);
  });

  return group;
}

/**
 * Iconic Five-Story Japanese Pagoda (五重塔) for 大江戸リゾート島 center-west vista.
 */
export function createFiveStoryPagodaGroup(roofTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.68 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    color: 0xffffff,
    roughness: 0.5,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.22,
    metalness: 0.88,
  });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82 });

  const base = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.6, 3.4, 2, 0.06), stoneMat);
  base.position.y = 0.3;
  group.add(base);

  let curY = 0.6;
  for (let i = 0; i < 5; i++) {
    const scale = 1 - i * 0.12;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.1 * scale, 1.05, 2.1 * scale),
      i % 2 === 0 ? redMat : whiteMat,
    );
    body.position.y = curY + 0.52;
    body.castShadow = true;
    group.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.45 * scale, 0.58, 4), roofMat);
    roof.position.y = curY + 1.18;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(roof);

    curY += 1.24;
  }

  // Golden Sorin spire on crest
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 2.3, 10), goldMat);
  spire.position.y = curY + 1.15;
  group.add(spire);

  return group;
}

/**
 * Traditional Edo Machiya Townhouse (商家・茶屋) for 海辺のにぎわい商店街.
 */
export function createMachiyaHouseGroup(
  roofTex: THREE.CanvasTexture,
  norenHex = 0x1d4ed8,
): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    color: 0xffffff,
    roughness: 0.52,
  });
  const shojiMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.4,
    roughness: 0.45,
  });
  const norenMat = new THREE.MeshStandardMaterial({ color: norenHex, roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.2, 2.2), woodMat);
  body.position.y = 1.1;
  body.castShadow = true;
  group.add(body);

  const upperWall = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.9, 2.15), plasterMat);
  upperWall.position.y = 1.65;
  group.add(upperWall);

  // Glowing shoji front door + noren curtain
  const shoji = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 0.08), shojiMat);
  shoji.position.set(0, 0.55, 1.11);
  group.add(shoji);

  const noren = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 0.08), norenMat);
  noren.position.set(0, 1.02, 1.18);
  group.add(noren);

  // Kawara pitched roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.15, 4), roofMat);
  roof.position.y = 2.7;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.08, 1, 0.95);
  roof.castShadow = true;
  group.add(roof);

  // Lower shop awning eaves
  const eaves = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.65), roofMat);
  eaves.position.set(0, 1.28, 1.32);
  eaves.rotation.x = 0.28;
  group.add(eaves);

  return group;
}

/**
 * Steaming Outdoor Hot Spring Bath (露天風呂) for 桜の湯けむり村.
 */
export function createOnsenBathGroup(): THREE.Group {
  const group = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.18,
    roughness: 0.16,
    metalness: 0.12,
  });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.65 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
  const steamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    roughness: 1.0,
  });

  // Ring of sculpted mossy bath rocks
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68 + (i % 3) * 0.15, 0), rockMat);
    rock.position.set(Math.cos(a) * 2.55, 0.35, Math.sin(a) * 2.05);
    rock.scale.set(1.25, 0.78, 1.1);
    rock.castShadow = true;
    group.add(rock);
  }

  const pool = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 0.35, 24), waterMat);
  pool.position.y = 0.22;
  pool.scale.set(1.04, 1, 0.84);
  group.add(pool);

  // Bamboo privacy screen along back edge
  const fence = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.35, 0.16), bambooMat);
  fence.position.set(0, 0.78, -2.3);
  group.add(fence);

  // Tiny cypress bucket & bamboo spout
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.28, 12), woodMat);
  bucket.position.set(1.7, 0.55, 1.45);
  group.add(bucket);

  // Animated rising steam puffs
  const steamPuffs: { mesh: THREE.Mesh; baseX: number; baseZ: number; offset: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.42 + (i % 2) * 0.16, 10, 8), steamMat);
    const bx = (i - 2) * 0.75;
    const bz = (i % 2 === 0 ? -0.35 : 0.45);
    puff.position.set(bx, 1.1 + i * 0.22, bz);
    group.add(puff);
    steamPuffs.push({ mesh: puff, baseX: bx, baseZ: bz, offset: i * 1.1 });
  }
  group.userData.steamPuffs = steamPuffs;
  return group;
}

/**
 * Vermilion Shinto Shrine Hall (本殿) perched beside the cliff shortcut.
 */
export function createShrineHallGroup(roofTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    color: 0xffffff,
    roughness: 0.46,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.25,
    metalness: 0.85,
  });

  const base = new THREE.Mesh(new RoundedBoxGeometry(3.8, 0.48, 2.8, 2, 0.06), woodMat);
  base.position.y = 0.24;
  group.add(base);

  const hall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 2.2), whiteMat);
  hall.position.y = 1.38;
  hall.castShadow = true;
  group.add(hall);

  [-1.5, 1.5].forEach((px) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.0, 10), redMat);
    col.position.set(px, 1.4, 1.12);
    group.add(col);
  });

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.85, 1.25, 4), roofMat);
  roof.position.y = 2.88;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.22, 1, 0.92);
  roof.castShadow = true;
  group.add(roof);

  // Golden bell & red rope
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), goldMat);
  bell.position.set(0, 1.72, 1.28);
  group.add(bell);

  return group;
}

/**
 * Scenic Central Koi Pond with arched red drum bridge and animated swimming Koi fish.
 */
export function createKoiPondGroup(): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.14,
    metalness: 0.18,
  });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 });
  const lilyMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6 });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.46, 10, 30), stoneMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.2;
  rim.scale.set(1.32, 0.72, 1);
  group.add(rim);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.26, 30), waterMat);
  water.position.y = 0.13;
  water.scale.set(1.32, 1, 0.72);
  group.add(water);

  // Cute arched vermilion garden bridge with side railings across pond center
  const bridge = new THREE.Mesh(
    new THREE.TorusGeometry(2.3, 0.34, 8, 18, Math.PI),
    redMat,
  );
  bridge.position.set(0, 0.02, 0);
  bridge.rotation.y = Math.PI / 2;
  bridge.scale.set(1.2, 0.52, 2.2);
  group.add(bridge);

  const railGeo = new THREE.TorusGeometry(2.35, 0.075, 6, 16, Math.PI);
  [-0.78, 0.78].forEach((rx) => {
    const rail = new THREE.Mesh(railGeo, redMat);
    rail.position.set(rx, 0.52, 0);
    rail.rotation.y = Math.PI / 2;
    rail.scale.set(1.2, 0.52, 1);
    group.add(rail);
  });

  // Lily pads
  [
    [-2.4, -1.0],
    [2.6, 0.9],
    [-1.4, 1.5],
  ].forEach(([lx, lz]) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 12), lilyMat);
    pad.position.set(lx, 0.29, lz);
    group.add(pad);
  });

  // Animated swimming Koi silhouettes
  const koiColors = [0xf97316, 0xffffff, 0xef4444];
  const koiList: { mesh: THREE.Mesh; radiusX: number; radiusZ: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const koi = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.68, 8),
      new THREE.MeshStandardMaterial({ color: koiColors[i], roughness: 0.35 }),
    );
    koi.rotation.x = Math.PI / 2;
    koi.position.set(2.0, 0.28, 0);
    group.add(koi);
    koiList.push({
      mesh: koi,
      radiusX: 2.8 + i * 0.55,
      radiusZ: 1.45 + i * 0.3,
      speed: 0.45 + i * 0.14,
      phase: i * 2.1,
    });
  }
  group.userData.koiList = koiList;
  return group;
}

/**
 * Adds a chunky multi-part wooden boardwalk pier jutting out into the ocean.
 */
export function createHarborPierGroup(woodTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0xffffff,
    roughness: 0.72,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });

  const deck = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.3, 6.2, 1, 0.04), woodMat);
  deck.position.y = 0.2;
  group.add(deck);

  [-1.4, 1.4].forEach((px) => {
    [-2.4, 0, 2.4].forEach((pz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 2.8, 8), postMat);
      post.position.set(px, -0.55, pz);
      group.add(post);
    });
  });

  return group;
}

/**
 * Giant sweeping sunlit rainbow arching high behind the resort island (zero tile occlusion).
 */
export function createRainbowArchGroup(): THREE.Group {
  const group = new THREE.Group();
  const colors = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x0ea5e9, 0x6366f1, 0xa855f7];
  colors.forEach((hex, idx) => {
    const r = 64 - idx * 1.45;
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.72, 8, 56, Math.PI), mat);
    group.add(band);
  });
  return group;
}

/**
 * Towering snow-capped Mt. Fuji silhouette for 大江戸リゾート島 rising over the northern sea horizon.
 */
export function createMtFujiGroup(): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.9,
    metalness: 0.0,
    fog: true,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.16,
    roughness: 0.75,
  });

  const lower = new THREE.Mesh(new THREE.ConeGeometry(46, 38, 28), bodyMat);
  lower.position.y = 17;
  group.add(lower);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(16.8, 13.8, 28), snowMat);
  cap.position.y = 29.3;
  group.add(cap);

  // Subtle snowy cloud halo curling around mountain waist
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    roughness: 1.0,
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(6.5, 0), cloudMat);
    puff.position.set(Math.cos(a) * 28, 7.5 + (i % 2) * 2.2, Math.sin(a) * 18);
    puff.scale.set(1.6, 0.55, 1.0);
    group.add(puff);
  }
  return group;
}

/**
 * Distant lush twin tropical volcano peaks for おてがる縁日リゾート島.
 */
export function createTropicalPeaksGroup(): THREE.Group {
  const group = new THREE.Group();
  const peakMatA = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.88 });
  const peakMatB = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.88 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });

  const specs = [
    { x: -24, r: 22, h: 24, mat: peakMatA },
    { x: 18, r: 28, h: 30, mat: peakMatB },
    { x: 48, r: 16, h: 16, mat: peakMatA },
  ];
  specs.forEach((s) => {
    const base = new THREE.Mesh(new THREE.ConeGeometry(s.r * 1.08, s.h * 0.45, 14), rockMat);
    base.position.set(s.x, s.h * 0.14, 0);
    const top = new THREE.Mesh(new THREE.ConeGeometry(s.r, s.h, 14), s.mat);
    top.position.set(s.x, s.h * 0.48, 0);
    group.add(base, top);
  });
  return group;
}

/**
 * Cheerful giant Festival Blimp / Sky Airship cruising slowly overhead with spinning tail propeller.
 */
export function createFestivalBlimpGroup(): THREE.Group {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.3,
    metalness: 0.12,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xff4757, roughness: 0.38 });
  const finMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
  const gondolaMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.9,
  });

  const hull = new THREE.Mesh(new THREE.SphereGeometry(2.6, 18, 12), hullMat);
  hull.scale.set(2.35, 1.0, 1.0);
  group.add(hull);

  // Red festival stripe encircling waist
  const band = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.24, 8, 22), stripeMat);
  band.rotation.y = Math.PI / 2;
  group.add(band);

  // Golden tail fins
  [
    [0, 1.5, 0, 0, 0],
    [0, -1.5, 0, 0, 0],
    [0, 0, 1.5, Math.PI / 2, 0],
    [0, 0, -1.5, Math.PI / 2, 0],
  ].forEach(([fx, fy, fz, rx]) => {
    const fin = new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.35, 0.22, 1, 0.05), finMat);
    fin.position.set(-4.6 + fx, fy, fz);
    fin.rotation.x = rx;
    group.add(fin);
  });

  // Passenger gondola & glowing windows
  const gondola = new THREE.Mesh(new RoundedBoxGeometry(3.2, 1.15, 1.25, 2, 0.14), gondolaMat);
  gondola.position.set(0.3, -2.95, 0);
  group.add(gondola);
  [-0.9, 0, 0.9].forEach((wx) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 1.32), glowMat);
    w.position.set(0.3 + wx, -2.9, 0);
    group.add(w);
  });

  // Animated rear propeller
  const propPivot = new THREE.Group();
  propPivot.position.set(-6.15, 0, 0);
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.28), stripeMat);
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 2.2), stripeMat);
  propPivot.add(blade1, blade2);
  group.add(propPivot);
  group.userData.propPivot = propPivot;

  return group;
}

/**
 * Cascading sparkling cliff waterfall with animated foam ribbon & churning base splash ring.
 */
export function createWaterfallGroup(height = 3.2, width = 3.6): THREE.Group {
  const group = new THREE.Group();
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.86,
    roughness: 0.12,
  });
  const foamMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    emissive: 0xffffff,
    emissiveIntensity: 0.28,
    transparent: true,
    opacity: 0.9,
    roughness: 0.35,
  });

  const sheet = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.36), waterMat);
  sheet.position.y = -height * 0.5;
  group.add(sheet);

  // White frothy vertical streaks
  const streaks: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const sx = (i - 1.5) * (width * 0.24);
    const streak = new THREE.Mesh(new THREE.BoxGeometry(0.28, height * 0.38, 0.44), foamMat);
    streak.position.set(sx, -height * (0.2 + (i % 2) * 0.35), 0.04);
    group.add(streak);
    streaks.push(streak);
  }

  // Churning splash puff ring at base
  const splash = new THREE.Mesh(new THREE.TorusGeometry(width * 0.52, 0.36, 8, 18), foamMat);
  splash.rotation.x = Math.PI / 2;
  splash.position.set(0, -height + 0.06, 0.45);
  splash.scale.set(1.1, 0.58, 1);
  group.add(splash);

  group.userData.streaks = streaks;
  group.userData.splash = splash;
  group.userData.fallHeight = height;
  return group;
}

/**
 * Grand Festival Entry Arch (スタート門) placed behind tile 0 so START tile stays 100% unobstructed.
 */
export function createGrandStartArchGroup(): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.38 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.22,
    metalness: 0.85,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.72,
  });

  [-2.2, 2.2].forEach((px) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 4.1, 10), redMat);
    col.position.set(px, 2.05, 0);
    col.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.36, 10), whiteMat);
    base.position.set(px, 0.18, 0);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), lanternMat);
    lantern.scale.set(0.85, 1.22, 0.85);
    lantern.position.set(px, 2.65, 0.38);
    group.add(col, base, lantern);
  });

  const beam = new THREE.Mesh(new RoundedBoxGeometry(5.6, 0.72, 0.42, 2, 0.08), whiteMat);
  beam.position.set(0, 4.05, 0);
  beam.castShadow = true;
  const trim = new THREE.Mesh(new RoundedBoxGeometry(5.9, 0.18, 0.54, 1, 0.04), goldMat);
  trim.position.set(0, 4.46, 0);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), goldMat);
  star.position.set(0, 4.95, 0);
  group.add(beam, trim, star);

  // Festive overhead pennant triangles
  const flagColors = [0xff4757, 0x0ea5e9, 0xfacc15, 0x10b981, 0xa855f7];
  for (let i = 0; i < 5; i++) {
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.58, 3),
      new THREE.MeshStandardMaterial({ color: flagColors[i], roughness: 0.5 }),
    );
    flag.rotation.z = Math.PI;
    flag.position.set(-1.6 + i * 0.8, 3.42, 0.18);
    group.add(flag);
  }

  return group;
}

/**
 * Simple graceful soaring seagull silhouette (left/right wings pivot smoothly in animation loop).
 */
export function createSeagullGroup(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const wingGeo = new THREE.BoxGeometry(0.95, 0.06, 0.28);
  const left = new THREE.Mesh(wingGeo, mat);
  left.position.x = -0.46;
  const right = new THREE.Mesh(wingGeo, mat);
  right.position.x = 0.46;
  const leftPivot = new THREE.Group();
  leftPivot.add(left);
  const rightPivot = new THREE.Group();
  rightPivot.add(right);
  group.add(leftPivot, rightPivot);
  group.userData.leftWing = leftPivot;
  group.userData.rightWing = rightPivot;
  return group;
}

/**
 * Towering golden light beacon cone rising softly from the Goal summit so destination reads immediately.
 */
export function createGoalBeaconGroup(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.85, 22, 20, 1, true), mat);
  beam.position.y = 11.2;
  group.add(beam);
  return group;
}

/**
 * Composite leaping giant seafood fish (鯛 / マグロ) sculpture for 大海原！魚介パラダイス.
 */
export function createGiantSeafoodFishGroup(colorHex = 0xef4444): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.25,
    metalness: 0.25,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    roughness: 0.35,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), bodyMat);
  body.scale.set(0.65, 0.92, 1.65);
  body.position.y = 1.65;
  group.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.88, 12, 10), bellyMat);
  belly.scale.set(0.62, 0.52, 1.35);
  belly.position.set(0, 1.28, 0.08);
  group.add(belly);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.35, 6), bodyMat);
  tail.rotation.x = Math.PI / 2;
  tail.scale.set(0.28, 1, 1);
  tail.position.set(0, 1.65, -2.05);
  group.add(tail);

  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.95, 6), bodyMat);
  dorsal.scale.set(0.25, 1, 1.45);
  dorsal.position.set(0, 2.7, -0.15);
  dorsal.rotation.x = -0.35;
  group.add(dorsal);

  [-0.56, 0.56].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), eyeMat);
    eye.position.set(ex, 1.88, 1.15);
    group.add(eye);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 5), bellyMat);
    fin.position.set(ex * 1.45, 1.42, 0.2);
    fin.rotation.z = ex < 0 ? 1.15 : -1.15;
    fin.scale.set(0.3, 1, 0.85);
    group.add(fin);
  });

  group.rotation.x = -0.35;
  return group;
}

/**
 * Composite colorful coral reef cluster with pearl shell accent for 大海原！魚介パラダイス.
 */
export function createCoralReefGroup(colorHex = 0xf43f5e): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.88 });
  const coralMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.55 });
  const pearlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xbae6fd,
    emissiveIntensity: 0.35,
    metalness: 0.4,
    roughness: 0.15,
  });

  const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), baseMat);
  mound.scale.set(1.25, 0.42, 1.1);
  mound.position.y = 0.25;
  group.add(mound);

  const branches: [number, number, number, number][] = [
    [-0.55, 0.9, 0.1, 0.25],
    [0.0, 1.25, -0.15, -0.1],
    [0.55, 0.85, 0.22, -0.3],
    [0.2, 0.72, 0.52, 0.18],
  ];
  branches.forEach(([x, h, z, rz]) => {
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, h, 8), coralMat);
    branch.position.set(x, 0.45 + h * 0.45, z);
    branch.rotation.z = rz;
    group.add(branch);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), coralMat);
    tip.position.set(x - Math.sin(rz) * h * 0.45, 0.45 + h * 0.88, z);
    group.add(tip);
  });

  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), pearlMat);
  pearl.position.set(-0.22, 0.62, 0.58);
  group.add(pearl);
  return group;
}

/**
 * Towering erupting volcano caldera on the northern horizon for 灼熱地獄！マグマ大火山.
 */
export function createVolcanoCalderaGroup(): THREE.Group {
  const group = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 });
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xef4444,
    emissiveIntensity: 1.45,
    roughness: 0.25,
  });

  const cone = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 28, 30, 14), rockMat);
  cone.position.y = 15;
  group.add(cone);

  const crater = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.2, 1.4, 14), lavaMat);
  crater.position.y = 29.8;
  group.add(crater);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const river = new THREE.Mesh(new THREE.BoxGeometry(1.8, 22, 0.9), lavaMat);
    river.position.set(Math.cos(a) * 14.5, 16, Math.sin(a) * 14.5);
    river.rotation.y = -a + Math.PI / 2;
    river.rotation.x = 0.58;
    group.add(river);

    const spur = new THREE.Mesh(new THREE.ConeGeometry(5.5, 13, 6), rimMat);
    spur.position.set(Math.cos(a + 0.4) * 20, 6.2, Math.sin(a + 0.4) * 20);
    group.add(spur);
  }
  return group;
}

/**
 * Jagged obsidian rock spire with glowing magma veins for 灼熱地獄！マグマ大火山.
 */
export function createObsidianSpireGroup(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.85, metalness: 0.2 });
  const veinMat = new THREE.MeshStandardMaterial({
    color: 0xfb923c,
    emissive: 0xdc2626,
    emissiveIntensity: 1.2,
    roughness: 0.3,
  });

  const mainSpire = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.8, 6), stoneMat);
  mainSpire.position.y = 1.9;
  group.add(mainSpire);
  const subSpire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.3, 5), stoneMat);
  subSpire.position.set(0.68, 1.15, 0.25);
  subSpire.rotation.z = -0.22;
  group.add(subSpire);
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 6, 12), veinMat);
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.5;
  group.add(glowRing);

  group.scale.setScalar(scale);
  return group;
}

/**
 * Dreamy ivory windmill tower with rotating golden sails for 天空の雲海パーク.
 */
export function createSkyWindmillGroup(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.6 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.4 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.72, roughness: 0.25 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55, side: THREE.DoubleSide });

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.38, 4.4, 12), towerMat);
  tower.position.y = 2.2;
  group.add(tower);
  const dome = new THREE.Mesh(new THREE.ConeGeometry(1.18, 1.45, 12), roofMat);
  dome.position.y = 5.05;
  group.add(dome);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), goldMat);
  finial.position.y = 5.9;
  group.add(finial);

  const bladesPivot = new THREE.Group();
  bladesPivot.position.set(0, 3.85, 1.15);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.55, 0.1), goldMat);
    spar.position.y = 1.25;
    const sail = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.9, 0.04), sailMat);
    sail.position.set(0.32, 1.42, 0.02);
    arm.add(spar, sail);
    bladesPivot.add(arm);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.3, 10), goldMat);
  hub.rotation.x = Math.PI / 2;
  bladesPivot.add(hub);
  group.add(bladesPivot);
  group.userData.bladesPivot = bladesPivot;

  group.scale.setScalar(scale);
  return group;
}

/**
 * Towering jagged snow-capped alpine mountain peak for 極寒！白銀の雪山アルプス.
 */
export function createSnowMountainPeakGroup(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });

  const base = new THREE.Mesh(new THREE.ConeGeometry(16, 26, 7), slateMat);
  base.position.y = 13;
  group.add(base);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(8.5, 13.8, 7), snowMat);
  cap.position.y = 19.6;
  group.add(cap);
  const ridge = new THREE.Mesh(new THREE.ConeGeometry(10.5, 16, 6), slateMat);
  ridge.position.set(11, 8, 3);
  group.add(ridge);
  const ridgeCap = new THREE.Mesh(new THREE.ConeGeometry(5.5, 8.2, 6), snowMat);
  ridgeCap.position.set(11, 12.1, 3);
  group.add(ridgeCap);

  group.scale.setScalar(scale);
  return group;
}

/**
 * Charming 3-tier alpine snowman with red scarf & bucket hat for 極寒！白銀の雪山アルプス.
 */
export function createSnowmanGroup(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), snowMat);
  body.position.y = 0.65;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), snowMat);
  head.position.y = 1.62;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.11, 8, 16), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.24;
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.08, 12), hatMat);
  hatBrim.position.y = 2.02;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.5, 12), hatMat);
  hatTop.position.y = 2.28;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.48, 8), noseMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.64, 0.58);
  group.add(body, head, scarf, hatBrim, hatTop, nose);

  [-0.18, 0.18].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), hatMat);
    eye.position.set(ex, 1.74, 0.44);
    group.add(eye);
  });

  group.scale.setScalar(scale);
  return group;
}


