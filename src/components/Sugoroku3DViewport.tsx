import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CHARACTERS, CHARACTER_ORDER } from '../game/boardData';
import { BoardCourse, GameScreenState, PlayerState, TurnPhase } from '../game/types';
import {
  buildWorldTileMap,
  getDiceEulerForValue,
  getPawnSlotOffset,
  isElevatedBridgeTile,
  tileToWorld,
} from '../three/boardLayout';
import {
  createCharacterPawnGroup,
  createCloudGroup,
  createDiceAssembly,
  createFerrisWheelGroup,
  createFloatingTileProp,
  createFountainGroup,
  createGoalPavilionGroup,
  createHotAirBalloonGroup,
  createLighthouseGroup,
  createResortHouseGroup,
  createSailboatGroup,
  createShopYataiGroup,
  createToriiWarpGroup,
} from '../three/models';
import {
  createBumpNoiseTexture,
  createCheckeredTexture,
  createCobblePathTexture,
  createContactShadowTexture,
  createDiceMaterials,
  createGrassTexture,
  createTileCapTexture,
  createWaterRippleTexture,
  createWoodBoardTexture,
} from '../three/textures';

export type CameraViewMode = 'follow' | 'overview';

interface Sugoroku3DViewportProps {
  course: BoardCourse;
  players: PlayerState[];
  currentPlayerIndex: number;
  phase: TurnPhase;
  screenState: GameScreenState;
  diceValues: number[];
  cameraMode: CameraViewMode;
  isModalBlocking: boolean;
  onDiceClick?: () => void;
}

// Reusable scratch objects to prevent GC inside render loop
const _desiredCamPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _targetQuat = new THREE.Quaternion();
const _targetEuler = new THREE.Euler();

interface PawnAnimState {
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  hopProgress: number;
  lastTileId: number;
  facingY: number;
  squash: number;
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
  color: THREE.Color;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Sugoroku3DViewport: React.FC<Sugoroku3DViewportProps> = ({
  course,
  players,
  currentPlayerIndex,
  phase,
  screenState,
  diceValues,
  cameraMode,
  isModalBlocking,
  onDiceClick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Latest props ref so the single mounted WebGL scene reads updates cleanly
  const propsRef = useRef({
    course,
    players,
    currentPlayerIndex,
    phase,
    screenState,
    diceValues,
    cameraMode,
    isModalBlocking,
    onDiceClick,
  });
  propsRef.current = {
    course,
    players,
    currentPlayerIndex,
    phase,
    screenState,
    diceValues,
    cameraMode,
    isModalBlocking,
    onDiceClick,
  };

  // Trigger rebuild of 3D course tiles/landmarks when course.id changes
  const rebuildCourseRef = useRef<((nextCourse: BoardCourse) => void) | null>(null);
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const manualOrbitRef = useRef<boolean>(false);
  const prevTurnKeyRef = useRef<string>('');

  // Reset manual orbit lock when turn changes or cameraMode toggles
  useEffect(() => {
    const turnKey = `${currentPlayerIndex}-${cameraMode}-${screenState}`;
    if (prevTurnKeyRef.current !== turnKey) {
      prevTurnKeyRef.current = turnKey;
      manualOrbitRef.current = false;
    }
  }, [cameraMode, currentPlayerIndex, screenState]);

  useEffect(() => {
    rebuildCourseRef.current?.(course);
  }, [course]);

  useEffect(() => {
    if (!isModalBlocking) {
      resumeLoopRef.current?.();
    }
  }, [isModalBlocking]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0xbce6ff, 80, 220);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 360);
    camera.position.set(0, 32, 38);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Mandatory studio environment map on every device (calibrated intensity so colors stay vivid)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;
    pmremGenerator.dispose();

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Three-point warm/cool outdoor lighting rig (<= 1 shadow caster)
    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x16a34a, 0.54);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.05);
    sunLight.position.set(28, 48, 24);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 140;
    sunLight.shadow.camera.left = -48;
    sunLight.shadow.camera.right = 48;
    sunLight.shadow.camera.top = 38;
    sunLight.shadow.camera.bottom = -38;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.55);
    rimLight.position.set(-30, 22, -26);
    scene.add(rimLight);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.minPolarAngle = 0.22;
    controls.minDistance = 11;
    controls.maxDistance = 88;
    controls.enablePan = false;
    controls.target.set(0, 0.6, 0);
    controls.addEventListener('start', () => {
      manualOrbitRef.current = true;
    });

    // Shared procedural textures
    const grassTex = createGrassTexture(maxAniso);
    const cobbleTex = createCobblePathTexture(maxAniso);
    const waterTex = createWaterRippleTexture(maxAniso);
    const woodTex = createWoodBoardTexture(maxAniso);
    const checkeredTex = createCheckeredTexture(maxAniso);
    const bumpTex = createBumpNoiseTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    // Extended Resort Ocean & Sculpted Massive Island Base
    const oceanGeo = new THREE.CircleGeometry(220, 56);
    const oceanMat = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.14,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -2.1;
    ocean.receiveShadow = true;
    scene.add(ocean);

    // White coastal surf foam ring around the huge island
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.55,
    });
    const foamRing = new THREE.Mesh(new THREE.RingGeometry(48.8, 51.4, 56), foamMat);
    foamRing.rotation.x = -Math.PI / 2;
    foamRing.position.y = -2.06;
    foamRing.scale.set(1.06, 0.72, 1);
    scene.add(foamRing);

    // Sandy beach rim ring
    const beachMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.85,
      bumpMap: bumpTex,
      bumpScale: 0.06,
    });
    const beachBase = new THREE.Mesh(new THREE.CylinderGeometry(45.0, 49.0, 1.6, 56), beachMat);
    beachBase.position.y = -1.35;
    beachBase.scale.set(1.06, 1, 0.70);
    beachBase.receiveShadow = true;
    scene.add(beachBase);

    // Lush Grassy Island Plateau (76 x 50 board lawn)
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      bumpMap: bumpTex,
      bumpScale: 0.03,
      color: 0xffffff,
      roughness: 0.86,
    });
    const islandTop = new THREE.Mesh(new THREE.CylinderGeometry(42.0, 44.2, 1.1, 56), grassMat);
    islandTop.position.y = -0.55;
    islandTop.scale.set(1.05, 1, 0.69);
    islandTop.receiveShadow = true;
    scene.add(islandTop);

    // Decorative outer wooden resort boardwalk border frame with corner lantern posts
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.04,
    });
    const boardDeck = new THREE.Group();
    const borderRails: [number, number, number, number][] = [
      [0, -25.8, 79.6, 1.0],
      [0, 25.8, 79.6, 1.0],
      [-39.4, 0, 1.0, 52.4],
      [39.4, 0, 1.0, 52.4],
    ];
    for (const [bx, bz, bw, bd] of borderRails) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.28, bd), woodMat);
      rail.position.set(bx, 0.05, bz);
      rail.receiveShadow = true;
      boardDeck.add(rail);
    }
    const postMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
    const cornerGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });
    [
      [-39.4, -25.8],
      [39.4, -25.8],
      [-39.4, 25.8],
      [39.4, 25.8],
      [0, -25.8],
      [0, 25.8],
    ].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.4, 10), postMat);
      p.position.set(px, 0.7, pz);
      boardDeck.add(p);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), cornerGlowMat);
      orb.position.set(px, 1.52, pz);
      boardDeck.add(orb);
    });
    scene.add(boardDeck);

    // Coastal Cliff Rocks ringing shoreline (InstancedMesh)
    const rockCount = 32;
    const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const rocksMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const rockTint = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + 0.12;
      const rx = 46.8 + (i % 3) * 1.4;
      const rz = 32.0 + (i % 2) * 1.6;
      const s = 0.8 + ((i * 17) % 45) / 100;
      _dummy.position.set(Math.cos(angle) * rx, -1.25 + s * 0.25, Math.sin(angle) * rz);
      _dummy.rotation.set(i * 0.5, angle, i * 0.3);
      _dummy.scale.set(s * 1.4, s * 0.85, s * 1.2);
      _dummy.updateMatrix();
      rocksMesh.setMatrixAt(i, _dummy.matrix);
      rockTint.setHex(i % 2 === 0 ? 0x64748b : 0x94a3b8);
      rocksMesh.setColorAt(i, rockTint);
    }
    rocksMesh.computeBoundingSphere();
    if (rocksMesh.instanceColor) rocksMesh.instanceColor.needsUpdate = true;
    scene.add(rocksMesh);

    // Sky Backdrop: drifting clouds & cheerful dual hot-air balloons
    const skyPropsGroup = new THREE.Group();
    scene.add(skyPropsGroup);
    const clouds: { group: THREE.Group; baseX: number; speed: number; y: number; z: number }[] = [];
    const cloudCoords: [number, number, number, number][] = [
      [-55, 20, -40, 2.0],
      [-20, 23, -46, 2.4],
      [18, 19, -42, 1.8],
      [52, 22, -32, 2.1],
      [-58, 17, 10, 1.6],
      [58, 18, 14, 1.7],
    ];
    for (const [cx, cy, cz, cs] of cloudCoords) {
      const c = createCloudGroup();
      c.position.set(cx, cy, cz);
      c.scale.setScalar(cs);
      skyPropsGroup.add(c);
      clouds.push({ group: c, baseX: cx, speed: 0.45 + (Math.abs(cx) % 0.4), y: cy, z: cz });
    }

    const balloon1 = createHotAirBalloonGroup(0xf43f5e);
    balloon1.position.set(-34, 12.5, -28);
    balloon1.scale.setScalar(1.3);
    skyPropsGroup.add(balloon1);

    const balloon2 = createHotAirBalloonGroup(0x0ea5e9);
    balloon2.position.set(36, 14.0, -24);
    balloon2.scale.setScalar(1.15);
    skyPropsGroup.add(balloon2);

    // Iconic Wii Party U Resort Landmarks around the huge island
    const ferrisWheel = createFerrisWheelGroup();
    ferrisWheel.position.set(22, 0, -28.5);
    ferrisWheel.rotation.y = -0.35;
    skyPropsGroup.add(ferrisWheel);

    const lighthouse = createLighthouseGroup();
    lighthouse.position.set(-42, -0.4, -22);
    skyPropsGroup.add(lighthouse);

    const fountain = createFountainGroup();
    fountain.position.set(1.5, 0, -4.2);
    skyPropsGroup.add(fountain);

    // Cobblestone plaza pad & seasonal flowerbeds anchoring the central fountain
    const plazaMat = new THREE.MeshStandardMaterial({ map: cobbleTex, color: 0xfef3c7, roughness: 0.78 });
    const plazaPad = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.7, 0.14, 28), plazaMat);
    plazaPad.position.set(1.5, 0.03, -4.2);
    plazaPad.receiveShadow = true;
    skyPropsGroup.add(plazaPad);
    const flowerColors = [0xf43f5e, 0xfacc15, 0xa855f7, 0xfb923c];
    const flowerGeo = new THREE.SphereGeometry(0.32, 10, 8);
    const planterGeo = new THREE.CylinderGeometry(0.65, 0.72, 0.25, 12);
    const planterMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const fx = 1.5 + Math.cos(a) * 3.45;
      const fz = -4.2 + Math.sin(a) * 3.45;
      const planter = new THREE.Mesh(planterGeo, planterMat);
      planter.position.set(fx, 0.16, fz);
      const bloom = new THREE.Mesh(
        flowerGeo,
        new THREE.MeshStandardMaterial({ color: flowerColors[i], roughness: 0.55 }),
      );
      bloom.position.set(fx, 0.4, fz);
      bloom.scale.set(1.35, 0.75, 1.35);
      skyPropsGroup.add(planter, bloom);
    }

    const sailboat1 = createSailboatGroup(0xef4444);
    const sailboat2 = createSailboatGroup(0xfacc15);
    skyPropsGroup.add(sailboat1, sailboat2);

    // Scenic resort cottages at island outer corners (never overlapping board)
    const house1 = createResortHouseGroup(0xef4444);
    house1.position.set(-36, 0, -27.5);
    house1.rotation.y = 0.45;
    skyPropsGroup.add(house1);

    const house2 = createResortHouseGroup(0x2563eb);
    house2.position.set(37, 0, -26.5);
    house2.rotation.y = -0.5;
    skyPropsGroup.add(house2);

    const house3 = createResortHouseGroup(0x10b981);
    house3.position.set(-41, 0, 12);
    house3.rotation.y = 1.1;
    skyPropsGroup.add(house3);

    // Instanced Multi-Tier Trees (trunks + lower wide canopy + upper blossom/pine cap)
    const treeCount = 42;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.27, 1.3, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
    const canopyLowGeo = new THREE.ConeGeometry(1.15, 1.65, 10);
    const canopyTopGeo = new THREE.ConeGeometry(0.82, 1.45, 10);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

    const trunksMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopyLowMesh = new THREE.InstancedMesh(canopyLowGeo, canopyMat, treeCount);
    const canopyTopMesh = new THREE.InstancedMesh(canopyTopGeo, canopyMat, treeCount);
    trunksMesh.castShadow = !isSoftwareGl;
    canopyLowMesh.castShadow = !isSoftwareGl;
    canopyTopMesh.castShadow = !isSoftwareGl;

    const paletteTints = [0x16a34a, 0x22c55e, 0x15803d, 0xf472b6];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2;
      const rx = 42.0 + (i % 3) * 1.1;
      const rz = 27.6 + (i % 2) * 1.2;
      const tx = Math.cos(angle) * rx;
      const tz = Math.sin(angle) * rz;
      // Keep front center & start tile (bottom-left) sightlines clear
      if ((tz > 22.0 && Math.abs(tx) < 22) || (tz > 14.0 && tx < -24)) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        trunksMesh.setMatrixAt(i, _dummy.matrix);
        canopyLowMesh.setMatrixAt(i, _dummy.matrix);
        canopyTopMesh.setMatrixAt(i, _dummy.matrix);
      } else {
        const s = 0.9 + ((i * 19) % 35) / 100;
        _dummy.position.set(tx, 0.65 * s, tz);
        _dummy.rotation.set(0, angle, 0);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        trunksMesh.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(tx, 1.65 * s, tz);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        canopyLowMesh.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(tx, 2.55 * s, tz);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        canopyTopMesh.setMatrixAt(i, _dummy.matrix);
      }

      tmpColor.setHex(i % 5 === 0 ? paletteTints[3] : paletteTints[i % 3]);
      canopyLowMesh.setColorAt(i, tmpColor);
      canopyTopMesh.setColorAt(i, tmpColor);
    }
    trunksMesh.computeBoundingSphere();
    canopyLowMesh.computeBoundingSphere();
    canopyTopMesh.computeBoundingSphere();
    if (canopyLowMesh.instanceColor) canopyLowMesh.instanceColor.needsUpdate = true;
    if (canopyTopMesh.instanceColor) canopyTopMesh.instanceColor.needsUpdate = true;
    scene.add(trunksMesh, canopyLowMesh, canopyTopMesh);

    // Dynamic Course Group (rebuilt on course change)
    const courseGroup = new THREE.Group();
    scene.add(courseGroup);
    const dynamicDisposables: { dispose: () => void }[] = [];
    let animatedLandmarks: {
      starMesh?: THREE.Object3D;
      portalRings: THREE.Object3D[];
      floatingProps: { mesh: THREE.Object3D; baseY: number; phase: number }[];
    } = {
      portalRings: [],
      floatingProps: [],
    };

    const buildCourseGeometry = (activeCourse: BoardCourse) => {
      // Clear & dispose previous course meshes
      while (courseGroup.children.length > 0) {
        courseGroup.remove(courseGroup.children[0]);
      }
      while (dynamicDisposables.length > 0) {
        dynamicDisposables.pop()?.dispose();
      }
      animatedLandmarks = { portalRings: [], floatingProps: [] };

      const tileMap = buildWorldTileMap(activeCourse);

      // Textured Cobblestone & Elevated Skybridge Pathways
      const mainPathMat = new THREE.MeshStandardMaterial({
        map: cobbleTex,
        color: 0xffffff,
        roughness: 0.68,
      });
      const branchPathMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0x7dd3fc,
        roughness: 0.45,
      });
      const bridgePillarMat = new THREE.MeshStandardMaterial({
        color: 0x92400e,
        roughness: 0.72,
      });
      const bridgePillarGeo = new THREE.CylinderGeometry(0.24, 0.32, 1.15, 12);
      dynamicDisposables.push(mainPathMat, branchPathMat, bridgePillarMat, bridgePillarGeo);

      for (const tile of activeCourse.tiles) {
        const fromPt = tileMap.get(tile.id)!;
        if (isElevatedBridgeTile(tile)) {
          // Twin wooden trestle supports under skybridge tiles
          [-0.45, 0.45].forEach((ox) => {
            const post = new THREE.Mesh(bridgePillarGeo, bridgePillarMat);
            post.position.set(fromPt.x + ox, fromPt.y * 0.5 - 0.08, fromPt.z);
            post.castShadow = !isSoftwareGl;
            courseGroup.add(post);
          });
        }
        tile.nextIds.forEach((nextId, idx) => {
          const toPt = tileMap.get(nextId);
          if (!toPt) return;
          const nextTileObj = activeCourse.tiles.find((t) => t.id === nextId);
          const isBranch =
            idx > 0 ||
            isElevatedBridgeTile(tile) ||
            Boolean(nextTileObj && isElevatedBridgeTile(nextTileObj));
          const curve = new THREE.LineCurve3(
            new THREE.Vector3(fromPt.x, fromPt.y + 0.02, fromPt.z),
            new THREE.Vector3(toPt.x, toPt.y + 0.02, toPt.z),
          );
          const tubeGeo = new THREE.TubeGeometry(curve, 10, isBranch ? 0.22 : 0.28, 8, false);
          const mesh = new THREE.Mesh(tubeGeo, isBranch ? branchPathMat : mainPathMat);
          mesh.receiveShadow = true;
          courseGroup.add(mesh);
          dynamicDisposables.push(tubeGeo);
        });
      }

      // Tile Pedestals + Textured Top Caps + Floating Mini Props
      const baseCylinderGeo = new THREE.CylinderGeometry(1.16, 1.3, 0.24, 24);
      const goalCylinderGeo = new THREE.CylinderGeometry(1.85, 2.08, 0.62, 28);
      const capGeo = new THREE.CircleGeometry(1.1, 24);
      const goalCapGeo = new THREE.CircleGeometry(1.74, 28);
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.32,
        metalness: 0.08,
      });
      dynamicDisposables.push(baseCylinderGeo, goalCylinderGeo, capGeo, goalCapGeo, rimMat);

      for (const tile of activeCourse.tiles) {
        const pos = tileMap.get(tile.id)!;
        const isGoal = tile.type === 'goal';
        const pad = new THREE.Mesh(isGoal ? goalCylinderGeo : baseCylinderGeo, rimMat);
        pad.position.set(pos.x, pos.y - (isGoal ? 0.3 : 0.09), pos.z);
        pad.receiveShadow = true;
        pad.castShadow = !isSoftwareGl;
        courseGroup.add(pad);

        const capTex = createTileCapTexture(tile, maxAniso);
        const capMat = new THREE.MeshStandardMaterial({
          map: capTex,
          color: 0xffffff,
          roughness: 0.48,
          metalness: 0.04,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const cap = new THREE.Mesh(isGoal ? goalCapGeo : capGeo, capMat);
        cap.rotation.x = -Math.PI / 2;
        cap.position.set(pos.x, pos.y + 0.04, pos.z);
        cap.receiveShadow = true;
        courseGroup.add(cap);
        dynamicDisposables.push(capTex, capMat);

        // Landmarks anchored cleanly beside special tiles
        if (isGoal) {
          const pavilion = createGoalPavilionGroup(checkeredTex);
          pavilion.position.set(pos.x, pos.y, pos.z - 1.1);
          courseGroup.add(pavilion);
          animatedLandmarks.starMesh = pavilion.userData.starMesh;
        } else if (tile.type === 'shop') {
          const yatai = createShopYataiGroup(checkeredTex);
          const sideOffset = tile.y > 50 ? 2.25 : -2.25;
          yatai.position.set(pos.x, 0, pos.z + sideOffset);
          yatai.rotation.y = tile.y > 50 ? Math.PI : 0;
          courseGroup.add(yatai);
        } else if (tile.type === 'warp') {
          const torii = createToriiWarpGroup();
          torii.position.set(pos.x, pos.y, pos.z - 1.45);
          courseGroup.add(torii);
          if (torii.userData.portalRing) {
            animatedLandmarks.portalRings.push(torii.userData.portalRing);
          }
        } else if (tile.type === 'item' || tile.type === 'duel') {
          const prop = createFloatingTileProp(tile.type);
          const baseY = pos.y + 1.08;
          prop.position.set(pos.x + 0.95, baseY, pos.z - 0.95);
          courseGroup.add(prop);
          animatedLandmarks.floatingProps.push({
            mesh: prop,
            baseY,
            phase: tile.id * 0.7,
          });
        }
      }
    };

    buildCourseGeometry(propsRef.current.course);
    rebuildCourseRef.current = buildCourseGeometry;

    // 4 Character Pawns Pool
    const pawnGroups = new Map<number, THREE.Group>();
    const pawnAnims = new Map<number, PawnAnimState>();

    for (let i = 0; i < 4; i++) {
      const charId = CHARACTER_ORDER[i];
      const meta = CHARACTERS[charId];
      const pawn = createCharacterPawnGroup(charId, meta.color, shadowTex);
      pawn.visible = false;
      scene.add(pawn);
      pawnGroups.set(i, pawn);

      const startPt = tileToWorld(propsRef.current.course.tiles[0]);
      pawnAnims.set(i, {
        x: startPt.x,
        y: startPt.y,
        z: startPt.z,
        startX: startPt.x,
        startY: startPt.y,
        startZ: startPt.z,
        targetX: startPt.x,
        targetY: startPt.y,
        targetZ: startPt.z,
        hopProgress: 1,
        lastTileId: 0,
        facingY: 0,
        squash: 1,
      });
    }

    // 2 Floating 3D Dice Assemblies (primary + double-dice secondary)
    const whiteDiceData = createDiceMaterials(false, maxAniso);
    const goldDiceData = createDiceMaterials(true, maxAniso);
    const die1 = createDiceAssembly(whiteDiceData.materials, false);
    const die2 = createDiceAssembly(goldDiceData.materials, true);
    die1.holder.visible = false;
    die2.holder.visible = false;
    scene.add(die1.holder);
    scene.add(die2.holder);

    // Pooled 3D Sparkle Particle Ring Buffer (InstancedMesh, zero GC)
    const MAX_PARTICLES = 64;
    const particleGeo = new THREE.OctahedronGeometry(0.18, 0);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
    particleMesh.frustumCulled = false;
    const particles: ParticleSlot[] = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.6,
      color: new THREE.Color(0xfacc15),
    }));
    for (let i = 0; i < MAX_PARTICLES; i++) {
      _dummy.position.set(0, -10, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      particleMesh.setMatrixAt(i, _dummy.matrix);
      particleMesh.setColorAt(i, particles[i].color);
    }
    scene.add(particleMesh);

    let nextParticleIdx = 0;
    const spawnBurst = (wx: number, wy: number, wz: number, hexColor: number, count = 14) => {
      for (let i = 0; i < count; i++) {
        const slot = particles[nextParticleIdx];
        nextParticleIdx = (nextParticleIdx + 1) % MAX_PARTICLES;
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const speed = 2.0 + Math.random() * 3.0;
        slot.active = true;
        slot.x = wx;
        slot.y = wy + 0.4;
        slot.z = wz;
        slot.vx = Math.cos(angle) * speed;
        slot.vy = 2.8 + Math.random() * 2.6;
        slot.vz = Math.sin(angle) * speed;
        slot.life = 0;
        slot.maxLife = 0.5 + Math.random() * 0.3;
        slot.color.setHex(i % 2 === 0 ? hexColor : 0xfacc15);
        particleMesh.setColorAt(nextParticleIdx, slot.color);
      }
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    };

    // Clickable 3D Dice raycast
    const onPointerDown = (ev: PointerEvent) => {
      const { phase: p, players: pls, currentPlayerIndex: idx, screenState: ss, isModalBlocking: blk, onDiceClick: cb } = propsRef.current;
      if (ss !== 'playing' || blk || p !== 'ready' || pls[idx]?.isCpu || !cb) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const targets: THREE.Object3D[] = [];
      if (die1.holder.visible) targets.push(die1.core);
      if (die2.holder.visible) targets.push(die2.core);
      if (targets.length > 0 && _raycaster.intersectObjects(targets, false).length > 0) {
        cb();
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    // ResizeObserver & WebGL context recovery
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Track previous phase for burst feedback
    let prevPhase: TurnPhase = propsRef.current.phase;
    let lastTime = performance.now();
    let elapsed = 0;
    let frameId = 0;
    let disposed = false;
    let loopPaused = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (disposed || loopPaused) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        polls++;
        gl.flush();
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED && polls < 12) {
          frameId = requestAnimationFrame(poll);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 65);
        }
      };
      frameId = requestAnimationFrame(poll);
    }

    function stepAndRender() {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      const {
        course: curCourse,
        players: curPlayers,
        currentPlayerIndex: curIdx,
        phase: curPhase,
        screenState: curScreen,
        diceValues: curDiceValues,
        cameraMode: curCamMode,
        isModalBlocking: modalOpen,
      } = propsRef.current;

      const simActive = curScreen !== 'paused' && !modalOpen;
      if (simActive) {
        elapsed += dt;
      }

      // Phase transition burst feedback
      if (prevPhase === 'rolling' && curPhase !== 'rolling') {
        const activeAnim = pawnAnims.get(curIdx);
        if (activeAnim) {
          spawnBurst(activeAnim.x, activeAnim.y + 2.6, activeAnim.z, 0x38bdf8, 16);
        }
      }
      prevPhase = curPhase;

      // Animate sky clouds, balloons, ocean ripples, Ferris wheel, lighthouse, fountain & sailboats
      waterTex.offset.x = (elapsed * 0.012) % 1;
      waterTex.offset.y = (elapsed * 0.008) % 1;

      for (const c of clouds) {
        c.group.position.x = ((c.baseX + elapsed * c.speed + 72) % 144) - 72;
      }
      balloon1.position.y = 12.5 + Math.sin(elapsed * 0.9) * 1.1;
      balloon1.rotation.y = Math.sin(elapsed * 0.4) * 0.3;
      balloon2.position.y = 14.0 + Math.cos(elapsed * 0.8) * 1.0;
      balloon2.rotation.y = Math.cos(elapsed * 0.35) * 0.3;

      const wheelPivot = ferrisWheel.userData.wheelPivot as THREE.Group | undefined;
      const gondolas = ferrisWheel.userData.gondolas as THREE.Group[] | undefined;
      if (wheelPivot) {
        wheelPivot.rotation.z = elapsed * 0.25;
        gondolas?.forEach((g) => {
          g.rotation.z = -wheelPivot.rotation.z;
        });
      }

      const beamPivot = lighthouse.userData.beamPivot as THREE.Group | undefined;
      if (beamPivot) {
        beamPivot.rotation.y = elapsed * 0.9;
      }

      const spout = fountain.userData.spout as THREE.Object3D | undefined;
      if (spout) {
        const sPulse = 0.92 + Math.sin(elapsed * 6) * 0.14;
        spout.scale.set(1, sPulse, 1);
      }

      const b1Angle = elapsed * 0.11 + 0.65;
      sailboat1.position.set(Math.cos(b1Angle) * 48, -2.05, Math.sin(b1Angle) * 34);
      sailboat1.rotation.y = -b1Angle;
      const b2Angle = elapsed * 0.09 + 3.6;
      sailboat2.position.set(Math.cos(b2Angle) * 51, -2.05, Math.sin(b2Angle) * 36.5);
      sailboat2.rotation.y = -b2Angle;

      if (animatedLandmarks.starMesh) {
        animatedLandmarks.starMesh.rotation.y = elapsed * 1.4;
      }
      for (const ring of animatedLandmarks.portalRings) {
        ring.rotation.z = elapsed * 1.8;
      }
      for (const fp of animatedLandmarks.floatingProps) {
        fp.mesh.rotation.y = elapsed * 1.6 + fp.phase;
        fp.mesh.position.y = fp.baseY + Math.sin(elapsed * 2.6 + fp.phase) * 0.16;
      }

      // Update player pawns positions, hops, squash & idle bob
      const tileMap = buildWorldTileMap(curCourse);
      for (let i = 0; i < 4; i++) {
        const pawn = pawnGroups.get(i);
        const anim = pawnAnims.get(i);
        const p = curPlayers[i];
        if (!pawn || !anim) continue;

        if (!p) {
          pawn.visible = false;
          continue;
        }
        pawn.visible = true;

        const sameTile = curPlayers.filter((pl) => pl.tileId === p.tileId);
        const slotIdx = sameTile.findIndex((pl) => pl.id === p.id);
        const slot = getPawnSlotOffset(slotIdx, sameTile.length);
        const tilePt = tileMap.get(p.tileId) ?? tileToWorld(curCourse.tiles[0]);
        const destX = tilePt.x + slot.dx;
        const destY = tilePt.y;
        const destZ = tilePt.z + slot.dz;

        if (p.tileId !== anim.lastTileId) {
          anim.startX = anim.x;
          anim.startY = anim.y;
          anim.startZ = anim.z;
          anim.targetX = destX;
          anim.targetY = destY;
          anim.targetZ = destZ;
          anim.hopProgress = 0;
          anim.lastTileId = p.tileId;

          const dx = destX - anim.startX;
          const dz = destZ - anim.startZ;
          if (dx * dx + dz * dz > 0.01) {
            anim.facingY = Math.atan2(dx, dz);
          }
        } else {
          anim.targetX = destX;
          anim.targetY = destY;
          anim.targetZ = destZ;
        }

        if (anim.hopProgress < 1) {
          anim.hopProgress = Math.min(1, anim.hopProgress + dt * 4.8);
          const t = anim.hopProgress;
          anim.x = THREE.MathUtils.lerp(anim.startX, anim.targetX, t);
          anim.z = THREE.MathUtils.lerp(anim.startZ, anim.targetZ, t);
          anim.y = THREE.MathUtils.lerp(anim.startY, anim.targetY, t) + Math.sin(t * Math.PI) * 1.35;
          anim.squash = t < 0.3 ? 1.15 : t > 0.85 ? 0.82 : 1.04;
          if (anim.hopProgress >= 1) {
            spawnBurst(anim.x, anim.y, anim.z, 0xffffff, 8);
          }
        } else {
          const dampK = 1 - Math.exp(-10 * dt);
          anim.x = THREE.MathUtils.lerp(anim.x, anim.targetX, dampK);
          anim.y = THREE.MathUtils.lerp(anim.y, anim.targetY, dampK);
          anim.z = THREE.MathUtils.lerp(anim.z, anim.targetZ, dampK);
          anim.squash = THREE.MathUtils.lerp(anim.squash, 1, dampK);
        }

        pawn.position.set(anim.x, anim.y, anim.z);

        const bodyGroup = pawn.userData.bodyGroup as THREE.Group | undefined;
        const turnMarker = pawn.userData.turnMarker as THREE.Group | undefined;
        const isTurn = curScreen === 'playing' && i === curIdx;

        if (bodyGroup) {
          const idleBounce = isTurn
            ? Math.abs(Math.sin(elapsed * 4.2)) * 0.14
            : Math.abs(Math.sin(elapsed * 2.2 + i)) * 0.05;
          bodyGroup.position.y = idleBounce;
          const invScale = 1 / Math.sqrt(Math.max(0.6, anim.squash));
          bodyGroup.scale.set(invScale, anim.squash, invScale);
          const desiredRotY = anim.hopProgress < 1 ? anim.facingY : 0;
          bodyGroup.rotation.y = THREE.MathUtils.lerp(
            bodyGroup.rotation.y,
            desiredRotY,
            1 - Math.exp(-8 * dt),
          );
        }

        if (turnMarker) {
          turnMarker.visible = isTurn && curPhase !== 'rolling';
          turnMarker.position.y = 1.9 + Math.sin(elapsed * 5) * 0.12;
          turnMarker.rotation.y = elapsed * 2.2;
        }
      }

      // Floating 3D Dice Block(s)
      const activePlayer = curPlayers[curIdx];
      const activeAnim = pawnAnims.get(curIdx);
      const showDice =
        curScreen === 'title' ||
        (curScreen === 'playing' &&
          (curPhase === 'ready' || curPhase === 'rolling' || curPhase === 'moving'));

      if (showDice && activeAnim) {
        const isDouble =
          curScreen === 'playing' &&
          (Boolean(activePlayer?.activeDoubleDice) || curDiceValues.length > 1);

        const anchorX = curScreen === 'title' ? 0 : activeAnim.x;
        const anchorY = curScreen === 'title' ? 4.2 : activeAnim.y + 3.05;
        const anchorZ = curScreen === 'title' ? 0 : activeAnim.z;

        const diceArr = isDouble ? [die1, die2] : [die1];
        die1.holder.visible = true;
        die2.holder.visible = isDouble;

        diceArr.forEach((d, idx) => {
          const offsetX = isDouble ? (idx === 0 ? -0.95 : 0.95) : 0;
          const bob =
            curPhase === 'rolling'
              ? Math.abs(Math.sin(elapsed * 18 + idx)) * 0.65
              : Math.sin(elapsed * 3.0 + idx) * 0.15;
          d.holder.position.set(anchorX + offsetX, anchorY + bob, anchorZ);

          if (curScreen === 'title') {
            d.inner.rotation.x += dt * 0.9;
            d.inner.rotation.y += dt * 1.25;
            d.holder.scale.setScalar(1.65);
          } else if (curPhase === 'rolling') {
            d.inner.rotation.x += dt * 14;
            d.inner.rotation.y += dt * 18;
            d.inner.rotation.z += dt * 9;
            d.holder.scale.setScalar(1.18 + Math.sin(elapsed * 22) * 0.08);
          } else if (curPhase === 'ready') {
            d.inner.rotation.x = Math.sin(elapsed * 1.6) * 0.25;
            d.inner.rotation.y = elapsed * 1.3 + idx;
            d.inner.rotation.z = Math.cos(elapsed * 1.2) * 0.18;
            d.holder.scale.setScalar(1.0);
          } else {
            const faceVal = curDiceValues[idx] ?? curDiceValues[0] ?? 1;
            const [rx, ry, rz] = getDiceEulerForValue(faceVal);
            _targetEuler.set(rx, ry, rz, 'XYZ');
            _targetQuat.setFromEuler(_targetEuler);
            d.inner.quaternion.slerp(_targetQuat, 1 - Math.exp(-14 * dt));
            d.holder.scale.setScalar(1.12);
          }
        });
      } else {
        die1.holder.visible = false;
        die2.holder.visible = false;
      }

      // Update pooled particles
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const slot = particles[i];
        if (!slot.active) continue;
        slot.life += dt;
        if (slot.life >= slot.maxLife) {
          slot.active = false;
          _dummy.position.set(0, -10, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          particleMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        slot.vy -= 9.5 * dt;
        slot.x += slot.vx * dt;
        slot.y += slot.vy * dt;
        slot.z += slot.vz * dt;
        const s = (1 - slot.life / slot.maxLife) * 1.1;
        _dummy.position.set(slot.x, slot.y, slot.z);
        _dummy.rotation.set(slot.life * 6, slot.life * 4, 0);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        particleMesh.setMatrixAt(i, _dummy.matrix);
      }
      particleMesh.instanceMatrix.needsUpdate = true;

      // Camera Choreography with exponential damping
      const camDt = Math.min(Math.max(rawDt, 0.001), 0.14);
      const camDamp = 1 - Math.exp(-6.5 * camDt);
      if (curScreen === 'title') {
        const orbitAngle = elapsed * 0.14;
        _desiredCamPos.set(
          Math.sin(orbitAngle) * 54,
          29 + Math.sin(elapsed * 0.35) * 1.8,
          Math.cos(orbitAngle) * 46,
        );
        _desiredLook.set(-6.0, 1.0, 0);
        camera.position.lerp(_desiredCamPos, camDamp);
        controls.target.lerp(_desiredLook, camDamp);
        camera.lookAt(controls.target);
      } else if (curScreen === 'gameover') {
        const goalPt = tileToWorld(curCourse.tiles[curCourse.tiles.length - 1]);
        const winAngle = elapsed * 0.45;
        _desiredCamPos.set(
          goalPt.x + Math.sin(winAngle) * 12,
          goalPt.y + 7.5,
          goalPt.z + Math.cos(winAngle) * 12,
        );
        _desiredLook.set(goalPt.x, goalPt.y + 1.8, goalPt.z);
        camera.position.lerp(_desiredCamPos, camDamp);
        controls.target.lerp(_desiredLook, camDamp);
        camera.lookAt(controls.target);
      } else if (!manualOrbitRef.current) {
        if (curCamMode === 'overview' || !activeAnim) {
          _desiredCamPos.set(0, 56, 48);
          _desiredLook.set(0, 0, 1.0);
        } else {
          _desiredCamPos.set(
            activeAnim.x * 0.8 + 2.5,
            activeAnim.y + 12.8,
            activeAnim.z * 0.8 + 14.8,
          );
          _desiredLook.set(activeAnim.x, activeAnim.y + 0.8, activeAnim.z);
        }
        camera.position.lerp(_desiredCamPos, camDamp);
        controls.target.lerp(_desiredLook, camDamp);
        controls.update();
      } else {
        controls.update();
      }

      renderer.render(scene, camera);

      // Pause board loop cleanly while a 3D mini-game or blocking modal is active
      if (propsRef.current.isModalBlocking) {
        loopPaused = true;
        return;
      }

      if (isSoftwareGl) {
        afterDraw(stepAndRender);
      } else {
        frameId = requestAnimationFrame(stepAndRender);
      }
    }

    resumeLoopRef.current = () => {
      if (disposed || !loopPaused) return;
      loopPaused = false;
      lastTime = performance.now();
      frameId = requestAnimationFrame(stepAndRender);
    };

    // Start render loop
    frameId = requestAnimationFrame(stepAndRender);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();

      // Dispose static & dynamic resources
      while (dynamicDisposables.length > 0) {
        dynamicDisposables.pop()?.dispose();
      }
      grassTex.dispose();
      cobbleTex.dispose();
      waterTex.dispose();
      woodTex.dispose();
      checkeredTex.dispose();
      bumpTex.dispose();
      shadowTex.dispose();
      envTex.dispose();
      whiteDiceData.textures.forEach((t) => t.dispose());
      whiteDiceData.materials.forEach((m) => m.dispose());
      goldDiceData.textures.forEach((t) => t.dispose());
      goldDiceData.materials.forEach((m) => m.dispose());
      oceanGeo.dispose();
      oceanMat.dispose();
      beachMat.dispose();
      grassMat.dispose();
      woodMat.dispose();
      rockGeo.dispose();
      rockMat.dispose();
      trunkGeo.dispose();
      trunkMat.dispose();
      canopyLowGeo.dispose();
      canopyTopGeo.dispose();
      canopyMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="sugoroku-3d-canvas"
      aria-label="3Dすごろくボード空間"
      className="absolute inset-0 h-full w-full select-none"
    />
  );
};
