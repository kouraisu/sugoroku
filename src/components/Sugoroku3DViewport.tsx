import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CHARACTERS, CHARACTER_ORDER } from '../game/boardData';
import { findBoardPath } from '../game/rules';
import { BoardCourse, GameScreenState, PlayerState, TurnPhase } from '../game/types';
import { ActiveGrandHappening } from '../game/grandHappenings';
import { GrandHappeningFXController } from '../three/grandHappeningFx';
import { BoardBannerEvent } from './BoardBannerFX';
import { sound } from '../game/sound';
import {
  buildWorldTileMap,
  getDiceEulerForValue,
  getPawnSlotOffset,
  isShrineCliffTile,
  isSkybridgeTile,
  tileToWorld,
} from '../three/boardLayout';
import {
  createBeachParasolGroup,
  createCoralReefGroup,
  createEdoCastleKeepGroup,
  createFestivalBlimpGroup,
  createFiveStoryPagodaGroup,
  createGiantSeafoodFishGroup,
  createGoalBeaconGroup,
  createGrandStartArchGroup,
  createHarborPierGroup,
  createKoiPondGroup,
  createMachiyaHouseGroup,
  createMtFujiGroup,
  createObsidianSpireGroup,
  createOnsenBathGroup,
  createRainbowArchGroup,
  createSeagullGroup,
  createShrineHallGroup,
  createSkyDome,
  createSkyWindmillGroup,
  createSnowMountainPeakGroup,
  createSnowmanGroup,
  createStoneLanternGroup,
  createTropicalPeaksGroup,
  createTropicalPoolGroup,
  createVolcanoCalderaGroup,
  createWaterfallGroup,
  createYaguraTowerGroup,
} from '../three/landmarks';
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
  WII_TILE_PALETTE,
  createBumpNoiseTexture,
  createBuntingTexture,
  createCheckeredTexture,
  createCobblePathTexture,
  createContactShadowTexture,
  createDiceMaterials,
  createEdoGroundTexture,
  createGrassTexture,
  createKawaraRoofTexture,
  createStoneWallTexture,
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
  fxEvent?: BoardBannerEvent | null;
  grandHappening?: ActiveGrandHappening | null;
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
  displayTileId: number;
  stepQueue: number[];
  initialized: boolean;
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
  gravity: number;
  baseScale: number;
}

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface AmbientMote {
  x: number;
  y: number;
  z: number;
  speedY: number;
  driftPhase: number;
  rotSpeed: number;
  scale: number;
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
  fxEvent,
  grandHappening,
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
    fxEvent,
    grandHappening,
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
    fxEvent,
    grandHappening,
    onDiceClick,
  };

  // Trigger rebuild of 3D course tiles/landmarks only when course.id actually changes
  const builtCourseIdRef = useRef<string>(course.id);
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
    if (builtCourseIdRef.current !== course.id && rebuildCourseRef.current) {
      builtCourseIdRef.current = course.id;
      rebuildCourseRef.current(course);
    }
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
    scene.background = new THREE.Color(0x6ec6ff);
    scene.fog = new THREE.Fog(0xdaf3ff, 90, 250);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 420);
    camera.position.set(0, 32, 42);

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
    const edoGroundTex = createEdoGroundTexture(maxAniso);
    const stoneWallTex = createStoneWallTexture(maxAniso);
    const kawaraRoofTex = createKawaraRoofTexture(maxAniso);
    const buntingTex = createBuntingTexture(maxAniso);
    const cobbleTex = createCobblePathTexture(maxAniso);
    const waterTex = createWaterRippleTexture(maxAniso);
    const woodTex = createWoodBoardTexture(maxAniso);
    const checkeredTex = createCheckeredTexture(maxAniso);
    const bumpTex = createBumpNoiseTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    // Extended Resort Ocean & Sculpted Massive Natural Island Base (no boxy frame!)
    const oceanGeo = new THREE.CircleGeometry(260, 56);
    const oceanMat = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.16,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -2.4;
    ocean.receiveShadow = true;
    scene.add(ocean);

    // Animated layered coastal surf foam ring around the sculpted island
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.45,
      transparent: true,
      opacity: 0.85,
    });
    const foamRing = new THREE.Mesh(new THREE.RingGeometry(47.2, 51.8, 56), foamMat);
    foamRing.rotation.x = -Math.PI / 2;
    foamRing.position.y = -2.35;
    foamRing.scale.set(1.08, 0.72, 1);
    scene.add(foamRing);

    // Tapered underwater rocky shelf plunging into ocean
    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.92,
      ...(isSoftwareGl ? {} : { bumpMap: bumpTex, bumpScale: 0.08 }),
    });
    const islandCliff = new THREE.Mesh(new THREE.CylinderGeometry(45.5, 50.0, 2.2, 48), cliffMat);
    islandCliff.position.y = -2.0;
    islandCliff.scale.set(1.07, 1, 0.71);
    scene.add(islandCliff);

    // Golden sandy beach apron
    const beachMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.86,
      ...(isSoftwareGl ? {} : { bumpMap: bumpTex, bumpScale: 0.06 }),
    });
    const beachBase = new THREE.Mesh(new THREE.CylinderGeometry(44.2, 47.4, 1.35, 56), beachMat);
    beachBase.position.y = -1.15;
    beachBase.scale.set(1.07, 1, 0.70);
    beachBase.receiveShadow = true;
    scene.add(beachBase);

    // Lush Top Island Plateau (texture swaps dynamically per course!)
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      ...(isSoftwareGl ? {} : { bumpMap: bumpTex, bumpScale: 0.03 }),
      color: 0xffffff,
      roughness: 0.84,
    });
    const islandTop = new THREE.Mesh(new THREE.CylinderGeometry(41.8, 44.0, 1.05, 56), grassMat);
    islandTop.position.y = -0.52;
    islandTop.scale.set(1.06, 1, 0.69);
    islandTop.receiveShadow = true;
    scene.add(islandTop);

    // Coastal Cliff Boulders ringing shoreline (InstancedMesh)
    const rockCount = 36;
    const rockGeo = new THREE.DodecahedronGeometry(1.25, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    const rocksMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const rockTint = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + 0.14;
      const rx = 46.8 + (i % 3) * 1.6;
      const rz = 31.8 + (i % 2) * 1.8;
      const s = 0.85 + ((i * 17) % 55) / 100;
      _dummy.position.set(Math.cos(angle) * rx, -1.6 + s * 0.4, Math.sin(angle) * rz);
      _dummy.rotation.set(i * 0.5, angle, i * 0.3);
      _dummy.scale.set(s * 1.5, s * 0.95, s * 1.25);
      _dummy.updateMatrix();
      rocksMesh.setMatrixAt(i, _dummy.matrix);
      rockTint.setHex(i % 2 === 0 ? 0x64748b : 0x94a3b8);
      rocksMesh.setColorAt(i, rockTint);
    }
    rocksMesh.computeBoundingSphere();
    if (rocksMesh.instanceColor) rocksMesh.instanceColor.needsUpdate = true;
    scene.add(rocksMesh);

    // Sky Backdrop: drifting clouds & cheerful dual hot-air balloons + sailboats
    const skyPropsGroup = new THREE.Group();
    scene.add(skyPropsGroup);
    const clouds: { group: THREE.Group; baseX: number; speed: number; y: number; z: number }[] = [];
    const cloudCoords: [number, number, number, number][] = [
      [-60, 22, -46, 2.2],
      [-22, 26, -54, 2.5],
      [18, 21, -48, 2.0],
      [56, 24, -36, 2.3],
      [-64, 18, 12, 1.8],
      [62, 19, 16, 1.9],
    ];
    for (const [cx, cy, cz, cs] of cloudCoords) {
      const c = createCloudGroup();
      c.position.set(cx, cy, cz);
      c.scale.setScalar(cs);
      skyPropsGroup.add(c);
      clouds.push({ group: c, baseX: cx, speed: 0.42 + (Math.abs(cx) % 0.35), y: cy, z: cz });
    }

    const balloon1 = createHotAirBalloonGroup(0xf43f5e);
    balloon1.position.set(-36, 13.5, -30);
    balloon1.scale.setScalar(1.35);
    skyPropsGroup.add(balloon1);

    const balloon2 = createHotAirBalloonGroup(0x0ea5e9);
    balloon2.position.set(38, 15.0, -26);
    balloon2.scale.setScalar(1.2);
    skyPropsGroup.add(balloon2);

    const sailboat1 = createSailboatGroup(0xef4444);
    const sailboat2 = createSailboatGroup(0xfacc15);
    skyPropsGroup.add(sailboat1, sailboat2);

    // Sweeping sunlit Wii Party U Rainbow Arch framing the sky behind the island
    const rainbowArch = createRainbowArchGroup();
    rainbowArch.position.set(0, -6.5, -62);
    skyPropsGroup.add(rainbowArch);

    // Giant Festival Blimp lazily cruising high above the island
    const blimp = createFestivalBlimpGroup();
    blimp.position.set(-28, 22, -32);
    blimp.scale.setScalar(1.25);
    skyPropsGroup.add(blimp);
    const blimpPropPivot = blimp.userData.propPivot as THREE.Group | undefined;

    // Flapping coastal seagulls soaring around the resort lagoon
    const seagulls: {
      group: THREE.Group;
      radiusX: number;
      radiusZ: number;
      y: number;
      speed: number;
      phase: number;
      leftWing?: THREE.Group;
      rightWing?: THREE.Group;
    }[] = [];
    for (let i = 0; i < 5; i++) {
      const gull = createSeagullGroup();
      gull.scale.setScalar(0.95 + (i % 3) * 0.16);
      skyPropsGroup.add(gull);
      seagulls.push({
        group: gull,
        radiusX: 34 + i * 5.2,
        radiusZ: 22 + i * 3.8,
        y: 11.5 + (i % 3) * 2.4,
        speed: 0.24 + (i % 3) * 0.055,
        phase: i * 1.25,
        leftWing: gull.userData.leftWing,
        rightWing: gull.userData.rightWing,
      });
    }

    // Distant scenic outer islets to give deep horizon scale
    const isletGeo = new THREE.CylinderGeometry(7.5, 11.0, 4.2, 14);
    const isletTopGeo = new THREE.CylinderGeometry(6.8, 7.6, 0.9, 14);
    const isletRockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
    const isletGrassMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.85 });
    [
      [-76, -50, 1.2],
      [78, -56, 1.5],
      [88, 22, 0.95],
      [-86, 26, 1.05],
    ].forEach(([ix, iz, sc]) => {
      const base = new THREE.Mesh(isletGeo, isletRockMat);
      base.position.set(ix, -1.6, iz);
      base.scale.set(sc, sc, sc);
      const cap = new THREE.Mesh(isletTopGeo, isletGrassMat);
      cap.position.set(ix, -1.6 + 2.2 * sc, iz);
      cap.scale.set(sc, sc, sc);
      skyPropsGroup.add(base, cap);
    });

    // Dynamic Course Group (completely themed & rebuilt on course change!)
    const courseGroup = new THREE.Group();
    scene.add(courseGroup);
    const skyDomeHolder = new THREE.Group();
    scene.add(skyDomeHolder);
    const grandFx = new GrandHappeningFXController();
    scene.add(grandFx.group);
    const baseFogColor = new THREE.Color(0xdaf3ff);
    const tempGrandFogColor = new THREE.Color();

    const dynamicDisposables: { dispose: () => void }[] = [];
    let cachedTileMap = new Map<number, ReturnType<typeof tileToWorld>>();
    let animatedLandmarks: {
      starMesh?: THREE.Object3D;
      goalBeacon?: THREE.Object3D;
      portalRings: THREE.Object3D[];
      floatingProps: { mesh: THREE.Object3D; baseY: number; phase: number }[];
      wheelPivot?: THREE.Group;
      gondolas?: THREE.Group[];
      beamPivot?: THREE.Group;
      spout?: THREE.Object3D;
      floatRing?: THREE.Object3D;
      steamPuffs: { mesh: THREE.Mesh; baseX: number; baseZ: number; offset: number }[];
      koiList: { mesh: THREE.Mesh; radiusX: number; radiusZ: number; speed: number; phase: number }[];
      waterfalls: { streaks: THREE.Mesh[]; splash?: THREE.Mesh; fallHeight: number }[];
      windmillBlades: THREE.Group[];
    } = {
      portalRings: [],
      floatingProps: [],
      steamPuffs: [],
      koiList: [],
      waterfalls: [],
      windmillBlades: [],
    };

    const buildCourseGeometry = (activeCourse: BoardCourse) => {
      const isEdo = activeCourse.id === 'standard';
      const isShort = activeCourse.id === 'short';
      const isOcean = activeCourse.id === 'ocean';
      const isVolcano = activeCourse.id === 'volcano';
      const isCloud = activeCourse.id === 'cloud';
      const isSnow = activeCourse.id === 'snow';

      // Clear & dispose previous course meshes
      while (courseGroup.children.length > 0) {
        courseGroup.remove(courseGroup.children[0]);
      }
      while (skyDomeHolder.children.length > 0) {
        const oldSky = skyDomeHolder.children[0] as THREE.Mesh;
        skyDomeHolder.remove(oldSky);
        oldSky.geometry?.dispose();
        const oldMat = oldSky.material as THREE.MeshBasicMaterial | undefined;
        oldMat?.map?.dispose();
        oldMat?.dispose();
      }
      while (dynamicDisposables.length > 0) {
        dynamicDisposables.pop()?.dispose();
      }
      animatedLandmarks = {
        portalRings: [],
        floatingProps: [],
        steamPuffs: [],
        koiList: [],
        waterfalls: [],
        windmillBlades: [],
      };

      // Course-matched Sky Dome & Fog
      skyDomeHolder.add(createSkyDome(activeCourse.id));
      if (scene.fog instanceof THREE.Fog) {
        const fogHex = isVolcano
          ? 0x450a0a
          : isCloud
            ? 0xe0f2fe
            : isSnow
              ? 0xdbeafe
              : isOcean
                ? 0x0c4a6e
                : isEdo
                  ? 0xf5ecd7
                  : 0xdaf3ff;
        scene.fog.color.setHex(fogHex);
        baseFogColor.setHex(fogHex);
      }

      // Reset & theme shared island surfaces, ocean, lights, rock tints & outer sky props
      if (isVolcano) {
        oceanMat.map = waterTex;
        oceanMat.color.setHex(0xdc2626);
        oceanMat.emissive.setHex(0xb91c1c);
        oceanMat.emissiveIntensity = 0.65;
        foamMat.color.setHex(0xf97316);
        foamMat.emissive.setHex(0xc2410c);
        foamMat.emissiveIntensity = 0.55;
        foamMat.opacity = 0.92;
        cliffMat.color.setHex(0x1c1917);
        beachMat.color.setHex(0x292524);
        grassMat.map = null;
        grassMat.color.setHex(0x292524);
        isletRockMat.color.setHex(0x1c1917);
        isletGrassMat.color.setHex(0x44403c);
        hemiLight.color.setHex(0xfb923c);
        hemiLight.groundColor.setHex(0x450a0a);
        hemiLight.intensity = 0.58;
        sunLight.color.setHex(0xfdba74);
        sunLight.intensity = 0.98;
        rimLight.color.setHex(0xea580c);
        rimLight.intensity = 0.6;
        sailboat1.visible = false;
        sailboat2.visible = false;
        rainbowArch.visible = false;
        balloon1.visible = false;
        balloon2.visible = false;
        seagulls.forEach((sg) => { sg.group.visible = false; });
      } else if (isCloud) {
        oceanMat.map = null;
        oceanMat.color.setHex(0xf8fafc);
        oceanMat.emissive.setHex(0xe0f2fe);
        oceanMat.emissiveIntensity = 0.25;
        foamMat.color.setHex(0xfef3c7);
        foamMat.emissive.setHex(0x000000);
        foamMat.emissiveIntensity = 0;
        foamMat.opacity = 0.85;
        cliffMat.color.setHex(0x818cf8);
        beachMat.color.setHex(0xc7d2fe);
        grassMat.map = null;
        grassMat.color.setHex(0xdbeafe);
        isletRockMat.color.setHex(0xc7d2fe);
        isletGrassMat.color.setHex(0xf0f9ff);
        hemiLight.color.setHex(0xe0f2fe);
        hemiLight.groundColor.setHex(0x93c5fd);
        hemiLight.intensity = 0.72;
        sunLight.color.setHex(0xffffff);
        sunLight.intensity = 1.05;
        rimLight.color.setHex(0xfde68a);
        rimLight.intensity = 0.5;
        sailboat1.visible = false;
        sailboat2.visible = false;
        rainbowArch.visible = true;
        balloon1.visible = true;
        balloon2.visible = true;
        seagulls.forEach((sg) => { sg.group.visible = false; });
      } else if (isSnow) {
        oceanMat.map = waterTex;
        oceanMat.color.setHex(0x93c5fd);
        oceanMat.emissive.setHex(0x1d4ed8);
        oceanMat.emissiveIntensity = 0.14;
        foamMat.color.setHex(0xe0f2fe);
        foamMat.emissive.setHex(0x000000);
        foamMat.emissiveIntensity = 0;
        foamMat.opacity = 0.9;
        cliffMat.color.setHex(0x64748b);
        beachMat.color.setHex(0xe2e8f0);
        grassMat.map = null;
        grassMat.color.setHex(0xf8fafc);
        isletRockMat.color.setHex(0x64748b);
        isletGrassMat.color.setHex(0xf8fafc);
        hemiLight.color.setHex(0xbae6fd);
        hemiLight.groundColor.setHex(0xe2e8f0);
        hemiLight.intensity = 0.72;
        sunLight.color.setHex(0xf0f9ff);
        sunLight.intensity = 1.08;
        rimLight.color.setHex(0x93c5fd);
        rimLight.intensity = 0.58;
        sailboat1.visible = false;
        sailboat2.visible = false;
        rainbowArch.visible = false;
        balloon1.visible = true;
        balloon2.visible = true;
        seagulls.forEach((sg) => { sg.group.visible = false; });
      } else if (isOcean) {
        oceanMat.map = waterTex;
        oceanMat.color.setHex(0x0369a1);
        oceanMat.emissive.setHex(0x0e7490);
        oceanMat.emissiveIntensity = 0.28;
        foamMat.color.setHex(0x22d3ee);
        foamMat.emissive.setHex(0x0891b2);
        foamMat.emissiveIntensity = 0.35;
        foamMat.opacity = 0.6;
        cliffMat.color.setHex(0x0f766e);
        beachMat.color.setHex(0x115e59);
        grassMat.map = null;
        grassMat.color.setHex(0x134e4a);
        isletRockMat.color.setHex(0x0c4a6e);
        isletGrassMat.color.setHex(0x0d9488);
        hemiLight.color.setHex(0x67e8f9);
        hemiLight.groundColor.setHex(0x042f49);
        hemiLight.intensity = 0.72;
        sunLight.color.setHex(0xa5f3fc);
        sunLight.intensity = 0.92;
        rimLight.color.setHex(0x22d3ee);
        rimLight.intensity = 0.72;
        sailboat1.visible = false;
        sailboat2.visible = false;
        rainbowArch.visible = false;
        balloon1.visible = false;
        balloon2.visible = false;
        seagulls.forEach((sg) => { sg.group.visible = false; });
      } else {
        oceanMat.map = waterTex;
        oceanMat.color.setHex(0xffffff);
        oceanMat.emissive.setHex(0x000000);
        oceanMat.emissiveIntensity = 0;
        foamMat.color.setHex(0xe0f2fe);
        foamMat.emissive.setHex(0x000000);
        foamMat.emissiveIntensity = 0;
        foamMat.opacity = 0.85;
        cliffMat.color.setHex(0x64748b);
        beachMat.color.setHex(0xfde68a);
        grassMat.map = isEdo ? edoGroundTex : grassTex;
        grassMat.color.setHex(0xffffff);
        isletRockMat.color.setHex(0x64748b);
        isletGrassMat.color.setHex(0x22c55e);
        hemiLight.color.setHex(0xbae6fd);
        hemiLight.groundColor.setHex(0x16a34a);
        hemiLight.intensity = 0.54;
        sunLight.color.setHex(0xfff4d6);
        sunLight.intensity = 1.05;
        rimLight.color.setHex(0xe0f2fe);
        rimLight.intensity = 0.55;
        sailboat1.visible = true;
        sailboat2.visible = true;
        rainbowArch.visible = true;
        balloon1.visible = true;
        balloon2.visible = true;
        seagulls.forEach((sg) => { sg.group.visible = true; });
      }
      oceanMat.needsUpdate = true;
      foamMat.needsUpdate = true;
      grassMat.needsUpdate = true;

      for (let i = 0; i < rockCount; i++) {
        if (isVolcano) {
          rockTint.setHex(i % 2 === 0 ? 0x1c1917 : 0x44403c);
        } else if (isCloud) {
          rockTint.setHex(i % 2 === 0 ? 0xe0e7ff : 0xc7d2fe);
        } else if (isSnow) {
          rockTint.setHex(i % 2 === 0 ? 0x94a3b8 : 0xcbd5e1);
        } else {
          rockTint.setHex(i % 2 === 0 ? 0x64748b : 0x94a3b8);
        }
        rocksMesh.setColorAt(i, rockTint);
      }
      if (rocksMesh.instanceColor) rocksMesh.instanceColor.needsUpdate = true;

      const tileMap = buildWorldTileMap(activeCourse);
      cachedTileMap = tileMap;

      // ----- Sculpted Multi-Tiered Terraces & Theme Landmarks -----
      if (isEdo) {
        // Towering snow-capped Mt. Fuji rising majestically over the northern horizon!
        const fuji = createMtFujiGroup();
        fuji.position.set(16, -2.6, -118);
        fuji.scale.setScalar(1.35);
        courseGroup.add(fuji);

        // Sparkling waterfall tumbling down the front face of the shrine cliff above the koi pond valley
        const edoFall = createWaterfallGroup(1.73, 2.8);
        edoFall.position.set(-12.0, 1.73, -10.12);
        courseGroup.add(edoFall);
        animatedLandmarks.waterfalls.push({
          streaks: edoFall.userData.streaks ?? [],
          splash: edoFall.userData.splash,
          fallHeight: edoFall.userData.fallHeight ?? 1.73,
        });

        // 1) Northern Stone-Walled Castle Ridge & Shrine Cliff Terrace (石垣台地)
        const stoneTerraceMat = new THREE.MeshStandardMaterial({
          map: stoneWallTex,
          color: 0xffffff,
          roughness: 0.85,
        });
        const ridgeGrassMat = new THREE.MeshStandardMaterial({
          map: edoGroundTex,
          color: 0xffffff,
          roughness: 0.84,
        });
        dynamicDisposables.push(stoneTerraceMat, ridgeGrassMat);

        // North-west to center-east elevated terrace strictly under tiles 27..38 & 44..46 (leaves tile 26 at z=-11.5 completely clear!)
        const terraceBody = new THREE.Mesh(new THREE.BoxGeometry(71.5, 0.96, 9.2), stoneTerraceMat);
        terraceBody.position.set(0.25, 0.48, -18.4);
        terraceBody.receiveShadow = true;
        courseGroup.add(terraceBody);
        const terraceCap = new THREE.Mesh(new THREE.BoxGeometry(71.9, 0.14, 9.6), ridgeGrassMat);
        terraceCap.position.set(0.25, 0.98, -18.4);
        terraceCap.receiveShadow = true;
        courseGroup.add(terraceCap);
        dynamicDisposables.push(terraceBody.geometry, terraceCap.geometry);

        // Eastern shoulder terrace specifically supporting tile 39 (z=-13.0) while leaving tile 40 (z=-8.0) clear
        const terraceEast = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.96, 4.6), stoneTerraceMat);
        terraceEast.position.set(32.5, 0.48, -13.6);
        terraceEast.receiveShadow = true;
        courseGroup.add(terraceEast);
        const terraceEastCap = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.14, 4.9), ridgeGrassMat);
        terraceEastCap.position.set(32.5, 0.98, -13.6);
        terraceEastCap.receiveShadow = true;
        courseGroup.add(terraceEastCap);
        dynamicDisposables.push(terraceEast.geometry, terraceEastCap.geometry);

        // Shrine Cliff upper shelf directly supporting tiles 53..58 (tiles sit at y=1.85)
        const shrineShelf = new THREE.Mesh(new THREE.BoxGeometry(34, 1.66, 4.6), stoneTerraceMat);
        shrineShelf.position.set(-9.5, 0.83, -12.7);
        shrineShelf.castShadow = !isSoftwareGl;
        courseGroup.add(shrineShelf);
        const shrineShelfCap = new THREE.Mesh(new THREE.BoxGeometry(34.3, 0.14, 4.9), ridgeGrassMat);
        shrineShelfCap.position.set(-9.5, 1.66, -12.7);
        courseGroup.add(shrineShelfCap);
        dynamicDisposables.push(shrineShelf.geometry, shrineShelfCap.geometry);

        // Focused octagonal Goal Castle Summit pedestal strictly under tile 59 (y=2.15) so tiles 37/38/39/46 stay completely unobstructed
        const castleMound = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.45, 2.0, 8), stoneTerraceMat);
        castleMound.position.set(27.36, 1.0, -14.0);
        castleMound.receiveShadow = true;
        courseGroup.add(castleMound);
        dynamicDisposables.push(castleMound.geometry);

        // Rear cliff bastion supporting the Edo Castle Keep cleanly behind tiles 37 & 38
        const castleBastion = new THREE.Mesh(new THREE.BoxGeometry(12.2, 3.2, 7.6), stoneTerraceMat);
        castleBastion.position.set(29.8, -0.5, -26.0);
        castleBastion.receiveShadow = true;
        courseGroup.add(castleBastion);
        dynamicDisposables.push(castleBastion.geometry);

        // Towering Edo Castle Keep (天守閣) overlooking the northern cliff behind the Goal tile!
        const castleKeep = createEdoCastleKeepGroup(stoneWallTex, kawaraRoofTex);
        castleKeep.position.set(29.8, 1.1, -26.2);
        castleKeep.scale.setScalar(0.96);
        courseGroup.add(castleKeep);

        // Five-Story Pagoda (五重塔) anchoring the open west-south meadow vista
        const pagoda = createFiveStoryPagodaGroup(kawaraRoofTex);
        pagoda.position.set(-15.5, 0, 10.2);
        pagoda.scale.setScalar(1.22);
        courseGroup.add(pagoda);
        // Stone lanterns framing the Pagoda courtyard
        [
          [-18.8, 11.4],
          [-12.2, 11.4],
          [-15.5, 13.6],
        ].forEach(([lx, lz]) => {
          const lantern = createStoneLanternGroup();
          lantern.position.set(lx, 0, lz);
          courseGroup.add(lantern);
        });

        // Central Scenic Koi Pond with Arched Red Bridge & Swimming Koi
        const koiPond = createKoiPondGroup();
        koiPond.position.set(-3.8, 0, -7.2);
        courseGroup.add(koiPond);
        if (koiPond.userData.koiList) {
          animatedLandmarks.koiList = koiPond.userData.koiList;
        }

        // Steaming Outdoor Hot Spring Bath (桜の湯けむり村 / 露天風呂)
        const onsen = createOnsenBathGroup();
        onsen.position.set(-22.5, 0, -6.5);
        onsen.rotation.y = 0.25;
        courseGroup.add(onsen);
        if (onsen.userData.steamPuffs) {
          animatedLandmarks.steamPuffs = onsen.userData.steamPuffs;
        }

        // Shinto Shrine Hall (本殿) standing cleanly behind tile 32
        const shrine = createShrineHallGroup(kawaraRoofTex);
        shrine.position.set(-3.5, 1.05, -24.8);
        shrine.scale.setScalar(1.08);
        courseGroup.add(shrine);

        // Edo Machiya Townhouses lining 海辺のにぎわい商店街 (south harbor!)
        [
          { x: 4.5, z: 24.4, ry: Math.PI, noren: 0x1d4ed8 },
          { x: 13.5, z: 23.6, ry: Math.PI - 0.15, noren: 0xdc2626 },
          { x: 22.8, z: 22.0, ry: Math.PI - 0.3, noren: 0x059669 },
          { x: -35.8, z: 14.5, ry: Math.PI * 0.45, noren: 0xb45309 },
        ].forEach((h) => {
          const m = createMachiyaHouseGroup(kawaraRoofTex, h.noren);
          m.position.set(h.x, 0, h.z);
          m.rotation.y = h.ry;
          courseGroup.add(m);
        });

        // Harbor wooden piers jutting into turquoise sea
        const pier1 = createHarborPierGroup(woodTex);
        pier1.position.set(11.0, -1.65, 29.0);
        courseGroup.add(pier1);
        const pier2 = createHarborPierGroup(woodTex);
        pier2.position.set(-34.5, -1.65, 24.5);
        pier2.rotation.y = -0.35;
        courseGroup.add(pier2);

        // Lush Sakura Cherry Blossom trees (Instanced: 2 draw calls for 18+ multi-puff trees!)
        const sakuraCoords: [number, number, number, number][] = [
          [-26.5, 0, -4.5, 1.15],
          [-20.5, 0, -9.8, 1.05],
          [-28.0, 0, -9.2, 0.95],
          [-35.0, 0, -13.0, 1.1],
          [-17.5, 1.05, -23.0, 1.15],
          [8.0, 1.05, -23.0, 1.1],
          [18.0, 1.05, -23.2, 1.15],
          [-19.5, 0, 7.8, 1.0],
          [-11.2, 0, 7.2, 1.05],
          [37.0, 0, -9.0, 1.1],
          [37.0, 0, 12.0, 1.0],
          [-39.0, 0, -3.5, 1.0],
        ];
        // Add perimeter sakura & evergreen pine positions
        const pineCoords: [number, number, number, number][] = [];
        const edoStartPt = tileMap.get(activeCourse.tiles[0].id);
        for (let i = 0; i < 20; i++) {
          const ang = (i / 20) * Math.PI * 2 + 0.15;
          const px = Math.cos(ang) * 41.5;
          const pz = Math.sin(ang) * 27.2;
          if (pz > 19.0 && Math.abs(px) < 28) continue;
          if (Math.hypot(px - 27.5, pz + 19.5) < 12) continue;
          if (edoStartPt && Math.hypot(px - edoStartPt.x, pz - edoStartPt.z) < 10.5) continue;
          if (i % 3 === 0) {
            sakuraCoords.push([px, 0, pz, 0.98]);
          } else {
            pineCoords.push([px, 0, pz, 0.92 + (i % 4) * 0.1]);
          }
        }

        // Instanced Sakura trees (trunk + 4 low-poly blossom puffs per tree)
        const sTrunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 2.1, 7);
        const sTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 });
        const sPuffGeo = new THREE.DodecahedronGeometry(1.0, 0);
        const sPuffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
        const sTrunks = new THREE.InstancedMesh(sTrunkGeo, sTrunkMat, sakuraCoords.length);
        const sPuffs = new THREE.InstancedMesh(sPuffGeo, sPuffMat, sakuraCoords.length * 4);
        const pinkA = new THREE.Color(0xf9a8d4);
        const pinkB = new THREE.Color(0xfbcfe8);
        const puffOffsets: [number, number, number, number][] = [
          [0, 2.65, 0, 1.32],
          [-0.95, 2.35, 0.4, 0.95],
          [0.95, 2.3, -0.35, 0.92],
          [0.25, 2.95, 0.45, 0.86],
        ];
        sakuraCoords.forEach(([sx, sy, sz, sc], idx) => {
          _dummy.position.set(sx, sy + 1.05 * sc, sz);
          _dummy.rotation.set(0, idx * 0.7, 0);
          _dummy.scale.set(sc, sc, sc);
          _dummy.updateMatrix();
          sTrunks.setMatrixAt(idx, _dummy.matrix);
          puffOffsets.forEach(([ox, oy, oz, r], j) => {
            _dummy.position.set(sx + ox * sc, sy + oy * sc, sz + oz * sc);
            _dummy.scale.set(r * sc * 1.15, r * sc * 0.78, r * sc * 1.1);
            _dummy.updateMatrix();
            sPuffs.setMatrixAt(idx * 4 + j, _dummy.matrix);
            sPuffs.setColorAt(idx * 4 + j, (idx + j) % 2 === 0 ? pinkA : pinkB);
          });
        });
        sTrunks.computeBoundingSphere();
        sPuffs.computeBoundingSphere();
        if (sPuffs.instanceColor) sPuffs.instanceColor.needsUpdate = true;
        courseGroup.add(sTrunks, sPuffs);
        dynamicDisposables.push(sTrunkGeo, sTrunkMat, sPuffGeo, sPuffMat);

        // Instanced Evergreen Pine trees
        if (pineCoords.length > 0) {
          const pTrunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 1.5, 6);
          const pCone1Geo = new THREE.ConeGeometry(1.35, 2.0, 8);
          const pCone2Geo = new THREE.ConeGeometry(0.95, 1.65, 8);
          const pGreenMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76 });
          const pTrunks = new THREE.InstancedMesh(pTrunkGeo, sTrunkMat, pineCoords.length);
          const pLow = new THREE.InstancedMesh(pCone1Geo, pGreenMat, pineCoords.length);
          const pTop = new THREE.InstancedMesh(pCone2Geo, pGreenMat, pineCoords.length);
          const gA = new THREE.Color(0x15803d);
          const gB = new THREE.Color(0x16a34a);
          pineCoords.forEach(([px, py, pz, sc], idx) => {
            _dummy.position.set(px, py + 0.75 * sc, pz);
            _dummy.rotation.set(0, idx * 0.5, 0);
            _dummy.scale.set(sc, sc, sc);
            _dummy.updateMatrix();
            pTrunks.setMatrixAt(idx, _dummy.matrix);
            _dummy.position.set(px, py + 1.95 * sc, pz);
            _dummy.updateMatrix();
            pLow.setMatrixAt(idx, _dummy.matrix);
            pLow.setColorAt(idx, gA);
            _dummy.position.set(px, py + 2.95 * sc, pz);
            _dummy.updateMatrix();
            pTop.setMatrixAt(idx, _dummy.matrix);
            pTop.setColorAt(idx, gB);
          });
          pTrunks.computeBoundingSphere();
          pLow.computeBoundingSphere();
          pTop.computeBoundingSphere();
          if (pLow.instanceColor) pLow.instanceColor.needsUpdate = true;
          if (pTop.instanceColor) pTop.instanceColor.needsUpdate = true;
          courseGroup.add(pTrunks, pLow, pTop);
          dynamicDisposables.push(pTrunkGeo, pCone1Geo, pCone2Geo, pGreenMat);
        }
      } else if (isShort) {
        // ----- SHORT: おてがる縁日リゾート島 (Tropical Festival Resort Island) -----
        // Distant lush twin tropical peaks framing the sparkling resort horizon
        const peaks = createTropicalPeaksGroup();
        peaks.position.set(-10, -2.4, -108);
        peaks.scale.setScalar(1.25);
        courseGroup.add(peaks);

        // Sparkling waterfall tumbling off the front rim of the northern hill terrace
        const shortFall = createWaterfallGroup(0.76, 3.0);
        shortFall.position.set(5.5, 0.72, -8.55);
        courseGroup.add(shortFall);
        animatedLandmarks.waterfalls.push({
          streaks: shortFall.userData.streaks ?? [],
          splash: shortFall.userData.splash,
          fallHeight: shortFall.userData.fallHeight ?? 0.76,
        });
        const ridgeGrassMat = new THREE.MeshStandardMaterial({
          map: grassTex,
          color: 0xffffff,
          roughness: 0.82,
        });
        const sandWallMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          roughness: 0.78,
        });
        dynamicDisposables.push(ridgeGrassMat, sandWallMat);

        // Elevated sunny northern hill terrace under tiles 26..33 (leaves tile 15 at z=-7.0 completely clear!)
        const northHill = new THREE.Mesh(new THREE.CylinderGeometry(28.5, 31.0, 0.72, 32), ridgeGrassMat);
        northHill.position.set(6.0, 0.36, -18.5);
        northHill.scale.set(1.22, 1, 0.32);
        northHill.receiveShadow = true;
        courseGroup.add(northHill);
        dynamicDisposables.push(northHill.geometry);

        // Goal raised victory terrace under tile 34
        const goalMound = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.8, 1.48, 24), sandWallMat);
        goalMound.position.set(26.6, 0.72, -12.5);
        courseGroup.add(goalMound);
        dynamicDisposables.push(goalMound.geometry);

        // Iconic Central Ennichi Festival Taiko Yagura Tower with radial lantern strings!
        const yagura = createYaguraTowerGroup(buntingTex);
        yagura.position.set(-8.5, 0, 8.8);
        courseGroup.add(yagura);

        // Turquoise Tropical Resort Pool with bobbing swim ring
        const pool = createTropicalPoolGroup();
        pool.position.set(11.5, 0, 8.2);
        courseGroup.add(pool);
        animatedLandmarks.floatRing = pool.userData.floatRing;

        // Animated Resort Ferris Wheel overlooking the bay
        const ferrisWheel = createFerrisWheelGroup();
        ferrisWheel.position.set(22.0, 0.55, -24.5);
        ferrisWheel.rotation.y = -0.35;
        courseGroup.add(ferrisWheel);
        animatedLandmarks.wheelPivot = ferrisWheel.userData.wheelPivot;
        animatedLandmarks.gondolas = ferrisWheel.userData.gondolas;

        // Striped Coastal Lighthouse on western cliff
        const lighthouse = createLighthouseGroup();
        lighthouse.position.set(-39.5, -0.3, -18.5);
        courseGroup.add(lighthouse);
        animatedLandmarks.beamPivot = lighthouse.userData.beamPivot;

        // Central North Fountain Plaza
        const fountain = createFountainGroup();
        fountain.position.set(-12.0, 0.34, -9.8);
        courseGroup.add(fountain);
        animatedLandmarks.spout = fountain.userData.spout;

        // Cheerful Resort Cottages framing outer hills
        const c1 = createResortHouseGroup(0xef4444);
        c1.position.set(-34.0, 0, -24.0);
        c1.rotation.y = 0.5;
        const c2 = createResortHouseGroup(0x2563eb);
        c2.position.set(36.0, 0, -23.0);
        c2.rotation.y = -0.5;
        const c3 = createResortHouseGroup(0x10b981);
        c3.position.set(-39.0, 0, 10.5);
        c3.rotation.y = 1.1;
        courseGroup.add(c1, c2, c3);

        // Colorful Beach Parasols & Loungers along the golden sandy beach
        [
          { x: -16.0, z: 25.0, col: 0xef4444 },
          { x: 2.0, z: 25.8, col: 0x0ea5e9 },
          { x: 18.0, z: 24.4, col: 0xfacc15 },
          { x: 38.0, z: 14.0, col: 0xf472b6 },
        ].forEach((b) => {
          const p = createBeachParasolGroup(b.col);
          p.position.set(b.x, -0.55, b.z);
          p.rotation.y = b.x * 0.1;
          courseGroup.add(p);
        });

        // Harbor pier at south-west beach
        const pier = createHarborPierGroup(woodTex);
        pier.position.set(-34.0, -1.65, 24.8);
        pier.rotation.y = -0.3;
        courseGroup.add(pier);

        // Instanced Tropical Palm Trees & festive pink Sakura trees ringing the sunny resort
        const palmSpots: [number, number, number][] = [
          [-34.5, 19.0, 1.1],
          [8, 25.2, 1.05],
          [26, 22.0, 1.15],
          [39, -1, 1.2],
          [38, 8, 1.05],
          [-38, -2, 1.1],
          [34, -18, 1.1],
          [-2, 8.2, 0.92],
          [20, 7.2, 0.96],
        ];
        const shortSakuraSpots: [number, number, number][] = [
          [-27, -23.5, 1.15],
          [-8, -24.5, 1.05],
          [6, -24.5, 1.2],
        ];

        // Instanced Palm Trunks (3 curved segments per palm) + Fronds (6 per palm) + Coconuts (2 per palm)
        const palmSegGeo = new THREE.CylinderGeometry(0.18, 0.25, 1.55, 6);
        const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.86 });
        const palmFrondGeo = new THREE.ConeGeometry(0.46, 2.35, 4);
        palmFrondGeo.translate(0, 1.1, 0);
        palmFrondGeo.scale(1.0, 1.0, 0.28);
        const palmFrondMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
        const cocoGeo = new THREE.SphereGeometry(0.2, 6, 5);
        const cocoMat = new THREE.MeshStandardMaterial({ color: 0x5c2d0c, roughness: 0.8 });

        const pSegInst = new THREE.InstancedMesh(palmSegGeo, palmTrunkMat, palmSpots.length * 3);
        const pFrondInst = new THREE.InstancedMesh(palmFrondGeo, palmFrondMat, palmSpots.length * 6);
        const pCocoInst = new THREE.InstancedMesh(cocoGeo, cocoMat, palmSpots.length * 2);
        const frondA = new THREE.Color(0x16a34a);
        const frondB = new THREE.Color(0x22c55e);

        palmSpots.forEach(([px, pz, sc], idx) => {
          const leanYaw = idx * 1.1;
          const leanDx = Math.cos(leanYaw);
          const leanDz = Math.sin(leanYaw);
          let tx = px;
          let ty = 0;
          let tz = pz;
          for (let s = 0; s < 3; s++) {
            const lean = (s + 0.5) * 0.14;
            const segH = 1.45 * sc;
            _dummy.rotation.order = 'YXZ';
            _dummy.position.set(tx + leanDx * 0.22 * sc * s, ty + segH * 0.5, tz + leanDz * 0.22 * sc * s);
            _dummy.rotation.set(lean * leanDz, 0, -lean * leanDx);
            _dummy.scale.set(sc * (1 - s * 0.12), sc, sc * (1 - s * 0.12));
            _dummy.updateMatrix();
            pSegInst.setMatrixAt(idx * 3 + s, _dummy.matrix);
            ty += segH * 0.94;
          }
          const topX = px + leanDx * 0.62 * sc;
          const topY = ty + 0.05 * sc;
          const topZ = pz + leanDz * 0.62 * sc;

          for (let f = 0; f < 6; f++) {
            const fAng = (f / 6) * Math.PI * 2 + idx * 0.4;
            _dummy.rotation.order = 'YXZ';
            _dummy.position.set(topX, topY, topZ);
            _dummy.rotation.set(1.18 + (f % 2) * 0.16, fAng, 0);
            _dummy.scale.set(sc, sc * (0.9 + (f % 2) * 0.14), sc);
            _dummy.updateMatrix();
            pFrondInst.setMatrixAt(idx * 6 + f, _dummy.matrix);
            pFrondInst.setColorAt(idx * 6 + f, f % 2 === 0 ? frondA : frondB);
          }

          for (let c = 0; c < 2; c++) {
            const cAng = c * Math.PI + idx * 0.8;
            _dummy.rotation.set(0, 0, 0);
            _dummy.position.set(
              topX + Math.cos(cAng) * 0.28 * sc,
              topY - 0.18 * sc,
              topZ + Math.sin(cAng) * 0.28 * sc,
            );
            _dummy.scale.setScalar(sc);
            _dummy.updateMatrix();
            pCocoInst.setMatrixAt(idx * 2 + c, _dummy.matrix);
          }
        });
        _dummy.rotation.order = 'XYZ';
        pSegInst.computeBoundingSphere();
        pFrondInst.computeBoundingSphere();
        pCocoInst.computeBoundingSphere();
        if (pFrondInst.instanceColor) pFrondInst.instanceColor.needsUpdate = true;
        courseGroup.add(pSegInst, pFrondInst, pCocoInst);
        dynamicDisposables.push(palmSegGeo, palmTrunkMat, palmFrondGeo, palmFrondMat, cocoGeo, cocoMat);

        // Instanced Sakura trees framing the northern hill
        const ssTrunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 2.1, 7);
        const ssTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 });
        const ssPuffGeo = new THREE.DodecahedronGeometry(1.0, 0);
        const ssPuffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
        const ssTrunks = new THREE.InstancedMesh(ssTrunkGeo, ssTrunkMat, shortSakuraSpots.length);
        const ssPuffs = new THREE.InstancedMesh(ssPuffGeo, ssPuffMat, shortSakuraSpots.length * 4);
        const sPinkA = new THREE.Color(0xf9a8d4);
        const sPinkB = new THREE.Color(0xfbcfe8);
        const sPuffOffsets: [number, number, number, number][] = [
          [0, 2.65, 0, 1.32],
          [-0.95, 2.35, 0.4, 0.95],
          [0.95, 2.3, -0.35, 0.92],
          [0.25, 2.95, 0.45, 0.86],
        ];
        shortSakuraSpots.forEach(([sx, sz, sc], idx) => {
          _dummy.position.set(sx, 1.05 * sc, sz);
          _dummy.rotation.set(0, idx * 0.7, 0);
          _dummy.scale.set(sc, sc, sc);
          _dummy.updateMatrix();
          ssTrunks.setMatrixAt(idx, _dummy.matrix);
          sPuffOffsets.forEach(([ox, oy, oz, r], j) => {
            _dummy.position.set(sx + ox * sc, oy * sc, sz + oz * sc);
            _dummy.scale.set(r * sc * 1.15, r * sc * 0.78, r * sc * 1.1);
            _dummy.updateMatrix();
            ssPuffs.setMatrixAt(idx * 4 + j, _dummy.matrix);
            ssPuffs.setColorAt(idx * 4 + j, (idx + j) % 2 === 0 ? sPinkA : sPinkB);
          });
        });
        ssTrunks.computeBoundingSphere();
        ssPuffs.computeBoundingSphere();
        if (ssPuffs.instanceColor) ssPuffs.instanceColor.needsUpdate = true;
        courseGroup.add(ssTrunks, ssPuffs);
        dynamicDisposables.push(ssTrunkGeo, ssTrunkMat, ssPuffGeo, ssPuffMat);
      } else if (isOcean) {
        // ----- OCEAN: 大海原！魚介パラダイス (Wide Seafood Ocean Kingdom) -----
        const peaks = createTropicalPeaksGroup();
        peaks.position.set(14, -2.4, -110);
        peaks.scale.setScalar(1.3);
        courseGroup.add(peaks);

        // Wooden harbor piers extending into sparkling turquoise bay
        const pierS = createHarborPierGroup(woodTex);
        pierS.position.set(-14.0, -1.65, 29.0);
        courseGroup.add(pierS);
        const pierE = createHarborPierGroup(woodTex);
        pierE.position.set(38.0, -1.65, 16.0);
        pierE.rotation.y = Math.PI * 0.4;
        courseGroup.add(pierE);

        // Striped Coastal Lighthouse guiding fishing boats
        const lighthouse = createLighthouseGroup();
        lighthouse.position.set(-39.0, -0.3, -18.0);
        courseGroup.add(lighthouse);
        animatedLandmarks.beamPivot = lighthouse.userData.beamPivot;

        // Turquoise Resort Pool tucked clear of central bay tiles
        const pool = createTropicalPoolGroup();
        pool.position.set(14.5, 0, 10.5);
        pool.scale.setScalar(0.72);
        courseGroup.add(pool);
        animatedLandmarks.floatRing = pool.userData.floatRing;

        // Giant leaping seafood fish (鯛 / マグロ / サケ) framing the wide ocean course!
        const fishSpecs: [number, number, number, number, number, number][] = [
          [-28, -1.2, 28, 0xef4444, 0.7, 1.55],
          [28, -1.1, 29, 0x2563eb, -0.6, 1.75],
          [48, -1.2, 2, 0xf97316, -1.6, 1.5],
          [-48, -1.2, 4, 0xef4444, 1.4, 1.65],
          [-16, -1.0, -32, 0x3b82f6, 2.4, 1.8],
          [20, -1.0, -33, 0xf43f5e, -2.5, 1.6],
        ];
        fishSpecs.forEach(([fx, fy, fz, col, ry, sc], idx) => {
          const fish = createGiantSeafoodFishGroup(col);
          fish.position.set(fx, fy, fz);
          fish.rotation.y = ry;
          fish.scale.setScalar(sc);
          courseGroup.add(fish);
          animatedLandmarks.floatingProps.push({ mesh: fish, baseY: fy, phase: idx * 1.15 });
        });

        // Vibrant coral reef clusters ringing the open seabed clear of all tiles
        const coralSpecs: [number, number, number, number, number][] = [
          [-42, 0, -8, 0xf43f5e, 1.35],
          [44, 0, -6, 0xf97316, 1.25],
          [-18, 0, -31, 0xa855f7, 1.3],
          [20, 0, -31, 0xec4899, 1.2],
          [-29, 0, 29, 0x14b8a6, 1.25],
          [28, 0, 28, 0xf43f5e, 1.15],
          [-10, 0, -6, 0xfacc15, 1.05],
          [8, 0, -8, 0xf472b6, 1.05],
        ];
        coralSpecs.forEach(([cx, cy, cz, col, sc]) => {
          const reef = createCoralReefGroup(col);
          reef.position.set(cx, cy, cz);
          reef.scale.setScalar(sc);
          courseGroup.add(reef);
        });

        // Deep-sea curved kelp clusters & floating pearl lanterns framing the seabed
        const kelpMat = new THREE.MeshStandardMaterial({
          color: 0x0d9488,
          emissive: 0x0f766e,
          emissiveIntensity: 0.28,
          roughness: 0.55,
        });
        const kelpLeafMat = new THREE.MeshStandardMaterial({
          color: 0x14b8a6,
          emissive: 0x0d9488,
          emissiveIntensity: 0.32,
          roughness: 0.45,
          side: THREE.DoubleSide,
        });
        const pearlOrbMat = new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          emissive: 0x22d3ee,
          emissiveIntensity: 0.85,
          roughness: 0.15,
          metalness: 0.2,
        });
        const kelpSpots: [number, number, number][] = [
          [-44, 12, 1.15],
          [-33, -26, 1.25],
          [36, -25, 1.2],
          [43, 14, 1.2],
          [-6, 29, 1.05],
          [12, 28, 1.1],
          [-46, -16, 1.3],
          [48, -16, 1.25],
        ];
        const kelpCurveA = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.45, 2.0, 0.2),
          new THREE.Vector3(-0.35, 4.1, -0.15),
          new THREE.Vector3(0.55, 6.0, 0.25),
        ]);
        const kelpCurveB = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.4, 0, -0.3),
          new THREE.Vector3(-0.1, 1.8, -0.6),
          new THREE.Vector3(0.7, 3.6, -0.2),
          new THREE.Vector3(0.1, 5.1, -0.45),
        ]);
        const kelpGeoA = new THREE.TubeGeometry(kelpCurveA, 14, 0.16, 6, false);
        const kelpGeoB = new THREE.TubeGeometry(kelpCurveB, 12, 0.12, 6, false);
        const leafGeo = new THREE.PlaneGeometry(0.95, 0.34);
        const pearlGeo = new THREE.SphereGeometry(0.48, 10, 8);
        kelpSpots.forEach(([kx, kz, sc], idx) => {
          const cluster = new THREE.Group();
          cluster.position.set(kx, -0.1, kz);
          cluster.rotation.y = idx * 1.1;
          cluster.scale.setScalar(sc);

          const frondA = new THREE.Mesh(kelpGeoA, kelpMat);
          const frondB = new THREE.Mesh(kelpGeoB, kelpMat);
          cluster.add(frondA, frondB);

          // Add wavy side blades along each frond
          for (let li = 0; li < 4; li++) {
            const blade = new THREE.Mesh(leafGeo, kelpLeafMat);
            blade.position.set(li % 2 === 0 ? 0.55 : -0.35, 1.4 + li * 1.15, (li - 1.5) * 0.12);
            blade.rotation.z = li % 2 === 0 ? 0.38 : -0.42;
            blade.rotation.y = li * 0.55;
            cluster.add(blade);
          }

          courseGroup.add(cluster);

          if (idx % 2 === 0) {
            const pearl = new THREE.Mesh(pearlGeo, pearlOrbMat);
            const pBaseY = 1.65;
            pearl.position.set(kx + 1.2, pBaseY, kz - 0.9);
            courseGroup.add(pearl);
            animatedLandmarks.floatingProps.push({
              mesh: pearl,
              baseY: pBaseY,
              phase: idx * 0.9,
            });
          }
        });
        dynamicDisposables.push(kelpMat, kelpLeafMat, pearlOrbMat, kelpGeoA, kelpGeoB, leafGeo, pearlGeo);

        // Raised glowing deep-sea coral terrace supporting Dragon Palace goal
        const oceanTerraceMat = new THREE.MeshStandardMaterial({
          color: 0x0e7490,
          emissive: 0x155e75,
          emissiveIntensity: 0.2,
          roughness: 0.55,
        });
        const oceanGoalMound = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.4, 1.8, 24), oceanTerraceMat);
        const oceanGoalPos = tileToWorld(activeCourse.tiles[activeCourse.goalTileId], activeCourse.id);
        oceanGoalMound.position.set(oceanGoalPos.x, 0.72, oceanGoalPos.z);
        courseGroup.add(oceanGoalMound);
        dynamicDisposables.push(oceanTerraceMat, oceanGoalMound.geometry);
      } else if (isVolcano) {
        // ----- VOLCANO: 灼熱地獄！マグマ大火山 (Hellish Magma Volcano) -----
        const caldera = createVolcanoCalderaGroup();
        caldera.position.set(0, -2.5, -92);
        caldera.scale.setScalar(1.38);
        courseGroup.add(caldera);

        // Glowing magma pit nestled clear behind the southern loop & caldera base
        const lavaPitMat = new THREE.MeshStandardMaterial({
          color: 0xb91c1c,
          emissive: 0xea580c,
          emissiveIntensity: 0.92,
          roughness: 0.28,
        });
        const pitRimMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.92 });
        const lavaPit = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.4, 0.28, 24), lavaPitMat);
        lavaPit.position.set(-16.5, -0.08, -22.5);
        const pitRim = new THREE.Mesh(new THREE.TorusGeometry(4.0, 0.72, 8, 24), pitRimMat);
        pitRim.rotation.x = Math.PI / 2;
        pitRim.position.set(-16.5, 0.08, -22.5);
        const lavaPit2 = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 0.28, 20), lavaPitMat);
        lavaPit2.position.set(17.5, -0.08, -22.5);
        const pitRim2 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.65, 8, 20), pitRimMat);
        pitRim2.rotation.x = Math.PI / 2;
        pitRim2.position.set(17.5, 0.08, -22.5);
        courseGroup.add(lavaPit, pitRim, lavaPit2, pitRim2);
        dynamicDisposables.push(
          lavaPitMat,
          pitRimMat,
          lavaPit.geometry,
          pitRim.geometry,
          lavaPit2.geometry,
          pitRim2.geometry,
        );

        // Jagged obsidian spires with glowing magma veins around the perimeter
        const spireSpots: [number, number, number][] = [
          [-38, -14, 1.5],
          [38, -16, 1.65],
          [-40, 10, 1.3],
          [39, 12, 1.4],
          [-24, -26, 1.75],
          [24, -26, 1.8],
          [-16, 25, 1.25],
          [18, 25, 1.3],
          [-14, 0, 1.15],
          [14, -1, 1.2],
          [0, -26, 1.6],
        ];
        spireSpots.forEach(([sx, sz, sc]) => {
          const spire = createObsidianSpireGroup(sc);
          spire.position.set(sx, 0, sz);
          spire.rotation.y = sx * 0.13 + sz * 0.07;
          courseGroup.add(spire);
        });

        // Raised obsidian pedestal under goal tile
        const goalPos = tileToWorld(activeCourse.tiles[activeCourse.goalTileId], activeCourse.id);
        const goalPed = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.0, 2.0, 10), pitRimMat);
        goalPed.position.set(goalPos.x, 0.85, goalPos.z);
        courseGroup.add(goalPed);
        dynamicDisposables.push(goalPed.geometry);
      } else if (isCloud) {
        // ----- CLOUD: 天空の雲海パーク (Floating Sky Cloud Kingdom) -----
        // Dreamy ivory windmills spinning gently in the permanent tailwind!
        const windmillSpots: [number, number, number, number][] = [
          [-31, 0, -18, 1.28],
          [32, 0, -17, 1.22],
          [-14, 0, -2.5, 1.05],
          [15, 0, -1.5, 1.0],
        ];
        windmillSpots.forEach(([wx, wy, wz, sc]) => {
          const wm = createSkyWindmillGroup(sc);
          wm.position.set(wx, wy, wz);
          wm.rotation.y = wx < 0 ? 0.35 : -0.35;
          courseGroup.add(wm);
          const pivot = wm.userData.bladesPivot as THREE.Group | undefined;
          if (pivot) animatedLandmarks.windmillBlades.push(pivot);
        });

        // Fluffy sky clouds encircling the floating island rim
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2;
          const cl = createCloudGroup();
          cl.position.set(Math.cos(ang) * 44, -0.8 + (i % 3) * 0.55, Math.sin(ang) * 30);
          cl.scale.setScalar(1.55 + (i % 3) * 0.25);
          courseGroup.add(cl);
        }

        // Animated Ferris Wheel soaring above the sky park
        const ferrisWheel = createFerrisWheelGroup();
        ferrisWheel.position.set(0, 0.6, -24.5);
        courseGroup.add(ferrisWheel);
        animatedLandmarks.wheelPivot = ferrisWheel.userData.wheelPivot;
        animatedLandmarks.gondolas = ferrisWheel.userData.gondolas;

        // Pastel fountain plaza at center
        const fountain = createFountainGroup();
        fountain.position.set(0, 0, 2.0);
        courseGroup.add(fountain);
        animatedLandmarks.spout = fountain.userData.spout;

        // Sky goal golden cloud pedestal
        const cloudGoalMat = new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xfde68a,
          emissiveIntensity: 0.18,
          roughness: 0.55,
        });
        const goalPos = tileToWorld(activeCourse.tiles[activeCourse.goalTileId], activeCourse.id);
        const goalPed = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 5.2, 2.15, 24), cloudGoalMat);
        goalPed.position.set(goalPos.x, 0.9, goalPos.z);
        courseGroup.add(goalPed);
        dynamicDisposables.push(cloudGoalMat, goalPed.geometry);
      } else if (isSnow) {
        // ----- SNOW: 極寒！白銀の雪山アルプス (Snowy Alpine Mountain Resort) -----
        // Ring of majestic snow-capped alpine peaks across the northern & side horizons
        const peakSpots: [number, number, number, number][] = [
          [-52, -2, -74, 1.45],
          [-16, -2, -88, 1.75],
          [22, -2, -82, 1.6],
          [56, -2, -64, 1.35],
          [-70, -2, -28, 1.15],
          [72, -2, -22, 1.2],
        ];
        peakSpots.forEach(([px, py, pz, sc]) => {
          const peak = createSnowMountainPeakGroup(sc);
          peak.position.set(px, py, pz);
          peak.rotation.y = px * 0.04;
          courseGroup.add(peak);
        });

        // Steaming outdoor snow-viewing hot spring (雪見露天風呂) in the valley!
        const onsen = createOnsenBathGroup();
        onsen.position.set(-14.5, 0, -2.5);
        onsen.rotation.y = 0.3;
        courseGroup.add(onsen);
        if (onsen.userData.steamPuffs) {
          animatedLandmarks.steamPuffs = onsen.userData.steamPuffs;
        }

        // Charming red-scarf snowmen welcoming players around the alpine resort (clear of tile paths)
        const snowmanSpots: [number, number, number][] = [
          [-26, 22, 1.35],
          [24, 22, 1.25],
          [-34, -8, 1.3],
          [34, -6, 1.2],
          [18, 9.5, 1.35],
          [16, -23, 1.25],
        ];
        snowmanSpots.forEach(([sx, sz, sc]) => {
          const sm = createSnowmanGroup(sc);
          sm.position.set(sx, 0, sz);
          sm.rotation.y = Math.atan2(-sx, -sz);
          courseGroup.add(sm);
        });

        // Instanced snow-dusted alpine spruce pines ringing the snowy plateau
        const snowPineCoords: [number, number, number][] = [];
        for (let i = 0; i < 24; i++) {
          const ang = (i / 24) * Math.PI * 2 + 0.08;
          const px = Math.cos(ang) * 41.2;
          const pz = Math.sin(ang) * 26.8;
          if (Math.hypot(px, pz) < 30) continue;
          snowPineCoords.push([px, pz, 0.92 + (i % 4) * 0.14]);
        }
        if (snowPineCoords.length > 0) {
          const trunkGeo = new THREE.CylinderGeometry(0.2, 0.3, 1.5, 6);
          const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
          const spruceGeo = new THREE.ConeGeometry(1.4, 2.2, 8);
          const spruceMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.78 });
          const capGeo = new THREE.ConeGeometry(1.05, 1.65, 8);
          const capMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.52 });

          const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, snowPineCoords.length);
          const lows = new THREE.InstancedMesh(spruceGeo, spruceMat, snowPineCoords.length);
          const caps = new THREE.InstancedMesh(capGeo, capMat, snowPineCoords.length);
          snowPineCoords.forEach(([px, pz, sc], idx) => {
            _dummy.position.set(px, 0.75 * sc, pz);
            _dummy.rotation.set(0, idx * 0.5, 0);
            _dummy.scale.setScalar(sc);
            _dummy.updateMatrix();
            trunks.setMatrixAt(idx, _dummy.matrix);
            _dummy.position.set(px, 2.0 * sc, pz);
            _dummy.updateMatrix();
            lows.setMatrixAt(idx, _dummy.matrix);
            _dummy.position.set(px, 3.05 * sc, pz);
            _dummy.updateMatrix();
            caps.setMatrixAt(idx, _dummy.matrix);
          });
          trunks.computeBoundingSphere();
          lows.computeBoundingSphere();
          caps.computeBoundingSphere();
          courseGroup.add(trunks, lows, caps);
          dynamicDisposables.push(trunkGeo, trunkMat, spruceGeo, spruceMat, capGeo, capMat);
        }

        // Snow summit pedestal under goal tile
        const snowGoalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
        const goalPos = tileToWorld(activeCourse.tiles[activeCourse.goalTileId], activeCourse.id);
        const goalPed = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 5.4, 2.1, 16), snowGoalMat);
        goalPed.position.set(goalPos.x, 0.88, goalPos.z);
        courseGroup.add(goalPed);
        dynamicDisposables.push(snowGoalMat, goalPed.geometry);
      }

      // ----- Wide Road Planks, Arched Taiko Skybridge & Senbon Torii -----
      const mainPathMat = new THREE.MeshStandardMaterial({
        map: cobbleTex,
        color: 0xffffff,
        roughness: 0.68,
      });
      const bridgeDeckMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0xffffff,
        roughness: 0.56,
      });
      const vermilionMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.36,
      });
      const goldFinialMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.2,
        metalness: 0.85,
      });
      const bridgePillarMat = new THREE.MeshStandardMaterial({
        color: 0x78350f,
        roughness: 0.72,
      });
      dynamicDisposables.push(
        mainPathMat,
        bridgeDeckMat,
        vermilionMat,
        goldFinialMat,
        bridgePillarMat,
      );

      // Collect road plank transforms so all cobblestone roads draw in ONE InstancedMesh call!
      const roadPlanks: { mid: THREE.Vector3; target: THREE.Vector3; len: number }[] = [];
      const bridgePlanks: { mid: THREE.Vector3; target: THREE.Vector3; len: number }[] = [];
      const railPostGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.78, 6);
      const railFinialGeo = new THREE.SphereGeometry(0.13, 8, 6);
      dynamicDisposables.push(railPostGeo, railFinialGeo);

      for (const tile of activeCourse.tiles) {
        const fromPt = tileMap.get(tile.id)!;
        const onSkybridge = isSkybridgeTile(tile, activeCourse.id);
        const onShrineCliff = isShrineCliffTile(tile, activeCourse.id);

        if (onSkybridge) {
          // Twin stout timber pillars reaching cleanly down to island ground
          const pH = fromPt.y + 0.2;
          const pGeo = new THREE.CylinderGeometry(0.24, 0.3, pH, 8);
          dynamicDisposables.push(pGeo);
          [-0.95, 0.95].forEach((ox) => {
            const post = new THREE.Mesh(pGeo, bridgePillarMat);
            post.position.set(fromPt.x + ox, fromPt.y - pH * 0.5 - 0.08, fromPt.z);
            courseGroup.add(post);
          });
        }

        // Senbon Torii gates placed between Shrine Cliff tiles so circular tile caps stay 100% readable
        if (onShrineCliff && (tile.id === 53 || tile.id === 55 || tile.id === 57)) {
          const nextPt = tileMap.get(tile.id + 1);
          if (nextPt) {
            const torii = createToriiWarpGroup();
            if (torii.userData.portalRing) {
              torii.userData.portalRing.visible = false;
            }
            torii.position.set(
              (fromPt.x + nextPt.x) * 0.5,
              (fromPt.y + nextPt.y) * 0.5,
              (fromPt.z + nextPt.z) * 0.5,
            );
            torii.rotation.y = Math.PI / 2;
            torii.scale.setScalar(1.05);
            courseGroup.add(torii);
          }
        }

        tile.nextIds.forEach((nextId) => {
          const toPt = tileMap.get(nextId);
          if (!toPt) return;
          const nextTileObj = activeCourse.tiles.find((t) => t.id === nextId);
          const isBridgeSeg =
            onSkybridge || Boolean(nextTileObj && isSkybridgeTile(nextTileObj, activeCourse.id));

          const p1 = new THREE.Vector3(fromPt.x, fromPt.y - 0.16, fromPt.z);
          const p2 = new THREE.Vector3(toPt.x, toPt.y - 0.16, toPt.z);
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const dz = p2.z - p1.z;
          const len = p1.distanceTo(p2);
          const mid = p1.clone().add(p2).multiplyScalar(0.5);

          if (isBridgeSeg) {
            bridgePlanks.push({ mid, target: p2, len });
            const yaw = Math.atan2(dx, dz);
            const rx = Math.cos(yaw) * 1.26;
            const rz = -Math.sin(yaw) * 1.26;
            const railGeo = new THREE.BoxGeometry(0.14, 0.14, len + 0.14);
            dynamicDisposables.push(railGeo);
            const isBridgeExit = Boolean(nextTileObj && !isSkybridgeTile(nextTileObj, activeCourse.id));
            [-1, 1].forEach((side) => {
              const rail = new THREE.Mesh(railGeo, vermilionMat);
              rail.position.set(mid.x + rx * side, mid.y + 0.86, mid.z + rz * side);
              rail.rotation.order = 'YXZ';
              rail.rotation.y = yaw;
              rail.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
              courseGroup.add(rail);

              const post = new THREE.Mesh(railPostGeo, vermilionMat);
              post.position.set(p1.x + rx * side, p1.y + 0.51, p1.z + rz * side);
              const finial = new THREE.Mesh(railFinialGeo, goldFinialMat);
              finial.position.set(p1.x + rx * side, p1.y + 0.96, p1.z + rz * side);
              courseGroup.add(post, finial);

              if (isBridgeExit) {
                const endPost = new THREE.Mesh(railPostGeo, vermilionMat);
                endPost.position.set(p2.x + rx * side, p2.y + 0.51, p2.z + rz * side);
                const endFinial = new THREE.Mesh(railFinialGeo, goldFinialMat);
                endFinial.position.set(p2.x + rx * side, p2.y + 0.96, p2.z + rz * side);
                courseGroup.add(endPost, endFinial);
              }
            });
          } else {
            roadPlanks.push({ mid, target: p2, len });
          }
        });
      }

      const unitPlankGeo = new THREE.BoxGeometry(1, 0.22, 1);
      dynamicDisposables.push(unitPlankGeo);
      if (roadPlanks.length > 0) {
        const roadInst = new THREE.InstancedMesh(unitPlankGeo, mainPathMat, roadPlanks.length);
        roadPlanks.forEach((rp, idx) => {
          _dummy.position.copy(rp.mid);
          _dummy.lookAt(rp.target);
          _dummy.scale.set(1.18, 1, rp.len + 0.15);
          _dummy.updateMatrix();
          roadInst.setMatrixAt(idx, _dummy.matrix);
        });
        roadInst.computeBoundingSphere();
        roadInst.receiveShadow = true;
        courseGroup.add(roadInst);
      }
      if (bridgePlanks.length > 0) {
        const bridgeInst = new THREE.InstancedMesh(unitPlankGeo, bridgeDeckMat, bridgePlanks.length);
        bridgePlanks.forEach((bp, idx) => {
          _dummy.position.copy(bp.mid);
          _dummy.lookAt(bp.target);
          _dummy.scale.set(2.58, 1, bp.len + 0.18);
          _dummy.updateMatrix();
          bridgeInst.setMatrixAt(idx, _dummy.matrix);
        });
        bridgeInst.computeBoundingSphere();
        courseGroup.add(bridgeInst);
      }

      // ----- Chunky Wii Party U Colored 3D Tile Pedestals (Instanced skirts & rims!) -----
      const normalTiles = activeCourse.tiles.filter((t) => t.type !== 'goal');
      const baseCylinderGeo = new THREE.CylinderGeometry(1.18, 1.38, 0.34, 18);
      const goalCylinderGeo = new THREE.CylinderGeometry(1.92, 2.22, 0.68, 22);
      const rimTorusGeo = new THREE.TorusGeometry(1.17, 0.075, 6, 18);
      const goalRimGeo = new THREE.TorusGeometry(1.92, 0.11, 8, 24);
      const capGeo = new THREE.CircleGeometry(1.12, 18);
      const goalCapGeo = new THREE.CircleGeometry(1.82, 24);
      const whiteRimMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.25,
        metalness: 0.1,
      });
      const instSkirtMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.32,
        metalness: 0.08,
      });
      const skirtsInst = new THREE.InstancedMesh(baseCylinderGeo, instSkirtMat, normalTiles.length);
      const rimsInst = new THREE.InstancedMesh(rimTorusGeo, whiteRimMat, normalTiles.length);
      const skirtColor = new THREE.Color();
      normalTiles.forEach((tile, idx) => {
        const pos = tileMap.get(tile.id)!;
        _dummy.position.set(pos.x, pos.y - 0.13, pos.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        skirtsInst.setMatrixAt(idx, _dummy.matrix);
        skirtColor.set(WII_TILE_PALETTE[tile.type].fill);
        skirtsInst.setColorAt(idx, skirtColor);

        _dummy.position.set(pos.x, pos.y + 0.015, pos.z);
        _dummy.rotation.set(Math.PI / 2, 0, 0);
        _dummy.updateMatrix();
        rimsInst.setMatrixAt(idx, _dummy.matrix);
      });
      skirtsInst.computeBoundingSphere();
      rimsInst.computeBoundingSphere();
      if (skirtsInst.instanceColor) skirtsInst.instanceColor.needsUpdate = true;
      courseGroup.add(skirtsInst, rimsInst);

      dynamicDisposables.push(
        baseCylinderGeo,
        goalCylinderGeo,
        rimTorusGeo,
        goalRimGeo,
        capGeo,
        goalCapGeo,
        whiteRimMat,
        instSkirtMat,
      );

      for (const tile of activeCourse.tiles) {
        const pos = tileMap.get(tile.id)!;
        const isGoal = tile.type === 'goal';

        if (isGoal) {
          const pal = WII_TILE_PALETTE[tile.type];
          const goalSkirtMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(pal.fill),
            roughness: 0.3,
            metalness: 0.1,
          });
          const pad = new THREE.Mesh(goalCylinderGeo, goalSkirtMat);
          pad.position.set(pos.x, pos.y - 0.32, pos.z);
          courseGroup.add(pad);
          const rim = new THREE.Mesh(goalRimGeo, whiteRimMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.set(pos.x, pos.y + 0.015, pos.z);
          courseGroup.add(rim);
          dynamicDisposables.push(goalSkirtMat);
        }

        const capTex = createTileCapTexture(tile, maxAniso);
        const capMat = new THREE.MeshStandardMaterial({
          map: capTex,
          color: 0xffffff,
          roughness: 0.42,
          metalness: 0.05,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const cap = new THREE.Mesh(isGoal ? goalCapGeo : capGeo, capMat);
        cap.rotation.x = -Math.PI / 2;
        cap.position.set(pos.x, pos.y + 0.05, pos.z);
        cap.receiveShadow = true;
        courseGroup.add(cap);
        dynamicDisposables.push(capTex, capMat);

        // Landmarks anchored cleanly beside special tiles
        if (tile.type === 'start') {
          const startArch = createGrandStartArchGroup();
          startArch.position.set(pos.x, pos.y - 0.14, pos.z - 2.35);
          startArch.scale.setScalar(0.88);
          courseGroup.add(startArch);
        } else if (isGoal) {
          const pavilion = createGoalPavilionGroup(checkeredTex);
          pavilion.position.set(pos.x, pos.y, pos.z - 1.25);
          courseGroup.add(pavilion);
          animatedLandmarks.starMesh = pavilion.userData.starMesh;
          const beacon = createGoalBeaconGroup();
          beacon.position.set(pos.x, pos.y, pos.z);
          courseGroup.add(beacon);
          animatedLandmarks.goalBeacon = beacon;
        } else if (tile.type === 'shop') {
          const yatai = createShopYataiGroup(checkeredTex);
          // Place yatai behind (-Z) or beside (±X) the tile so its roof never hides the tile from the camera
          let yx = pos.x;
          let yz = pos.z - 2.65;
          let yy = isEdo && tile.id >= 27 ? 1.05 : !isEdo && tile.id >= 26 ? 0.72 : 0;
          let ry = 0;
          if (tile.x >= 88) {
            yx = pos.x + 2.65;
            yz = pos.z - 0.8;
            ry = -Math.PI / 2;
          } else if (tile.x <= 12) {
            yx = pos.x - 2.75;
            yz = pos.z - 0.8;
            ry = Math.PI / 2;
          } else if (!isEdo && tile.id === 15) {
            yy = 0.72;
            yz = pos.z - 3.35;
          }
          yatai.position.set(yx, yy, yz);
          yatai.rotation.y = ry;
          courseGroup.add(yatai);
          if (tile.mandatoryStop) {
            const goldRing = new THREE.Mesh(
              new THREE.TorusGeometry(1.78, 0.085, 10, 32),
              new THREE.MeshBasicMaterial({
                color: 0xfacc15,
                transparent: true,
                opacity: 0.9,
              }),
            );
            goldRing.rotation.x = Math.PI / 2;
            goldRing.position.set(pos.x, pos.y + 0.08, pos.z);
            courseGroup.add(goldRing);
            dynamicDisposables.push(goldRing.geometry, goldRing.material as THREE.Material);

            const starSign = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.42, 0),
              new THREE.MeshStandardMaterial({
                color: 0xfde047,
                emissive: 0xd97706,
                emissiveIntensity: 0.65,
                roughness: 0.25,
                metalness: 0.6,
              }),
            );
            const signBaseY = pos.y + 2.15;
            starSign.position.set(pos.x, signBaseY, pos.z);
            courseGroup.add(starSign);
            dynamicDisposables.push(starSign.geometry, starSign.material as THREE.Material);
            animatedLandmarks.floatingProps.push({
              mesh: starSign,
              baseY: signBaseY,
              phase: tile.id * 0.5,
            });
          }
        } else if (tile.type === 'warp') {
          const torii = createToriiWarpGroup();
          torii.position.set(pos.x, pos.y, pos.z - 1.45);
          courseGroup.add(torii);
          if (torii.userData.portalRing) {
            animatedLandmarks.portalRings.push(torii.userData.portalRing);
          }
        } else if (tile.type === 'item' || tile.type === 'duel') {
          const prop = createFloatingTileProp(tile.type);
          const baseY = pos.y + 1.12;
          prop.position.set(pos.x + 1.0, baseY, pos.z - 1.0);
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
    builtCourseIdRef.current = propsRef.current.course.id;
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

      const startPt = tileToWorld(propsRef.current.course.tiles[0], propsRef.current.course.id);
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
        displayTileId: 0,
        stepQueue: [],
        initialized: false,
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

    // Pooled 3D Sparkle & Firework Particle Ring Buffer (InstancedMesh, zero GC)
    const MAX_PARTICLES = 180;
    const particleGeo = new THREE.OctahedronGeometry(0.21, 0);
    const particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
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
      gravity: 9.5,
      baseScale: 1.0,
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
    const spawnBurst = (
      wx: number,
      wy: number,
      wz: number,
      hexColor: number,
      count = 16,
      opts?: { secondary?: number; speedMin?: number; speedMax?: number; vyBase?: number; gravity?: number; scale?: number; life?: number },
    ) => {
      const sec = opts?.secondary ?? 0xfacc15;
      const sMin = opts?.speedMin ?? 2.4;
      const sMax = opts?.speedMax ?? 5.6;
      const vyBase = opts?.vyBase ?? 3.2;
      const gravity = opts?.gravity ?? 9.5;
      const baseScale = opts?.scale ?? 1.15;
      const lifeBase = opts?.life ?? 0.65;

      for (let i = 0; i < count; i++) {
        const writeIdx = nextParticleIdx;
        const slot = particles[writeIdx];
        nextParticleIdx = (nextParticleIdx + 1) % MAX_PARTICLES;
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.35;
        const speed = sMin + Math.random() * (sMax - sMin);
        slot.active = true;
        slot.x = wx;
        slot.y = wy + 0.45;
        slot.z = wz;
        slot.vx = Math.cos(angle) * speed;
        slot.vy = vyBase + Math.random() * 3.0;
        slot.vz = Math.sin(angle) * speed;
        slot.life = 0;
        slot.maxLife = lifeBase + Math.random() * 0.35;
        slot.gravity = gravity;
        slot.baseScale = baseScale * (0.75 + Math.random() * 0.55);
        slot.color.setHex(i % 2 === 0 ? hexColor : sec);
        particleMesh.setColorAt(writeIdx, slot.color);
      }
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    };

    const spawnFirework = (wx: number, wy: number, wz: number, primary: number, secondary: number) => {
      const count = 28;
      for (let i = 0; i < count; i++) {
        const writeIdx = nextParticleIdx;
        const slot = particles[writeIdx];
        nextParticleIdx = (nextParticleIdx + 1) % MAX_PARTICLES;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 4.6 + Math.random() * 4.2;
        slot.active = true;
        slot.x = wx;
        slot.y = wy;
        slot.z = wz;
        slot.vx = Math.sin(phi) * Math.cos(theta) * speed;
        slot.vy = Math.cos(phi) * speed + 1.5;
        slot.vz = Math.sin(phi) * Math.sin(theta) * speed;
        slot.life = 0;
        slot.maxLife = 1.05 + Math.random() * 0.45;
        slot.gravity = 4.8;
        slot.baseScale = 1.55 + Math.random() * 0.65;
        slot.color.setHex(i % 3 === 0 ? 0xffffff : i % 2 === 0 ? primary : secondary);
        particleMesh.setColorAt(writeIdx, slot.color);
      }
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    };

    // Pooled Expanding 3D Shockwave Rings (3 lightweight torus rings)
    const shockwaveGeo = new THREE.TorusGeometry(1.0, 0.085, 6, 28);
    shockwaveGeo.rotateX(Math.PI / 2);
    const shockwaves: ShockwaveSlot[] = Array.from({ length: 3 }, () => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(shockwaveGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, mat, active: false, life: 0, maxLife: 0.65, maxScale: 4.0 };
    });
    let nextShockIdx = 0;
    const spawnShockwave = (wx: number, wy: number, wz: number, hexColor: number, maxScale = 4.2, maxLife = 0.62) => {
      const sw = shockwaves[nextShockIdx];
      nextShockIdx = (nextShockIdx + 1) % shockwaves.length;
      sw.active = true;
      sw.life = 0;
      sw.maxLife = maxLife;
      sw.maxScale = maxScale;
      sw.mesh.position.set(wx, wy + 0.14, wz);
      sw.mesh.scale.setScalar(0.5);
      sw.mat.color.setHex(hexColor);
      sw.mat.opacity = 0.92;
      sw.mesh.visible = true;
    };

    // Glowing Active Turn Tile Halo Ring
    const turnHaloGeo = new THREE.RingGeometry(1.22, 1.56, 28);
    turnHaloGeo.rotateX(-Math.PI / 2);
    const turnHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff4757,
      transparent: true,
      opacity: 0.72,
      toneMapped: false,
    });
    const turnHaloMesh = new THREE.Mesh(turnHaloGeo, turnHaloMat);
    turnHaloMesh.visible = false;
    scene.add(turnHaloMesh);

    // Ambient Floating Sakura Petals (Edo) / Golden Festival Sparks (Ennichi)
    const AMBIENT_COUNT = 72;
    const ambientGeo = new THREE.PlaneGeometry(0.42, 0.28);
    const ambientMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const ambientMesh = new THREE.InstancedMesh(ambientGeo, ambientMat, AMBIENT_COUNT);
    ambientMesh.frustumCulled = false;
    const ambientMotes: AmbientMote[] = Array.from({ length: AMBIENT_COUNT }, (_, i) => ({
      x: ((i * 19.7) % 76) - 38,
      y: ((i * 3.1) % 18) + 1.2,
      z: ((i * 13.3) % 48) - 24,
      speedY: 0.7 + (i % 5) * 0.22,
      driftPhase: i * 0.85,
      rotSpeed: 1.5 + (i % 4) * 0.65,
      scale: 0.72 + (i % 4) * 0.24,
    }));
    const ambientThemes: Record<string, [THREE.Color, THREE.Color]> = {
      standard: [new THREE.Color(0xf9a8d4), new THREE.Color(0xfce7f3)],
      short: [new THREE.Color(0xfacc15), new THREE.Color(0xf97316)],
      ocean: [new THREE.Color(0x67e8f9), new THREE.Color(0xe0f2fe)],
      volcano: [new THREE.Color(0xf97316), new THREE.Color(0xfacc15)],
      cloud: [new THREE.Color(0xfef08a), new THREE.Color(0xc4b5fd)],
      snow: [new THREE.Color(0xffffff), new THREE.Color(0xdbeafe)],
    };
    let lastAmbientCourseId = '';
    const applyAmbientTheme = (courseId: string) => {
      if (lastAmbientCourseId === courseId) return;
      lastAmbientCourseId = courseId;
      const [cA, cB] = ambientThemes[courseId] ?? ambientThemes.short;
      for (let i = 0; i < AMBIENT_COUNT; i++) {
        ambientMesh.setColorAt(i, i % 2 === 0 ? cA : cB);
      }
      if (ambientMesh.instanceColor) ambientMesh.instanceColor.needsUpdate = true;
    };
    applyAmbientTheme(propsRef.current.course.id);
    scene.add(ambientMesh);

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

    // Track previous phase & fxEvent for synchronized bursts and camera punch
    let prevPhase: TurnPhase = propsRef.current.phase;
    let lastFxSeq = propsRef.current.fxEvent?.seq ?? 0;
    let lastGrandSeq = 0;
    let shakeMag = 0;
    let victoryFireworkTimer = 0;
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
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED && polls < 150) {
          frameId = window.setTimeout(poll, 20);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 140);
        }
      };
      frameId = window.setTimeout(poll, 20);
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

      // Trigger synchronized 3D effects from App fxEvent
      const fx = propsRef.current.fxEvent;
      if (fx && fx.seq !== lastFxSeq) {
        lastFxSeq = fx.seq;
        const actorAnim = pawnAnims.get(fx.playerIndex) ?? pawnAnims.get(curIdx);
        const ax = actorAnim ? actorAnim.x : 0;
        const ay = actorAnim ? actorAnim.y : 0;
        const az = actorAnim ? actorAnim.z : 0;

        switch (fx.kind) {
          case 'turn_start':
            spawnShockwave(ax, ay, az, 0x38bdf8, 2.8, 0.5);
            break;
          case 'roll_result':
            spawnShockwave(ax, ay, az, 0xfacc15, 3.8, 0.55);
            spawnBurst(ax, ay + 2.4, az, 0xfacc15, 22, { secondary: 0x38bdf8, speedMax: 6.2 });
            shakeMag = Math.max(shakeMag, 0.28);
            break;
          case 'plus':
            spawnShockwave(ax, ay, az, 0x10b981, 3.6, 0.58);
            spawnBurst(ax, ay, az, 0xfacc15, 28, { secondary: 0x34d399, vyBase: 4.5, life: 0.85 });
            break;
          case 'minus':
            spawnShockwave(ax, ay, az, 0xef4444, 3.6, 0.58);
            spawnBurst(ax, ay, az, 0xef4444, 22, { secondary: 0xa855f7, vyBase: 3.0 });
            shakeMag = Math.max(shakeMag, 0.42);
            break;
          case 'shield':
            spawnShockwave(ax, ay, az, 0x14b8a6, 3.6, 0.6);
            spawnBurst(ax, ay, az, 0x5eead4, 20, { secondary: 0xffffff });
            break;
          case 'item':
            spawnShockwave(ax, ay, az, 0xf59e0b, 3.8, 0.62);
            spawnBurst(ax, ay, az, 0xf97316, 26, { secondary: 0xfef08a, vyBase: 4.8 });
            break;
          case 'warp':
            spawnShockwave(ax, ay, az, 0x8b5cf6, 4.8, 0.72);
            spawnBurst(ax, ay, az, 0xa78bfa, 30, { secondary: 0x38bdf8, vyBase: 5.5, life: 0.95 });
            shakeMag = Math.max(shakeMag, 0.35);
            break;
          case 'event':
          case 'shop':
            spawnShockwave(ax, ay, az, 0xec4899, 3.8, 0.62);
            spawnBurst(ax, ay, az, 0xf472b6, 22, { secondary: 0xfacc15 });
            break;
          case 'onsen':
            spawnShockwave(ax, ay, az, 0x06b6d4, 4.4, 0.72);
            spawnBurst(ax, ay + 0.4, az, 0xe0f2fe, 28, { secondary: 0x22d3ee, vyBase: 5.2, life: 1.0 });
            break;
          case 'shrine':
            spawnShockwave(ax, ay, az, 0xdc2626, 4.2, 0.7);
            spawnBurst(ax, ay + 0.5, az, 0xfef08a, 28, { secondary: 0xef4444, vyBase: 4.8, life: 0.95 });
            shakeMag = Math.max(shakeMag, 0.25);
            break;
          case 'castle':
            spawnShockwave(ax, ay, az, 0x7c3aed, 4.8, 0.78);
            spawnBurst(ax, ay + 0.6, az, 0xfacc15, 32, { secondary: 0xa78bfa, vyBase: 5.8, life: 1.05 });
            shakeMag = Math.max(shakeMag, 0.35);
            break;
          case 'duel':
            spawnShockwave(ax, ay, az, 0x7c3aed, 4.9, 0.75);
            spawnBurst(ax, ay, az, 0xef4444, 32, { secondary: 0xfacc15, speedMax: 7.2 });
            shakeMag = Math.max(shakeMag, 0.5);
            break;
          case 'minigame':
            spawnShockwave(ax, ay, az, 0x2563eb, 4.6, 0.68);
            spawnBurst(ax, ay, az, 0xef4444, 30, { secondary: 0xfacc15, speedMax: 6.8 });
            shakeMag = Math.max(shakeMag, 0.45);
            break;
          case 'goal': {
            const goalPt = tileToWorld(curCourse.tiles[curCourse.tiles.length - 1], curCourse.id);
            spawnShockwave(goalPt.x, goalPt.y, goalPt.z, 0xfacc15, 6.2, 0.85);
            spawnFirework(goalPt.x, goalPt.y + 8.5, goalPt.z, 0xfacc15, 0xff4757);
            spawnFirework(goalPt.x - 6, goalPt.y + 10.5, goalPt.z - 2, 0x38bdf8, 0xf472b6);
            shakeMag = Math.max(shakeMag, 0.55);
            victoryFireworkTimer = 0.55;
            break;
          }
        }
      }

      // Repeating celebratory sky fireworks on Victory
      if (curScreen === 'gameover' && simActive) {
        victoryFireworkTimer -= dt;
        if (victoryFireworkTimer <= 0) {
          victoryFireworkTimer = 0.9 + Math.random() * 0.5;
          const goalPt = tileToWorld(curCourse.tiles[curCourse.tiles.length - 1], curCourse.id);
          const palette: [number, number][] = [
            [0xfacc15, 0xff4757],
            [0x38bdf8, 0xa78bfa],
            [0x10b981, 0xfde047],
            [0xf472b6, 0xffffff],
          ];
          const [pCol, sCol] = palette[Math.floor(Math.random() * palette.length)];
          spawnFirework(
            goalPt.x + (Math.random() - 0.5) * 18,
            goalPt.y + 6.5 + Math.random() * 6,
            goalPt.z + (Math.random() - 0.5) * 12,
            pCol,
            sCol,
          );
          sound.playFirework();
        }
      }

      // Phase transition burst feedback
      if (prevPhase === 'rolling' && curPhase !== 'rolling') {
        const activeAnim = pawnAnims.get(curIdx);
        if (activeAnim) {
          spawnBurst(activeAnim.x, activeAnim.y + 2.6, activeAnim.z, 0x38bdf8, 18);
          spawnShockwave(activeAnim.x, activeAnim.y, activeAnim.z, 0x38bdf8, 3.2, 0.48);
        }
      }
      prevPhase = curPhase;

      // Animate sky clouds, sea surf foam, balloons, ocean ripples, Ferris wheel, lighthouse, fountain & sailboats
      waterTex.offset.x = (elapsed * 0.012) % 1;
      waterTex.offset.y = (elapsed * 0.008) % 1;
      const foamPulse = 1 + Math.sin(elapsed * 1.8) * 0.018;
      foamRing.scale.set(1.08 * foamPulse, 0.72 * foamPulse, 1);

      applyAmbientTheme(curCourse.id);
      const isFallingCourse = curCourse.id === 'standard' || curCourse.id === 'snow';
      const isSnowCourse = curCourse.id === 'snow';
      const isVolcanoCourse = curCourse.id === 'volcano';
      for (let i = 0; i < AMBIENT_COUNT; i++) {
        const m = ambientMotes[i];
        if (isFallingCourse) {
          m.y -= m.speedY * dt * (isSnowCourse ? 1.65 : 1.35);
          if (m.y < 0.25) m.y = 17.5 + (i % 5);
          const swayX = Math.sin(elapsed * (isSnowCourse ? 0.85 : 1.1) + m.driftPhase) * (isSnowCourse ? 1.2 : 1.8);
          const swayZ = Math.cos(elapsed * 0.9 + m.driftPhase) * 1.4;
          _dummy.position.set(m.x + swayX, m.y, m.z + swayZ);
          _dummy.rotation.set(elapsed * m.rotSpeed, elapsed * 0.8 + m.driftPhase, elapsed * 1.2);
          _dummy.scale.set(
            m.scale * (isSnowCourse ? 0.85 : 1),
            m.scale * (isSnowCourse ? 0.85 : 0.72),
            m.scale,
          );
        } else {
          const isOceanCourse = curCourse.id === 'ocean';
          m.y += m.speedY * dt * (isVolcanoCourse ? 1.55 : isOceanCourse ? 1.45 : 0.95);
          if (m.y > 16.5) m.y = 0.6 + (i % 3);
          const swayX = Math.sin(elapsed * (isOceanCourse ? 1.35 : 0.85) + m.driftPhase) * (isOceanCourse ? 1.4 : 1.1);
          const swayZ = Math.cos(elapsed * 0.75 + m.driftPhase) * 1.1;
          _dummy.position.set(m.x + swayX, m.y, m.z + swayZ);
          _dummy.rotation.set(0, elapsed * m.rotSpeed, elapsed * 0.5);
          const sparkle = (0.72 + Math.sin(elapsed * 4.0 + m.driftPhase) * 0.32) * m.scale * (isOceanCourse ? 1.35 : 1.15);
          _dummy.scale.set(sparkle, sparkle, sparkle);
        }
        _dummy.updateMatrix();
        ambientMesh.setMatrixAt(i, _dummy.matrix);
      }
      ambientMesh.instanceMatrix.needsUpdate = true;

      for (const c of clouds) {
        c.group.position.x = ((c.baseX + elapsed * c.speed + 72) % 144) - 72;
      }
      balloon1.position.y = 12.5 + Math.sin(elapsed * 0.9) * 1.1;
      balloon1.rotation.y = Math.sin(elapsed * 0.4) * 0.3;
      balloon2.position.y = 14.0 + Math.cos(elapsed * 0.8) * 1.0;
      balloon2.rotation.y = Math.cos(elapsed * 0.35) * 0.3;

      if (animatedLandmarks.wheelPivot) {
        animatedLandmarks.wheelPivot.rotation.z = elapsed * 0.25;
        animatedLandmarks.gondolas?.forEach((g) => {
          g.rotation.z = -animatedLandmarks.wheelPivot!.rotation.z;
        });
      }

      if (animatedLandmarks.beamPivot) {
        animatedLandmarks.beamPivot.rotation.y = elapsed * 0.9;
      }

      if (animatedLandmarks.spout) {
        const sPulse = 0.92 + Math.sin(elapsed * 6) * 0.14;
        animatedLandmarks.spout.scale.set(1, sPulse, 1);
      }

      if (animatedLandmarks.floatRing) {
        animatedLandmarks.floatRing.position.y = 0.42 + Math.sin(elapsed * 2.2) * 0.08;
        animatedLandmarks.floatRing.rotation.z = elapsed * 0.3;
      }

      for (const pivot of animatedLandmarks.windmillBlades) {
        pivot.rotation.z = -elapsed * 0.85;
      }

      for (const puff of animatedLandmarks.steamPuffs) {
        const cycle = (elapsed * 0.45 + puff.offset) % 1;
        puff.mesh.position.y = 0.65 + cycle * 2.1;
        puff.mesh.position.x = puff.baseX + Math.sin(elapsed * 1.4 + puff.offset) * 0.28;
        const sc = 0.65 + cycle * 0.95;
        puff.mesh.scale.setScalar(sc);
      }

      for (const k of animatedLandmarks.koiList) {
        const ang = elapsed * k.speed + k.phase;
        k.mesh.position.x = Math.cos(ang) * k.radiusX;
        k.mesh.position.z = Math.sin(ang) * k.radiusZ;
        k.mesh.rotation.z = -ang;
      }

      const b1Angle = elapsed * 0.11 + 0.65;
      sailboat1.position.set(Math.cos(b1Angle) * 51, -2.32, Math.sin(b1Angle) * 35.5);
      sailboat1.rotation.y = -b1Angle;
      const b2Angle = elapsed * 0.09 + 3.6;
      sailboat2.position.set(Math.cos(b2Angle) * 54, -2.32, Math.sin(b2Angle) * 38.0);
      sailboat2.rotation.y = -b2Angle;

      // Cruise the giant Festival Blimp gracefully across the sky
      const blimpAngle = elapsed * 0.07 + 1.1;
      blimp.position.set(
        Math.cos(blimpAngle) * 46,
        21.5 + Math.sin(elapsed * 0.7) * 1.4,
        Math.sin(blimpAngle) * 30 - 12,
      );
      blimp.rotation.y = -blimpAngle + Math.PI / 2;
      if (blimpPropPivot) blimpPropPivot.rotation.x = elapsed * 18;

      // Animate soaring flapping seagulls
      seagulls.forEach((sg) => {
        const ang = elapsed * sg.speed + sg.phase;
        sg.group.position.set(
          Math.cos(ang) * sg.radiusX,
          sg.y + Math.sin(elapsed * 1.8 + sg.phase) * 0.85,
          Math.sin(ang) * sg.radiusZ,
        );
        sg.group.rotation.y = -ang;
        const flap = Math.sin(elapsed * 6.5 + sg.phase * 2) * 0.42;
        if (sg.leftWing) sg.leftWing.rotation.z = flap;
        if (sg.rightWing) sg.rightWing.rotation.z = -flap;
      });

      // Animate cascading waterfalls & churning splash rings
      for (const wf of animatedLandmarks.waterfalls) {
        wf.streaks.forEach((st, idx) => {
          const cycle = (elapsed * 1.9 + idx * 0.27) % 1;
          st.position.y = -cycle * wf.fallHeight * 0.85 - 0.15;
        });
        if (wf.splash) {
          const sp = 0.94 + Math.sin(elapsed * 7) * 0.1;
          wf.splash.scale.set(1.1 * sp, 0.58 * sp, 1);
        }
      }

      if (animatedLandmarks.goalBeacon) {
        animatedLandmarks.goalBeacon.rotation.y = elapsed * 0.5;
        const pulse = 0.92 + Math.sin(elapsed * 2.5) * 0.1;
        animatedLandmarks.goalBeacon.scale.set(pulse, 1, pulse);
      }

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
      const tileMap = cachedTileMap;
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

        // Snap on very first frame so initial spawn/reconnect doesn't hop from tile 0
        if (!anim.initialized) {
          const initPt = tileMap.get(p.tileId) ?? tileToWorld(curCourse.tiles[0], curCourse.id);
          anim.x = initPt.x + slot.dx;
          anim.y = initPt.y;
          anim.z = initPt.z + slot.dz;
          anim.startX = anim.x;
          anim.startY = anim.y;
          anim.startZ = anim.z;
          anim.targetX = anim.x;
          anim.targetY = anim.y;
          anim.targetZ = anim.z;
          anim.lastTileId = p.tileId;
          anim.displayTileId = p.tileId;
          anim.stepQueue = [];
          anim.hopProgress = 1;
          anim.initialized = true;
        } else if (p.tileId !== anim.lastTileId) {
          const tailTileId =
            anim.stepQueue.length > 0
              ? anim.stepQueue[anim.stepQueue.length - 1]
              : anim.displayTileId;
          const nextSteps = findBoardPath(curCourse, tailTileId, p.tileId, 18);
          anim.stepQueue.push(...nextSteps);
          // Safety cap so stale reconnect bursts don't queue forever
          if (anim.stepQueue.length > 24) {
            anim.stepQueue = anim.stepQueue.slice(-1);
          }
          anim.lastTileId = p.tileId;
        }

        // Start next queued step hop immediately when idle
        if (anim.hopProgress >= 1 && anim.stepQueue.length > 0) {
          const nextTileId = anim.stepQueue.shift()!;
          const isFinalDest = anim.stepQueue.length === 0 && nextTileId === p.tileId;
          const stepPt = tileMap.get(nextTileId) ?? tileToWorld(curCourse.tiles[0], curCourse.id);
          const dxSlot = isFinalDest ? slot.dx : 0;
          const dzSlot = isFinalDest ? slot.dz : 0;
          anim.startX = anim.x;
          anim.startY = anim.y;
          anim.startZ = anim.z;
          anim.targetX = stepPt.x + dxSlot;
          anim.targetY = stepPt.y;
          anim.targetZ = stepPt.z + dzSlot;
          anim.displayTileId = nextTileId;
          anim.hopProgress = 0;

          const dx = anim.targetX - anim.startX;
          const dz = anim.targetZ - anim.startZ;
          if (dx * dx + dz * dz > 0.01) {
            anim.facingY = Math.atan2(dx, dz);
          }
        } else if (anim.hopProgress >= 1 && anim.stepQueue.length === 0) {
          const tilePt = tileMap.get(anim.displayTileId) ?? tileToWorld(curCourse.tiles[0], curCourse.id);
          anim.targetX = tilePt.x + slot.dx;
          anim.targetY = tilePt.y;
          anim.targetZ = tilePt.z + slot.dz;
        }

        if (anim.hopProgress < 1) {
          // Slightly brisker hops when catching up through a queued multi-step path
          const hopDistSq =
            (anim.targetX - anim.startX) ** 2 + (anim.targetZ - anim.startZ) ** 2;
          const isLongWarp = hopDistSq > 120;
          const hopSpeed = isLongWarp ? 2.9 : anim.stepQueue.length > 0 ? 5.8 : 4.8;
          anim.hopProgress = Math.min(1, anim.hopProgress + dt * hopSpeed);
          const t = anim.hopProgress;
          anim.x = THREE.MathUtils.lerp(anim.startX, anim.targetX, t);
          anim.z = THREE.MathUtils.lerp(anim.startZ, anim.targetZ, t);
          const arcHeight = isLongWarp ? 3.2 : 1.35;
          anim.y = THREE.MathUtils.lerp(anim.startY, anim.targetY, t) + Math.sin(t * Math.PI) * arcHeight;
          anim.squash = t < 0.3 ? 1.15 : t > 0.85 ? 0.82 : 1.04;
          if (anim.hopProgress >= 1) {
            spawnBurst(anim.x, anim.y, anim.z, isLongWarp ? 0xa78bfa : 0xffffff, isLongWarp ? 16 : 8);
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

      // Active turn tile halo pulse underneath current player's visible tile
      const activePlayer = curPlayers[curIdx];
      const activeAnim = pawnAnims.get(curIdx);
      if (curScreen === 'playing' && activePlayer && activeAnim) {
        const haloPt = tileMap.get(activeAnim.displayTileId) ?? tileToWorld(curCourse.tiles[0], curCourse.id);
        turnHaloMesh.visible = true;
        turnHaloMesh.position.set(haloPt.x, haloPt.y + 0.055, haloPt.z);
        const haloPulse = 1 + Math.sin(elapsed * 5.2) * 0.09;
        turnHaloMesh.scale.setScalar(haloPulse);
        turnHaloMat.opacity = 0.55 + Math.sin(elapsed * 5.2) * 0.25;
        turnHaloMat.color.set(CHARACTERS[activePlayer.characterId].color);
      } else {
        turnHaloMesh.visible = false;
      }

      // Floating 3D Dice Block(s)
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
        slot.vy -= slot.gravity * dt;
        slot.x += slot.vx * dt;
        slot.y += slot.vy * dt;
        slot.z += slot.vz * dt;
        const s = (1 - slot.life / slot.maxLife) * slot.baseScale;
        _dummy.position.set(slot.x, slot.y, slot.z);
        _dummy.rotation.set(slot.life * 7, slot.life * 5, 0);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        particleMesh.setMatrixAt(i, _dummy.matrix);
      }
      particleMesh.instanceMatrix.needsUpdate = true;

      // Update expanding shockwave rings
      for (const sw of shockwaves) {
        if (!sw.active) continue;
        sw.life += dt;
        if (sw.life >= sw.maxLife) {
          sw.active = false;
          sw.mesh.visible = false;
          continue;
        }
        const prog = sw.life / sw.maxLife;
        const easeOut = 1 - Math.pow(1 - prog, 3);
        sw.mesh.scale.setScalar(0.55 + easeOut * sw.maxScale);
        sw.mat.opacity = (1 - prog) * 0.92;
      }

      // Synchronize 3D Grand Happening map spectacle
      const activeGrand = propsRef.current.grandHappening ?? null;
      const grandCallbacks = {
        spawnBurst,
        spawnShockwave,
        spawnFirework,
        addShake: (amt: number) => {
          shakeMag = Math.max(shakeMag, amt);
        },
      };
      if (activeGrand && activeGrand.seq !== lastGrandSeq) {
        lastGrandSeq = activeGrand.seq;
        grandFx.start(activeGrand, grandCallbacks);
      } else if (!activeGrand && lastGrandSeq !== 0) {
        lastGrandSeq = 0;
        grandFx.stop();
        if (scene.fog instanceof THREE.Fog) {
          scene.fog.color.copy(baseFogColor);
        }
      }
      const grandFrame = grandFx.update(dt, elapsed, grandCallbacks);
      if (grandFrame.active && scene.fog instanceof THREE.Fog && grandFrame.fogHex !== null) {
        tempGrandFogColor.setHex(grandFrame.fogHex);
        scene.fog.color.copy(baseFogColor).lerp(tempGrandFogColor, grandFrame.fogBlend * 0.85);
      }

      // Camera Choreography with exponential damping
      const camDt = Math.min(Math.max(rawDt, 0.001), 0.14);
      const camDamp = 1 - Math.exp(-6.5 * camDt);
      if (grandFrame.active && grandFrame.camPos && grandFrame.camLook) {
        const movieDamp = 1 - Math.exp(-4.2 * camDt);
        camera.position.lerp(grandFrame.camPos, movieDamp);
        controls.target.lerp(grandFrame.camLook, movieDamp);
        camera.lookAt(controls.target);
      } else if (curScreen === 'title') {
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
        const goalPt = tileToWorld(curCourse.tiles[curCourse.tiles.length - 1], curCourse.id);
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

      // Apply subtle damped camera shake on big impacts
      if (shakeMag > 0.005) {
        camera.position.x += (Math.random() - 0.5) * shakeMag * 1.4;
        camera.position.y += (Math.random() - 0.5) * shakeMag * 1.1;
        shakeMag *= Math.exp(-8.5 * dt);
      } else {
        shakeMag = 0;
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
      edoGroundTex.dispose();
      stoneWallTex.dispose();
      kawaraRoofTex.dispose();
      buntingTex.dispose();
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
      cliffMat.dispose();
      beachMat.dispose();
      grassMat.dispose();
      rockGeo.dispose();
      rockMat.dispose();
      isletGeo.dispose();
      isletTopGeo.dispose();
      isletRockMat.dispose();
      isletGrassMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      shockwaveGeo.dispose();
      shockwaves.forEach((sw) => sw.mat.dispose());
      turnHaloGeo.dispose();
      turnHaloMat.dispose();
      ambientGeo.dispose();
      ambientMat.dispose();
      grandFx.dispose();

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
