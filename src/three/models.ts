import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CharacterId } from '../game/types';

/**
 * Builds a composite 8-10 part Wii Party U style 3D character pawn figurine,
 * pivoted cleanly at bottom-center (y = 0).
 */
export function createCharacterPawnGroup(
  characterId: CharacterId,
  colorHex: string,
  shadowTex: THREE.CanvasTexture,
): THREE.Group {
  const root = new THREE.Group();
  root.name = `pawn_${characterId}`;

  // Contact shadow disc grounded at y = 0.015
  const shadowGeo = new THREE.CircleGeometry(0.62, 24);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  // Body pivot for squash-and-stretch & hop animations
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'bodyGroup';
  root.add(bodyGroup);

  const accentColor = new THREE.Color(colorHex);

  // 1. Glossy pedestal base (y = 0..0.18)
  const baseMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    roughness: 0.22,
    metalness: 0.1,
    clearcoat: 0.8,
  });
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.16, 24), baseMat);
  pedestal.position.y = 0.08;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  bodyGroup.add(pedestal);

  // 2. Metallic gold rim ring
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.2,
    metalness: 0.85,
  });
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.04, 10, 28), goldMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.16;
  bodyGroup.add(rimRing);

  // 3. Stylized rounded Mii-style torso
  const outfitColor =
    characterId === 'kitsune'
      ? 0xe11d48
      : characterId === 'tanuki'
        ? 0xd97706
        : characterId === 'kappa'
          ? 0x059669
          : 0x2563eb;
  const torsoMat = new THREE.MeshStandardMaterial({
    color: outfitColor,
    roughness: 0.62,
    metalness: 0.05,
  });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.58, 20), torsoMat);
  torso.position.y = 0.45;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // 4. White collar / sash
  const sashMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.7,
    metalness: 0.02,
  });
  const sash = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 20), sashMat);
  sash.rotation.x = Math.PI / 2;
  sash.position.y = 0.72;
  bodyGroup.add(sash);

  // 5-6. Left & right cheerful toy arms
  const furColor =
    characterId === 'kitsune'
      ? 0xfb923c
      : characterId === 'tanuki'
        ? 0xb45309
        : characterId === 'kappa'
          ? 0x34d399
          : 0xfffbeb;
  const skinMat = new THREE.MeshStandardMaterial({
    color: furColor,
    roughness: 0.45,
    metalness: 0.05,
  });

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.24, 6, 12), skinMat);
  leftArm.position.set(-0.34, 0.56, 0.02);
  leftArm.rotation.z = 0.45;
  leftArm.castShadow = true;
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.24, 6, 12), skinMat);
  rightArm.position.set(0.34, characterId === 'maneki' ? 0.72 : 0.56, 0.05);
  rightArm.rotation.z = characterId === 'maneki' ? -2.4 : -0.45;
  rightArm.castShadow = true;
  bodyGroup.add(rightArm);

  // 7. Glossy toy head
  const headMat = new THREE.MeshPhysicalMaterial({
    color: furColor,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.45,
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 20), headMat);
  head.position.y = 1.02;
  head.scale.set(1.06, 0.96, 1.0);
  head.castShadow = true;
  bodyGroup.add(head);

  // Face details: eyes + rosy cheeks
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 });
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.55 });
  [-0.12, 0.12].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), eyeMat);
    eye.position.set(ex, 1.05, 0.30);
    bodyGroup.add(eye);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), cheekMat);
    cheek.position.set(ex * 1.65, 0.97, 0.26);
    cheek.scale.set(1.2, 0.75, 0.5);
    bodyGroup.add(cheek);
  });

  // 8-10. Signature character headgear, ears & tail
  if (characterId === 'kitsune') {
    const earGeo = new THREE.ConeGeometry(0.11, 0.28, 12);
    [-0.19, 0.19].forEach((ex, i) => {
      const ear = new THREE.Mesh(earGeo, headMat);
      ear.position.set(ex, 1.35, 0);
      ear.rotation.z = i === 0 ? 0.25 : -0.25;
      ear.castShadow = true;
      bodyGroup.add(ear);
    });
    // Festival red headband
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.33, 0.04, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 }),
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.17;
    bodyGroup.add(band);

    // Fluffy fox tail
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.44, 14), headMat);
    tail.position.set(0, 0.42, -0.38);
    tail.rotation.x = -0.9;
    bodyGroup.add(tail);
  } else if (characterId === 'tanuki') {
    [-0.22, 0.22].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), headMat);
      ear.position.set(ex, 1.3, 0);
      bodyGroup.add(ear);
    });
    // Green leaf on head
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 });
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.06, 12), leafMat);
    leaf.position.set(0.06, 1.36, 0.08);
    leaf.rotation.z = -0.2;
    bodyGroup.add(leaf);
    // Striped tanuki tail
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.26, 6, 12), headMat);
    tail.position.set(0, 0.4, -0.38);
    tail.rotation.x = -0.8;
    bodyGroup.add(tail);
  } else if (characterId === 'kappa') {
    // Water dish on head
    const dishMat = new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.12,
      clearcoat: 1.0,
    });
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.07, 18), dishMat);
    dish.position.y = 1.33;
    bodyGroup.add(dish);
    // Yellow beak
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 12), beakMat);
    beak.position.set(0, 0.99, 0.36);
    beak.rotation.x = Math.PI / 2;
    bodyGroup.add(beak);
    // Turtle shell on back
    const shellMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), shellMat);
    shell.position.set(0, 0.52, -0.22);
    shell.scale.set(0.95, 1.1, 0.55);
    bodyGroup.add(shell);
  } else {
    // Maneki-neko ears + gold koban bell
    const earGeo = new THREE.ConeGeometry(0.1, 0.24, 12);
    [-0.19, 0.19].forEach((ex, i) => {
      const ear = new THREE.Mesh(earGeo, headMat);
      ear.position.set(ex, 1.32, 0);
      ear.rotation.z = i === 0 ? 0.22 : -0.22;
      bodyGroup.add(ear);
    });
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), goldMat);
    bell.position.set(0, 0.72, 0.25);
    bodyGroup.add(bell);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.32, 6, 10), headMat);
    tail.position.set(0.12, 0.48, -0.35);
    tail.rotation.set(-0.5, 0, -0.4);
    bodyGroup.add(tail);
  }

  // Active turn floating crown-pointer marker above head
  const markerGroup = new THREE.Group();
  markerGroup.name = 'turnMarker';
  markerGroup.position.set(0, 1.85, 0);
  markerGroup.visible = false;

  const arrowCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.34, 16),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.4,
    }),
  );
  arrowCone.rotation.x = Math.PI;
  markerGroup.add(arrowCone);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.04, 8, 24),
    goldMat,
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.22;
  markerGroup.add(halo);
  root.add(markerGroup);

  root.userData.bodyGroup = bodyGroup;
  root.userData.turnMarker = markerGroup;
  return root;
}

/**
 * Builds a 3D composite Dice Block assembly (outer holder tilted toward camera + inner cube).
 */
export function createDiceAssembly(
  materials: THREE.MeshPhysicalMaterial[],
  isGold: boolean,
): { holder: THREE.Group; inner: THREE.Group; core: THREE.Mesh } {
  const holder = new THREE.Group();
  holder.rotation.x = 0.42;

  const inner = new THREE.Group();
  holder.add(inner);

  // Main textured cube
  const coreGeo = new THREE.BoxGeometry(1.18, 1.18, 1.18);
  const core = new THREE.Mesh(coreGeo, materials);
  core.castShadow = true;
  inner.add(core);

  // Beveled metallic outer cage frame (composite 2nd/3rd silhouette read)
  const frameGeo = new RoundedBoxGeometry(1.24, 1.24, 1.24, 3, 0.14);
  const frameMat = new THREE.MeshStandardMaterial({
    color: isGold ? 0xf59e0b : 0x38bdf8,
    roughness: 0.28,
    metalness: 0.65,
    wireframe: false,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const frame = new THREE.Mesh(frameGeo, frameMat);
  inner.add(frame);

  return { holder, inner, core };
}

/**
 * Composite 10-part Grand Goal Victory Castle Pavilion & Spinning Star Trophy.
 */
export function createGoalPavilionGroup(checkeredTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.15 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.85 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4 });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: checkeredTex,
    color: 0xffffff,
    roughness: 0.5,
  });

  // Twin pillar bases, posts & mini pagoda roofs
  [-1.65, 1.65].forEach((px) => {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.42, 16), baseMat);
    plinth.position.set(px, 0.21, 0);
    plinth.castShadow = true;
    group.add(plinth);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.0, 16), pillarMat);
    post.position.set(px, 1.7, 0);
    post.castShadow = true;
    group.add(post);

    const miniRoof = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.6, 4), roofMat);
    miniRoof.position.set(px, 3.35, 0);
    miniRoof.rotation.y = Math.PI / 4;
    group.add(miniRoof);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), goldMat);
    cap.position.set(px, 3.72, 0);
    group.add(cap);
  });

  // Top checkered arch banner + festive golden ribbon trim
  const arch = new THREE.Mesh(new RoundedBoxGeometry(3.8, 0.72, 0.42, 3, 0.08), bannerMat);
  arch.position.set(0, 2.9, 0);
  arch.castShadow = true;
  group.add(arch);

  const archRoof = new THREE.Mesh(new RoundedBoxGeometry(4.1, 0.22, 0.56, 2, 0.06), roofMat);
  archRoof.position.set(0, 3.32, 0);
  group.add(archRoof);

  // Spinning golden star trophy + halo ring on crest
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.65 : 0.28;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const sx = Math.cos(angle) * r;
    const sy = Math.sin(angle) * r;
    if (i === 0) starShape.moveTo(sx, sy);
    else starShape.lineTo(sx, sy);
  }
  starShape.closePath();

  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  starGeo.center();
  const starMesh = new THREE.Mesh(starGeo, goldMat);
  starMesh.position.set(0, 4.25, 0);
  starMesh.castShadow = true;
  group.add(starMesh);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.06, 10, 28), goldMat);
  halo.position.set(0, 4.25, 0);
  group.add(halo);

  group.userData.starMesh = starMesh;
  return group;
}

/**
 * Composite 6-part Festival Shop Stall (Yatai).
 */
export function createShopYataiGroup(checkeredTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
  const awningMat = new THREE.MeshStandardMaterial({
    map: checkeredTex,
    color: 0xffffff,
    roughness: 0.55,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.5,
    roughness: 0.4,
  });

  const counter = new THREE.Mesh(new RoundedBoxGeometry(1.85, 0.8, 0.95, 2, 0.06), woodMat);
  counter.position.y = 0.4;
  counter.castShadow = true;
  group.add(counter);

  [-0.8, 0.8].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.6, 10), woodMat);
    post.position.set(px, 0.8, -0.34);
    group.add(post);
  });

  const awning = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.2, 1.25, 2, 0.05), awningMat);
  awning.position.set(0, 1.62, 0.06);
  awning.rotation.x = 0.18;
  awning.castShadow = true;
  group.add(awning);

  [-0.7, 0.7].forEach((lx) => {
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), lanternMat);
    lantern.scale.set(0.85, 1.2, 0.85);
    lantern.position.set(lx, 1.36, 0.5);
    group.add(lantern);
  });

  return group;
}

/**
 * Composite 6-part Vermilion Torii Warp Gate with glowing portal ring.
 */
export function createToriiWarpGroup(): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const portalMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.8,
    roughness: 0.15,
  });

  [-0.78, 0.78].forEach((px) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.22, 12), darkMat);
    base.position.set(px, 0.11, 0);
    group.add(base);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 1.85, 14), redMat);
    col.position.set(px, 1.0, 0);
    col.castShadow = true;
    group.add(col);
  });

  const topBeam = new THREE.Mesh(new RoundedBoxGeometry(2.3, 0.17, 0.24, 2, 0.04), darkMat);
  topBeam.position.set(0, 1.98, 0);
  topBeam.castShadow = true;
  group.add(topBeam);

  const subBeam = new THREE.Mesh(new RoundedBoxGeometry(1.82, 0.12, 0.18, 2, 0.03), redMat);
  subBeam.position.set(0, 1.62, 0);
  group.add(subBeam);

  const portalRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.065, 10, 24), portalMat);
  portalRing.position.set(0, 0.98, 0);
  group.add(portalRing);

  group.userData.portalRing = portalRing;
  return group;
}

/**
 * Composite 5-part stylized resort cottage with chimney & porch.
 */
export function createResortHouseGroup(roofHex: number): THREE.Group {
  const group = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.45 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.15, metalness: 0.1 });

  const walls = new THREE.Mesh(new RoundedBoxGeometry(2.2, 1.5, 1.9, 2, 0.06), wallMat);
  walls.position.y = 0.75;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.15, 4), roofMat);
  roof.position.y = 2.04;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);

  const chimney = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.7, 0.32, 1, 0.03), doorMat);
  chimney.position.set(0.55, 2.2, -0.35);
  group.add(chimney);

  const door = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.82, 0.08, 1, 0.02), doorMat);
  door.position.set(0, 0.41, 0.96);
  group.add(door);

  [-0.6, 0.6].forEach((wx) => {
    const win = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.36, 0.08, 1, 0.02), winMat);
    win.position.set(wx, 0.94, 0.96);
    group.add(win);
  });

  return group;
}

/**
 * Iconic Wii Party U Animated Resort Ferris Wheel (観覧車).
 */
export function createFerrisWheelGroup(): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.3 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.65 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 });

  // A-frame support legs
  const legGeo = new THREE.CylinderGeometry(0.14, 0.2, 6.4, 10);
  [
    [-1.4, -0.55, -0.22],
    [1.4, -0.55, 0.22],
    [-1.4, 0.55, -0.22],
    [1.4, 0.55, 0.22],
  ].forEach(([lx, lz, rz]) => {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 3.0, lz);
    leg.rotation.z = rz;
    group.add(leg);
  });

  const basePlinth = new THREE.Mesh(new RoundedBoxGeometry(4.4, 0.45, 2.2, 2, 0.06), steelMat);
  basePlinth.position.y = 0.225;
  group.add(basePlinth);

  // Rotating wheel assembly
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, 5.7, 0);
  group.add(wheelPivot);

  [-0.38, 0.38].forEach((wz) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.11, 10, 32), rimMat);
    rim.position.z = wz;
    wheelPivot.add(rim);
  });

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 16), hubMat);
  hub.rotation.x = Math.PI / 2;
  wheelPivot.add(hub);

  const gondolaColors = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b];
  const spokeGeo = new THREE.CylinderGeometry(0.05, 0.05, 8.4, 8);
  const gondolas: THREE.Group[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    if (i < 4) {
      const spoke = new THREE.Mesh(spokeGeo, steelMat);
      spoke.rotation.z = angle;
      wheelPivot.add(spoke);
    }
    const gGroup = new THREE.Group();
    gGroup.position.set(Math.cos(angle) * 4.2, Math.sin(angle) * 4.2, 0);

    const cabin = new THREE.Mesh(
      new RoundedBoxGeometry(0.85, 0.85, 0.9, 2, 0.14),
      new THREE.MeshStandardMaterial({ color: gondolaColors[i % gondolaColors.length], roughness: 0.38 }),
    );
    cabin.position.y = -0.35;
    gGroup.add(cabin);

    wheelPivot.add(gGroup);
    gondolas.push(gGroup);
  }

  group.userData.wheelPivot = wheelPivot;
  group.userData.gondolas = gondolas;
  return group;
}

/**
 * Striped Coastal Lighthouse with glowing rotating beacon.
 */
export function createLighthouseGroup(): THREE.Group {
  const group = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.9,
    roughness: 0.15,
  });

  const cliff = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, 1.4, 12), rockMat);
  cliff.position.y = 0.7;
  group.add(cliff);

  // Alternating red/white tower rings
  const tierHeights = [1.4, 1.2, 1.1, 1.0];
  let curY = 1.4;
  tierHeights.forEach((h, i) => {
    const rBot = 1.05 - i * 0.14;
    const rTop = 1.05 - (i + 1) * 0.14;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, h, 18),
      i % 2 === 0 ? whiteMat : redMat,
    );
    seg.position.y = curY + h / 2;
    seg.castShadow = true;
    group.add(seg);
    curY += h;
  });

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.65, 0.22, 18), redMat);
  deck.position.y = curY + 0.11;
  group.add(deck);

  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.65, 16), lampMat);
  lantern.position.y = curY + 0.52;
  group.add(lantern);

  const dome = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.62, 16), redMat);
  dome.position.y = curY + 1.15;
  group.add(dome);

  // Rotating subtle light beam cone
  const beamPivot = new THREE.Group();
  beamPivot.position.y = curY + 0.52;
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5.5, 14, 1, true), beamMat);
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 2.9;
  beamPivot.add(beam);
  group.add(beamPivot);

  group.userData.beamPivot = beamPivot;
  return group;
}

/**
 * Central Island Water Fountain Plaza.
 */
export function createFountainGroup(): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45 });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.1,
    metalness: 0.05,
    clearcoat: 1.0,
  });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.28, 12, 24), stoneMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.28;
  group.add(rim);

  const pool = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.38, 24), waterMat);
  pool.position.y = 0.2;
  group.add(pool);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 1.35, 16), trimMat);
  column.position.y = 0.72;
  group.add(column);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.35, 0.35, 18), stoneMat);
  bowl.position.y = 1.42;
  group.add(bowl);

  const spout = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 14), waterMat);
  spout.position.y = 2.02;
  group.add(spout);

  group.userData.spout = spout;
  return group;
}

/**
 * Cute 4-part Resort Sailboat for surrounding ocean.
 */
export function createSailboatGroup(sailColorHex: number): THREE.Group {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 });
  const sailMat = new THREE.MeshStandardMaterial({
    color: sailColorHex,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });

  const hull = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.55, 2.4, 2, 0.18), hullMat);
  hull.position.y = 0.15;
  group.add(hull);

  const deck = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.16, 1.85, 1, 0.04), deckMat);
  deck.position.y = 0.44;
  group.add(deck);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.6, 8), deckMat);
  mast.position.set(0, 1.7, 0);
  group.add(mast);

  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(1.25, 0.15);
  sailShape.lineTo(0, 2.1);
  sailShape.closePath();
  const sailGeo = new THREE.ShapeGeometry(sailShape);
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.position.set(0, 0.7, 0.05);
  sail.rotation.y = Math.PI / 2;
  group.add(sail);

  return group;
}

/**
 * Floating 3D miniature prop over special tiles (Treasure chest, Gold Coin, Battle Star).
 */
export function createFloatingTileProp(kind: 'item' | 'duel' | 'plus'): THREE.Group {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.85 });

  if (kind === 'item') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 });
    const box = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.36, 0.42, 2, 0.05), woodMat);
    const band = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.12, 0.46, 1, 0.02), goldMat);
    band.position.y = 0.06;
    group.add(box, band);
  } else if (kind === 'plus') {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 16), goldMat);
    coin.rotation.x = Math.PI / 2;
    group.add(coin);
  } else {
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xa855f7,
      emissiveIntensity: 0.4,
      roughness: 0.18,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), gemMat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 8, 20), goldMat);
    group.add(gem, ring);
  }

  return group;
}

/**
 * Composite 4-part Wii Party U floating hot-air balloon for sky vista.
 */
export function createHotAirBalloonGroup(colorHex = 0xf43f5e): THREE.Group {
  const group = new THREE.Group();
  const envelopeMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.48 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42 });
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 16), envelopeMat);
  dome.scale.set(1, 1.25, 1);
  dome.position.y = 2.1;
  group.add(dome);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.14, 10, 24), stripeMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 2.1;
  group.add(belt);

  const coneBase = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.9, 16), stripeMat);
  coneBase.rotation.x = Math.PI;
  coneBase.position.y = 0.85;
  group.add(coneBase);

  const basket = new THREE.Mesh(new RoundedBoxGeometry(0.65, 0.5, 0.65, 2, 0.05), basketMat);
  basket.position.y = 0.0;
  group.add(basket);

  return group;
}

/**
 * Composite 4-part fluffy cloud puff.
 */
export function createCloudGroup(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.0,
  });
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 1.0],
    [-0.95, -0.15, 0.1, 0.72],
    [0.95, -0.1, -0.05, 0.78],
    [0.2, 0.35, 0.25, 0.65],
  ];
  for (const [x, y, z, r] of puffs) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat);
    m.position.set(x, y, z);
    m.scale.set(1.2, 0.82, 0.95);
    group.add(m);
  }
  return group;
}
