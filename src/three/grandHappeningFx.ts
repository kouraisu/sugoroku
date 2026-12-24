import * as THREE from 'three';
import { ActiveGrandHappening, GrandHappeningId } from '../game/grandHappenings';

export interface GrandFxCallbacks {
  spawnBurst: (
    x: number,
    y: number,
    z: number,
    hexColor: number,
    count?: number,
    opts?: { secondary?: number; vyBase?: number; speedMax?: number; life?: number },
  ) => void;
  spawnShockwave: (
    x: number,
    y: number,
    z: number,
    hexColor: number,
    maxScale?: number,
    maxLife?: number,
  ) => void;
  spawnFirework: (
    x: number,
    y: number,
    z: number,
    primaryHex: number,
    secondaryHex: number,
  ) => void;
  addShake: (amount: number) => void;
}

export interface GrandFxFrameResult {
  active: boolean;
  progress: number;
  fogHex: number | null;
  fogBlend: number;
  camPos: THREE.Vector3 | null;
  camLook: THREE.Vector3 | null;
}

const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();

/**
 * Manages large-scale, map-visible 3D spectacles and cinematic camera tracks
 * for all 12 stage Grand Happenings directly inside the live Sugoroku scene.
 */
export class GrandHappeningFXController {
  public readonly group = new THREE.Group();
  private disposables: { dispose: () => void }[] = [];
  private current: ActiveGrandHappening | null = null;
  private timer = 0;
  private startWallMs = 0;
  private burstTick = 0;

  // Dynamic effect sub-items rebuilt cleanly per event
  private activeKind: GrandHappeningId | null = null;
  private magmaPlume: THREE.Mesh | null = null;
  private magmaSmokeClouds: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }[] = [];
  private magmaBombs: { mesh: THREE.Mesh; startX: number; startZ: number; endX: number; endZ: number; delay: number; peakY: number; impacted: boolean }[] = [];
  private magmaWaveRing: THREE.Mesh | null = null;
  private magmaPillars: { mesh: THREE.Mesh; delay: number; maxH: number }[] = [];
  private fishSchool: { group: THREE.Group; tail: THREE.Mesh; radius: number; angleOffset: number; yBase: number; speed: number; wobble: number }[] = [];
  private whirlpoolRings: THREE.Mesh[] = [];
  private whirlpoolCore: THREE.Mesh | null = null;
  private blizzardStreaks: { mesh: THREE.Mesh; baseY: number; baseZ: number; xOffset: number; speed: number }[] = [];
  private blizzardRings: THREE.Mesh[] = [];
  private giantSnowball: THREE.Group | null = null;
  private snowballRocks: { mesh: THREE.Mesh; offsetX: number; offsetZ: number; delay: number }[] = [];
  private stormClouds: THREE.Group[] = [];
  private lightningBolts: { mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }[] = [];
  private rainbowGroup: THREE.Group | null = null;
  private updraftRibbons: { mesh: THREE.Mesh; x: number; z: number; phase: number; speed: number }[] = [];
  private fireworkShells: { group: THREE.Group; mats: THREE.MeshBasicMaterial[]; startTime: number; x: number; y: number; z: number; maxR: number; triggered: boolean }[] = [];
  private kobanCoins: { mesh: THREE.Mesh; x: number; z: number; startY: number; speed: number; spin: number }[] = [];
  private kobanBeam: THREE.Mesh | null = null;
  private mikoshiRing: THREE.Group | null = null;
  private mikoshiLanterns: THREE.Group[] = [];
  private tornadoGroup: THREE.Group | null = null;
  private tornadoRings: THREE.Mesh[] = [];

  constructor() {
    this.group.visible = false;
  }

  private clearActiveMeshes() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    while (this.disposables.length > 0) {
      this.disposables.pop()?.dispose();
    }
    this.magmaPlume = null;
    this.magmaSmokeClouds = [];
    this.magmaBombs = [];
    this.magmaWaveRing = null;
    this.magmaPillars = [];
    this.fishSchool = [];
    this.whirlpoolRings = [];
    this.whirlpoolCore = null;
    this.blizzardStreaks = [];
    this.blizzardRings = [];
    this.giantSnowball = null;
    this.snowballRocks = [];
    this.stormClouds = [];
    this.lightningBolts = [];
    this.rainbowGroup = null;
    this.updraftRibbons = [];
    this.fireworkShells = [];
    this.kobanCoins = [];
    this.kobanBeam = null;
    this.mikoshiRing = null;
    this.mikoshiLanterns = [];
    this.tornadoGroup = null;
    this.tornadoRings = [];
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  public start(event: ActiveGrandHappening, callbacks: GrandFxCallbacks) {
    this.clearActiveMeshes();
    this.current = event;
    this.activeKind = event.id;
    this.timer = 0;
    this.startWallMs = performance.now();
    this.burstTick = 0;
    this.group.visible = true;

    switch (event.id) {
      case 'volcano_eruption':
        this.buildVolcanoEruption();
        callbacks.addShake(0.95);
        callbacks.spawnShockwave(0, 1.5, -18, 0xf97316, 18, 1.3);
        break;
      case 'volcano_magma_wave':
        this.buildMagmaWave();
        callbacks.addShake(0.85);
        break;
      case 'ocean_fish_stampede':
        this.buildFishStampede();
        callbacks.spawnShockwave(0, 0.8, 0, 0x22d3ee, 16, 1.1);
        break;
      case 'ocean_maelstrom':
        this.buildOceanMaelstrom();
        callbacks.addShake(0.5);
        break;
      case 'snow_blizzard':
        this.buildSnowBlizzard();
        callbacks.addShake(0.4);
        break;
      case 'snow_giant_snowball':
        this.buildGiantSnowball();
        callbacks.addShake(0.75);
        break;
      case 'cloud_thunderstorm':
        this.buildCloudThunderstorm();
        callbacks.addShake(0.7);
        break;
      case 'cloud_rainbow_updraft':
        this.buildRainbowUpdraft();
        break;
      case 'edo_grand_fireworks':
        this.buildEdoFireworks();
        break;
      case 'edo_koban_storm':
        this.buildEdoKobanStorm();
        break;
      case 'short_mikoshi_parade':
        this.buildMikoshiParade();
        break;
      case 'short_festival_typhoon':
        this.buildFestivalTyphoon();
        callbacks.addShake(0.65);
        break;
    }
  }

  public stop() {
    this.current = null;
    this.activeKind = null;
    this.group.visible = false;
    this.clearActiveMeshes();
  }

  public dispose() {
    this.stop();
  }

  // ---- Builders for all 12 map-scale 3D spectacles ----

  private buildVolcanoEruption() {
    // Rising fiery eruption column emerging upward from the volcano caldera behind the board
    const plumeGeo = this.track(new THREE.CylinderGeometry(2.6, 5.8, 18, 16, 1, true));
    const plumeMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff4500,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.position.set(0, 14, -23);
    this.group.add(plume);
    this.magmaPlume = plume;

    // Billowing ash & fire smoke cloud crown around the crater rim
    const cloudGeo = this.track(new THREE.IcosahedronGeometry(3.8, 1));
    const smokeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x292524,
        emissive: 0x9a3412,
        emissiveIntensity: 0.45,
        roughness: 0.95,
      }),
    );
    const glowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xfacc15,
        emissiveIntensity: 1.2,
        roughness: 0.6,
      }),
    );
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const r = 4.2 + (i % 3) * 2.4;
      const m = new THREE.Mesh(cloudGeo, i % 3 === 0 ? glowMat : smokeMat);
      const bx = Math.cos(ang) * r;
      const by = 22 + (i % 3) * 2.4;
      const bz = -23 + Math.sin(ang) * (r * 0.7);
      m.position.set(bx, by, bz);
      m.scale.setScalar(0.95 + (i % 3) * 0.28);
      this.group.add(m);
      this.magmaSmokeClouds.push({ mesh: m, baseX: bx, baseY: by, baseZ: bz, phase: i * 0.7 });
    }

    const bombGeo = this.track(new THREE.DodecahedronGeometry(1.45, 0));
    const bombMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x450a0a,
        emissive: 0xff5500,
        emissiveIntensity: 2.6,
        roughness: 0.35,
      }),
    );
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(bombGeo, bombMat);
      const ang = (i / 16) * Math.PI * 2 + (i % 3) * 0.4;
      const dist = 10 + (i % 5) * 6.0;
      mesh.position.set(0, 14, -22);
      this.group.add(mesh);
      this.magmaBombs.push({
        mesh,
        startX: (Math.random() - 0.5) * 5,
        startZ: -22 + (Math.random() - 0.5) * 4,
        endX: Math.cos(ang) * dist,
        endZ: Math.sin(ang) * (dist * 0.62) + 2,
        delay: i * 0.14,
        peakY: 18 + (i % 4) * 4.5,
        impacted: false,
      });
    }
  }

  private buildMagmaWave() {
    const ringGeo = this.track(new THREE.TorusGeometry(6, 1.9, 14, 48));
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff4500,
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      }),
    );
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(0, 1.4, 0);
    this.group.add(ring);
    this.magmaWaveRing = ring;

    const pGeo = this.track(new THREE.CylinderGeometry(1.1, 2.2, 1, 10));
    const pMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.82,
        toneMapped: false,
      }),
    );
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const r = 14 + (i % 2) * 10;
      const m = new THREE.Mesh(pGeo, pMat);
      m.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * (r * 0.65));
      m.scale.set(1, 0.1, 1);
      this.group.add(m);
      this.magmaPillars.push({ mesh: m, delay: i * 0.14, maxH: 10 + (i % 3) * 4.5 });
    }
  }

  private buildFishStampede() {
    const palette = [0xff6b35, 0x22d3ee, 0xfacc15, 0xf472b6, 0x38bdf8, 0x34d399];
    const bodyGeo = this.track(new THREE.SphereGeometry(0.95, 10, 8));
    bodyGeo.scale(1.85, 0.78, 0.52);
    const tailGeo = this.track(new THREE.ConeGeometry(0.72, 1.35, 4));
    tailGeo.rotateZ(-Math.PI / 2);
    const finGeo = this.track(new THREE.ConeGeometry(0.38, 0.9, 4));
    const eyeGeo = this.track(new THREE.SphereGeometry(0.18, 6, 6));
    const eyeWhiteMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const pupilGeo = this.track(new THREE.SphereGeometry(0.09, 6, 6));
    const pupilMat = this.track(new THREE.MeshBasicMaterial({ color: 0x0f172a }));

    const mats = palette.map((hex) =>
      this.track(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.15,
        }),
      ),
    );

    for (let i = 0; i < 48; i++) {
      const fg = new THREE.Group();
      const mat = mats[i % mats.length];
      const body = new THREE.Mesh(bodyGeo, mat);
      const tail = new THREE.Mesh(tailGeo, mat);
      tail.position.x = -1.78;
      const dorsal = new THREE.Mesh(finGeo, mat);
      dorsal.position.set(0.05, 0.72, 0);
      dorsal.rotation.z = 0.35;
      const eyeL = new THREE.Mesh(eyeGeo, eyeWhiteMat);
      eyeL.position.set(1.02, 0.16, 0.34);
      const eyeR = new THREE.Mesh(eyeGeo, eyeWhiteMat);
      eyeR.position.set(1.02, 0.16, -0.34);
      const pL = new THREE.Mesh(pupilGeo, pupilMat);
      pL.position.set(1.16, 0.16, 0.38);
      const pR = new THREE.Mesh(pupilGeo, pupilMat);
      pR.position.set(1.16, 0.16, -0.38);
      fg.add(body, tail, dorsal, eyeL, eyeR, pL, pR);
      const scale = 0.8 + (i % 5) * 0.2;
      fg.scale.setScalar(scale);
      this.group.add(fg);

      this.fishSchool.push({
        group: fg,
        tail,
        radius: 9 + (i % 6) * 5.2,
        angleOffset: (i / 48) * Math.PI * 2 * 2,
        yBase: 2.2 + (i % 7) * 1.45,
        speed: 1.55 + (i % 4) * 0.28,
        wobble: i * 0.7,
      });
    }
  }

  private buildOceanMaelstrom() {
    const coreGeo = this.track(new THREE.CylinderGeometry(12, 2.2, 16, 28, 1, true));
    const coreMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x0284c7,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(0, 6, 0);
    this.group.add(core);
    this.whirlpoolCore = core;

    for (let i = 0; i < 6; i++) {
      const r = 4.5 + i * 3.8;
      const ringGeo = this.track(new THREE.TorusGeometry(r, 0.55 + i * 0.08, 10, 42));
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = this.track(
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xe0f2fe : 0x38bdf8,
          transparent: true,
          opacity: 0.82 - i * 0.08,
          toneMapped: false,
        }),
      );
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(0, 0.8 + i * 2.1, 0);
      this.group.add(ring);
      this.whirlpoolRings.push(ring);
    }
  }

  private buildSnowBlizzard() {
    const streakGeo = this.track(new THREE.PlaneGeometry(4.8, 0.42));
    const streakMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    for (let i = 0; i < 110; i++) {
      const mesh = new THREE.Mesh(streakGeo, streakMat);
      const baseY = 1.5 + (i % 10) * 1.9;
      const baseZ = ((i * 7.3) % 52) - 26;
      const xOffset = ((i * 11.9) % 88) - 44;
      mesh.position.set(xOffset, baseY, baseZ);
      mesh.rotation.z = -0.22;
      this.group.add(mesh);
      this.blizzardStreaks.push({
        mesh,
        baseY,
        baseZ,
        xOffset,
        speed: 42 + (i % 5) * 9,
      });
    }

    for (let i = 0; i < 3; i++) {
      const rGeo = this.track(new THREE.TorusGeometry(14 + i * 7, 0.65, 8, 36));
      rGeo.rotateX(Math.PI / 2);
      const rMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.42,
        }),
      );
      const r = new THREE.Mesh(rGeo, rMat);
      r.position.set(0, 4 + i * 4.5, 0);
      this.group.add(r);
      this.blizzardRings.push(r);
    }
  }

  private buildGiantSnowball() {
    const sb = new THREE.Group();
    const sphereGeo = this.track(new THREE.IcosahedronGeometry(5.6, 2));
    const sphereMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xbae6fd,
        emissiveIntensity: 0.35,
        roughness: 0.65,
      }),
    );
    const core = new THREE.Mesh(sphereGeo, sphereMat);
    sb.add(core);

    const bumpGeo = this.track(new THREE.DodecahedronGeometry(2.0, 0));
    const bumpMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.75 }),
    );
    for (let i = 0; i < 10; i++) {
      const bump = new THREE.Mesh(bumpGeo, bumpMat);
      const ang = (i / 10) * Math.PI * 2;
      bump.position.set(
        Math.cos(ang) * 4.6,
        ((i % 3) - 1) * 2.5,
        Math.sin(ang) * 4.6,
      );
      sb.add(bump);
    }
    sb.position.set(-22, 5.6, -1);
    this.group.add(sb);
    this.giantSnowball = sb;

    // Companion tumbling snow boulders trailing behind
    const rockGeo = this.track(new THREE.IcosahedronGeometry(1.75, 1));
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(rockGeo, sphereMat);
      m.position.set(-26, 1.8, -1);
      this.group.add(m);
      this.snowballRocks.push({
        mesh: m,
        offsetX: -(5 + i * 2.6),
        offsetZ: ((i % 5) - 2) * 4.2,
        delay: i * 0.08,
      });
    }
  }

  private buildCloudThunderstorm() {
    const cGeo = this.track(new THREE.SphereGeometry(5.5, 12, 10));
    const cMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0x312e81,
        emissiveIntensity: 0.35,
        roughness: 0.95,
      }),
    );
    for (let i = 0; i < 5; i++) {
      const cg = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(cGeo, cMat);
        puff.position.set((j - 1) * 5.2, j === 1 ? 1.5 : 0, (j % 2) * 2);
        puff.scale.set(1.2, 0.55, 1.0);
        cg.add(puff);
      }
      cg.position.set(-22 + i * 11, 21 + (i % 2) * 2.4, -10 + (i % 3) * 8);
      this.group.add(cg);
      this.stormClouds.push(cg);
    }

    const boltGeo = this.track(new THREE.CylinderGeometry(0.45, 0.16, 22, 6));
    const boltMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.95,
        toneMapped: false,
      }),
    );
    const coords = [
      [-14, -4],
      [-4, 4],
      [6, -6],
      [15, 2],
      [0, -1],
      [-18, 6],
      [12, -8],
    ];
    coords.forEach(([x, z], i) => {
      const m = new THREE.Mesh(boltGeo, boltMat);
      m.position.set(x, 11, z);
      m.visible = false;
      this.group.add(m);
      this.lightningBolts.push({ mesh: m, baseX: x, baseZ: z, phase: i * 0.55 });
    });
  }

  private buildRainbowUpdraft() {
    const rb = new THREE.Group();
    const colors = [0xff4757, 0xffa502, 0xfacc15, 0x2ed573, 0x1e90ff, 0x6366f1, 0xa855f7];
    colors.forEach((hex, idx) => {
      const geo = this.track(new THREE.TorusGeometry(30 - idx * 1.15, 0.72, 10, 48, Math.PI));
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.85,
          toneMapped: false,
        }),
      );
      const band = new THREE.Mesh(geo, mat);
      rb.add(band);
    });
    rb.position.set(0, 0, -6);
    this.group.add(rb);
    this.rainbowGroup = rb;

    const rGeo = this.track(new THREE.BoxGeometry(0.45, 7.5, 0.45));
    const rMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.78,
        toneMapped: false,
      }),
    );
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const rad = 10 + (i % 4) * 5.2;
      const m = new THREE.Mesh(rGeo, rMat);
      this.group.add(m);
      this.updraftRibbons.push({
        mesh: m,
        x: Math.cos(ang) * rad,
        z: Math.sin(ang) * rad * 0.65,
        phase: i * 0.4,
        speed: 14 + (i % 4) * 3,
      });
    }
  }

  private buildEdoFireworks() {
    const specs: { x: number; y: number; z: number; t: number; maxR: number; c1: number; c2: number }[] = [
      { x: -12, y: 15, z: -12, t: 0.15, maxR: 10.5, c1: 0xfacc15, c2: 0xff4757 },
      { x: 10, y: 17, z: -14, t: 0.65, maxR: 12.0, c1: 0x38bdf8, c2: 0xf472b6 },
      { x: 0, y: 20, z: -10, t: 1.25, maxR: 13.5, c1: 0xfde047, c2: 0xffffff },
      { x: -18, y: 14, z: -6, t: 1.9, maxR: 9.8, c1: 0x34d399, c2: 0xfacc15 },
      { x: 16, y: 15, z: -5, t: 2.35, maxR: 10.5, c1: 0xa855f7, c2: 0xf9a8d4 },
      { x: 0, y: 18, z: -14, t: 2.95, maxR: 14.5, c1: 0xfb923c, c2: 0xfef08a },
    ];
    const ringGeo = this.track(new THREE.TorusGeometry(1, 0.16, 8, 28));
    for (const s of specs) {
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);
      const mats: THREE.MeshBasicMaterial[] = [];
      for (let k = 0; k < 3; k++) {
        const m = this.track(
          new THREE.MeshBasicMaterial({
            color: k % 2 === 0 ? s.c1 : s.c2,
            transparent: true,
            opacity: 0,
            toneMapped: false,
          }),
        );
        mats.push(m);
        const mesh = new THREE.Mesh(ringGeo, m);
        mesh.rotation.set(k * 0.85, k * 1.1, 0);
        g.add(mesh);
      }
      g.visible = false;
      this.group.add(g);
      this.fireworkShells.push({
        group: g,
        mats,
        startTime: s.t,
        x: s.x,
        y: s.y,
        z: s.z,
        maxR: s.maxR,
        triggered: false,
      });
    }
  }

  private buildEdoKobanStorm() {
    const beamGeo = this.track(new THREE.CylinderGeometry(3.2, 10.5, 28, 20, 1, true));
    const beamMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 14, -8);
    this.group.add(beam);
    this.kobanBeam = beam;

    const coinGeo = this.track(new THREE.CylinderGeometry(1.1, 1.1, 0.22, 16));
    coinGeo.rotateX(Math.PI / 2);
    coinGeo.scale(0.66, 1.25, 1.0);
    const coinMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 0.75,
        metalness: 0.9,
        roughness: 0.18,
      }),
    );
    for (let i = 0; i < 56; i++) {
      const m = new THREE.Mesh(coinGeo, coinMat);
      const x = ((i * 11.7) % 54) - 27;
      const z = ((i * 7.9) % 34) - 17;
      const startY = 20 + (i % 7) * 4.5;
      m.position.set(x, startY, z);
      this.group.add(m);
      this.kobanCoins.push({
        mesh: m,
        x,
        z,
        startY,
        speed: 14 + (i % 5) * 3.5,
        spin: 4 + (i % 4) * 1.8,
      });
    }
  }

  private buildMikoshiParade() {
    const g = new THREE.Group();
    const ringGeo = this.track(new THREE.TorusGeometry(20, 0.75, 12, 48));
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      }),
    );
    g.add(new THREE.Mesh(ringGeo, ringMat));

    const lGeo = this.track(new THREE.SphereGeometry(1.35, 12, 10));
    lGeo.scale(0.85, 1.25, 0.85);
    const lMatRed = this.track(
      new THREE.MeshBasicMaterial({ color: 0xfb7185, toneMapped: false }),
    );
    const lMatGold = this.track(
      new THREE.MeshBasicMaterial({ color: 0xfef08a, toneMapped: false }),
    );
    for (let i = 0; i < 16; i++) {
      const lg = new THREE.Group();
      const ang = (i / 16) * Math.PI * 2;
      lg.position.set(Math.cos(ang) * 20, 0, Math.sin(ang) * 15);
      lg.add(new THREE.Mesh(lGeo, i % 2 === 0 ? lMatRed : lMatGold));
      g.add(lg);
      this.mikoshiLanterns.push(lg);
    }
    g.position.set(0, 6.5, 0);
    this.group.add(g);
    this.mikoshiRing = g;
  }

  private buildFestivalTyphoon() {
    const tg = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const r = 1.6 + i * 1.15;
      const geo = this.track(new THREE.TorusGeometry(r, 0.48 + i * 0.05, 8, 28));
      geo.rotateX(Math.PI / 2);
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xfacc15 : i % 3 === 1 ? 0x2dd4bf : 0xe0f2fe,
          transparent: true,
          opacity: 0.72 - i * 0.03,
          toneMapped: false,
        }),
      );
      const m = new THREE.Mesh(geo, mat);
      m.position.y = i * 2.15;
      tg.add(m);
      this.tornadoRings.push(m);
    }
    tg.position.set(-28, 0.5, 10);
    this.group.add(tg);
    this.tornadoGroup = tg;
  }

  public update(dt: number, elapsed: number, callbacks: GrandFxCallbacks): GrandFxFrameResult {
    if (!this.current || !this.activeKind) {
      return { active: false, progress: 0, fogHex: null, fogBlend: 0, camPos: null, camLook: null };
    }

    const durSec = Math.max(2.5, this.current.durationMs / 1000);
    const wallSec = Math.max(0, (performance.now() - this.startWallMs) / 1000);
    this.timer = Math.max(this.timer + dt, wallSec);
    this.burstTick += dt;
    const p = Math.min(1, this.timer / durSec);

    // Smooth atmospheric fog tint fade-in / hold / fade-out
    const fogBlend =
      p < 0.14 ? p / 0.14 : p > 0.84 ? Math.max(0, (1 - p) / 0.16) : 1;
    const fogHex = Number.parseInt(this.current.fogHex.replace('#', ''), 16);

    switch (this.activeKind) {
      case 'volcano_eruption': {
        if (this.magmaPlume) {
          const pulse = 0.88 + Math.sin(elapsed * 14) * 0.18;
          this.magmaPlume.scale.set(pulse, 0.85 + Math.sin(p * Math.PI) * 0.45, pulse);
          this.magmaPlume.rotation.y = elapsed * 2.6;
        }
        for (const sc of this.magmaSmokeClouds) {
          sc.mesh.position.set(
            sc.baseX + Math.sin(elapsed * 1.8 + sc.phase) * 1.6,
            sc.baseY + Math.sin(p * Math.PI) * 4.5 + Math.cos(elapsed * 2 + sc.phase) * 0.8,
            sc.baseZ,
          );
          sc.mesh.rotation.y = elapsed * 0.6 + sc.phase;
        }
        for (const b of this.magmaBombs) {
          const bt = Math.max(0, Math.min(1, (this.timer - b.delay) / 1.45));
          if (bt <= 0 || bt >= 1) {
            b.mesh.visible = bt > 0 && bt < 1;
            if (bt >= 1 && !b.impacted) {
              b.impacted = true;
              callbacks.spawnShockwave(b.endX, 0.5, b.endZ, 0xff5500, 6.2, 0.72);
              callbacks.spawnBurst(b.endX, 0.9, b.endZ, 0xff5500, 16, { secondary: 0xfacc15, vyBase: 5.5 });
              callbacks.addShake(0.32);
            }
            continue;
          }
          b.mesh.visible = true;
          b.mesh.position.set(
            THREE.MathUtils.lerp(b.startX, b.endX, bt),
            Math.sin(bt * Math.PI) * b.peakY + 1.0,
            THREE.MathUtils.lerp(b.startZ, b.endZ, bt),
          );
          b.mesh.rotation.set(elapsed * 5, elapsed * 4, 0);
        }
        if (this.burstTick > 0.28) {
          this.burstTick = 0;
          callbacks.spawnBurst(0, 16, -16, 0xff6b00, 18, { secondary: 0xfacc15, vyBase: 6, speedMax: 10 });
        }
        break;
      }
      case 'volcano_magma_wave': {
        if (this.magmaWaveRing) {
          const s = 0.6 + p * 6.8;
          this.magmaWaveRing.scale.set(s, 1.0 + Math.sin(p * Math.PI) * 1.4, s * 0.68);
          (this.magmaWaveRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - p) * 0.92);
        }
        for (const mp of this.magmaPillars) {
          const pt = Math.max(0, Math.min(1, (this.timer - mp.delay) / 1.1));
          const h = Math.sin(pt * Math.PI) * mp.maxH;
          mp.mesh.scale.set(1, Math.max(0.05, h), 1);
          mp.mesh.position.y = h * 0.5;
        }
        if (this.burstTick > 0.32) {
          this.burstTick = 0;
          callbacks.addShake(0.28);
        }
        break;
      }
      case 'ocean_fish_stampede': {
        for (const f of this.fishSchool) {
          const ang = f.angleOffset + elapsed * f.speed;
          f.group.position.set(
            Math.cos(ang) * f.radius,
            f.yBase + Math.sin(elapsed * 3.8 + f.wobble) * 1.35,
            Math.sin(ang) * (f.radius * 0.68),
          );
          f.group.rotation.y = -ang - Math.PI / 2;
          f.tail.rotation.y = Math.sin(elapsed * 16 + f.wobble) * 0.55;
        }
        if (this.burstTick > 0.25) {
          this.burstTick = 0;
          const a = Math.random() * Math.PI * 2;
          callbacks.spawnBurst(Math.cos(a) * 14, 4, Math.sin(a) * 9, 0xfacc15, 10, { secondary: 0x22d3ee, vyBase: 3.5 });
        }
        break;
      }
      case 'ocean_maelstrom': {
        if (this.whirlpoolCore) {
          this.whirlpoolCore.rotation.y = elapsed * 5.2;
          const sc = 0.8 + Math.sin(p * Math.PI) * 0.5;
          this.whirlpoolCore.scale.set(sc, 1, sc);
        }
        this.whirlpoolRings.forEach((r, i) => {
          r.rotation.z = elapsed * (3.5 - i * 0.35);
          r.position.y = 0.8 + i * 2.1 + Math.sin(elapsed * 5 + i) * 0.45;
        });
        break;
      }
      case 'snow_blizzard': {
        for (const s of this.blizzardStreaks) {
          const x = ((s.xOffset + this.timer * s.speed + 44) % 88) - 44;
          s.mesh.position.set(x, s.baseY + Math.sin(elapsed * 5 + s.xOffset) * 0.7, s.baseZ);
        }
        this.blizzardRings.forEach((r, i) => {
          r.rotation.z = elapsed * (1.8 + i * 0.5);
          r.position.x = Math.sin(elapsed * 2 + i) * 5;
        });
        if (this.burstTick > 0.22) {
          this.burstTick = 0;
          callbacks.addShake(0.18);
        }
        break;
      }
      case 'snow_giant_snowball': {
        if (this.giantSnowball) {
          const travel = Math.min(1, p * 1.05);
          const x = THREE.MathUtils.lerp(-24, 26, travel);
          const z = Math.sin(travel * Math.PI * 1.2) * 6.5;
          this.giantSnowball.position.set(x, 5.6 + Math.abs(Math.sin(travel * Math.PI * 6)) * 0.9, z);
          this.giantSnowball.rotation.z = -travel * Math.PI * 7.5;
          if (this.burstTick > 0.16 && travel < 0.96) {
            this.burstTick = 0;
            callbacks.spawnShockwave(x, 0.3, z, 0xe0f2fe, 9.5, 0.65);
            callbacks.spawnBurst(x - 2, 1.8, z, 0xffffff, 14, { secondary: 0xbae6fd, vyBase: 5.5 });
            callbacks.addShake(0.28);
          }
        }
        for (const sr of this.snowballRocks) {
          const travel = Math.max(0, Math.min(1, (p - sr.delay * 0.3) * 1.05));
          const x = THREE.MathUtils.lerp(-28, 24, travel) + sr.offsetX * 0.45;
          sr.mesh.position.set(x, 1.7 + Math.abs(Math.sin(travel * Math.PI * 9 + sr.delay)) * 2.0, sr.offsetZ);
          sr.mesh.rotation.x += dt * 8;
        }
        break;
      }
      case 'cloud_thunderstorm': {
        this.stormClouds.forEach((c, i) => {
          c.position.x = -22 + i * 11 + Math.sin(elapsed * 1.4 + i) * 2.5;
        });
        for (const lb of this.lightningBolts) {
          const wave = Math.sin(elapsed * 11 + lb.phase * 4);
          const show = wave > 0.72;
          lb.mesh.visible = show;
          if (show && Math.random() < 0.35) {
            callbacks.spawnShockwave(lb.baseX, 0.4, lb.baseZ, 0xfacc15, 6.2, 0.52);
            callbacks.addShake(0.35);
          }
        }
        break;
      }
      case 'cloud_rainbow_updraft': {
        if (this.rainbowGroup) {
          const grow = Math.min(1, p * 2.6);
          const s = 0.2 + grow * 0.85;
          this.rainbowGroup.scale.set(s, s, 1);
          this.rainbowGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.14;
        }
        for (const r of this.updraftRibbons) {
          const y = ((this.timer * r.speed + r.phase * 8) % 28) - 2;
          r.mesh.position.set(r.x + Math.sin(elapsed * 4 + r.phase) * 1.8, y, r.z);
        }
        break;
      }
      case 'edo_grand_fireworks': {
        for (const fw of this.fireworkShells) {
          const age = this.timer - fw.startTime;
          if (age < 0) {
            fw.group.visible = false;
            continue;
          }
          if (!fw.triggered) {
            fw.triggered = true;
            callbacks.spawnFirework(fw.x, fw.y, fw.z, 0xfacc15, 0xff4757);
            callbacks.addShake(0.24);
          }
          const fp = Math.min(1, age / 1.45);
          fw.group.visible = fp < 1;
          fw.group.scale.setScalar(0.5 + fp * fw.maxR);
          fw.mats.forEach((m) => {
            m.opacity = Math.max(0, (1 - fp) * 0.92);
          });
        }
        break;
      }
      case 'edo_koban_storm': {
        if (this.kobanBeam) {
          this.kobanBeam.rotation.y = elapsed * 2.2;
          (this.kobanBeam.material as THREE.MeshBasicMaterial).opacity =
            0.18 + Math.sin(elapsed * 5) * 0.1;
        }
        for (const kc of this.kobanCoins) {
          const y = kc.startY - ((this.timer * kc.speed) % 26);
          kc.mesh.position.set(kc.x + Math.sin(elapsed * 3 + kc.x) * 1.2, y < 0.8 ? y + 26 : y, kc.z);
          kc.mesh.rotation.y = elapsed * kc.spin;
          kc.mesh.rotation.x = Math.sin(elapsed * 2 + kc.z) * 0.6;
        }
        if (this.burstTick > 0.28) {
          this.burstTick = 0;
          callbacks.spawnBurst((Math.random() - 0.5) * 26, 2, (Math.random() - 0.5) * 16, 0xfacc15, 10, { vyBase: 4 });
        }
        break;
      }
      case 'short_mikoshi_parade': {
        if (this.mikoshiRing) {
          this.mikoshiRing.rotation.y = elapsed * 1.25;
          this.mikoshiRing.position.y = 6.5 + Math.sin(elapsed * 3.5) * 1.4;
        }
        this.mikoshiLanterns.forEach((lg, i) => {
          lg.position.y = Math.sin(elapsed * 6 + i * 0.8) * 1.4;
        });
        if (this.burstTick > 0.25) {
          this.burstTick = 0;
          callbacks.spawnShockwave(0, 0.5, 0, 0xfacc15, 16, 0.9);
        }
        break;
      }
      case 'short_festival_typhoon': {
        if (this.tornadoGroup) {
          const x = THREE.MathUtils.lerp(-28, 28, p);
          const z = Math.sin(p * Math.PI * 2) * 9;
          this.tornadoGroup.position.set(x, 0.5, z);
          this.tornadoRings.forEach((r, i) => {
            r.rotation.z = elapsed * (7.5 - i * 0.35);
            r.position.x = Math.sin(elapsed * 6 + i * 0.7) * (0.4 + i * 0.28);
          });
          if (this.burstTick > 0.2) {
            this.burstTick = 0;
            callbacks.spawnShockwave(x, 0.4, z, 0x2dd4bf, 7.2, 0.65);
            callbacks.spawnBurst(x, 2, z, 0xfacc15, 12, { secondary: 0x2dd4bf, vyBase: 7 });
            callbacks.addShake(0.22);
          }
        }
        break;
      }
    }

    // Cinematic camera sweep choreography tailored to each happening
    switch (this.current.cameraStyle) {
      case 'caldera_zoom': {
        const ang = -0.3 + p * 0.7;
        _camPos.set(Math.sin(ang) * 34, 24 - Math.sin(p * Math.PI) * 5, 38 - p * 8);
        _camLook.set(0, 6.5, -14);
        break;
      }
      case 'snowball_chase': {
        const travel = Math.min(1, p * 1.05);
        const sbX = THREE.MathUtils.lerp(-24, 26, travel);
        _camPos.set(sbX - 8, 17.5, 29);
        _camLook.set(sbX + 2, 4.6, 0);
        break;
      }
      case 'vortex_orbit': {
        const ang = p * Math.PI * 1.35 - 0.4;
        _camPos.set(Math.sin(ang) * 44, 27 + Math.sin(p * Math.PI) * 6, Math.cos(ang) * 38);
        _camLook.set(0, 2.5, 0);
        break;
      }
      case 'sky_pan': {
        _camPos.set(THREE.MathUtils.lerp(-28, 28, p), 24, 42);
        _camLook.set(0, 8.5, -6);
        break;
      }
      case 'castle_tilt': {
        _camPos.set(Math.sin(p * Math.PI) * 18, 17.5 + p * 4, 44 - p * 6);
        _camLook.set(0, 9.5, -11);
        break;
      }
      case 'island_sweep':
      default: {
        const ang = -0.8 + p * 1.6;
        _camPos.set(Math.sin(ang) * 48, 30, Math.cos(ang) * 40);
        _camLook.set(0, 2.0, 0);
        break;
      }
    }

    return {
      active: true,
      progress: p,
      fogHex,
      fogBlend,
      camPos: _camPos,
      camLook: _camLook,
    };
  }
}
