import * as THREE from 'three';
import { createBuntingTexture } from '../../../three/textures';

export interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  spin: number;
}

export interface BurstPool {
  emit: (pos: THREE.Vector3, colorHex: number, count?: number, speed?: number, gravity?: number) => void;
  update: (dt: number) => void;
}

/**
 * Lightweight pooled 3D sparkle/confetti/ember particle burst system.
 */
export function createBurstPool(
  scene: THREE.Scene,
  track: <T extends { dispose: () => void }>(item: T) => T,
  poolSize = 72,
): BurstPool {
  const geo = track(new THREE.OctahedronGeometry(0.11, 0));
  const pool: BurstParticle[] = [];

  for (let i = 0; i < poolSize; i++) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    scene.add(mesh);
    pool.push({
      mesh,
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.6,
      gravity: 9.5,
      spin: 5,
    });
  }

  let cursor = 0;

  return {
    emit(pos, colorHex, count = 12, speed = 4.2, gravity = 9.5) {
      for (let i = 0; i < count; i++) {
        const p = pool[cursor];
        cursor = (cursor + 1) % pool.length;
        const ang = Math.random() * Math.PI * 2;
        const elev = 0.25 + Math.random() * 0.95;
        const spd = speed * (0.45 + Math.random() * 0.85);
        p.mesh.position.copy(pos);
        p.mesh.scale.setScalar(0.8 + Math.random() * 0.85);
        p.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(colorHex);
        mat.opacity = 1;
        p.mesh.visible = true;
        p.vel.set(Math.cos(ang) * spd, Math.abs(Math.sin(elev)) * spd * 1.15, Math.sin(ang) * spd);
        p.life = 0.42 + Math.random() * 0.36;
        p.maxLife = p.life;
        p.gravity = gravity;
        p.spin = (Math.random() - 0.5) * 14;
      }
    },
    update(dt) {
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
          continue;
        }
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.y += p.spin * 0.7 * dt;
        const t = p.life / p.maxLife;
        p.mesh.scale.setScalar(0.4 + t * 0.95);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = t;
      }
    },
  };
}

export interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

export interface RingPool {
  emit: (pos: THREE.Vector3, colorHex: number, maxScale?: number, yOffset?: number) => void;
  update: (dt: number) => void;
}

/**
 * Expanding flat impact rings for punches, jumps, drum hits, and eliminations.
 */
export function createRingPool(
  scene: THREE.Scene,
  track: <T extends { dispose: () => void }>(item: T) => T,
  poolSize = 14,
): RingPool {
  const geo = track(new THREE.RingGeometry(0.32, 0.48, 28));
  const pool: ShockwaveRing[] = [];
  for (let i = 0; i < poolSize; i++) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    pool.push({ mesh, life: 0, maxLife: 0.4, maxScale: 2.2 });
  }
  let cursor = 0;

  return {
    emit(pos, colorHex, maxScale = 2.4, yOffset = 0.06) {
      const r = pool[cursor];
      cursor = (cursor + 1) % pool.length;
      r.mesh.position.set(pos.x, pos.y + yOffset, pos.z);
      r.mesh.scale.setScalar(0.4);
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.95;
      r.mesh.visible = true;
      r.life = 0.38;
      r.maxLife = 0.38;
      r.maxScale = maxScale;
    },
    update(dt) {
      for (const r of pool) {
        if (r.life <= 0) continue;
        r.life -= dt;
        if (r.life <= 0) {
          r.mesh.visible = false;
          continue;
        }
        const t = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(0.4 + t * r.maxScale);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
      }
    },
  };
}

export interface CameraShake {
  add: (amount: number) => void;
  update: (camera: THREE.Camera, basePos: THREE.Vector3, dt: number) => void;
}

export function createCameraShake(): CameraShake {
  let trauma = 0;
  return {
    add(amount) {
      trauma = Math.min(1, trauma + amount);
    },
    update(camera, basePos, dt) {
      if (trauma > 0.002) {
        const mag = trauma * trauma * 0.36;
        camera.position.set(
          basePos.x + (Math.random() - 0.5) * mag * 2,
          basePos.y + (Math.random() - 0.5) * mag * 1.4,
          basePos.z + (Math.random() - 0.5) * mag,
        );
        trauma = Math.max(0, trauma - dt * 2.8);
      } else {
        camera.position.copy(basePos);
      }
    },
  };
}

/**
 * Adds a row of glowing warm festival lanterns hanging from a curved cord.
 */
export function addLanternString(
  scene: THREE.Scene,
  track: <T extends { dispose: () => void }>(item: T) => T,
  opts: { width: number; y: number; z: number; count?: number; colors?: number[] },
): THREE.Mesh[] {
  const { width, y, z, count = 7, colors = [0xef4444, 0xfef3c7] } = opts;
  const lanternGeo = track(new THREE.SphereGeometry(0.24, 14, 12));
  const capGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10));
  const capMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }));
  const lanterns: THREE.Mesh[] = [];

  // Overhead support wire
  const curvePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const x = -width / 2 + t * width;
    const sag = Math.sin(t * Math.PI) * 0.45;
    curvePts.push(new THREE.Vector3(x, y - sag, z));
  }
  const cordGeo = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 18, 0.025, 6, false));
  const cord = new THREE.Mesh(cordGeo, track(new THREE.MeshBasicMaterial({ color: 0x1e293b })));
  scene.add(cord);

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = -width / 2 + t * width;
    const sag = Math.sin(t * Math.PI) * 0.45;
    const hex = colors[i % colors.length];
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: hex === 0xef4444 ? 0.48 : 0.65,
        roughness: 0.42,
      }),
    );
    const bulb = new THREE.Mesh(lanternGeo, mat);
    bulb.scale.set(0.9, 1.15, 0.9);
    bulb.position.set(x, y - sag - 0.3, z);
    const topCap = new THREE.Mesh(capGeo, capMat);
    topCap.position.y = 0.25;
    const botCap = new THREE.Mesh(capGeo, capMat);
    botCap.position.y = -0.25;
    bulb.add(topCap, botCap);
    scene.add(bulb);
    lanterns.push(bulb);
  }
  return lanterns;
}

/**
 * Adds a festive red-and-white striped bunting valance/skirt panel.
 */
export function addBuntingBanner(
  scene: THREE.Scene,
  track: <T extends { dispose: () => void }>(item: T) => T,
  maxAniso: number,
  opts: { width: number; height: number; x?: number; y: number; z: number },
): THREE.Mesh {
  const tex = track(createBuntingTexture(maxAniso));
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(2, Math.round(opts.width / 2.2)), 1);
  const mesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(opts.width, opts.height, 0.14)),
    track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 })),
  );
  mesh.position.set(opts.x ?? 0, opts.y, opts.z);
  scene.add(mesh);
  return mesh;
}

/**
 * Rich balanced 3-point festival lighting + hemisphere sky/ground fill.
 */
export function addFestivalLighting(
  scene: THREE.Scene,
  opts?: { skyHex?: number; groundHex?: number; keyIntensity?: number; warm?: boolean },
): void {
  const hemi = new THREE.HemisphereLight(
    opts?.skyHex ?? 0xfffbeb,
    opts?.groundHex ?? 0x7c2d12,
    0.82,
  );
  scene.add(hemi);

  const key = new THREE.DirectionalLight(opts?.warm ? 0xffedd5 : 0xffffff, opts?.keyIntensity ?? 1.35);
  key.position.set(5, 11, 7);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
  rim.position.set(-7, 6, -6);
  scene.add(rim);
}
