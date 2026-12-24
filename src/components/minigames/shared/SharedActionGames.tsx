import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS } from '../../../game/boardData';
import { useControlMode } from '../../../game/controlMode';
import { createCharacterPawnGroup } from '../../../three/models';
import {
  createContactShadowTexture,
  createDarumaFaceTexture,
  createStoneWallTexture,
  createWoodBoardTexture,
} from '../../../three/textures';
import { makeInstantButtonHandlers, moveToward1D, moveToward2D } from '../inputFairness';
import { MiniGame3DStage, useMiniGameSfx } from '../MiniGame3DStage';
import { MobileDPad } from '../MobileTouchControls';
import { SharedScoreStrip } from './SharedScoreStrip';
import {
  addBuntingBanner,
  addFestivalLighting,
  addLanternString,
  createBurstPool,
  createCameraShake,
  createRingPool,
} from './sharedSceneFx';
import {
  createSeededRng,
  getSeatUid,
  hasRealOnlinePlayer,
  isRemoteHumanSeat,
  useLiveSync,
} from './LiveSyncContext';
import { getCpuSkillFactor, getParticipantAccent, SharedMiniGameProps } from './sharedTypes';

/* =========================================================
 * 1. トロッコ縦並び分岐サバイバル (SharedTorokkoLuckGame)
 *    岩壁＆ランタンが高速で流れる迫力坑道！全トロッコが縦1列(コンボイ)！
 * ========================================================= */
type TrackOutcome = 'gold' | 'safe' | 'trap';
const TOROKKO_LANE_X = [-2.55, 0, 2.55] as const;
const TOROKKO_LANE_LABELS = ['左ルート', '中央ルート', '右ルート'] as const;
const TOROKKO_MAX_FORKS = 6;
const TOROKKO_FORK_START_Z = -22;

function buildSharedFork(
  round: number,
  rng: () => number = Math.random,
): [TrackOutcome, TrackOutcome, TrackOutcome] {
  const arr: TrackOutcome[] =
    round === 1
      ? ['safe', 'safe', 'trap']
      : round === 2
        ? ['gold', 'safe', 'trap']
        : round === 3
          ? ['gold', 'safe', 'trap']
          : ['gold', 'trap', 'trap'];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return [arr[0], arr[1], arr[2]];
}

export const SharedTorokkoLuckGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();
  const [forkNum, setForkNum] = useState(1);
  const [selectedLane, setSelectedLane] = useState(1);
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const [statuses, setStatuses] = useState<Record<number, 'playing' | 'out' | 'done'>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 'playing'])),
  );
  const [statusMsg, setStatusMsg] = useState('縦並びトロッコで分岐を選べ！ハズレで即脱落！');

  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const aliveRef = useRef<Record<number, boolean>>(
    Object.fromEntries(participants.map((p) => [p.id, true])),
  );
  const lanesRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 1])),
  );
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const finishTimerRef = useRef<number | null>(null);

  const pickHumanLane = (lane: number) => {
    if (humanPlayerId === null || finishedRef.current || !aliveRef.current[humanPlayerId]) return;
    lanesRef.current[humanPlayerId] = lane;
    setSelectedLane(lane);
    sfx.playClick();
    if (liveSync.isOnlineLive) {
      liveSync.publishState({
        score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
        x: lane,
        z: forkNum,
        flag: 1,
        action: 'safe',
        immediate: true,
      });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (humanPlayerId === null) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'Digit1') {
        e.preventDefault();
        pickHumanLane(0);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Digit2') {
        e.preventDefault();
        pickHumanLane(1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Digit3') {
        e.preventDefault();
        pickHumanLane(2);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (finishTimerRef.current !== null) clearTimeout(finishTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId]);

  const humanOut = humanPlayerId !== null && statuses[humanPlayerId] === 'out';

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} statuses={statuses} />

      <div className="flex flex-wrap items-center justify-between gap-2 w-full text-xs font-bold">
        <span className="text-[#0369A1]">分岐 {Math.min(forkNum, TOROKKO_MAX_FORKS)} / {TOROKKO_MAX_FORKS}</span>
        <span className="text-[#1F2421] truncate max-w-[360px]">{statusMsg}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！縦並びトロッコ分岐チャレンジ"
        skyHex={0x0f172a}
        className="h-64 sm:h-72 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 7.1, 13.4);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.8, -1.6);

          scene.fog = new THREE.Fog(0x0f172a, 14, 40);
          scene.add(new THREE.HemisphereLight(0x94a3b8, 0x451a03, 0.85));
          const key = new THREE.DirectionalLight(0xfef3c7, 1.45);
          key.position.set(4, 10, 6);
          scene.add(key);
          const warmBack = new THREE.PointLight(0xf97316, 1.8, 22);
          warmBack.position.set(0, 3.2, -10);
          scene.add(warmBack);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const stoneTex = track(createStoneWallTexture(maxAniso));
          stoneTex.wrapS = THREE.RepeatWrapping;
          stoneTex.wrapT = THREE.RepeatWrapping;
          stoneTex.repeat.set(6, 2);
          const shadowTex = track(createContactShadowTexture());

          const bursts = createBurstPool(scene, track, 84);
          const rings = createRingPool(scene, track, 10);
          const shake = createCameraShake();

          // Cave floor + rocky canyon walls
          const floor = new THREE.Mesh(
            track(new THREE.PlaneGeometry(18, 52)),
            track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92 })),
          );
          floor.rotation.x = -Math.PI / 2;
          floor.position.z = -10;
          scene.add(floor);

          const wallMat = track(new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x64748b, roughness: 0.9 }));
          [-6.4, 6.4].forEach((wx) => {
            const wall = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 9.0, 52)), wallMat);
            wall.position.set(wx, 4.0, -10);
            scene.add(wall);
          });

          // Scrolling mine arches with hanging glowing lanterns!
          const arches: THREE.Group[] = [];
          const beamMat = track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x78350f, roughness: 0.85 }));
          const lanternMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.4 }),
          );
          for (let z = -30; z <= 12; z += 7) {
            const arch = new THREE.Group();
            const postL = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 5.4, 0.45)), beamMat);
            postL.position.set(-5.0, 2.7, 0);
            const postR = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 5.4, 0.45)), beamMat);
            postR.position.set(5.0, 2.7, 0);
            const topBeam = new THREE.Mesh(track(new THREE.BoxGeometry(10.8, 0.5, 0.5)), beamMat);
            topBeam.position.set(0, 5.3, 0);
            const lampL = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 10, 10)), lanternMat);
            lampL.position.set(-4.55, 3.6, 0.25);
            const lampR = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 10, 10)), lanternMat);
            lampR.position.set(4.55, 3.6, 0.25);
            arch.add(postL, postR, topBeam, lampL, lampR);
            arch.position.z = z;
            scene.add(arch);
            arches.push(arch);
          }

          // 3 parallel rail beds with scrolling wooden ties
          const ties: THREE.Mesh[] = [];
          const tieGeo = track(new THREE.BoxGeometry(1.55, 0.08, 0.24));
          const tieMat = track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x92400e, roughness: 0.82 }));
          const railMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }));
          TOROKKO_LANE_X.forEach((lx) => {
            [-0.56, 0.56].forEach((ox) => {
              const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.16, 48)), railMat);
              rail.position.set(lx + ox, 0.08, -10);
              scene.add(rail);
            });
            for (let z = -30; z <= 12; z += 1.5) {
              const t = new THREE.Mesh(tieGeo, tieMat);
              t.position.set(lx, 0.04, z);
              scene.add(t);
              ties.push(t);
            }
          });

          // Fork gate with glowing gem crystals + banners
          const forkGroup = new THREE.Group();
          const gateBanners: THREE.Mesh[] = [];
          const gateGems: THREE.Mesh[] = [];
          TOROKKO_LANE_X.forEach((lx, idx) => {
            const pGeo = track(new THREE.BoxGeometry(0.36, 3.2, 0.36));
            const pMat = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.4 }));
            const pL = new THREE.Mesh(pGeo, pMat);
            pL.position.set(lx - 0.92, 1.6, 0);
            const pR = new THREE.Mesh(pGeo, pMat);
            pR.position.set(lx + 0.92, 1.6, 0);
            const bannerColor = idx === 0 ? 0x38bdf8 : idx === 1 ? 0xf59e0b : 0xfb7185;
            const banner = new THREE.Mesh(
              track(new THREE.BoxGeometry(2.05, 0.62, 0.28)),
              track(
                new THREE.MeshStandardMaterial({
                  color: bannerColor,
                  emissive: bannerColor,
                  emissiveIntensity: 0.28,
                  roughness: 0.4,
                }),
              ),
            );
            banner.position.set(lx, 3.0, 0);
            const gem = new THREE.Mesh(
              track(new THREE.OctahedronGeometry(0.38, 0)),
              track(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.65 })),
            );
            gem.position.set(lx, 1.75, 0);
            gem.visible = false;
            forkGroup.add(pL, pR, banner, gem);
            gateBanners.push(banner);
            gateGems.push(gem);
          });
          forkGroup.position.z = TOROKKO_FORK_START_Z;
          scene.add(forkGroup);

          // Vertical convoy of minecarts (縦並び!) with headlights
          const cartRigs = participants.map((p, idx) => {
            const group = new THREE.Group();
            const accentHex = new THREE.Color(getParticipantAccent(p.characterId)).getHex();
            const body = new THREE.Mesh(
              track(new THREE.BoxGeometry(1.1, 0.62, 1.32)),
              track(new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.35, metalness: 0.28 })),
            );
            body.position.y = 0.44;
            const rim = new THREE.Mesh(
              track(new THREE.BoxGeometry(1.22, 0.14, 1.44)),
              track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.4 })),
            );
            rim.position.y = 0.74;

            // Front headlight glowing forward
            const lamp = new THREE.Mesh(
              track(new THREE.SphereGeometry(0.14, 10, 10)),
              track(new THREE.MeshBasicMaterial({ color: 0xfef9c3 })),
            );
            lamp.position.set(0, 0.56, -0.7);
            const beam = new THREE.Mesh(
              track(new THREE.ConeGeometry(0.65, 2.2, 12, 1, true)),
              track(
                new THREE.MeshBasicMaterial({
                  color: 0xfef08a,
                  transparent: true,
                  opacity: 0.16,
                  side: THREE.DoubleSide,
                  depthWrite: false,
                }),
              ),
            );
            beam.rotation.x = Math.PI / 2;
            beam.position.set(0, 0.42, -1.75);
            group.add(body, rim, lamp, beam);

            const wheelGeo = track(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12));
            const wheelMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8 }));
            [
              [-0.58, 0.2, -0.4],
              [0.58, 0.2, -0.4],
              [-0.58, 0.2, 0.4],
              [0.58, 0.2, 0.4],
            ].forEach(([wx, wy, wz]) => {
              const w = new THREE.Mesh(wheelGeo, wheelMat);
              w.rotation.z = Math.PI / 2;
              w.position.set(wx, wy, wz);
              group.add(w);
            });

            const pawn = createCharacterPawnGroup(
              p.characterId,
              CHARACTERS[p.characterId].color,
              shadowTex,
            );
            pawn.scale.setScalar(0.72);
            pawn.position.set(0, 0.64, 0);
            group.add(pawn);

            if (p.id === humanPlayerId) {
              const halo = new THREE.Mesh(
                track(new THREE.TorusGeometry(0.48, 0.07, 8, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0xfacc15 })),
              );
              halo.rotation.x = Math.PI / 2;
              halo.position.y = 2.02;
              group.add(halo);
            }

            const baseZ = -0.6 + idx * 1.98;
            group.position.set(0, 0, baseZ);
            scene.add(group);
            return { id: p.id, name: p.name, group, baseZ, x: 0, spinOut: 0, beam };
          });

          const forkRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 401) : Math.random;
          const cpuRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 402) : Math.random;
          let forkZ = TOROKKO_FORK_START_Z;
          let curFork = 1;
          let outcomes = buildSharedFork(1, forkRng);
          const pickCpuLanes = () => {
            const skill = getCpuSkillFactor(cpuDifficulty);
            participants.forEach((p) => {
              // NEVER overwrite local human OR remote online friends with CPU AI!
              if (p.id === humanPlayerId || hasRealOnlinePlayer(liveSync, p.id) || !aliveRef.current[p.id]) return;
              const safeIndices = [0, 1, 2].filter((l) => outcomes[l] !== 'trap');
              const goldIdx = [0, 1, 2].find((l) => outcomes[l] === 'gold');
              if (goldIdx !== undefined && cpuRng() < 0.25 * skill) {
                lanesRef.current[p.id] = goldIdx;
              } else if (safeIndices.length > 0 && cpuRng() < 0.56 * skill) {
                lanesRef.current[p.id] = safeIndices[Math.floor(cpuRng() * safeIndices.length)];
              } else {
                lanesRef.current[p.id] = Math.floor(cpuRng() * 3);
              }
            });
          };
          pickCpuLanes();

          const revealColor = (out: TrackOutcome) =>
            out === 'gold' ? 0xfacc15 : out === 'trap' ? 0xef4444 : 0x10b981;

          let revealTimer = 0;

          return {
            onFrame: (dt, elapsed) => {
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (finishedRef.current) return;
              const speed = 8.4 + curFork * 1.15;
              // Dramatic FOV surge as speed ramps up
              const targetFov = 42 + (curFork - 1) * 1.8;
              if (Math.abs(camera.fov - targetFov) > 0.05) {
                camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-3 * dt));
                camera.updateProjectionMatrix();
              }

              ties.forEach((t) => {
                t.position.z += speed * dt;
                if (t.position.z > 12) t.position.z -= 42;
              });
              arches.forEach((a) => {
                a.position.z += speed * dt;
                if (a.position.z > 13) a.position.z -= 42;
              });
              gateGems.forEach((g) => {
                if (g.visible) g.rotation.y += dt * 4;
              });

              if (revealTimer > 0) {
                revealTimer -= dt;
                if (revealTimer <= 0) {
                  gateBanners.forEach((b, idx) => {
                    const base = idx === 0 ? 0x38bdf8 : idx === 1 ? 0xf59e0b : 0xfb7185;
                    const mat = b.material as THREE.MeshStandardMaterial;
                    mat.color.setHex(base);
                    mat.emissive.setHex(base);
                    mat.emissiveIntensity = 0.28;
                  });
                  gateGems.forEach((g) => {
                    g.visible = false;
                  });
                }
              }

              forkZ += speed * dt;
              forkGroup.position.z = forkZ;

              // Mirror real remote human lane selections live!
              if (liveSync.isOnlineLive) {
                participants.forEach((p) => {
                  if (!isRemoteHumanSeat(liveSync, p.id)) return;
                  const uid = getSeatUid(liveSync, p.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (!rs) return;
                  lanesRef.current[p.id] = Math.max(0, Math.min(2, Math.round(rs.x)));
                });
              }

              cartRigs.forEach((rig, idx) => {
                const alive = aliveRef.current[rig.id];
                const targetX = TOROKKO_LANE_X[lanesRef.current[rig.id] ?? 1];
                if (alive) {
                  rig.x = THREE.MathUtils.lerp(rig.x, targetX, 1 - Math.exp(-11 * dt));
                  rig.group.position.set(
                    rig.x,
                    Math.abs(Math.sin(elapsed * 18 + idx)) * 0.06,
                    rig.baseZ,
                  );
                  rig.group.rotation.z = (targetX - rig.x) * -0.18;
                } else {
                  rig.beam.visible = false;
                  rig.spinOut = Math.min(1, rig.spinOut + dt * 2.2);
                  rig.group.position.z += speed * 0.5 * dt;
                  rig.group.position.y = Math.max(-1.8, 0.4 - rig.spinOut * 2.4);
                  rig.group.rotation.z += dt * 5;
                  rig.group.rotation.x += dt * 3.5;
                }
              });

              if (forkZ >= 0.4) {
                gateBanners.forEach((b, lIdx) => {
                  const col = revealColor(outcomes[lIdx]);
                  const mat = b.material as THREE.MeshStandardMaterial;
                  mat.color.setHex(col);
                  mat.emissive.setHex(col);
                  mat.emissiveIntensity = 0.9;
                  gateGems[lIdx].visible = true;
                  (gateGems[lIdx].material as THREE.MeshStandardMaterial).color.setHex(col);
                  (gateGems[lIdx].material as THREE.MeshStandardMaterial).emissive.setHex(col);
                });
                revealTimer = 0.7;

                const nextScores = { ...scoresRef.current };
                const nextStatuses: Record<number, 'playing' | 'out' | 'done'> = {};
                let anyAlive = false;
                let anyHumanHurt = false;
                let anyHumanGold = false;

                participants.forEach((p, idx) => {
                  if (!aliveRef.current[p.id]) {
                    nextStatuses[p.id] = 'out';
                    return;
                  }
                  const rig = cartRigs[idx];
                  const lane = lanesRef.current[p.id] ?? 1;
                  const out = outcomes[lane];
                  const fxPos = new THREE.Vector3(rig.x, 1.0, rig.baseZ);
                  if (out === 'trap') {
                    aliveRef.current[p.id] = false;
                    nextStatuses[p.id] = 'out';
                    bursts.emit(fxPos, 0xef4444, 18, 5.5);
                    bursts.emit(fxPos, 0xf97316, 12, 4.2);
                    rings.emit(fxPos, 0xef4444, 3.0, -0.7);
                    shake.add(p.id === humanPlayerId ? 0.95 : 0.42);
                    if (p.id === humanPlayerId) anyHumanHurt = true;
                  } else {
                    const gain = out === 'gold' ? 40 : 20;
                    nextScores[p.id] = (nextScores[p.id] ?? 0) + gain;
                    nextStatuses[p.id] = 'playing';
                    anyAlive = true;
                    bursts.emit(fxPos, out === 'gold' ? 0xfacc15 : 0x34d399, out === 'gold' ? 16 : 8, 4.4);
                    rings.emit(fxPos, out === 'gold' ? 0xfacc15 : 0x10b981, 2.2, -0.7);
                    if (p.id === humanPlayerId && out === 'gold') anyHumanGold = true;
                  }
                });

                scoresRef.current = nextScores;
                setScores(nextScores);
                setStatuses(nextStatuses);

                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: lanesRef.current[humanPlayerId] ?? 1,
                    z: curFork,
                    flag: aliveRef.current[humanPlayerId] ? 1 : 2,
                    action: aliveRef.current[humanPlayerId] ? (anyHumanGold ? 'gold' : 'safe') : 'out',
                    immediate: true,
                  });
                }

                if (anyHumanHurt) {
                  sfx.playFail();
                  setStatusMsg('落石直撃！！脱落… 残りのトロッコを観戦中！');
                } else if (anyHumanGold) {
                  sfx.playSuccess();
                  setStatusMsg('黄金レール突破！！ +40点！！');
                } else if (anyAlive) {
                  sfx.playClick();
                  setStatusMsg(`分岐${curFork}突破！スピードアップ！！`);
                }

                if (!anyAlive || curFork >= TOROKKO_MAX_FORKS) {
                  finishedRef.current = true;
                  if (anyAlive) sfx.playSuccess();
                  const doneStatuses: Record<number, 'playing' | 'out' | 'done'> = {};
                  participants.forEach((p) => {
                    doneStatuses[p.id] = aliveRef.current[p.id] ? 'done' : 'out';
                  });
                  setStatuses(doneStatuses);
                  setStatusMsg(anyAlive ? '全分岐完走！フィニッシュ！！' : '全員脱落！結果発表へ！');
                  finishTimerRef.current = window.setTimeout(() => {
                    finishRef.current(scoresRef.current);
                  }, 950);
                  return;
                }

                curFork += 1;
                setForkNum(curFork);
                forkZ = TOROKKO_FORK_START_Z;
                outcomes = buildSharedFork(curFork, forkRng);
                pickCpuLanes();
              }
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        <div className="grid grid-cols-3 gap-2 w-full max-w-md touch-none select-none">
          {TOROKKO_LANE_LABELS.map((label, idx) => (
            <button
              key={label}
              type="button"
              disabled={humanOut}
              onPointerDown={(e) => {
                e.preventDefault();
                pickHumanLane(idx);
              }}
              className={`rounded-xl border-2 py-3 px-2 text-center font-black transition-all disabled:opacity-45 touch-none ${
                selectedLane === idx
                  ? 'border-[#0284C7] bg-[#E0F2FE] text-[#0369A1] ring-2 ring-[#FACC15]'
                  : 'border-[#CBD5E1] bg-white text-[#1E293B] hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="text-sm">{label}</div>
              <div className="text-[10px] font-bold text-[#64748B]">
                {isMobileMode ? 'タップ選択' : idx === 0 ? '← / 1キー' : idx === 1 ? '↑ / 2キー' : '→ / 3キー'}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* =========================================================
 * 2. プレイヤー操作型モグラ/タヌキ叩き (SharedWhackTanukiGame)
 *    提灯＆紅白幕の縁日屋台で全員が走り回って同じタヌキを取り合う！
 * ========================================================= */
const SHARED_WHACK_DURATION = 16.0;
const HOLE_X = [-2.4, 0, 2.4] as const;
const HOLE_Z = [-2.0, 0, 2.0] as const;

export const SharedWhackTanukiGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();
  const [timeLeft, setTimeLeft] = useState(SHARED_WHACK_DURATION);
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const [hint, setHint] = useState('キャラを動かしてタヌキ(+15)・金キツネ(+35)を叩け！爆弾(-15)に注意！');

  const keysRef = useRef<Set<string>>(new Set());
  const swingReqRef = useRef(false);
  const pointerTargetRef = useRef<{ x: number; z: number } | null>(null);
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const lastPcWhackBtnRef = useRef(-Infinity);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        pointerTargetRef.current = null;
        keysRef.current.add(e.code);
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        swingReqRef.current = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />

      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#475569] truncate max-w-[360px]">{hint}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！キャラ操作モグラ・タヌキ叩き"
        skyHex={0x451a03}
        className="h-64 sm:h-72 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 7.6, 7.3);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.25, 0.2);

          addFestivalLighting(scene, { skyHex: 0xfef3c7, groundHex: 0x451a03, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 12);
          const shake = createCameraShake();

          // Festival bunting backdrop & glowing lantern string
          addBuntingBanner(scene, track, maxAniso, { width: 10.6, height: 1.15, y: 2.35, z: -4.1 });
          addBuntingBanner(scene, track, maxAniso, { width: 8.6, height: 0.72, y: -0.58, z: 3.68 });
          const lanterns = addLanternString(scene, track, { width: 10.2, y: 3.35, z: -3.55, count: 7 });

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const board = new THREE.Mesh(
            track(new THREE.BoxGeometry(8.5, 0.48, 7.4)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xe6b87d, roughness: 0.68 })),
          );
          board.position.y = -0.24;
          scene.add(board);

          // Decorative corner posts
          const postGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 3.6, 12));
          const postMat = track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.45 }));
          [
            [-4.1, -3.55],
            [4.1, -3.55],
          ].forEach(([px, pz]) => {
            const post = new THREE.Mesh(postGeo, postMat);
            post.position.set(px, 1.8, pz);
            scene.add(post);
          });

          // 3x3 holes + expressive tanuki / gold kitsune / bomb!
          const snoutMat = track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 }));
          const eyeMat = track(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
          const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 }));

          const slots = Array.from({ length: 9 }).map((_, idx) => {
            const col = idx % 3;
            const row = Math.floor(idx / 3);
            const x = HOLE_X[col];
            const z = HOLE_Z[row];

            const rim = new THREE.Mesh(
              track(new THREE.TorusGeometry(0.68, 0.12, 10, 24)),
              track(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65 })),
            );
            rim.rotation.x = Math.PI / 2;
            rim.position.set(x, 0.04, z);
            scene.add(rim);

            const hole = new THREE.Mesh(
              track(new THREE.CircleGeometry(0.63, 24)),
              track(new THREE.MeshBasicMaterial({ color: 0x0c0a09 })),
            );
            hole.rotation.x = -Math.PI / 2;
            hole.position.set(x, 0.015, z);
            scene.add(hole);

            const moleGroup = new THREE.Group();
            const bodyMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.5 }));
            const body = new THREE.Mesh(track(new THREE.SphereGeometry(0.46, 16, 14)), bodyMat);
            body.scale.set(1, 1.12, 1);
            body.position.y = 0.28;

            const earGeo = track(new THREE.ConeGeometry(0.15, 0.3, 8));
            const earL = new THREE.Mesh(earGeo, bodyMat);
            earL.position.set(-0.24, 0.76, 0);
            earL.rotation.z = 0.28;
            const earR = new THREE.Mesh(earGeo, bodyMat);
            earR.position.set(0.24, 0.76, 0);
            earR.rotation.z = -0.28;

            // Cute face + leaf hat
            const snout = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 10, 10)), snoutMat);
            snout.position.set(0, 0.32, 0.4);
            const eyeL = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 8, 8)), eyeMat);
            eyeL.position.set(-0.15, 0.44, 0.38);
            const eyeR = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 8, 8)), eyeMat);
            eyeR.position.set(0.15, 0.44, 0.38);
            const leaf = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.26, 6)), leafMat);
            leaf.position.set(0, 0.84, 0.05);
            leaf.rotation.x = 0.35;

            // Bomb fuse spark
            const fuseMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
            const fuse = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 10, 10)), fuseMat);
            fuse.position.set(0, 0.92, 0);
            fuse.visible = false;

            // Golden halo for gold kitsune
            const goldAura = new THREE.Mesh(
              track(new THREE.TorusGeometry(0.62, 0.05, 8, 24)),
              track(new THREE.MeshBasicMaterial({ color: 0xfef08a })),
            );
            goldAura.rotation.x = Math.PI / 2;
            goldAura.position.y = 0.45;
            goldAura.visible = false;

            moleGroup.add(body, earL, earR, snout, eyeL, eyeR, leaf, fuse, goldAura);
            moleGroup.position.set(x, -0.95, z);
            scene.add(moleGroup);

            return {
              idx,
              x,
              z,
              up: false,
              kind: 'tanuki' as 'tanuki' | 'gold' | 'bomb',
              timer: 0,
              height: 0,
              moleGroup,
              bodyMat,
              earL,
              earR,
              leaf,
              snout,
              fuse,
              goldAura,
            };
          });

          const targetHalo = new THREE.Mesh(
            track(new THREE.RingGeometry(0.76, 0.95, 28)),
            track(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })),
          );
          targetHalo.rotation.x = -Math.PI / 2;
          targetHalo.position.y = 0.05;
          targetHalo.visible = humanPlayerId !== null;
          scene.add(targetHalo);

          const startOffsets = [
            [-3.2, 2.7],
            [3.2, 2.7],
            [-3.2, -2.5],
            [3.2, -2.5],
          ];
          const runners = participants.map((p, idx) => {
            const group = new THREE.Group();
            const pawn = createCharacterPawnGroup(
              p.characterId,
              CHARACTERS[p.characterId].color,
              shadowTex,
            );
            pawn.scale.setScalar(0.74);
            group.add(pawn);

            const malletPivot = new THREE.Group();
            malletPivot.position.set(0.42, 0.72, 0.12);
            const handle = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.055, 0.055, 0.82, 8)),
              track(new THREE.MeshStandardMaterial({ color: 0xf59e0b })),
            );
            handle.position.y = 0.36;
            const head = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.22, 0.22, 0.48, 14)),
              track(
                new THREE.MeshStandardMaterial({
                  color: new THREE.Color(getParticipantAccent(p.characterId)).getHex(),
                  roughness: 0.35,
                }),
              ),
            );
            head.rotation.z = Math.PI / 2;
            head.position.set(0, 0.76, 0.14);
            malletPivot.add(handle, head);
            group.add(malletPivot);

            if (p.id === humanPlayerId) {
              const ring = new THREE.Mesh(
                track(new THREE.RingGeometry(0.56, 0.74, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })),
              );
              ring.rotation.x = -Math.PI / 2;
              ring.position.y = 0.04;
              group.add(ring);
            }

            const [sx, sz] = startOffsets[idx % startOffsets.length];
            group.position.set(sx, 0, sz);
            scene.add(group);
            return {
              id: p.id,
              x: sx,
              z: sz,
              malletPivot,
              swingAnim: 0,
              aiCooldown: 0.3 + Math.random() * 0.4,
              targetIdx: -1,
            };
          });

          const raycaster = new THREE.Raycaster();
          const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          const hitPt = new THREE.Vector3();
          const skill = getCpuSkillFactor(cpuDifficulty);
          const moleRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 502) : Math.random;
          const aiRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 503) : Math.random;
          const remoteSeqSeen: Record<string, number> = {};
          let elapsedSec = 0;
          let spawnTimer = 0.35;
          let lastUiSec = SHARED_WHACK_DURATION;
          let lastPublish = 0;

          const tryWhackNearest = (runner: (typeof runners)[number], isHuman: boolean) => {
            runner.swingAnim = 1.0;
            rings.emit(new THREE.Vector3(runner.x, 0, runner.z), 0xfef08a, 1.8, 0.07);
            let best: (typeof slots)[number] | null = null;
            let bestDist = 1.72;
            for (const s of slots) {
              const d = Math.hypot(s.x - runner.x, s.z - runner.z);
              if (d < bestDist && s.up && s.height > 0.25) {
                bestDist = d;
                best = s;
              }
            }
            if (!best) return;
            const delta = best.kind === 'gold' ? 35 : best.kind === 'bomb' ? -15 : 15;
            const fxPos = new THREE.Vector3(best.x, 0.5, best.z);
            best.up = false;
            best.height = 0;
            scoresRef.current[runner.id] = Math.max(0, (scoresRef.current[runner.id] ?? 0) + delta);
            setScores({ ...scoresRef.current });

            if (best.kind === 'gold') {
              bursts.emit(fxPos, 0xfacc15, 22, 5.2);
              rings.emit(fxPos, 0xfacc15, 3.0, -0.4);
              shake.add(isHuman ? 0.55 : 0.2);
            } else if (best.kind === 'bomb') {
              bursts.emit(fxPos, 0xef4444, 24, 5.8);
              bursts.emit(fxPos, 0xf97316, 14, 4.4);
              rings.emit(fxPos, 0xef4444, 3.2, -0.4);
              shake.add(isHuman ? 0.95 : 0.3);
            } else {
              bursts.emit(fxPos, 0x38bdf8, 12, 4.0);
              rings.emit(fxPos, 0xfbbf24, 2.2, -0.4);
              if (isHuman) shake.add(0.28);
            }

            if (isHuman) {
              if (best.kind === 'gold') {
                sfx.playSuccess();
                setHint('金キツネ撃破！！ +35点！');
              } else if (best.kind === 'bomb') {
                sfx.playMinus();
                setHint('爆弾タヌキ爆発！ -15点！');
              } else {
                sfx.playClick();
                setHint('タヌキヒット！ +15点！');
              }
            }
          };

          return {
            onPointerDown: (ndcX, ndcY, cam) => {
              if (humanPlayerId === null) return;
              raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), cam);
              if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
                pointerTargetRef.current = {
                  x: THREE.MathUtils.clamp(hitPt.x, -3.55, 3.55),
                  z: THREE.MathUtils.clamp(hitPt.z, -2.95, 3.0),
                };
                const h = runners.find((r) => r.id === humanPlayerId);
                if (h && Math.hypot(h.x - hitPt.x, h.z - hitPt.z) < 1.6) {
                  swingReqRef.current = true;
                }
              }
            },
            onFrame: (dt, elapsed) => {
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);
              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.2 + i * 0.9) * 0.1;
              });

              if (finishedRef.current) return;
              elapsedSec += dt;
              const rem = Math.max(0, SHARED_WHACK_DURATION - elapsedSec);
              if (Math.abs(rem - lastUiSec) >= 0.1 || rem <= 0) {
                lastUiSec = rem;
                setTimeLeft(rem);
              }

              spawnTimer -= dt;
              if (spawnTimer <= 0) {
                const hidden = slots.filter((s) => !s.up);
                if (hidden.length > 0) {
                  const chosen = hidden[Math.floor(moleRng() * hidden.length)];
                  const r = moleRng();
                  chosen.kind = r < 0.22 ? 'gold' : r < 0.44 ? 'bomb' : 'tanuki';
                  chosen.up = true;
                  chosen.timer = chosen.kind === 'gold' ? 1.6 : 2.15;
                  chosen.bodyMat.color.setHex(
                    chosen.kind === 'gold' ? 0xfacc15 : chosen.kind === 'bomb' ? 0x1e293b : 0x92400e,
                  );
                  chosen.bodyMat.emissive.setHex(chosen.kind === 'gold' ? 0xd97706 : 0x000000);
                  chosen.bodyMat.emissiveIntensity = chosen.kind === 'gold' ? 0.45 : 0;
                  chosen.earL.visible = chosen.kind !== 'bomb';
                  chosen.earR.visible = chosen.kind !== 'bomb';
                  chosen.leaf.visible = chosen.kind === 'tanuki';
                  chosen.snout.visible = chosen.kind !== 'bomb';
                  chosen.fuse.visible = chosen.kind === 'bomb';
                  chosen.goldAura.visible = chosen.kind === 'gold';
                }
                spawnTimer = Math.max(0.32, 0.72 - elapsedSec * 0.02);
              }

              slots.forEach((s) => {
                if (s.up) {
                  s.timer -= dt;
                  s.height = THREE.MathUtils.lerp(s.height, 1, 1 - Math.exp(-15 * dt));
                  if (s.kind === 'bomb') {
                    s.fuse.scale.setScalar(0.85 + Math.sin(elapsed * 22) * 0.35);
                  } else if (s.kind === 'gold') {
                    s.goldAura.rotation.z += dt * 4;
                  }
                  if (s.timer <= 0) s.up = false;
                } else {
                  s.height = THREE.MathUtils.lerp(s.height, 0, 1 - Math.exp(-12 * dt));
                }
                s.moleGroup.position.y = -0.95 + s.height * 1.1;
              });

              let localSwungNow = false;
              runners.forEach((r) => {
                const isHuman = r.id === humanPlayerId;
                const isRemote = isRemoteHumanSeat(liveSync, r.id);
                if (isHuman) {
                  let ix = 0;
                  let iz = 0;
                  if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) ix -= 1;
                  if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) ix += 1;
                  if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) iz -= 1;
                  if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) iz += 1;
                  if (ix !== 0 || iz !== 0) {
                    const len = Math.hypot(ix, iz);
                    r.x = THREE.MathUtils.clamp(r.x + (ix / len) * 5.8 * dt, -3.55, 3.55);
                    r.z = THREE.MathUtils.clamp(r.z + (iz / len) * 5.8 * dt, -2.95, 3.0);
                    r.malletPivot.parent!.rotation.y = Math.atan2(ix, iz);
                  } else if (pointerTargetRef.current) {
                    const dx = pointerTargetRef.current.x - r.x;
                    const dz = pointerTargetRef.current.z - r.z;
                    const d = Math.hypot(dx, dz);
                    if (d > 0.12) {
                      const step = Math.min(d, 6.0 * dt);
                      r.x += (dx / d) * step;
                      r.z += (dz / d) * step;
                      r.malletPivot.parent!.rotation.y = Math.atan2(dx, dz);
                    } else {
                      pointerTargetRef.current = null;
                    }
                  }
                  if (swingReqRef.current) {
                    swingReqRef.current = false;
                    localSwungNow = true;
                    tryWhackNearest(r, true);
                  }

                  let near = slots[0];
                  let nearD = Infinity;
                  for (const s of slots) {
                    const d = Math.hypot(s.x - r.x, s.z - r.z);
                    if (d < nearD) {
                      nearD = d;
                      near = s;
                    }
                  }
                  targetHalo.position.set(near.x, 0.05, near.z);
                  targetHalo.visible = nearD < 1.9;
                  targetHalo.scale.setScalar(0.95 + Math.sin(elapsed * 8) * 0.06);
                } else if (isRemote) {
                  // Mirror real remote friend movement & hammer swings — NEVER run CPU AI!
                  const uid = getSeatUid(liveSync, r.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (rs) {
                    const prevX = r.x;
                    const prevZ = r.z;
                    r.x = THREE.MathUtils.lerp(r.x, THREE.MathUtils.clamp(rs.x, -3.55, 3.55), 1 - Math.exp(-12 * dt));
                    r.z = THREE.MathUtils.lerp(r.z, THREE.MathUtils.clamp(rs.z, -2.95, 3.0), 1 - Math.exp(-12 * dt));
                    const mvx = r.x - prevX;
                    const mvz = r.z - prevZ;
                    if (Math.hypot(mvx, mvz) > 0.005) {
                      r.malletPivot.parent!.rotation.y = Math.atan2(mvx, mvz);
                    }
                    if (scoresRef.current[r.id] !== rs.score) {
                      scoresRef.current[r.id] = Math.max(0, Math.min(2000, rs.score));
                      setScores({ ...scoresRef.current });
                    }
                    if (rs.flag === 2 && rs.seq !== (remoteSeqSeen[uid] ?? 0)) {
                      remoteSeqSeen[uid] = rs.seq;
                      r.swingAnim = 1.0;
                      rings.emit(new THREE.Vector3(r.x, 0, r.z), 0xfef08a, 1.8, 0.07);
                      for (const s of slots) {
                        if (s.up && s.height > 0.25 && Math.hypot(s.x - r.x, s.z - r.z) < 1.9) {
                          s.up = false;
                          s.height = 0;
                          bursts.emit(new THREE.Vector3(s.x, 0.5, s.z), s.kind === 'bomb' ? 0xef4444 : 0xfacc15, 14, 4.4);
                          break;
                        }
                      }
                    }
                  }
                } else {
                  r.aiCooldown -= dt;
                  const rIdx = runners.indexOf(r);
                  const speedVar = 0.88 + ((rIdx * 17) % 10) * 0.028;
                  const claimed = new Set(
                    runners.filter((other) => other.id !== r.id && other.id !== humanPlayerId && !isRemoteHumanSeat(liveSync, other.id) && other.targetIdx >= 0).map((o) => o.targetIdx),
                  );
                  const activeMoles = slots.filter(
                    (s) => s.up && s.height > 0.25 && (s.kind !== 'bomb' || aiRng() < 0.06),
                  );
                  if (activeMoles.length > 0) {
                    let chosen = slots[r.targetIdx];
                    if (!chosen || !chosen.up || (chosen.kind === 'bomb' && aiRng() < 0.9)) {
                      let bestScore = -Infinity;
                      for (const m of activeMoles) {
                        const d = Math.hypot(m.x - r.x, m.z - r.z);
                        const claimPenalty = claimed.has(m.idx) ? 4.5 : 0;
                        const goldBonus = m.kind === 'gold' ? 2.4 : 0;
                        const sc = goldBonus - d - claimPenalty + aiRng() * 0.8;
                        if (sc > bestScore) {
                          bestScore = sc;
                          chosen = m;
                        }
                      }
                      r.targetIdx = chosen.idx;
                    }
                    const dx = chosen.x - r.x;
                    const dz = chosen.z - r.z;
                    const d = Math.hypot(dx, dz);
                    if (d > 0.72) {
                      const moveSpd = 3.25 * skill * speedVar;
                      r.x += (dx / d) * Math.min(d, moveSpd * dt);
                      r.z += (dz / d) * Math.min(d, moveSpd * dt);
                      r.malletPivot.parent!.rotation.y = Math.atan2(dx, dz);
                    } else if (r.aiCooldown <= 0) {
                      tryWhackNearest(r, false);
                      r.targetIdx = -1;
                      r.aiCooldown = Math.max(0.32, 0.72 / skill) + aiRng() * 0.28;
                    }
                  }
                  // Pairwise separation force so AI runners never stand on top of each other
                  for (const other of runners) {
                    if (other.id === r.id) continue;
                    const sx = r.x - other.x;
                    const sz = r.z - other.z;
                    const sd = Math.hypot(sx, sz);
                    if (sd > 0.001 && sd < 1.18) {
                      const push = (1.18 - sd) * 3.8 * dt;
                      r.x = THREE.MathUtils.clamp(r.x + (sx / sd) * push, -3.55, 3.55);
                      r.z = THREE.MathUtils.clamp(r.z + (sz / sd) * push, -2.95, 3.0);
                    }
                  }
                }

                r.malletPivot.parent!.position.set(r.x, 0, r.z);
                if (r.swingAnim > 0) {
                  r.swingAnim = Math.max(0, r.swingAnim - dt * 5.8);
                  r.malletPivot.rotation.x = Math.sin(r.swingAnim * Math.PI) * 1.25;
                } else {
                  r.malletPivot.rotation.x = 0;
                }
              });

              if (liveSync.isOnlineLive && humanPlayerId !== null && (localSwungNow || elapsedSec - lastPublish >= 0.26)) {
                lastPublish = elapsedSec;
                const me = runners.find((r) => r.id === humanPlayerId);
                if (me) {
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: me.x,
                    z: me.z,
                    flag: localSwungNow ? 2 : 1,
                    action: localSwungNow ? 'hit' : 'move',
                    immediate: localSwungNow,
                  });
                }
              }

              if (rem <= 0) {
                finishedRef.current = true;
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  const me = runners.find((r) => r.id === humanPlayerId);
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: me?.x ?? 0,
                    z: me?.z ?? 0,
                    flag: 3,
                    action: 'goal',
                    immediate: true,
                  });
                }
                sfx.playSuccess();
                finishRef.current(scoresRef.current);
              }
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        isMobileMode ? (
          <div className="flex items-center justify-center gap-5 w-full max-w-md mx-auto pt-1 touch-none select-none">
            <MobileDPad keysRef={keysRef} fourWay label="移動パッド" />
            <button
              type="button"
              data-testid="shared-whack-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                swingReqRef.current = true;
              }}
              className="h-24 w-28 shrink-0 rounded-2xl border-2 border-[#991B1B] bg-[#D9381E] font-display text-lg font-black text-white shadow-md active:scale-95 active:bg-[#B91C1C] touch-none select-none"
            >
              叩く！
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="shared-whack-btn"
              {...makeInstantButtonHandlers(() => {
                swingReqRef.current = true;
              }, lastPcWhackBtnRef)}
              className="rounded-xl bg-[#D9381E] px-6 py-2.5 font-display text-sm font-black text-white shadow hover:bg-[#B91C1C] cursor-pointer touch-none select-none"
            >
              叩く！(Space)
            </button>
            <span className="text-xs font-bold text-[#57605A]">
              WASD / 矢印キー（またはステージクリック）で移動して、一番近い穴を叩く！
            </span>
          </div>
        )
      )}
    </div>
  );
};

/* =========================================================
 * 3. 大縄跳び！みんな並んでジャンプ！ (SharedRopeJumpGame)
 *    紅白幕＆提灯の晴れ舞台！砂埃＆紙吹雪バースト演出付き！
 * ========================================================= */
const SHARED_ROPE_MAX = 25;

export const SharedRopeJumpGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const [statuses, setStatuses] = useState<Record<number, 'playing' | 'out' | 'done'>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 'playing'])),
  );
  const [cycleNum, setCycleNum] = useState(0);
  const [statusMsg, setStatusMsg] = useState('全員並んで大縄跳び！引っかかったら即脱落！');

  const jumpReqRef = useRef(false);
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const aliveRef = useRef<Record<number, boolean>>(
    Object.fromEntries(participants.map((p) => [p.id, true])),
  );
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const finishTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') && !e.repeat) {
        e.preventDefault();
        jumpReqRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (finishTimerRef.current !== null) clearTimeout(finishTimerRef.current);
    };
  }, []);

  const humanOut = humanPlayerId !== null && statuses[humanPlayerId] === 'out';

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} statuses={statuses} />

      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="text-[#0369A1]">回数 {cycleNum} / {SHARED_ROPE_MAX}</span>
        <span className="text-[#1F2421] truncate max-w-[360px]">{statusMsg}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！並んで大縄跳び"
        skyHex={0x7dd3fc}
        className="h-64 sm:h-72 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 3.8, 10.6);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.15, 0);

          addFestivalLighting(scene, { skyHex: 0xe0f2fe, groundHex: 0x3f6212, keyIntensity: 1.4 });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          // Grass festival field
          const grass = new THREE.Mesh(
            track(new THREE.PlaneGeometry(34, 24)),
            track(new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.92 })),
          );
          grass.rotation.x = -Math.PI / 2;
          grass.position.y = -0.58;
          scene.add(grass);

          // Wooden stage + red-and-white bunting skirt + lantern arch
          const stage = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.8, 0.56, 4.8)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xffe4b5, roughness: 0.68 })),
          );
          stage.position.y = -0.28;
          scene.add(stage);
          addBuntingBanner(scene, track, maxAniso, { width: 10.9, height: 0.55, y: -0.32, z: 2.42 });
          const lanterns = addLanternString(scene, track, { width: 9.6, y: 3.45, z: -2.0, count: 7 });

          // Ornate rope poles with spinning golden finials
          const poleGeo = track(new THREE.CylinderGeometry(0.16, 0.19, 3.1, 14));
          const poleMat = track(new THREE.MeshStandardMaterial({ color: 0xd9381e, roughness: 0.4 }));
          const finialGeo = track(new THREE.SphereGeometry(0.24, 14, 12));
          const finialMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.22 }));
          [-4.65, 4.65].forEach((px) => {
            const pole = new THREE.Mesh(poleGeo, poleMat);
            pole.position.set(px, 1.55, 0);
            const finial = new THREE.Mesh(finialGeo, finialMat);
            finial.position.set(px, 3.2, 0);
            scene.add(pole, finial);
          });

          // Glowing braided jump rope
          const ROPE_SEGS = 28;
          const ropeGeo = track(new THREE.SphereGeometry(0.13, 10, 10));
          const ropeMatGold = track(
            new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.65 }),
          );
          const ropeMatRed = track(
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.45 }),
          );
          const ropeDots = Array.from({ length: ROPE_SEGS + 1 }).map((_, idx) => {
            const m = new THREE.Mesh(ropeGeo, idx % 2 === 0 ? ropeMatGold : ropeMatRed);
            scene.add(m);
            return m;
          });

          const count = participants.length;
          const jumpers = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -2.65 + (idx * 5.3) / (count - 1);
            const pawn = createCharacterPawnGroup(
              p.characterId,
              CHARACTERS[p.characterId].color,
              shadowTex,
            );
            pawn.scale.setScalar(0.8);
            pawn.position.set(x, 0, 0);
            scene.add(pawn);

            if (p.id === humanPlayerId) {
              const ring = new THREE.Mesh(
                track(new THREE.RingGeometry(0.56, 0.74, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })),
              );
              ring.rotation.x = -Math.PI / 2;
              ring.position.set(x, 0.03, 0);
              scene.add(ring);
            }
            return { id: p.id, pawn, x, y: 0, vy: 0, wasAir: false, tripped: false, aiWillJump: true, aiOffset: 0 };
          });

          const skill = getCpuSkillFactor(cpuDifficulty);
          const aiRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 603) : Math.random;
          const remoteSeqSeen: Record<string, number> = {};
          let angle = -Math.PI * 0.6;
          let prevBottomPass = 0;
          let cycles = 0;
          const rollCpuJump = () => {
            jumpers.forEach((j) => {
              if (j.id === humanPlayerId || hasRealOnlinePlayer(liveSync, j.id) || j.tripped) return;
              const failChance = Math.min(0.45, (0.04 + cycles * 0.015) / skill);
              j.aiWillJump = aiRng() > failChance;
              j.aiOffset = (aiRng() - 0.5) * 0.16;
            });
          };
          rollCpuJump();

          return {
            onPointerDown: () => {
              if (humanPlayerId !== null && aliveRef.current[humanPlayerId]) jumpReqRef.current = true;
            },
            onFrame: (dt, elapsed) => {
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);
              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2 + i) * 0.09;
              });

              if (finishedRef.current) return;
              const omega = 2.65 + cycles * 0.17;
              angle += omega * dt;

              const arcRadius = 2.4;
              const centerY = 1.68;
              const ropeY = centerY + Math.sin(angle) * arcRadius;
              const ropeZ = Math.cos(angle) * arcRadius * 0.85;
              for (let i = 0; i <= ROPE_SEGS; i++) {
                const t = i / ROPE_SEGS;
                const sag = Math.sin(t * Math.PI);
                const rx = -4.65 + t * 9.3;
                const ry = 1.48 + (ropeY - 1.48) * sag;
                const rz = ropeZ * sag;
                ropeDots[i].position.set(rx, Math.max(0.08, ry), rz);
              }

              jumpers.forEach((j) => {
                const isRemote = isRemoteHumanSeat(liveSync, j.id);
                if (isRemote) {
                  const uid = getSeatUid(liveSync, j.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (rs) {
                    if (rs.flag === 2 && !j.tripped) {
                      j.tripped = true;
                      aliveRef.current[j.id] = false;
                      bursts.emit(new THREE.Vector3(j.x, 0.6, 0), 0xef4444, 16, 4.8);
                      setStatuses((prev) => ({ ...prev, [j.id]: 'out' }));
                    } else if (rs.flag === 1 && rs.seq !== (remoteSeqSeen[uid] ?? 0)) {
                      remoteSeqSeen[uid] = rs.seq;
                      if (j.y <= 0.12) {
                        j.vy = 6.35;
                        rings.emit(new THREE.Vector3(j.x, 0, 0), 0xfef08a, 1.5, 0.05);
                      }
                    }
                    scoresRef.current[j.id] = Math.max(scoresRef.current[j.id] ?? 0, Math.min(2000, rs.score));
                  }
                }

                if (j.tripped) {
                  j.pawn.rotation.x = THREE.MathUtils.lerp(j.pawn.rotation.x, -1.25, 1 - Math.exp(-8 * dt));
                  j.pawn.position.y = THREE.MathUtils.lerp(j.pawn.position.y, 0.06, 1 - Math.exp(-10 * dt));
                  return;
                }
                if (j.id === humanPlayerId && jumpReqRef.current) {
                  jumpReqRef.current = false;
                  if (j.y <= 0.05) {
                    j.vy = 6.35;
                    rings.emit(new THREE.Vector3(j.x, 0, 0), 0xfef08a, 1.5, 0.05);
                    sfx.playClick();
                    if (liveSync.isOnlineLive) {
                      liveSync.publishState({
                        score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                        x: j.y,
                        z: cycles,
                        flag: 1,
                        action: 'jump',
                        immediate: true,
                      });
                    }
                  }
                } else if (!isRemote && j.id !== humanPlayerId && j.aiWillJump && j.y <= 0.05) {
                  const phaseNorm = (((angle + Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
                  if (phaseNorm > Math.PI * 1.62 + j.aiOffset && phaseNorm < Math.PI * 1.92) {
                    j.vy = 6.2;
                  }
                }

                j.vy -= 16.5 * dt;
                const nextY = Math.max(0, j.y + j.vy * dt);
                if (j.wasAir && nextY === 0) {
                  rings.emit(new THREE.Vector3(j.x, 0, 0), 0xffffff, 1.35, 0.04);
                }
                j.wasAir = nextY > 0.04;
                j.y = nextY;
                if (j.y === 0) j.vy = 0;
                j.pawn.position.y = j.y;
              });

              const passCount = Math.floor((angle + Math.PI / 2) / (Math.PI * 2));
              if (passCount > prevBottomPass) {
                prevBottomPass = passCount;
                if (passCount > 0) {
                  cycles += 1;
                  setCycleNum(cycles);
                  const nextScores = { ...scoresRef.current };
                  const nextStatuses: Record<number, 'playing' | 'out' | 'done'> = {};
                  let aliveCount = 0;
                  let humanHit = false;

                  jumpers.forEach((j) => {
                    const isRemote = isRemoteHumanSeat(liveSync, j.id);
                    if (j.tripped) {
                      nextStatuses[j.id] = 'out';
                      return;
                    }
                    // Do NOT locally false-trip remote friends due to network latency; trust their own flag === 2
                    if (isRemote) {
                      nextStatuses[j.id] = 'playing';
                      aliveCount += 1;
                      return;
                    }
                    if (j.y < 0.24) {
                      j.tripped = true;
                      aliveRef.current[j.id] = false;
                      nextStatuses[j.id] = 'out';
                      bursts.emit(new THREE.Vector3(j.x, 0.6, 0), 0xef4444, 16, 4.8);
                      shake.add(j.id === humanPlayerId ? 0.85 : 0.3);
                      if (j.id === humanPlayerId) humanHit = true;
                    } else {
                      nextScores[j.id] = (nextScores[j.id] ?? 0) + 8;
                      nextStatuses[j.id] = 'playing';
                      aliveCount += 1;
                      if (cycles % 5 === 0) {
                        bursts.emit(new THREE.Vector3(j.x, 1.2, 0), 0xfacc15, 12, 4.2);
                      }
                    }
                  });

                  scoresRef.current = nextScores;
                  setScores(nextScores);
                  setStatuses(nextStatuses);

                  if (liveSync.isOnlineLive && humanPlayerId !== null) {
                    liveSync.publishState({
                      score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                      x: jumpers.find((j) => j.id === humanPlayerId)?.y ?? 0,
                      z: cycles,
                      flag: aliveRef.current[humanPlayerId] ? 0 : 2,
                      action: aliveRef.current[humanPlayerId] ? 'safe' : 'out',
                      immediate: humanHit,
                    });
                  }

                  if (humanHit) {
                    sfx.playFail();
                    setStatusMsg('引っかかった… 脱落！残りの仲間を観戦中！');
                  } else if (aliveCount > 0) {
                    sfx.playSuccess();
                    setStatusMsg(cycles % 5 === 0 ? `${cycles}回突破！！紙吹雪フィーバー！` : `${cycles}回成功！だんだん速くなるぞ！`);
                  }

                  if (aliveCount === 0 || cycles >= SHARED_ROPE_MAX) {
                    finishedRef.current = true;
                    setStatusMsg(aliveCount > 0 ? '完走フィニッシュ！！' : '全員終了！結果発表へ！');
                    finishTimerRef.current = window.setTimeout(() => {
                      finishRef.current(scoresRef.current);
                    }, 950);
                    return;
                  }
                  rollCpuJump();
                }
              }
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        <button
          type="button"
          data-testid="shared-rope-jump-btn"
          disabled={humanOut}
          onPointerDown={(e) => {
            e.preventDefault();
            if (!humanOut) jumpReqRef.current = true;
          }}
          className={`rounded-xl bg-[#0284C7] font-display font-black text-white shadow hover:bg-[#0369A1] disabled:opacity-45 cursor-pointer touch-none ${
            isMobileMode ? 'px-10 py-4 text-lg' : 'px-8 py-2.5 text-base'
          }`}
        >
          {humanOut ? '脱落（観戦中）' : isMobileMode ? 'ジャンプ！' : 'ジャンプ！(Space)'}
        </button>
      )}
    </div>
  );
};

/* =========================================================
 * 4. 小判キャッチ！全員奪い合い (SharedKobanCatchGame)
 *    夜祭りの紅白屋台＋落下位置シャドウリング＋黄金バースト！
 * ========================================================= */
const SHARED_KOBAN_TIME = 14.0;

export const SharedKobanCatchGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [timeLeft, setTimeLeft] = useState(SHARED_KOBAN_TIME);
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );

  const keysRef = useRef<Set<string>>(new Set());
  const pointerXRef = useRef<number | null>(null);
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        pointerXRef.current = null;
        keysRef.current.add(e.code);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#475569]">全員で同じ小判(+15)＆ダルマ(+30)を奪い合え！鉄球(-15)回避！</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！小判キャッチ奪い合い"
        skyHex={0x1e1b4b}
        className="h-64 sm:h-72 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 3.8, 10.8);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.9, 0);

          addFestivalLighting(scene, { skyHex: 0xfef3c7, groundHex: 0x312e81, keyIntensity: 1.45, warm: true });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 12);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const darumaTex = track(createDarumaFaceTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const floor = new THREE.Mesh(
            track(new THREE.BoxGeometry(11.6, 0.4, 4.0)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xfde68a, roughness: 0.72 })),
          );
          floor.position.y = -0.2;
          scene.add(floor);
          addBuntingBanner(scene, track, maxAniso, { width: 11.6, height: 0.55, y: -0.25, z: 2.02 });
          const lanterns = addLanternString(scene, track, { width: 10.8, y: 5.05, z: -1.4, count: 8 });

          const runners = participants.map((p, idx) => {
            const x = participants.length === 1 ? 0 : -3.0 + (idx * 6.0) / (participants.length - 1);
            const group = new THREE.Group();
            const pawn = createCharacterPawnGroup(
              p.characterId,
              CHARACTERS[p.characterId].color,
              shadowTex,
            );
            pawn.scale.setScalar(0.7);
            const basket = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.58, 0.44, 0.34, 16)),
              track(
                new THREE.MeshStandardMaterial({
                  color: new THREE.Color(getParticipantAccent(p.characterId)).getHex(),
                  roughness: 0.4,
                }),
              ),
            );
            basket.position.y = 1.12;
            group.add(pawn, basket);
            if (p.id === humanPlayerId) {
              const ring = new THREE.Mesh(
                track(new THREE.RingGeometry(0.58, 0.74, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })),
              );
              ring.rotation.x = -Math.PI / 2;
              ring.position.y = 0.03;
              group.add(ring);
            }
            group.position.set(x, 0, 0);
            scene.add(group);
            return { id: p.id, group, basket, x, bounce: 0 };
          });

          const kobanGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.09, 16));
          const kobanMat = track(
            new THREE.MeshStandardMaterial({
              color: 0xfacc15,
              emissive: 0xd97706,
              emissiveIntensity: 0.35,
              metalness: 0.85,
              roughness: 0.18,
            }),
          );
          const darumaGeo = track(new THREE.SphereGeometry(0.39, 16, 14));
          const darumaMat = track(new THREE.MeshStandardMaterial({ map: darumaTex, roughness: 0.42 }));
          const ironGeo = track(new THREE.DodecahedronGeometry(0.38, 0));
          const ironMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.32 }));
          const dropShadowGeo = track(new THREE.RingGeometry(0.28, 0.46, 20));

          const items: {
            x: number;
            y: number;
            speed: number;
            kind: 'koban' | 'daruma' | 'iron';
            mesh: THREE.Mesh;
            dropShadow: THREE.Mesh;
          }[] = [];
          const skill = getCpuSkillFactor(cpuDifficulty);
          let elapsed = 0;
          let spawnTimer = 0.25;
          let lastUiSec = SHARED_KOBAN_TIME;

          return {
            onPointerMove: (ndcX) => {
              if (humanPlayerId !== null) {
                pointerXRef.current = THREE.MathUtils.clamp(ndcX * 4.8, -4.6, 4.6);
              }
            },
            onFrame: (dt, t) => {
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);
              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(t * 2.2 + i) * 0.08;
              });

              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, SHARED_KOBAN_TIME - elapsed);
              if (Math.abs(rem - lastUiSec) >= 0.1 || rem <= 0) {
                lastUiSec = rem;
                setTimeLeft(rem);
              }

              spawnTimer -= dt;
              if (spawnTimer <= 0) {
                const r = Math.random();
                const kind: 'koban' | 'daruma' | 'iron' = r < 0.52 ? 'koban' : r < 0.76 ? 'daruma' : 'iron';
                const mesh = new THREE.Mesh(
                  kind === 'koban' ? kobanGeo : kind === 'daruma' ? darumaGeo : ironGeo,
                  kind === 'koban' ? kobanMat : kind === 'daruma' ? darumaMat : ironMat,
                );
                if (kind === 'koban') mesh.rotation.x = Math.PI / 2;
                const x = (Math.random() - 0.5) * 9.0;
                mesh.position.set(x, 5.4, 0);
                const dsMat = track(
                  new THREE.MeshBasicMaterial({
                    color: kind === 'iron' ? 0xef4444 : 0xfacc15,
                    transparent: true,
                    opacity: 0.55,
                    side: THREE.DoubleSide,
                  }),
                );
                const dropShadow = new THREE.Mesh(dropShadowGeo, dsMat);
                dropShadow.rotation.x = -Math.PI / 2;
                dropShadow.position.set(x, 0.04, 0);
                scene.add(mesh, dropShadow);
                items.push({ x, y: 5.4, speed: 2.3 + Math.random() * 1.4, kind, mesh, dropShadow });
                spawnTimer = 0.3;
              }

              runners.forEach((r) => {
                if (r.id === humanPlayerId) {
                  let dir = 0;
                  if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) dir -= 1;
                  if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) dir += 1;
                  if (dir !== 0) {
                    pointerXRef.current = null;
                    r.x = THREE.MathUtils.clamp(r.x + dir * 7.4 * dt, -4.6, 4.6);
                  } else if (pointerXRef.current !== null) {
                    r.x = THREE.MathUtils.clamp(
                      moveToward1D(r.x, pointerXRef.current, 7.4, dt),
                      -4.6,
                      4.6,
                    );
                  }
                } else {
                  const rIdx = runners.indexOf(r);
                  const homeX = runners.length <= 1 ? 0 : -3.0 + (rIdx * 6.0) / (runners.length - 1);
                  const speedVar = 0.88 + ((rIdx * 13) % 9) * 0.03;
                  const good = items
                    .filter((it) => it.kind !== 'iron' && it.y > 0.8)
                    .sort(
                      (a, b) =>
                        Math.abs(a.x - r.x) * 0.85 + Math.abs(a.x - homeX) * 0.35 + a.y * 0.4 -
                        (Math.abs(b.x - r.x) * 0.85 + Math.abs(b.x - homeX) * 0.35 + b.y * 0.4),
                    )[0];
                  if (good) {
                    const dx = good.x - r.x;
                    r.x = THREE.MathUtils.clamp(
                      r.x + Math.sign(dx) * Math.min(Math.abs(dx), 4.6 * skill * speedVar * dt),
                      -4.6,
                      4.6,
                    );
                  }
                  for (const other of runners) {
                    if (other.id === r.id) continue;
                    const sx = r.x - other.x;
                    if (Math.abs(sx) < 1.1) {
                      const push = Math.sign(sx || (rIdx % 2 === 0 ? -1 : 1)) * (1.1 - Math.abs(sx)) * 3.6 * dt;
                      r.x = THREE.MathUtils.clamp(r.x + push, -4.6, 4.6);
                    }
                  }
                }
                r.group.position.x = r.x;
                if (r.bounce > 0) {
                  r.bounce = Math.max(0, r.bounce - dt * 6);
                  r.basket.position.y = 1.12 - r.bounce * 0.2;
                } else {
                  r.basket.position.y = 1.12;
                }
              });

              for (let i = items.length - 1; i >= 0; i--) {
                const it = items[i];
                it.y -= it.speed * dt;
                it.mesh.position.y = it.y;
                it.mesh.rotation.y += dt * 3.5;
                it.dropShadow.scale.setScalar(THREE.MathUtils.clamp(1.2 - it.y * 0.14, 0.4, 1.15));
                if (it.y <= 1.38 && it.y >= 0.72) {
                  const catcher = runners.find((r) => Math.abs(r.x - it.x) < 0.75);
                  if (catcher) {
                    const delta = it.kind === 'daruma' ? 30 : it.kind === 'iron' ? -15 : 15;
                    scoresRef.current[catcher.id] = Math.max(0, (scoresRef.current[catcher.id] ?? 0) + delta);
                    setScores({ ...scoresRef.current });
                    catcher.bounce = 1;
                    const fxPos = new THREE.Vector3(it.x, 1.25, 0);
                    bursts.emit(fxPos, it.kind === 'iron' ? 0xef4444 : 0xfacc15, it.kind === 'daruma' ? 18 : 11, 4.4);
                    rings.emit(fxPos, it.kind === 'iron' ? 0xef4444 : 0xfacc15, 2.0, -1.15);
                    if (catcher.id === humanPlayerId) {
                      if (delta < 0) {
                        shake.add(0.65);
                        sfx.playMinus();
                      } else {
                        sfx.playClick();
                      }
                    }
                    scene.remove(it.mesh, it.dropShadow);
                    items.splice(i, 1);
                    continue;
                  }
                }
                if (it.y < -0.3) {
                  scene.remove(it.mesh, it.dropShadow);
                  items.splice(i, 1);
                }
              }

              if (rem <= 0) {
                finishedRef.current = true;
                sfx.playSuccess();
                finishRef.current(scoresRef.current);
              }
            },
          };
        }}
      />

      {isMobileMode && humanPlayerId !== null && <MobileDPad keysRef={keysRef} label="移動パッド" />}
    </div>
  );
};

/* =========================================================
 * 5. 弾幕ドッジ！全員サバイバル (SharedBallDodgeGame)
 *    天空道場リング＋光る弾幕ボール＆衝突衝撃波！
 * ========================================================= */
const SHARED_DODGE_MAX = 22.0;
const SHARED_DODGE_RADIUS = 4.15;

export const SharedBallDodgeGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const [statuses, setStatuses] = useState<Record<number, 'playing' | 'out' | 'done'>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 'playing'])),
  );

  const keysRef = useRef<Set<string>>(new Set());
  const pointerTargetRef = useRef<{ x: number; z: number } | null>(null);
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const finishTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        pointerTargetRef.current = null;
        keysRef.current.add(e.code);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (finishTimerRef.current !== null) clearTimeout(finishTimerRef.current);
    };
  }, []);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} statuses={statuses} />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#0284C7]">生存 {timeElapsed.toFixed(1)}s / {SHARED_DODGE_MAX}s</span>
        <span className="text-[#475569]">全員同じ天空リングで増え続ける光弾を回避せよ！</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！弾幕ドッジサバイバル"
        skyHex={0x0c4a6e}
        className="h-64 sm:h-72 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 8.8, 7.6);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0, 0.2);

          addFestivalLighting(scene, { skyHex: 0xbae6fd, groundHex: 0x0c4a6e, keyIntensity: 1.4 });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());
          const arena = new THREE.Mesh(
            track(new THREE.CylinderGeometry(SHARED_DODGE_RADIUS + 0.38, SHARED_DODGE_RADIUS + 0.6, 0.45, 40)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xe0f2fe, roughness: 0.6 })),
          );
          arena.position.y = -0.22;
          scene.add(arena);

          const rim = new THREE.Mesh(
            track(new THREE.TorusGeometry(SHARED_DODGE_RADIUS + 0.28, 0.16, 12, 48)),
            track(
              new THREE.MeshStandardMaterial({
                color: 0x38bdf8,
                emissive: 0x0284c7,
                emissiveIntensity: 0.5,
                roughness: 0.3,
              }),
            ),
          );
          rim.rotation.x = Math.PI / 2;
          rim.position.y = 0.08;
          scene.add(rim);

          // Glowing perimeter beacons
          const beaconGeo = track(new THREE.SphereGeometry(0.22, 12, 10));
          const beaconMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.8 }),
          );
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            const b = new THREE.Mesh(beaconGeo, beaconMat);
            b.position.set(
              Math.cos(ang) * (SHARED_DODGE_RADIUS + 0.32),
              0.42,
              Math.sin(ang) * (SHARED_DODGE_RADIUS + 0.32),
            );
            scene.add(b);
          }

          const runners = participants.map((p, idx) => {
            const ang = (idx / participants.length) * Math.PI * 2;
            const x = Math.cos(ang) * 1.6;
            const z = Math.sin(ang) * 1.6;
            const pawn = createCharacterPawnGroup(
              p.characterId,
              CHARACTERS[p.characterId].color,
              shadowTex,
            );
            pawn.scale.setScalar(0.72);
            pawn.position.set(x, 0, z);
            scene.add(pawn);
            if (p.id === humanPlayerId) {
              const marker = new THREE.Mesh(
                track(new THREE.RingGeometry(0.56, 0.72, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })),
              );
              marker.rotation.x = -Math.PI / 2;
              marker.position.y = 0.04;
              pawn.add(marker);
            }
            return { id: p.id, pawn, x, z, alive: true };
          });

          const ballGeo = track(new THREE.SphereGeometry(0.34, 16, 14));
          const ballMat = track(
            new THREE.MeshStandardMaterial({
              color: 0xef4444,
              emissive: 0xf97316,
              emissiveIntensity: 0.55,
              roughness: 0.2,
            }),
          );
          const ballRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 704) : Math.random;
          const balls: { x: number; z: number; vx: number; vz: number; mesh: THREE.Mesh }[] = [];
          const spawnBall = () => {
            const ang = ballRng() * Math.PI * 2;
            const bx = Math.cos(ang) * (SHARED_DODGE_RADIUS - 0.5);
            const bz = Math.sin(ang) * (SHARED_DODGE_RADIUS - 0.5);
            const spd = 2.7 + ballRng() * 1.45;
            const dir = ang + Math.PI + (ballRng() - 0.5) * 0.9;
            const mesh = new THREE.Mesh(ballGeo, ballMat);
            mesh.position.set(bx, 0.36, bz);
            scene.add(mesh);
            rings.emit(new THREE.Vector3(bx, 0, bz), 0xf97316, 2.2, 0.06);
            balls.push({ x: bx, z: bz, vx: Math.cos(dir) * spd, vz: Math.sin(dir) * spd, mesh });
          };
          spawnBall();
          spawnBall();

          const skill = getCpuSkillFactor(cpuDifficulty);
          const raycaster = new THREE.Raycaster();
          const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          const hitPt = new THREE.Vector3();
          let gameTime = 0;
          let ballTimer = 2.1;
          let lastUi = 0;
          let lastPublish = 0;

          return {
            onPointerMove: (ndcX, ndcY, cam) => {
              if (humanPlayerId === null) return;
              raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), cam);
              if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
                pointerTargetRef.current = { x: hitPt.x, z: hitPt.z };
              }
            },
            onFrame: (dt) => {
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (finishedRef.current) return;
              gameTime += dt;
              ballTimer -= dt;
              if (ballTimer <= 0 && balls.length < 11) {
                spawnBall();
                ballTimer = 2.05;
              }

              runners.forEach((r) => {
                const isRemote = isRemoteHumanSeat(liveSync, r.id);
                if (isRemote) {
                  const uid = getSeatUid(liveSync, r.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (rs) {
                    if (rs.flag === 2 && r.alive) {
                      r.alive = false;
                      bursts.emit(new THREE.Vector3(r.x, 0.6, r.z), 0xef4444, 22, 5.2);
                      rings.emit(new THREE.Vector3(r.x, 0, r.z), 0xef4444, 3.0, 0.06);
                    }
                    r.x = THREE.MathUtils.lerp(r.x, rs.x, 1 - Math.exp(-12 * dt));
                    r.z = THREE.MathUtils.lerp(r.z, rs.z, 1 - Math.exp(-12 * dt));
                    scoresRef.current[r.id] = Math.max(scoresRef.current[r.id] ?? 0, Math.min(2000, rs.score));
                  }
                  if (!r.alive) {
                    r.pawn.rotation.x = THREE.MathUtils.lerp(r.pawn.rotation.x, -1.2, 1 - Math.exp(-8 * dt));
                  }
                  r.pawn.position.set(r.x, 0, r.z);
                  return;
                }

                if (!r.alive) {
                  r.pawn.rotation.x = THREE.MathUtils.lerp(r.pawn.rotation.x, -1.2, 1 - Math.exp(-8 * dt));
                  return;
                }
                if (r.id === humanPlayerId) {
                  let ix = 0;
                  let iz = 0;
                  if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) ix -= 1;
                  if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) ix += 1;
                  if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) iz -= 1;
                  if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) iz += 1;
                  if (ix !== 0 || iz !== 0) {
                    const len = Math.hypot(ix, iz);
                    r.x += (ix / len) * 5.4 * dt;
                    r.z += (iz / len) * 5.4 * dt;
                  } else if (pointerTargetRef.current) {
                    const next = moveToward2D(
                      r.x,
                      r.z,
                      pointerTargetRef.current.x,
                      pointerTargetRef.current.z,
                      5.4,
                      dt,
                    );
                    r.x = next.x;
                    r.z = next.y;
                  }
                } else {
                  const rIdx = runners.indexOf(r);
                  const orbitAng = gameTime * (0.45 + (rIdx % 3) * 0.14) + rIdx * ((Math.PI * 2) / Math.max(1, runners.length));
                  const homeX = Math.cos(orbitAng) * (1.45 + (rIdx % 2) * 0.75);
                  const homeZ = Math.sin(orbitAng) * (1.45 + (rIdx % 2) * 0.75);
                  let fx = (homeX - r.x) * 0.52;
                  let fz = (homeZ - r.z) * 0.52;
                  balls.forEach((b) => {
                    const dx = r.x - b.x;
                    const dz = r.z - b.z;
                    const d = Math.hypot(dx, dz) + 0.05;
                    if (d < 2.45) {
                      const dodgeGain = 2.15 * skill * (0.9 + (rIdx % 3) * 0.1);
                      fx += (dx / (d * d)) * dodgeGain;
                      fz += (dz / (d * d)) * dodgeGain;
                    }
                  });
                  runners.forEach((other) => {
                    if (other.id === r.id || !other.alive) return;
                    const sx = r.x - other.x;
                    const sz = r.z - other.z;
                    const sd = Math.hypot(sx, sz);
                    if (sd > 0.001 && sd < 1.55) {
                      const rep = ((1.55 - sd) / 1.55) * 4.2;
                      fx += (sx / sd) * rep;
                      fz += (sz / sd) * rep;
                    }
                  });
                  const fl = Math.hypot(fx, fz);
                  const speedVar = 0.9 + ((rIdx * 11) % 7) * 0.032;
                  if (fl > 0.05) {
                    r.x += (fx / fl) * 3.75 * skill * speedVar * dt;
                    r.z += (fz / fl) * 3.75 * skill * speedVar * dt;
                  }
                }
                const rad = Math.hypot(r.x, r.z);
                if (rad > SHARED_DODGE_RADIUS - 0.5) {
                  r.x *= (SHARED_DODGE_RADIUS - 0.5) / rad;
                  r.z *= (SHARED_DODGE_RADIUS - 0.5) / rad;
                }
                r.pawn.position.set(r.x, 0, r.z);
                scoresRef.current[r.id] = Math.round(gameTime * 10);
              });

              let humanDiedNow = false;
              balls.forEach((b) => {
                b.x += b.vx * dt;
                b.z += b.vz * dt;
                const rad = Math.hypot(b.x, b.z);
                if (rad > SHARED_DODGE_RADIUS - 0.34) {
                  const nx = b.x / rad;
                  const nz = b.z / rad;
                  const dot = b.vx * nx + b.vz * nz;
                  b.vx -= 2 * dot * nx;
                  b.vz -= 2 * dot * nz;
                  b.x = nx * (SHARED_DODGE_RADIUS - 0.34);
                  b.z = nz * (SHARED_DODGE_RADIUS - 0.34);
                  rings.emit(new THREE.Vector3(b.x, 0, b.z), 0x38bdf8, 1.3, 0.06);
                }
                b.mesh.position.set(b.x, 0.36 + Math.abs(Math.sin(gameTime * 10 + b.vx)) * 0.14, b.z);

                runners.forEach((r) => {
                  // Remote friend hit detection is authoritative on their own screen (flag === 2)
                  if (!r.alive || isRemoteHumanSeat(liveSync, r.id)) return;
                  if (Math.hypot(b.x - r.x, b.z - r.z) < 0.7) {
                    r.alive = false;
                    bursts.emit(new THREE.Vector3(r.x, 0.6, r.z), 0xef4444, 22, 5.2);
                    rings.emit(new THREE.Vector3(r.x, 0, r.z), 0xef4444, 3.0, 0.06);
                    shake.add(r.id === humanPlayerId ? 0.95 : 0.38);
                    if (r.id === humanPlayerId) {
                      humanDiedNow = true;
                      sfx.playFail();
                    }
                  }
                });
              });

              if (liveSync.isOnlineLive && humanPlayerId !== null) {
                const me = runners.find((r) => r.id === humanPlayerId);
                if (me && (humanDiedNow || (me.alive && gameTime - lastPublish >= 0.26))) {
                  lastPublish = gameTime;
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: me.x,
                    z: me.z,
                    flag: me.alive ? 1 : 2,
                    action: me.alive ? 'move' : 'out',
                    immediate: humanDiedNow,
                  });
                }
              }

              if (gameTime - lastUi >= 0.1) {
                lastUi = gameTime;
                setTimeElapsed(Math.min(SHARED_DODGE_MAX, gameTime));
                setScores({ ...scoresRef.current });
                setStatuses(
                  Object.fromEntries(runners.map((r) => [r.id, r.alive ? 'playing' : 'out'])),
                );
              }

              const aliveCount = runners.filter((r) => r.alive).length;
              if (aliveCount === 0 || gameTime >= SHARED_DODGE_MAX) {
                finishedRef.current = true;
                if (aliveCount > 0) sfx.playSuccess();
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  const me = runners.find((r) => r.id === humanPlayerId);
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: me?.x ?? 0,
                    z: me?.z ?? 0,
                    flag: me?.alive ? 3 : 2,
                    action: me?.alive ? 'goal' : 'out',
                    immediate: true,
                  });
                }
                setScores({ ...scoresRef.current });
                setStatuses(
                  Object.fromEntries(runners.map((r) => [r.id, r.alive ? 'done' : 'out'])),
                );
                finishTimerRef.current = window.setTimeout(() => {
                  finishRef.current(scoresRef.current);
                }, 900);
              }
            },
          };
        }}
      />

      {isMobileMode && humanPlayerId !== null && <MobileDPad keysRef={keysRef} fourWay label="移動パッド" />}
    </div>
  );
};
