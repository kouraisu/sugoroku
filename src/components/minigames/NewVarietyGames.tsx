import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS, CHARACTER_ORDER } from '../../game/boardData';
import { createCharacterPawnGroup } from '../../three/models';
import {
  createContactShadowTexture,
  createDarumaFaceTexture,
  createWoodBoardTexture,
} from '../../three/textures';
import { useControlMode } from '../../game/controlMode';
import { makeInstantButtonHandlers, moveToward2D } from './inputFairness';
import { MiniGamePlayProps } from './MochiAndTimingGames';
import { MiniGame3DStage, useMiniGameSfx } from './MiniGame3DStage';
import { MobileDPad } from './MobileTouchControls';

/* 11. トロッコ分岐チャレンジ (連続走行・即終了サバイバル) */
type TrackOutcome = 'gold' | 'safe' | 'trap';

const TRACK_LABELS = ['左ルート', '中央ルート', '右ルート'] as const;
const TRACK_X = [-2.55, 0, 2.55] as const;
const MAX_FORKS = 6;
const FORK_START_Z = -22.5;
const CART_Z = 2.6;

function buildTorokkoFork(round: number): [TrackOutcome, TrackOutcome, TrackOutcome] {
  const arr: TrackOutcome[] =
    round === 1
      ? ['safe', 'safe', 'trap']
      : round === 2
        ? ['gold', 'safe', 'trap']
        : round === 3
          ? ['gold', 'safe', 'trap']
          : ['gold', 'trap', 'trap'];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return [arr[0], arr[1], arr[2]];
}

export const TorokkoLuckGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [forkNum, setForkNum] = useState(1);
  const [score, setScore] = useState(0);
  const [selectedLane, setSelectedLane] = useState<number>(1);
  const [lastOutcomes, setLastOutcomes] = useState<[TrackOutcome, TrackOutcome, TrackOutcome] | null>(null);
  const [crashed, setCrashed] = useState(false);
  const [statusMsg, setStatusMsg] = useState(
    isCpuControlled ? `${player.name} が走りながら進路を選択中…` : '走り続けろ！ハズレを引いたら即終了！',
  );

  const scoreRef = useRef(0);
  const forkNumRef = useRef(1);
  const laneRef = useRef(1);
  const forkZRef = useRef(FORK_START_Z);
  const outcomesRef = useRef<[TrackOutcome, TrackOutcome, TrackOutcome]>(buildTorokkoFork(1));
  const crashedRef = useRef(false);
  const crashTimerRef = useRef(0);
  const clearedAllRef = useRef(false);
  const finishedRef = useRef(false);
  const flashTimerRef = useRef(0);
  const flashKindRef = useRef<'none' | 'gold' | 'safe' | 'trap'>('none');
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  const setLane = (lane: number) => {
    if (crashedRef.current || finishedRef.current || clearedAllRef.current) return;
    if (lane === laneRef.current) return;
    laneRef.current = lane;
    setSelectedLane(lane);
    sfx.playClick();
  };
  const setLaneRef = useRef(setLane);
  setLaneRef.current = setLane;
  const laneBtnPointerRef = useRef(-Infinity);

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'Digit1' || e.code === 'KeyA') {
        e.preventDefault();
        setLaneRef.current(0);
      } else if (e.code === 'ArrowUp' || e.code === 'Digit2' || e.code === 'KeyW') {
        e.preventDefault();
        setLaneRef.current(1);
      } else if (e.code === 'ArrowRight' || e.code === 'Digit3' || e.code === 'KeyD') {
        e.preventDefault();
        setLaneRef.current(2);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1 gap-2">
        <span className="shrink-0">
          突破: <span className="font-num">{Math.max(0, forkNum - 1)}</span> / {MAX_FORKS}
        </span>
        <span className={`truncate text-center ${crashed ? 'text-[#DC2626] font-black' : 'text-[#1F2421]'}`}>
          {statusMsg}
        </span>
        <span className="shrink-0">
          得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="3Dトロッコ連続走行ステージ"
        skyHex={0x0f172a}
        timeScale={timeScale}
        className={`h-60 sm:h-64 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-pointer'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 4.3, 8.2);
          camera.lookAt(0, 0.85, -3.6);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const groundMat = track(new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.92 }));
          const ground = new THREE.Mesh(track(new THREE.BoxGeometry(16, 0.4, 38)), groundMat);
          ground.position.set(0, -0.2, -9);
          ground.receiveShadow = true;
          scene.add(ground);

          const railMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.72, roughness: 0.28 }));
          const tieMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78 }));
          const postMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 }));
          const lanternMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.75 }),
          );

          // 3 parallel continuous rails stretching to the horizon
          TRACK_X.forEach((tx) => {
            [-0.42, 0.42].forEach((off) => {
              const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.1, 36)), railMat);
              rail.position.set(tx + off, 0.08, -9);
              scene.add(rail);
            });
          });

          // Scrolling wooden sleepers across all 3 tracks
          const tieGeo = track(new THREE.BoxGeometry(1.32, 0.07, 0.24));
          const ties: THREE.Mesh[] = [];
          const tieCount = 16;
          for (let i = 0; i < tieCount; i++) {
            const z = -22 + i * 2.0;
            TRACK_X.forEach((tx) => {
              const tie = new THREE.Mesh(tieGeo, tieMat);
              tie.position.set(tx, 0.035, z);
              scene.add(tie);
              ties.push(tie);
            });
          }

          // Scrolling side festival lantern posts for strong forward speed sensation
          const sidePosts: THREE.Group[] = [];
          for (let i = 0; i < 8; i++) {
            const g = new THREE.Group();
            const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.16, 2.8, 8)), postMat);
            post.position.y = 1.4;
            const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.26, 10, 8)), lanternMat);
            lamp.position.y = 2.65;
            g.add(post, lamp);
            g.position.set(i % 2 === 0 ? -4.9 : 4.9, 0, -22 + Math.floor(i / 2) * 7.5);
            scene.add(g);
            sidePosts.push(g);
          }

          // Moving Fork Gate Group (3 side-by-side arches approaching non-stop!)
          const forkGroup = new THREE.Group();
          const archFrameMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }));
          const caveDarkMat = track(new THREE.MeshBasicMaterial({ color: 0x090d16 }));
          const signColors = [0x38bdf8, 0xfacc15, 0xfb7185];
          const gateLampMats: THREE.MeshStandardMaterial[] = [];

          TRACK_X.forEach((tx, idx) => {
            const archL = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 2.3, 0.55)), archFrameMat);
            archL.position.set(tx - 0.96, 1.15, 0);
            const archR = archL.clone();
            archR.position.x = tx + 0.96;
            const archT = new THREE.Mesh(track(new THREE.BoxGeometry(2.24, 0.34, 0.62)), archFrameMat);
            archT.position.set(tx, 2.32, 0);
            const mouth = new THREE.Mesh(track(new THREE.PlaneGeometry(1.68, 2.1)), caveDarkMat);
            mouth.position.set(tx, 1.06, -0.1);
            const lampMat = track(
              new THREE.MeshStandardMaterial({
                color: signColors[idx],
                emissive: signColors[idx],
                emissiveIntensity: 0.85,
              }),
            );
            gateLampMats.push(lampMat);
            const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.25, 10, 8)), lampMat);
            lamp.position.set(tx, 2.8, 0.15);
            forkGroup.add(archL, archR, archT, mouth, lamp);
          });
          // Overhead beam tying the 3-way fork together
          const beam = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 0.45, 0.5)), archFrameMat);
          beam.position.set(0, 2.55, -0.2);
          forkGroup.add(beam);
          forkGroup.position.set(0, 0, FORK_START_Z);
          scene.add(forkGroup);

          // Outcome flash boulder / golden coin burst right in front of cart
          const boulderMesh = new THREE.Mesh(
            track(new THREE.DodecahedronGeometry(0.95, 0)),
            track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.45 })),
          );
          boulderMesh.visible = false;
          scene.add(boulderMesh);

          const goldRing = new THREE.Mesh(
            track(new THREE.TorusGeometry(1.25, 0.12, 10, 24)),
            track(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.9 })),
          );
          goldRing.visible = false;
          scene.add(goldRing);

          // Active Player 3D Minecart that stays rolling continuously!
          const cartGroup = new THREE.Group();
          const cartBodyMat = track(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.55, metalness: 0.25 }));
          const cartRimMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.65 }));
          const cartBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.58, 1.48)), cartBodyMat);
          cartBox.position.y = 0.44;
          cartBox.castShadow = true;
          const cartRim = new THREE.Mesh(track(new THREE.BoxGeometry(1.26, 0.1, 1.56)), cartRimMat);
          cartRim.position.y = 0.72;
          const wheelGeo = track(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12));
          wheelGeo.rotateZ(Math.PI / 2);
          const wheels: THREE.Mesh[] = [];
          [
            [-0.58, 0.2, -0.46],
            [0.58, 0.2, -0.46],
            [-0.58, 0.2, 0.46],
            [0.58, 0.2, 0.46],
          ].forEach(([wx, wy, wz]) => {
            const w = new THREE.Mesh(wheelGeo, railMat);
            w.position.set(wx, wy, wz);
            cartGroup.add(w);
            wheels.push(w);
          });

          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const riderPawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          riderPawn.scale.setScalar(1.04);
          riderPawn.position.set(0, 0.45, 0.04);
          riderPawn.rotation.y = Math.PI;
          cartGroup.add(cartBox, cartRim, riderPawn);
          cartGroup.position.set(0, 0, CART_Z);
          scene.add(cartGroup);

          let aiPickedForFork = -1;
          let aiSwitchAtZ = -14;
          let shake = 0;

          return {
            onPointerDown: (ndcX) => {
              if (isCpuControlled) return;
              const lane = ndcX < -0.24 ? 0 : ndcX > 0.24 ? 2 : 1;
              setLaneRef.current(lane);
            },
            onFrame: (dt, elapsed) => {
              if (finishedRef.current) return;

              // End pause after crash or clearing all forks
              if (crashedRef.current || clearedAllRef.current) {
                crashTimerRef.current += dt;
                shake = Math.max(0, shake - dt * 2.5);
                if (crashedRef.current) {
                  cartGroup.rotation.z = Math.sin(elapsed * 26) * 0.16;
                  cartGroup.position.z = Math.min(CART_Z + 1.4, cartGroup.position.z + dt * 1.4);
                  boulderMesh.visible = true;
                  boulderMesh.position.set(cartGroup.position.x, 0.95, CART_Z - 0.9);
                  boulderMesh.rotation.x += dt * 5;
                  boulderMesh.rotation.y += dt * 4;
                }
                camera.position.x = (Math.random() - 0.5) * shake * 0.6;
                if (crashTimerRef.current >= 0.95) {
                  finishedRef.current = true;
                  finishRef.current(scoreRef.current);
                }
                return;
              }

              const speed = 8.4 + Math.min(6, forkNumRef.current - 1) * 1.15;

              // Continuous rail & lantern scrolling
              for (const tie of ties) {
                tie.position.z += speed * dt;
                if (tie.position.z > 9.5) tie.position.z -= tieCount * 2.0;
              }
              for (const sp of sidePosts) {
                sp.position.z += speed * dt;
                if (sp.position.z > 9.5) sp.position.z -= 30;
              }
              wheels.forEach((w) => {
                w.rotation.x -= speed * dt * 1.6;
              });

              // Real AI smoothly picks a lane while the fork rolls closer
              if (isCpuControlled && aiPickedForFork !== forkNumRef.current && forkZRef.current >= aiSwitchAtZ) {
                aiPickedForFork = forkNumRef.current;
                let pick = Math.floor(Math.random() * 3);
                const safeIdx = outcomesRef.current
                  .map((o, i) => (o !== 'trap' ? i : -1))
                  .filter((i) => i >= 0);
                if (cpuDifficulty === 'hard' && Math.random() < 0.42 && safeIdx.length > 0) {
                  pick = safeIdx[Math.floor(Math.random() * safeIdx.length)];
                } else if (cpuDifficulty === 'easy' && Math.random() < 0.28) {
                  const trapIdx = outcomesRef.current.indexOf('trap');
                  if (trapIdx >= 0) pick = trapIdx;
                }
                setLaneRef.current(pick);
              }

              // Move cart smoothly toward selected lane with lively tilt & rail rumble
              const targetX = TRACK_X[laneRef.current];
              const dx = targetX - cartGroup.position.x;
              cartGroup.position.x = THREE.MathUtils.lerp(cartGroup.position.x, targetX, 1 - Math.exp(-11 * dt));
              cartGroup.position.y = Math.abs(Math.sin(elapsed * 20)) * 0.045;
              cartGroup.rotation.z = THREE.MathUtils.clamp(-dx * 0.09, -0.22, 0.22);
              camera.position.x = THREE.MathUtils.lerp(camera.position.x, cartGroup.position.x * 0.22, 1 - Math.exp(-6 * dt));

              // Advance fork gate continuously toward player
              forkZRef.current += speed * dt;
              forkGroup.position.z = forkZRef.current;

              // Highlight active selected arch
              gateLampMats.forEach((mat, idx) => {
                const isSel = idx === laneRef.current;
                mat.emissiveIntensity = isSel ? 1.55 : 0.35;
              });

              if (flashTimerRef.current > 0) {
                flashTimerRef.current = Math.max(0, flashTimerRef.current - dt);
                goldRing.visible = flashKindRef.current === 'gold' || flashKindRef.current === 'safe';
                goldRing.position.set(cartGroup.position.x, 1.0, CART_Z);
                goldRing.scale.setScalar(1 + (0.6 - flashTimerRef.current) * 2.2);
              } else {
                goldRing.visible = false;
              }

              // Evaluate fork pass the instant it crosses the cart!
              if (forkZRef.current >= CART_Z) {
                const chosen = laneRef.current;
                const outcomes = outcomesRef.current;
                const hit = outcomes[chosen];
                setLastOutcomes([...outcomes] as [TrackOutcome, TrackOutcome, TrackOutcome]);

                if (hit === 'trap') {
                  // Instant Game Over!
                  crashedRef.current = true;
                  crashTimerRef.current = 0;
                  shake = 0.75;
                  flashKindRef.current = 'trap';
                  setCrashed(true);
                  sfx.playFail();
                  setStatusMsg(`落石ヒット！即終了！！ 最終得点 ${scoreRef.current}点`);
                  return;
                }

                const gain = hit === 'gold' ? 40 : 20;
                scoreRef.current += gain;
                setScore(scoreRef.current);
                flashKindRef.current = hit;
                flashTimerRef.current = 0.55;
                if (hit === 'gold') {
                  sfx.playSuccess();
                  setStatusMsg(`黄金ルート突破！+${gain}点！次の分岐が来るぞ！`);
                } else {
                  sfx.playCoin();
                  setStatusMsg(`セーフ！+${gain}点！加速して次の分岐へ！`);
                }

                if (forkNumRef.current >= MAX_FORKS) {
                  clearedAllRef.current = true;
                  crashTimerRef.current = 0;
                  sfx.playFanfare();
                  setStatusMsg(`全${MAX_FORKS}分岐ノーミス完全制覇！！`);
                  return;
                }

                // Immediately spawn next oncoming fork with zero stopping!
                forkNumRef.current += 1;
                setForkNum(forkNumRef.current);
                outcomesRef.current = buildTorokkoFork(forkNumRef.current);
                forkZRef.current = FORK_START_Z;
                aiSwitchAtZ = FORK_START_Z + 4 + Math.random() * 6;
              }
            },
          };
        }}
      />

      <div className="grid grid-cols-3 gap-2.5 w-full max-w-lg">
        {TRACK_LABELS.map((label, idx) => {
          const isSel = selectedLane === idx;
          const prevOut = lastOutcomes ? lastOutcomes[idx] : null;
          return (
            <button
              key={label}
              type="button"
              disabled={isCpuControlled || crashed}
              {...makeInstantButtonHandlers(() => setLane(idx), laneBtnPointerRef, isCpuControlled || crashed)}
              className={`rounded-xl border-2 py-2.5 px-2 text-center font-black transition-all touch-none select-none ${
                isSel
                  ? crashed
                    ? 'border-[#EF4444] bg-[#FEF2F2] text-[#991B1B] ring-4 ring-[#EF4444]/40'
                    : 'border-[#0284C7] bg-[#E0F2FE] text-[#0F172A] scale-[0.98] ring-4 ring-[#FACC15]'
                  : idx === 0
                    ? 'border-[#38BDF8] bg-white text-[#0F172A] hover:bg-[#F0F9FF]'
                    : idx === 1
                      ? 'border-[#F59E0B] bg-white text-[#0F172A] hover:bg-[#FFFBEB]'
                      : 'border-[#FB7185] bg-white text-[#0F172A] hover:bg-[#FFF1F2]'
              }`}
            >
              <div className="text-sm">{idx + 1}. {label}</div>
              <div className="text-[11px] font-bold text-[#475569]">
                {crashed && isSel
                  ? '落石！終了'
                  : isSel
                    ? '走行レーン'
                    : prevOut === 'gold'
                      ? '前回:黄金'
                      : prevOut === 'trap'
                        ? '前回:落石'
                        : isMobileMode
                          ? 'タップで選択'
                          : idx === 0
                            ? '← / 1キー'
                            : idx === 1
                              ? '↑ / 2キー'
                              : '→ / 3キー'}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* 12. 弾幕ドッジ！ぐるぐる回避 (3Dサバイバル) */
interface DodgeBall3D {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  mesh: THREE.Mesh;
}

const ARENA_RADIUS = 3.65;
const DODGE_MAX_TIME = 25.0;
const DODGE_PAWN_RADIUS = 0.42;

export const BallDodgeGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [elapsedSec, setElapsedSec] = useState(0);
  const [ballCount, setBallCount] = useState(2);
  const [statusMsg, setStatusMsg] = useState(
    isCpuControlled
      ? `${player.name} が増え続ける球を回避中…`
      : isMobileMode
        ? '増え続ける球をよけろ！(スライド / 十字ボタン)'
        : '増え続ける球をよけろ！(WASD/矢印/マウス)',
  );

  const playerPosRef = useRef({ x: 0, z: 0 });
  const pointerTargetRef = useRef<{ x: number; z: number } | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        keysRef.current.add(e.code);
        pointerTargetRef.current = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1 gap-2">
        <span className="shrink-0">
          球の数: <span className="font-num text-lg text-[#D9381E]">{ballCount}</span>個
        </span>
        <span className="text-[#1F2421] truncate text-center">{statusMsg}</span>
        <span className="shrink-0">
          生存: <span className="font-num text-xl text-[#0284C7]">{elapsedSec.toFixed(1)}s</span>
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D弾幕ドッジ円形アリーナ"
        skyHex={0x0f172a}
        timeScale={timeScale}
        className={`h-64 sm:h-72 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-crosshair'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 7.8, 6.2);
          camera.lookAt(0, 0.2, 0.2);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const floorMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 }));
          const floor = new THREE.Mesh(
            track(new THREE.CylinderGeometry(ARENA_RADIUS + 0.3, ARENA_RADIUS + 0.55, 0.36, 40)),
            floorMat,
          );
          floor.position.y = -0.18;
          floor.receiveShadow = true;
          scene.add(floor);

          const rimMat = track(
            new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.35, roughness: 0.45 }),
          );
          const rim = new THREE.Mesh(track(new THREE.TorusGeometry(ARENA_RADIUS + 0.12, 0.16, 10, 48)), rimMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.y = 0.14;
          scene.add(rim);

          const postMat = track(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7 }));
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.14, 0.72, 8)), postMat);
            post.position.set(Math.cos(a) * (ARENA_RADIUS + 0.2), 0.36, Math.sin(a) * (ARENA_RADIUS + 0.2));
            scene.add(post);
          }

          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const pawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          pawn.scale.setScalar(1.08);
          scene.add(pawn);
          const pawnBody = pawn.getObjectByName('bodyGroup') ?? pawn;

          const ballGeo = track(new THREE.SphereGeometry(0.36, 16, 14));
          const ballColors = [0xef4444, 0xf97316, 0xec4899, 0xa855f7];
          const ballMats = ballColors.map((hex) =>
            track(
              new THREE.MeshStandardMaterial({
                color: hex,
                emissive: hex,
                emissiveIntensity: 0.45,
                roughness: 0.25,
                metalness: 0.3,
              }),
            ),
          );

          const balls: DodgeBall3D[] = [];
          const spawnBall = () => {
            if (balls.length >= 11) return;
            // Spawn along rim far from player
            let angle = Math.random() * Math.PI * 2;
            for (let attempt = 0; attempt < 6; attempt++) {
              const bx = Math.cos(angle) * (ARENA_RADIUS - 0.55);
              const bz = Math.sin(angle) * (ARENA_RADIUS - 0.55);
              if (Math.hypot(bx - playerPosRef.current.x, bz - playerPosRef.current.z) >= 2.2) break;
              angle += Math.PI * 0.45;
            }
            const x = Math.cos(angle) * (ARENA_RADIUS - 0.55);
            const z = Math.sin(angle) * (ARENA_RADIUS - 0.55);
            const aimAngle = Math.atan2(-z, -x) + (Math.random() - 0.5) * 1.1;
            const spd = 2.6 + balls.length * 0.16;
            const mesh = new THREE.Mesh(ballGeo, ballMats[balls.length % ballMats.length]);
            mesh.position.set(x, 0.36, z);
            mesh.castShadow = true;
            scene.add(mesh);
            balls.push({
              x,
              z,
              vx: Math.cos(aimAngle) * spd,
              vz: Math.sin(aimAngle) * spd,
              radius: 0.36,
              mesh,
            });
            setBallCount(balls.length);
          };

          spawnBall();
          spawnBall();

          let gameTime = 0;
          let spawnTimer = 0;
          const aiMoveSpeed = cpuDifficulty === 'hard' ? 4.9 : cpuDifficulty === 'normal' ? 3.85 : 2.95;
          const aiDodgeRange = cpuDifficulty === 'hard' ? 2.5 : cpuDifficulty === 'normal' ? 1.85 : 1.3;
          const rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          const raycaster = new THREE.Raycaster();
          const pointer = new THREE.Vector2();
          const hitPoint = new THREE.Vector3();

          return {
            onPointerMove: (ndcX, ndcY, cam) => {
              if (isCpuControlled) return;
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              if (raycaster.ray.intersectPlane(rayPlane, hitPoint)) {
                pointerTargetRef.current = { x: hitPoint.x, z: hitPoint.z };
              }
            },
            onFrame: (dt, elapsed) => {
              if (finishedRef.current) return;
              gameTime += dt;
              setElapsedSec(Math.min(DODGE_MAX_TIME, gameTime));

              spawnTimer += dt;
              if (spawnTimer >= 2.0 && balls.length < 11) {
                spawnTimer = 0;
                spawnBall();
                sfx.playDrum('ka');
              }

              // Player or Real AI movement
              const p = playerPosRef.current;
              let mvX = 0;
              let mvZ = 0;
              if (isCpuControlled) {
                // Repulsion vector from nearby orbs + gentle pull away from edge
                let fx = -p.x * 0.38;
                let fz = -p.z * 0.38;
                for (const b of balls) {
                  const dx = p.x - b.x;
                  const dz = p.z - b.z;
                  const d = Math.hypot(dx, dz) || 0.001;
                  if (d < aiDodgeRange) {
                    const weight = (aiDodgeRange - d) / Math.max(0.28, d * d);
                    fx += (dx / d) * weight * (cpuDifficulty === 'easy' ? 1.15 : 2.1);
                    fz += (dz / d) * weight * (cpuDifficulty === 'easy' ? 1.15 : 2.1);
                  }
                }
                if (cpuDifficulty === 'easy') {
                  fx += Math.sin(elapsed * 2.1) * 0.6;
                  fz += Math.cos(elapsed * 1.7) * 0.6;
                }
                const fLen = Math.hypot(fx, fz);
                if (fLen > 0.12) {
                  mvX = (fx / fLen) * aiMoveSpeed * dt;
                  mvZ = (fz / fLen) * aiMoveSpeed * dt;
                }
              } else {
                let ix = 0;
                let iz = 0;
                if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) ix -= 1;
                if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) ix += 1;
                if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) iz -= 1;
                if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) iz += 1;
                if (ix !== 0 || iz !== 0) {
                  const len = Math.hypot(ix, iz);
                  mvX = (ix / len) * 5.0 * dt;
                  mvZ = (iz / len) * 5.0 * dt;
                } else if (pointerTargetRef.current) {
                  const next = moveToward2D(
                    p.x,
                    p.z,
                    pointerTargetRef.current.x,
                    pointerTargetRef.current.z,
                    5.0,
                    dt,
                  );
                  mvX = next.x - p.x;
                  mvZ = next.y - p.z;
                }
              }

              p.x += mvX;
              p.z += mvZ;
              const pDist = Math.hypot(p.x, p.z);
              const maxPRad = ARENA_RADIUS - 0.5;
              if (pDist > maxPRad) {
                p.x = (p.x / pDist) * maxPRad;
                p.z = (p.z / pDist) * maxPRad;
              }
              pawn.position.set(p.x, Math.abs(Math.sin(elapsed * 12)) * (Math.hypot(mvX, mvZ) > 0.005 ? 0.14 : 0.03), p.z);
              if (Math.hypot(mvX, mvZ) > 0.005) {
                pawn.rotation.y = Math.atan2(mvX, mvZ);
                pawnBody.rotation.x = 0.16;
              } else {
                pawnBody.rotation.x = THREE.MathUtils.lerp(pawnBody.rotation.x, 0, 1 - Math.exp(-10 * dt));
              }

              // Update bouncing spheres + subtle speed ramp
              const accel = 1 + dt * 0.025;
              for (const b of balls) {
                b.vx *= accel;
                b.vz *= accel;
                b.x += b.vx * dt;
                b.z += b.vz * dt;
                const dFromCenter = Math.hypot(b.x, b.z);
                if (dFromCenter > ARENA_RADIUS - b.radius) {
                  const nx = b.x / dFromCenter;
                  const nz = b.z / dFromCenter;
                  b.x = nx * (ARENA_RADIUS - b.radius);
                  b.z = nz * (ARENA_RADIUS - b.radius);
                  const dot = b.vx * nx + b.vz * nz;
                  if (dot > 0) {
                    b.vx -= 2 * dot * nx;
                    b.vz -= 2 * dot * nz;
                  }
                }
                b.mesh.position.set(b.x, 0.36 + Math.abs(Math.sin(elapsed * 7 + b.radius * 5)) * 0.06, b.z);
                b.mesh.rotation.x += dt * 4;
                b.mesh.rotation.z += dt * 3;

                // Collision with player pawn
                if (Math.hypot(b.x - p.x, b.z - p.z) < b.radius + DODGE_PAWN_RADIUS) {
                  finishedRef.current = true;
                  sfx.playFail();
                  const finalScore = Math.round(gameTime * 10);
                  setStatusMsg(`直撃！！ ${gameTime.toFixed(1)}秒 生存 (${finalScore}点)`);
                  finishRef.current(finalScore);
                  return;
                }
              }

              if (gameTime >= DODGE_MAX_TIME) {
                finishedRef.current = true;
                sfx.playSuccess();
                setStatusMsg(`完全回避クリア！！ 25.0秒 生存 (250点)`);
                finishRef.current(250);
              }
            },
          };
        }}
      />

      {isMobileMode && !isCpuControlled && (
        <div className="flex justify-center pt-1">
          <MobileDPad keysRef={keysRef} fourWay label="移動パッド" />
        </div>
      )}

      <p className="text-xs font-bold text-[#57605A]">
        スコア = 生存秒数 × 10（最大250点） · 2秒ごとに球が1個ずつ追加！
      </p>
    </div>
  );
};

/* 13. 祭り射的！お宝シューティング (3D) */
interface ShootTarget3D {
  id: number;
  kind: 'daruma' | 'koban' | 'maneki' | 'bomb';
  x: number;
  y: number;
  z: number;
  vx: number;
  hit: boolean;
  hitAnim: number;
  radius: number;
  mesh: THREE.Group;
}

const SHOOT_DURATION = 15.0;

interface RoamingMob3D {
  name: string;
  x: number;
  baseY: number;
  z: number;
  speed: number;
  dir: number;
  pauseTimer: number;
  spinAnim: number;
  radius: number;
  mesh: THREE.Group;
  hitFlashMat: THREE.MeshBasicMaterial;
}

interface MobShooter3D {
  baseX: number;
  x: number;
  targetX: number;
  z: number;
  cooldown: number;
  recoilAnim: number;
  corkAnim: number;
  corkStart: THREE.Vector3;
  corkEnd: THREE.Vector3;
  mesh: THREE.Group;
  corkMesh: THREE.Mesh;
}

export const FestivalShootGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [timeLeft, setTimeLeft] = useState(SHOOT_DURATION);
  const [score, setScore] = useState(0);
  const [lastHit, setLastHit] = useState(
    isCpuControlled
      ? `${player.name} が照準を合わせて射撃中…`
      : '達磨/小判+15 · 金猫+35 · 爆弾-15 · モブ+0',
  );

  const aimRef = useRef({ x: 0, y: 1.5 });
  const pointerTargetRef = useRef<{ x: number; y: number } | null>(null);
  const queuedShotTimerRef = useRef(0);
  const keysRef = useRef<Set<string>>(new Set());
  const scoreRef = useRef(0);
  const fireRequestedRef = useRef(false);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        pointerTargetRef.current = null;
        queuedShotTimerRef.current = 0;
        keysRef.current.add(e.code);
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        fireRequestedRef.current = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1 gap-2">
        <span className="shrink-0">
          残り: <span className="font-num text-lg text-[#D9381E]">{timeLeft.toFixed(1)}s</span>
        </span>
        <span className="text-[#1F2421] truncate text-center text-xs sm:text-sm">{lastHit}</span>
        <span className="shrink-0">
          得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D祭り射的屋台ステージ"
        skyHex={0x7f1d1d}
        timeScale={timeScale}
        className={`h-64 sm:h-72 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-none'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 2.0, 7.6);
          camera.lookAt(0, 1.55, -1.6);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shelfMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 }));
          const backWallMat = track(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 }));

          const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(10.8, 5.4, 0.3)), backWallMat);
          backWall.position.set(0, 2.2, -3.0);
          scene.add(backWall);

          // Upper & Lower wooden shelves
          const lowerShelf = new THREE.Mesh(track(new THREE.BoxGeometry(9.4, 0.24, 1.2)), shelfMat);
          lowerShelf.position.set(0, 0.65, -1.6);
          const upperShelf = new THREE.Mesh(track(new THREE.BoxGeometry(9.4, 0.24, 1.2)), shelfMat);
          upperShelf.position.set(0, 2.15, -1.85);
          scene.add(lowerShelf, upperShelf);

          // Red & white festival awning stripes
          const redStripe = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
          const whiteStripe = track(new THREE.MeshStandardMaterial({ color: 0xfef2f2, roughness: 0.5 }));
          for (let i = 0; i < 9; i++) {
            const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 0.55, 0.6)), i % 2 === 0 ? redStripe : whiteStripe);
            stripe.position.set(-4.48 + i * 1.12, 3.85, -1.4);
            stripe.rotation.x = 0.25;
            scene.add(stripe);
          }

          // Active Player Pawn aiming in foreground
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const shooter = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          shooter.scale.setScalar(1.0);
          shooter.position.set(0, -0.35, 3.6);
          shooter.rotation.y = Math.PI;
          scene.add(shooter);

          // Visible 3D Crosshair
          const aimMat = track(
            new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: false }),
          );
          const crosshair = new THREE.Group();
          const aimRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.04, 8, 24)), aimMat);
          const aimDot = new THREE.Mesh(track(new THREE.CircleGeometry(0.06, 12)), aimMat);
          crosshair.add(aimRing, aimDot);
          crosshair.renderOrder = 20;
          crosshair.position.set(0, 1.5, -0.9);
          scene.add(crosshair);

          // Cork projectile pellet
          const corkMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.8 }));
          const cork = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 10)), corkMat);
          cork.rotation.x = Math.PI / 2;
          cork.visible = false;
          scene.add(cork);
          let corkAnim = 0;
          const corkStart = new THREE.Vector3();
          const corkEnd = new THREE.Vector3();

          // Target assets
          const darumaTex = track(createDarumaFaceTexture(maxAniso));
          const darumaMat = track(new THREE.MeshStandardMaterial({ map: darumaTex, roughness: 0.3 }));
          const kobanMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2 }));
          const manekiMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xd97706, emissiveIntensity: 0.35, metalness: 0.65, roughness: 0.22 }),
          );
          const bombMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 }));
          const fuseMat = track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 }));

          const darumaGeo = track(new THREE.SphereGeometry(0.38, 14, 12));
          const kobanGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 16));
          const manekiBodyGeo = track(new THREE.ConeGeometry(0.3, 0.68, 14));
          const manekiHeadGeo = track(new THREE.SphereGeometry(0.24, 12, 10));
          const bombGeo = track(new THREE.SphereGeometry(0.34, 14, 12));
          const fuseGeo = track(new THREE.SphereGeometry(0.1, 8, 8));

          const targets: ShootTarget3D[] = [];
          let nextTargetId = 1;

          const makeTarget = (row: 'lower' | 'upper', forcedKind?: ShootTarget3D['kind']) => {
            const r = Math.random();
            const kind: ShootTarget3D['kind'] =
              forcedKind ?? (r < 0.36 ? 'daruma' : r < 0.68 ? 'koban' : r < 0.84 ? 'maneki' : 'bomb');
            const dir = row === 'upper' ? -1 : 1;
            const g = new THREE.Group();
            if (kind === 'daruma') {
              const m = new THREE.Mesh(darumaGeo, darumaMat);
              m.rotation.y = -Math.PI / 2;
              m.position.y = 0.38;
              g.add(m);
            } else if (kind === 'koban') {
              const m = new THREE.Mesh(kobanGeo, kobanMat);
              m.rotation.x = Math.PI / 2;
              m.scale.set(0.8, 1, 1.25);
              m.position.y = 0.42;
              g.add(m);
            } else if (kind === 'maneki') {
              const body = new THREE.Mesh(manekiBodyGeo, manekiMat);
              body.position.y = 0.34;
              const head = new THREE.Mesh(manekiHeadGeo, manekiMat);
              head.position.y = 0.72;
              g.add(body, head);
            } else {
              const b = new THREE.Mesh(bombGeo, bombMat);
              b.position.y = 0.35;
              const fuse = new THREE.Mesh(fuseGeo, fuseMat);
              fuse.position.set(0, 0.74, 0);
              g.add(b, fuse);
            }
            const x = dir > 0 ? -4.8 : 4.8;
            const y = row === 'upper' ? 2.28 : 0.78;
            const z = row === 'upper' ? -1.8 : -1.55;
            g.position.set(x, y, z);
            scene.add(g);
            const speedBase = kind === 'maneki' ? 2.9 : row === 'upper' ? 2.3 : 1.75;
            targets.push({
              id: nextTargetId++,
              kind,
              x,
              y,
              z,
              vx: dir * (speedBase + Math.random() * 0.7),
              hit: false,
              hitAnim: 0,
              radius: kind === 'maneki' ? 0.56 : 0.62,
              mesh: g,
            });
          };

          // Populate opening shelves
          (['lower', 'upper'] as const).forEach((row, rIdx) => {
            for (let i = 0; i < 3; i++) {
              makeTarget(row, i === 1 && rIdx === 1 ? 'maneki' : undefined);
              targets[targets.length - 1].x = -3.0 + i * 2.8;
              targets[targets.length - 1].mesh.position.x = targets[targets.length - 1].x;
            }
          });

          // 2 unrelated roaming festival mobs crossing the shooting gallery!
          const otherCharIds = CHARACTER_ORDER.filter((id) => id !== player.characterId);
          const mobChar1 = otherCharIds[0] ?? 'tanuki';
          const mobChar2 = otherCharIds[1] ?? otherCharIds[0] ?? 'kappa';
          const createMob = (
            charId: typeof mobChar1,
            label: string,
            startX: number,
            baseY: number,
            z: number,
            speed: number,
            dir: number,
            bandColor: number,
          ): RoamingMob3D => {
            const group = new THREE.Group();
            const pawn = createCharacterPawnGroup(charId, CHARACTERS[charId].color, shadowTex);
            pawn.scale.setScalar(0.84);
            group.add(pawn);

            // Bright festival headband / visor tag so players recognize them as unrelated bystanders
            const bandMat = track(
              new THREE.MeshStandardMaterial({ color: bandColor, emissive: bandColor, emissiveIntensity: 0.28, roughness: 0.35 }),
            );
            const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.28, 0.045, 8, 18)), bandMat);
            band.rotation.x = Math.PI / 2;
            band.position.y = 0.92;
            group.add(band);

            // Tiny exclamation halo shown briefly when bonked
            const hitFlashMat = track(
              new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0, side: THREE.DoubleSide }),
            );
            const halo = new THREE.Mesh(track(new THREE.RingGeometry(0.32, 0.48, 16)), hitFlashMat);
            halo.position.set(0, 0.85, 0.38);
            group.add(halo);

            group.position.set(startX, baseY, z);
            scene.add(group);
            return {
              name: label,
              x: startX,
              baseY,
              z,
              speed,
              dir,
              pauseTimer: 0,
              spinAnim: 0,
              radius: 0.62,
              mesh: group,
              hitFlashMat,
            };
          };

          const mobs: RoamingMob3D[] = [
            createMob(mobChar1, 'お祭り見物客', -3.6, 0.42, -0.78, 1.55, 1, 0x38bdf8),
            createMob(mobChar2, '通りすがりモブ', 3.4, 1.92, -1.08, 1.95, -1, 0xf472b6),
          ];

          // 2 unrelated mob shooters standing on the shooter's side (foreground left & right)
          const shooterMobChar1 = otherCharIds[2] ?? otherCharIds[0] ?? 'maneki';
          const shooterMobChar2 = otherCharIds[1] ?? otherCharIds[0] ?? 'kappa';
          const corkGeoShared = track(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 10));
          const barrelGeo = track(new THREE.CylinderGeometry(0.055, 0.065, 0.95, 10));
          const barrelMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 }));

          const createMobShooter = (
            charId: typeof mobChar1,
            baseX: number,
            z: number,
            bandColor: number,
            initialCooldown: number,
          ): MobShooter3D => {
            const g = new THREE.Group();
            const pawn = createCharacterPawnGroup(charId, CHARACTERS[charId].color, shadowTex);
            pawn.scale.setScalar(0.86);
            g.add(pawn);

            // Bright headband marking them as unrelated festival bystanders
            const bandMat = track(
              new THREE.MeshStandardMaterial({
                color: bandColor,
                emissive: bandColor,
                emissiveIntensity: 0.3,
                roughness: 0.35,
              }),
            );
            const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.28, 0.045, 8, 18)), bandMat);
            band.rotation.x = Math.PI / 2;
            band.position.y = 0.94;
            g.add(band);

            // Little wooden cork rifle pointing forward at the gallery
            const barrel = new THREE.Mesh(barrelGeo, barrelMat);
            barrel.rotation.x = Math.PI / 2;
            barrel.position.set(0.28, 0.62, 0.52);
            g.add(barrel);

            g.position.set(baseX, -0.38, z);
            g.rotation.y = Math.PI;
            scene.add(g);

            const corkMesh = new THREE.Mesh(
              corkGeoShared,
              track(
                new THREE.MeshStandardMaterial({
                  color: bandColor,
                  emissive: bandColor,
                  emissiveIntensity: 0.45,
                  roughness: 0.4,
                }),
              ),
            );
            corkMesh.rotation.x = Math.PI / 2;
            corkMesh.visible = false;
            scene.add(corkMesh);

            return {
              baseX,
              x: baseX,
              targetX: baseX,
              z,
              cooldown: initialCooldown,
              recoilAnim: 0,
              corkAnim: 0,
              corkStart: new THREE.Vector3(),
              corkEnd: new THREE.Vector3(),
              mesh: g,
              corkMesh,
            };
          };

          const mobShooters: MobShooter3D[] = [
            createMobShooter(shooterMobChar1, -2.15, 3.5, 0x10b981, 0.75),
            createMobShooter(shooterMobChar2, 2.15, 3.5, 0xa855f7, 1.35),
          ];

          const mobQuotes = [
            'あっ！無関係なモブに当たった！(+0点)',
            '通りすがりのモブだ！邪魔だよ〜！(+0点)',
            'おっと！見物客が弾をブロック！(+0点)',
          ];

          const fireShot = () => {
            const ax = aimRef.current.x;
            const ay = aimRef.current.y;
            corkAnim = 1.0;
            corkStart.set(shooter.position.x, 0.6, 3.2);
            corkEnd.set(ax, ay, -1.65);

            // Check unrelated roaming mobs FIRST — they stand closer to the camera and block shots!
            for (const m of mobs) {
              const md = Math.hypot(m.x - ax, m.baseY + 0.62 - ay);
              if (md <= m.radius) {
                m.spinAnim = 1.0;
                corkEnd.set(m.x, m.baseY + 0.62, m.z);
                sfx.playDiceTick();
                setLastHit(mobQuotes[Math.floor(Math.random() * mobQuotes.length)]);
                return;
              }
            }

            // Check closest live target to crosshair
            let best: ShootTarget3D | null = null;
            let bestDist = 999;
            for (const t of targets) {
              if (t.hit) continue;
              const d = Math.hypot(t.x - ax, t.y + 0.4 - ay);
              if (d <= t.radius && d < bestDist) {
                best = t;
                bestDist = d;
              }
            }

            if (best) {
              best.hit = true;
              best.hitAnim = 1.0;
              if (best.kind === 'maneki') {
                scoreRef.current += 35;
                sfx.playSuccess();
                setLastHit('金の招き猫ヒット！ +35点！！');
              } else if (best.kind === 'bomb') {
                scoreRef.current = Math.max(0, scoreRef.current - 15);
                sfx.playMinus();
                setLastHit('爆弾に当たった！ -15点…');
              } else {
                scoreRef.current += 15;
                sfx.playCoin();
                setLastHit(best.kind === 'daruma' ? 'ダルマ命中！ +15点' : '小判命中！ +15点');
              }
              setScore(scoreRef.current);
            } else {
              sfx.playStep();
            }
          };

          let gameTime = 0;
          let spawnTimer = 0;
          let aiCooldown = cpuDifficulty === 'hard' ? 0.52 : cpuDifficulty === 'easy' ? 0.95 : 0.7;
          const aiSpeed = cpuDifficulty === 'hard' ? 7.8 : cpuDifficulty === 'easy' ? 4.4 : 6.0;
          const aiBombMistake = cpuDifficulty === 'hard' ? 0.03 : cpuDifficulty === 'easy' ? 0.22 : 0.1;
          const aiMobDistract = cpuDifficulty === 'hard' ? 0.02 : cpuDifficulty === 'easy' ? 0.24 : 0.1;

          return {
            onPointerMove: (ndcX, ndcY) => {
              if (isCpuControlled) return;
              pointerTargetRef.current = {
                x: THREE.MathUtils.clamp(ndcX * 4.9, -4.4, 4.4),
                y: THREE.MathUtils.clamp(1.6 + ndcY * 2.1, 0.5, 3.4),
              };
            },
            onPointerDown: (ndcX, ndcY) => {
              if (isCpuControlled) return;
              const tx = THREE.MathUtils.clamp(ndcX * 4.9, -4.4, 4.4);
              const ty = THREE.MathUtils.clamp(1.6 + ndcY * 2.1, 0.5, 3.4);
              pointerTargetRef.current = { x: tx, y: ty };
              if (Math.hypot(tx - aimRef.current.x, ty - aimRef.current.y) <= 0.45) {
                fireRequestedRef.current = true;
                queuedShotTimerRef.current = 0;
              } else {
                queuedShotTimerRef.current = 0.45;
              }
            },
            onFrame: (dt, elapsed) => {
              if (finishedRef.current) return;
              gameTime += dt;
              const rem = Math.max(0, SHOOT_DURATION - gameTime);
              setTimeLeft(rem);

              // Keyboard aim or real AI aim sweep
                if (isCpuControlled) {
                  let targetX: number | null = null;
                  let targetY: number | null = null;
                  let targetVx = 0;
                  let bestScore = -999;
                  const pickBomb = Math.random() < aiBombMistake * dt;
                  const pickMob = Math.random() < aiMobDistract * dt;
                  for (const t of targets) {
                    if (t.hit || Math.abs(t.x) > 4.1) continue;
                    if (t.kind === 'bomb' && !pickBomb) continue;
                    // On normal/hard, skip targets currently blocked by a mob
                    const blockedByMob =
                      cpuDifficulty !== 'easy' &&
                      mobs.some((m) => Math.hypot(m.x - t.x, m.baseY + 0.62 - (t.y + 0.4)) < m.radius * 0.9);
                    if (blockedByMob) continue;
                    const val = t.kind === 'maneki' ? 50 : t.kind === 'bomb' ? 30 : 25;
                    const d = Math.hypot(t.x - aimRef.current.x, t.y + 0.4 - aimRef.current.y);
                    const pri = val - d * 6;
                    if (pri > bestScore) {
                      bestScore = pri;
                      targetX = t.x;
                      targetY = t.y + 0.4;
                      targetVx = t.vx;
                    }
                  }
                  if (pickMob) {
                    const m = mobs[Math.floor(Math.random() * mobs.length)];
                    targetX = m.x;
                    targetY = m.baseY + 0.62;
                    targetVx = m.dir * m.speed;
                  }
                  if (targetX !== null && targetY !== null) {
                    const tx = targetX + targetVx * 0.12;
                    const ty = targetY;
                    const dx = tx - aimRef.current.x;
                    const dy = ty - aimRef.current.y;
                    const d = Math.hypot(dx, dy);
                    if (d > 0.05) {
                      const step = Math.min(d, aiSpeed * dt);
                      aimRef.current.x += (dx / d) * step;
                      aimRef.current.y += (dy / d) * step;
                    }
                    aiCooldown -= dt;
                    if (d < (cpuDifficulty === 'hard' ? 0.36 : 0.65) && aiCooldown <= 0) {
                      fireShot();
                      aiCooldown =
                        cpuDifficulty === 'hard' ? 0.46 : cpuDifficulty === 'easy' ? 0.92 : 0.68;
                    }
                  }
                } else {
                  let dx = 0;
                  let dy = 0;
                  if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) dx -= 1;
                  if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) dx += 1;
                  if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) dy += 1;
                  if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) dy -= 1;
                  const SHOOT_AIM_SPEED = 8.2;
                  if (dx !== 0 || dy !== 0) {
                    pointerTargetRef.current = null;
                    const len = Math.hypot(dx, dy);
                    aimRef.current.x = THREE.MathUtils.clamp(
                      aimRef.current.x + (dx / len) * SHOOT_AIM_SPEED * dt,
                      -4.4,
                      4.4,
                    );
                    aimRef.current.y = THREE.MathUtils.clamp(
                      aimRef.current.y + (dy / len) * SHOOT_AIM_SPEED * dt,
                      0.5,
                      3.4,
                    );
                  } else if (pointerTargetRef.current) {
                    const next = moveToward2D(
                      aimRef.current.x,
                      aimRef.current.y,
                      pointerTargetRef.current.x,
                      pointerTargetRef.current.y,
                      SHOOT_AIM_SPEED,
                      dt,
                    );
                    aimRef.current.x = next.x;
                    aimRef.current.y = next.y;
                    if (queuedShotTimerRef.current > 0 && next.distRemaining <= 0.45) {
                      queuedShotTimerRef.current = 0;
                      fireRequestedRef.current = true;
                    }
                  }
                  if (queuedShotTimerRef.current > 0) {
                    queuedShotTimerRef.current = Math.max(0, queuedShotTimerRef.current - dt);
                  }
                  if (fireRequestedRef.current) {
                    fireRequestedRef.current = false;
                    queuedShotTimerRef.current = 0;
                    fireShot();
                  }
                }

                // Animate the 2 unrelated roaming festival mobs
                for (let mi = 0; mi < mobs.length; mi++) {
                  const m = mobs[mi];
                  if (m.spinAnim > 0) {
                    m.spinAnim = Math.max(0, m.spinAnim - dt * 2.4);
                    const bounce = Math.sin(m.spinAnim * Math.PI) * 0.52;
                    m.mesh.position.set(m.x, m.baseY + bounce, m.z);
                    m.mesh.rotation.y = (1 - m.spinAnim) * Math.PI * 4;
                    m.hitFlashMat.opacity = m.spinAnim * 0.9;
                  } else {
                    if (m.pauseTimer > 0) {
                      m.pauseTimer -= dt;
                      m.mesh.position.set(m.x, m.baseY + Math.abs(Math.sin(elapsed * 8 + mi)) * 0.08, m.z);
                      m.mesh.rotation.y = Math.sin(elapsed * 4 + mi) * 0.35;
                    } else {
                      m.x += m.dir * m.speed * dt;
                      if (m.x > 4.0) {
                        m.x = 4.0;
                        m.dir = -1;
                        m.pauseTimer = 0.45 + Math.random() * 0.45;
                      } else if (m.x < -4.0) {
                        m.x = -4.0;
                        m.dir = 1;
                        m.pauseTimer = 0.45 + Math.random() * 0.45;
                      } else if (Math.random() < dt * 0.22) {
                        m.pauseTimer = 0.55;
                      }
                      m.mesh.position.set(m.x, m.baseY + Math.abs(Math.sin(elapsed * 9 + mi * 2)) * 0.14, m.z);
                      m.mesh.rotation.y = m.dir > 0 ? Math.PI * 0.32 : -Math.PI * 0.32;
                    }
                    m.hitFlashMat.opacity = 0;
                  }
                }

                // Animate the 2 unrelated mob shooters on the player's side (harmless chaotic shots!)
                for (let si = 0; si < mobShooters.length; si++) {
                  const s = mobShooters[si];
                  s.cooldown -= dt;
                  if (s.cooldown <= 0 && rem > 0.4) {
                    s.cooldown = 1.45 + Math.random() * 1.1;
                    s.recoilAnim = 1.0;
                    s.corkAnim = 1.0;
                    const sideShift = (Math.random() - 0.5) * 0.9;
                    s.targetX = s.baseX + sideShift;

                    // Aim playfully at a random roaming mob or target (purely visual, no score impact)
                    let tx = THREE.MathUtils.clamp(s.baseX + (Math.random() - 0.5) * 2.8, -4.0, 4.0);
                    let ty = 0.9 + Math.random() * 2.1;
                    let tz = -1.65;
                    if (Math.random() < 0.45 && mobs.length > 0) {
                      const rm = mobs[Math.floor(Math.random() * mobs.length)];
                      tx = rm.x;
                      ty = rm.baseY + 0.6;
                      tz = rm.z;
                      rm.spinAnim = Math.max(rm.spinAnim, 0.75);
                    } else if (targets.length > 0) {
                      const rt = targets[Math.floor(Math.random() * targets.length)];
                      tx = rt.x;
                      ty = rt.y + 0.35;
                      tz = rt.z;
                    }
                    s.corkStart.set(s.x, 0.55, s.z - 0.45);
                    s.corkEnd.set(tx, ty, tz);
                    sfx.playDiceTick();
                  }

                  s.x = THREE.MathUtils.lerp(s.x, s.targetX, 1 - Math.exp(-5 * dt));
                  if (s.recoilAnim > 0) {
                    s.recoilAnim = Math.max(0, s.recoilAnim - dt * 5.0);
                  }
                  const hopY = s.recoilAnim > 0 ? Math.sin(s.recoilAnim * Math.PI) * 0.2 : Math.abs(Math.sin(elapsed * 5 + si * 2)) * 0.04;
                  s.mesh.position.set(s.x, -0.38 + hopY, s.z + s.recoilAnim * 0.22);
                  s.mesh.rotation.y = Math.PI + Math.sin(elapsed * 2.2 + si * 1.7) * 0.14;

                  if (s.corkAnim > 0) {
                    s.corkAnim = Math.max(0, s.corkAnim - dt * 4.8);
                    const t = 1 - s.corkAnim;
                    s.corkMesh.visible = true;
                    s.corkMesh.position.lerpVectors(s.corkStart, s.corkEnd, t);
                    s.corkMesh.position.y += Math.sin(t * Math.PI) * 0.25;
                  } else {
                    s.corkMesh.visible = false;
                  }
                }

                crosshair.position.set(aimRef.current.x, aimRef.current.y, -0.8);
                crosshair.rotation.z = elapsed * 0.8;
                shooter.position.x = THREE.MathUtils.lerp(
                  shooter.position.x,
                  aimRef.current.x * 0.32,
                  1 - Math.exp(-10 * dt),
                );

                if (corkAnim > 0) {
                  corkAnim = Math.max(0, corkAnim - dt * 6.5);
                  const t = 1 - corkAnim;
                  cork.visible = true;
                  cork.position.lerpVectors(corkStart, corkEnd, t);
                } else {
                  cork.visible = false;
                }

                spawnTimer += dt;
                if (spawnTimer >= 0.95 && targets.length < 9 && rem > 1.0) {
                  spawnTimer = 0;
                  makeTarget(Math.random() < 0.5 ? 'upper' : 'lower');
                }

                for (let i = targets.length - 1; i >= 0; i--) {
                  const t = targets[i];
                  if (t.hit) {
                    t.hitAnim -= dt * 3.5;
                    t.mesh.rotation.x = -((1 - t.hitAnim) * Math.PI * 0.55);
                    t.mesh.position.y -= dt * 1.4;
                    if (t.hitAnim <= 0) {
                      scene.remove(t.mesh);
                      targets.splice(i, 1);
                    }
                    continue;
                  }
                  t.x += t.vx * dt;
                  t.mesh.position.x = t.x;
                  if (t.kind === 'maneki') {
                    t.mesh.position.y = t.y + Math.abs(Math.sin(elapsed * 6)) * 0.08;
                  }
                  if (Math.abs(t.x) > 5.4) {
                    scene.remove(t.mesh);
                    targets.splice(i, 1);
                  }
                }

                if (rem <= 0) {
                  finishedRef.current = true;
                  sfx.playSuccess();
                  finishRef.current(scoreRef.current);
                }
              },
          };
        }}
      />

      {isMobileMode && !isCpuControlled && (
        <div className="flex items-center justify-center gap-5 w-full max-w-md mx-auto pt-1 touch-none select-none">
          <MobileDPad keysRef={keysRef} fourWay label="照準パッド" />
          <button
            type="button"
            data-testid="mobile-fire-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              fireRequestedRef.current = true;
            }}
            className="h-24 w-28 shrink-0 rounded-2xl border-2 border-[#991B1B] bg-[#D9381E] font-display text-lg font-black text-white shadow-md active:scale-95 active:bg-[#B91C1C] touch-none select-none"
          >
            発射！
          </button>
        </div>
      )}

      <p className="text-xs font-bold text-[#57605A]">
        {isMobileMode
          ? '画面スライド / 照準パッドで狙って「発射！」をタップ！通行モブ2体＆横やり射撃モブ2体が大騒ぎ！'
          : 'マウス移動で照準 · クリック / Space で射撃！通行モブ2体＆横やり射撃モブ2体が大騒ぎ！'}
      </p>
    </div>
  );
};
