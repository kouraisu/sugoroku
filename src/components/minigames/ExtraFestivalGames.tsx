import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS, CHARACTER_ORDER } from '../../game/boardData';
import { createCharacterPawnGroup } from '../../three/models';
import { createContactShadowTexture, createWoodBoardTexture } from '../../three/textures';
import { useControlMode } from '../../game/controlMode';
import { makeInstantButtonHandlers, moveToward2D } from './inputFairness';
import { MiniGamePlayProps } from './MochiAndTimingGames';
import { MiniGame3DStage, useMiniGameSfx } from './MiniGame3DStage';
import { MobileDPad } from './MobileTouchControls';

/* 14. 大縄跳び！タイミングジャンプ (即終了サバイバル) */
const ROPE_MAX_JUMPS = 25;
const ROPE_POINTS_PER_JUMP = 8;

export const RopeJumpGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [jumps, setJumps] = useState(0);
  const [score, setScore] = useState(0);
  const [statusMsg, setStatusMsg] = useState(
    isCpuControlled
      ? `${player.name} が大縄に挑んでいます…`
      : isMobileMode
        ? '大縄が足元に来たら画面 or ボタンをタップでジャンプ！'
        : '大縄が足元に来たらクリック / Space でジャンプ！',
  );

  const jumpReqRef = useRef(false);
  const jumpsRef = useRef(0);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const lastJumpBtnPointerRef = useRef(-Infinity);

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') && !e.repeat) {
        e.preventDefault();
        jumpReqRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1 gap-2">
        <span className="shrink-0">
          回数: <span className="font-num text-lg text-[#0284C7]">{jumps}/{ROPE_MAX_JUMPS}</span>
        </span>
        <span className="text-[#1F2421] truncate text-center text-xs sm:text-sm">{statusMsg}</span>
        <span className="shrink-0">
          得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D大縄跳び神社ステージ"
        skyHex={0x93c5fd}
        timeScale={timeScale}
        className={`h-64 sm:h-72 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-pointer'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 3.0, 9.2);
          camera.lookAt(0, 1.35, 0);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const deck = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.5, 0.4, 5.2)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 })),
          );
          deck.position.set(0, -0.2, 0);
          deck.receiveShadow = true;
          scene.add(deck);

          // Red shrine torii posts turning the rope
          const postMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }));
          const goldMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.25 }),
          );
          const leftPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 12)), postMat);
          leftPost.position.set(-3.8, 1.8, 0);
          const rightPost = leftPost.clone();
          rightPost.position.x = 3.8;
          const leftCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 12, 10)), goldMat);
          leftCap.position.set(-3.8, 3.65, 0);
          const rightCap = leftCap.clone();
          rightCap.position.x = 3.8;
          scene.add(leftPost, rightPost, leftCap, rightCap);

          // Two rope turner characters on the sides
          const shadowTex = track(createContactShadowTexture());
          const turnerIds = CHARACTER_ORDER.filter((id) => id !== player.characterId);
          const turnerL = createCharacterPawnGroup(
            turnerIds[0] ?? 'tanuki',
            CHARACTERS[turnerIds[0] ?? 'tanuki'].color,
            shadowTex,
          );
          turnerL.position.set(-4.35, 0, 0);
          turnerL.rotation.y = Math.PI / 2;
          const turnerR = createCharacterPawnGroup(
            turnerIds[1] ?? 'kappa',
            CHARACTERS[turnerIds[1] ?? 'kappa'].color,
            shadowTex,
          );
          turnerR.position.set(4.35, 0, 0);
          turnerR.rotation.y = -Math.PI / 2;
          scene.add(turnerL, turnerR);

          // Active jumper pawn in the center
          const charMeta = CHARACTERS[player.characterId];
          const jumper = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          jumper.scale.setScalar(1.08);
          jumper.position.set(0, 0, 0);
          scene.add(jumper);

          // Glowing warning strip directly under feet showing where rope sweeps
          const stripMat = track(
            new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.4 }),
          );
          const strip = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 0.04, 0.34)), stripMat);
          strip.position.set(0, 0.02, 0);
          scene.add(strip);

          // Rotating jump rope arc pivoted around X axis at y = 1.55
          const ropePivot = new THREE.Group();
          ropePivot.position.set(0, 1.55, 0);
          const ropePts: THREE.Vector3[] = [];
          for (let i = 0; i <= 20; i++) {
            const t = i / 20;
            const x = THREE.MathUtils.lerp(-3.8, 3.8, t);
            const sag = Math.sin(t * Math.PI) * 1.48;
            ropePts.push(new THREE.Vector3(x, -sag, 0));
          }
          const ropeCurve = new THREE.CatmullRomCurve3(ropePts);
          const ropeMat = track(
            new THREE.MeshStandardMaterial({
              color: 0xfef3c7,
              emissive: 0xf59e0b,
              emissiveIntensity: 0.35,
              roughness: 0.4,
            }),
          );
          const ropeMesh = new THREE.Mesh(track(new THREE.TubeGeometry(ropeCurve, 24, 0.095, 8, false)), ropeMat);
          ropePivot.add(ropeMesh);
          scene.add(ropePivot);

          let angle = -Math.PI * 0.9; // Starts well above/behind so player has reaction time
          let angularSpeed = 2.65;
          let py = 0;
          let vy = 0;
          let grounded = true;
          let lastCyclePassed = -1;
          let trippedAnim = 0;
          let aiMistakeRoll =
            cpuDifficulty === 'hard'
              ? 0.05
              : cpuDifficulty === 'normal'
                ? 0.14
                : 0.25;
          let aiPlannedJumpAngle = -0.52;
          let aiTargetMiss = false;

          const triggerJump = () => {
            if (!grounded || finishedRef.current) return;
            grounded = false;
            vy = 7.6;
            sfx.playStep();
          };

          const rollNextAiDecision = () => {
            const missChance =
              cpuDifficulty === 'hard'
                ? jumpsRef.current >= 14
                  ? 0.08
                  : 0.015
                : cpuDifficulty === 'normal'
                  ? 0.05 + jumpsRef.current * 0.008
                  : 0.14 + jumpsRef.current * 0.015;
            aiTargetMiss = Math.random() < Math.min(0.45, Math.max(aiMistakeRoll * 0.2, missChance));
            const jitter =
              cpuDifficulty === 'hard' ? 0.08 : cpuDifficulty === 'normal' ? 0.2 : 0.35;
            aiPlannedJumpAngle = -0.58 + (Math.random() - 0.5) * jitter;
            aiMistakeRoll = Math.max(0.02, aiMistakeRoll);
          };
          rollNextAiDecision();

          return {
            onPointerDown: () => {
              if (!isCpuControlled) jumpReqRef.current = true;
            },
            onFrame: (dt, elapsed) => {
              if (finishedRef.current) {
                trippedAnim += dt * 4;
                jumper.rotation.x = Math.min(Math.PI * 0.45, trippedAnim);
                return;
              }

              // Jump physics
              if (!grounded) {
                vy -= 21.5 * dt;
                py += vy * dt;
                if (py <= 0) {
                  py = 0;
                  vy = 0;
                  grounded = true;
                }
              }

              if (jumpReqRef.current) {
                jumpReqRef.current = false;
                triggerJump();
              }

              const prevCycle = Math.floor((angle + Math.PI) / (Math.PI * 2));
              angle += angularSpeed * dt;
              const curCycle = Math.floor((angle + Math.PI) / (Math.PI * 2));
              const phase = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); // 0 = directly under feet!
              const signedPhase = phase > Math.PI ? phase - Math.PI * 2 : phase;

              // Real AI jumps when the rope approaches from the front (-0.85.. -0.25)
              if (
                isCpuControlled &&
                grounded &&
                !aiTargetMiss &&
                signedPhase >= aiPlannedJumpAngle - 0.14 &&
                signedPhase <= aiPlannedJumpAngle + 0.12
              ) {
                triggerJump();
              }

              ropePivot.rotation.x = angle;
              // Turners bounce subtly in sync with the rope
              const turnerBob = Math.abs(Math.sin(angle)) * 0.16;
              turnerL.position.y = turnerBob;
              turnerR.position.y = turnerBob;

              // Highlight floor warning strip as rope swings down
              const dangerGlow = Math.max(0, 1 - Math.abs(signedPhase) / 0.9);
              stripMat.opacity = 0.25 + dangerGlow * 0.65;
              stripMat.color.setHex(dangerGlow > 0.6 ? 0xef4444 : 0xfef08a);

              // Position jumper with lively squash/stretch
              jumper.position.y = py;
              const stretch = grounded ? 1 + Math.sin(elapsed * 8) * 0.02 : 1.08;
              jumper.scale.set(1.08 / Math.sqrt(stretch), 1.08 * stretch, 1.08 / Math.sqrt(stretch));

              // Check rope crossing directly underneath jumper (around phase = 0)
              if (Math.abs(signedPhase) < 0.2 && curCycle !== lastCyclePassed && angle > 0) {
                if (py < 0.36) {
                  // Tripped! Instant game over!
                  finishedRef.current = true;
                  sfx.playFail();
                  const finalScore = jumpsRef.current * ROPE_POINTS_PER_JUMP;
                  setStatusMsg(`引っかかった！！ ${jumpsRef.current}回クリア (${finalScore}点)`);
                  finishRef.current(finalScore);
                  return;
                }
                lastCyclePassed = curCycle;
                jumpsRef.current += 1;
                const newScore = jumpsRef.current * ROPE_POINTS_PER_JUMP;
                setJumps(jumpsRef.current);
                setScore(newScore);
                sfx.playCoin();
                angularSpeed = Math.min(6.1, 2.65 + jumpsRef.current * 0.145);
                setStatusMsg(
                  jumpsRef.current % 5 === 0
                    ? `ナイス！${jumpsRef.current}回！スピードアップ！！`
                    : `セーフ！+${ROPE_POINTS_PER_JUMP}点`,
                );
                rollNextAiDecision();

                if (jumpsRef.current >= ROPE_MAX_JUMPS) {
                  finishedRef.current = true;
                  sfx.playSuccess();
                  setStatusMsg(`完全制覇！！ 25回連続クリア (200点)`);
                  finishRef.current(ROPE_MAX_JUMPS * ROPE_POINTS_PER_JUMP);
                  return;
                }
              }

              // Re-roll AI decision cleanly at the top of each rotation
              if (curCycle !== prevCycle) {
                rollNextAiDecision();
              }
            },
          };
        }}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={isCpuControlled}
          {...makeInstantButtonHandlers(
            () => {
              if (!isCpuControlled) jumpReqRef.current = true;
            },
            lastJumpBtnPointerRef,
            isCpuControlled,
          )}
          className={`rounded-xl bg-[#0284C7] font-black text-white shadow hover:bg-[#0369A1] disabled:opacity-50 cursor-pointer touch-none select-none ${
            isMobileMode ? 'px-8 py-4 text-base' : 'px-6 py-2.5 text-sm'
          }`}
        >
          {isMobileMode ? 'ジャンプ！' : 'ジャンプ！(Space)'}
        </button>
        <p className="text-xs font-bold text-[#57605A]">
          1回成功 +8点 · 引っかかった時点で即終了 · どんどん加速！
        </p>
      </div>
    </div>
  );
};

/* 15. 金魚すくい！ポイ名人 (3D) */
interface Goldfish3D {
  kind: 'red' | 'gold' | 'black';
  points: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  turnTimer: number;
  caught: boolean;
  mesh: THREE.Group;
  tail: THREE.Mesh;
}

const SCOOP_DURATION = 14.0;
const BASIN_HALF_X = 3.55;
const BASIN_HALF_Z = 2.15;

export const GoldfishScoopGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [timeLeft, setTimeLeft] = useState(SCOOP_DURATION);
  const [score, setScore] = useState(0);
  const [poiHp, setPoiHp] = useState(3);
  const [statusMsg, setStatusMsg] = useState(
    isCpuControlled
      ? `${player.name} が金魚をねらっています…`
      : '赤+15 · 金+30 · 黒+10 · 空振りでポイにダメージ！',
  );

  const aimRef = useRef({ x: 0, z: 0 });
  const pointerTargetRef = useRef<{ x: number; z: number } | null>(null);
  const queuedScoopTimerRef = useRef(0);
  const keysRef = useRef<Set<string>>(new Set());
  const scoopReqRef = useRef(false);
  const scoreRef = useRef(0);
  const hpRef = useRef(3);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        pointerTargetRef.current = null;
        queuedScoopTimerRef.current = 0;
        keysRef.current.add(e.code);
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        scoopReqRef.current = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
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
          <span className="ml-2 text-xs text-[#0284C7]">ポイ耐久: {'♥'.repeat(Math.max(0, poiHp))}{'♡'.repeat(Math.max(0, 3 - poiHp))}</span>
        </span>
        <span className="text-[#1F2421] truncate text-center text-xs sm:text-sm hidden sm:inline">
          {statusMsg}
        </span>
        <span className="shrink-0">
          得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D金魚すくい水槽ステージ"
        skyHex={0x0c4a6e}
        timeScale={timeScale}
        className={`h-64 sm:h-72 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-none'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 6.4, 6.35);
          camera.lookAt(0, 0, 0.75);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const rimMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.65 }));

          // Wooden basin walls
          const wallN = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 0.9, 0.45)), rimMat);
          wallN.position.set(0, 0.2, -2.6);
          const wallS = wallN.clone();
          wallS.position.z = 2.6;
          const wallW = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.9, 5.65)), rimMat);
          wallW.position.set(-4.0, 0.2, 0);
          const wallE = wallW.clone();
          wallE.position.x = 4.0;
          scene.add(wallN, wallS, wallW, wallE);

          // Water basin floor & cyan translucent water surface
          const floor = new THREE.Mesh(
            track(new THREE.PlaneGeometry(7.9, 5.1)),
            track(new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.85 })),
          );
          floor.rotation.x = -Math.PI / 2;
          floor.position.y = -0.22;
          scene.add(floor);

          const water = new THREE.Mesh(
            track(new THREE.PlaneGeometry(7.9, 5.1)),
            track(
              new THREE.MeshStandardMaterial({
                color: 0x22d3ee,
                transparent: true,
                opacity: 0.38,
                roughness: 0.12,
                metalness: 0.1,
              }),
            ),
          );
          water.rotation.x = -Math.PI / 2;
          water.position.y = 0.08;
          scene.add(water);

          // Subtle ripple ring shown on scoop
          const rippleMat = track(
            new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, side: THREE.DoubleSide }),
          );
          const ripple = new THREE.Mesh(track(new THREE.RingGeometry(0.35, 0.52, 24)), rippleMat);
          ripple.rotation.x = -Math.PI / 2;
          ripple.position.y = 0.12;
          scene.add(ripple);
          let rippleAnim = 0;

          // Player's paper Poi net
          const poiGroup = new THREE.Group();
          const poiRim = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.56, 0.055, 8, 24)),
            track(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })),
          );
          poiRim.rotation.x = Math.PI / 2;
          const poiPaperMat = track(
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
          );
          const poiPaper = new THREE.Mesh(track(new THREE.CircleGeometry(0.53, 24)), poiPaperMat);
          poiPaper.rotation.x = -Math.PI / 2;
          const poiHandle = new THREE.Mesh(
            track(new THREE.BoxGeometry(0.14, 0.05, 0.88)),
            track(new THREE.MeshStandardMaterial({ color: 0xfca5a5, roughness: 0.5 })),
          );
          poiHandle.position.set(0, 0, 0.94);
          poiGroup.add(poiRim, poiPaper, poiHandle);
          poiGroup.position.set(0, 0.35, 0);
          scene.add(poiGroup);

          // Player's own character pawn crouching behind the south edge of the basin
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const playerPawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          playerPawn.scale.setScalar(0.95);
          playerPawn.position.set(0, 0, 3.25);
          playerPawn.rotation.y = Math.PI;
          scene.add(playerPawn);

          // Shared fish geometries/materials
          const bodyGeo = track(new THREE.SphereGeometry(0.24, 12, 10));
          const tailGeo = track(new THREE.ConeGeometry(0.18, 0.34, 8));
          const redMat = track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.25, roughness: 0.25 }));
          const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4, metalness: 0.72, roughness: 0.2 }));
          const blackMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 }));

          const fishes: Goldfish3D[] = [];
          const spawnFish = (forcedKind?: Goldfish3D['kind']) => {
            const r = Math.random();
            const kind: Goldfish3D['kind'] =
              forcedKind ?? (r < 0.22 ? 'gold' : r < 0.74 ? 'red' : 'black');
            const mat = kind === 'gold' ? goldMat : kind === 'red' ? redMat : blackMat;
            const g = new THREE.Group();
            const body = new THREE.Mesh(bodyGeo, mat);
            body.scale.set(0.72, 0.58, 1.32);
            const tail = new THREE.Mesh(tailGeo, mat);
            tail.rotation.x = Math.PI / 2;
            tail.scale.set(0.5, 1, 1.15);
            tail.position.set(0, 0, -0.34);
            g.add(body, tail);

            const angle = Math.random() * Math.PI * 2;
            const speed = kind === 'gold' ? 2.65 : kind === 'red' ? 1.8 : 1.15;
            const fx = (Math.random() - 0.5) * 6.0;
            const fz = (Math.random() - 0.5) * 3.6;
            g.position.set(fx, -0.04, fz);
            scene.add(g);
            fishes.push({
              kind,
              points: kind === 'gold' ? 30 : kind === 'red' ? 15 : 10,
              x: fx,
              z: fz,
              vx: Math.cos(angle) * speed,
              vz: Math.sin(angle) * speed,
              speed,
              turnTimer: 1.2 + Math.random() * 1.6,
              caught: false,
              mesh: g,
              tail,
            });
          };

          for (let i = 0; i < 8; i++) spawnFish(i === 0 ? 'gold' : i === 1 ? 'gold' : undefined);

          let dipAnim = 0;
          let gameTime = 0;
          let aiCooldown = cpuDifficulty === 'hard' ? 0.52 : cpuDifficulty === 'easy' ? 1.05 : 0.76;
          const aiSpeed = cpuDifficulty === 'hard' ? 5.6 : cpuDifficulty === 'easy' ? 3.0 : 4.2;

          const performScoop = () => {
            if (dipAnim > 0.1 || finishedRef.current) return;
            dipAnim = 1.0;
            rippleAnim = 1.0;
            ripple.position.set(aimRef.current.x, 0.12, aimRef.current.z);

            let bestIdx = -1;
            let bestDist = 0.86;
            for (let i = 0; i < fishes.length; i++) {
              const f = fishes[i];
              if (f.caught) continue;
              const d = Math.hypot(f.x - aimRef.current.x, f.z - aimRef.current.z);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
              }
            }

            if (bestIdx >= 0) {
              const caught = fishes[bestIdx];
              caught.caught = true;
              scene.remove(caught.mesh);
              fishes.splice(bestIdx, 1);
              scoreRef.current += caught.points;
              setScore(scoreRef.current);
              if (caught.kind === 'gold') {
                sfx.playSuccess();
                setStatusMsg(`金の金魚ゲット！！ +${caught.points}点！`);
              } else {
                sfx.playCoin();
                setStatusMsg(`${caught.kind === 'red' ? '赤' : '黒'}の金魚をすくった！ +${caught.points}点`);
              }
              spawnFish();
            } else {
              hpRef.current = Math.max(0, hpRef.current - 1);
              setPoiHp(hpRef.current);
              poiPaperMat.opacity = 0.18 + (hpRef.current / 3) * 0.37;
              sfx.playMinus();
              setStatusMsg(hpRef.current <= 0 ? 'ポイが破れた！！終了！' : `空振り…ポイ耐久残り${hpRef.current}`);
              if (hpRef.current <= 0) {
                finishedRef.current = true;
                sfx.playFail();
                finishRef.current(scoreRef.current);
              }
            }
          };

          const rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
          const raycaster = new THREE.Raycaster();
          const pointer = new THREE.Vector2();
          const hitPt = new THREE.Vector3();

          return {
            onPointerMove: (ndcX, ndcY, cam) => {
              if (isCpuControlled) return;
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              if (raycaster.ray.intersectPlane(rayPlane, hitPt)) {
                pointerTargetRef.current = {
                  x: THREE.MathUtils.clamp(hitPt.x, -BASIN_HALF_X, BASIN_HALF_X),
                  z: THREE.MathUtils.clamp(hitPt.z, -BASIN_HALF_Z, BASIN_HALF_Z),
                };
              }
            },
            onPointerDown: (ndcX, ndcY, cam) => {
              if (isCpuControlled) return;
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              if (raycaster.ray.intersectPlane(rayPlane, hitPt)) {
                const tx = THREE.MathUtils.clamp(hitPt.x, -BASIN_HALF_X, BASIN_HALF_X);
                const tz = THREE.MathUtils.clamp(hitPt.z, -BASIN_HALF_Z, BASIN_HALF_Z);
                pointerTargetRef.current = { x: tx, z: tz };
                if (Math.hypot(tx - aimRef.current.x, tz - aimRef.current.z) <= 0.45) {
                  scoopReqRef.current = true;
                  queuedScoopTimerRef.current = 0;
                } else {
                  queuedScoopTimerRef.current = 0.45;
                }
              }
            },
            onFrame: (dt, elapsed) => {
              if (finishedRef.current) return;
              gameTime += dt;
              const rem = Math.max(0, SCOOP_DURATION - gameTime);
              setTimeLeft(rem);

              // Human keyboard or Real AI steering
              if (isCpuControlled) {
                let targetFish: Goldfish3D | null = null;
                let bestScore = -999;
                for (const f of fishes) {
                  const d = Math.hypot(f.x - aimRef.current.x, f.z - aimRef.current.z);
                  const valueWeight = cpuDifficulty === 'easy' ? 12 : f.points * 1.15;
                  const s = valueWeight - d * 7;
                  if (s > bestScore) {
                    bestScore = s;
                    targetFish = f;
                  }
                }
                if (targetFish) {
                  const dx = targetFish.x - aimRef.current.x;
                  const dz = targetFish.z - aimRef.current.z;
                  const d = Math.hypot(dx, dz);
                  if (d > 0.04) {
                    const step = Math.min(d, aiSpeed * dt);
                    aimRef.current.x += (dx / d) * step;
                    aimRef.current.z += (dz / d) * step;
                  }
                  aiCooldown -= dt;
                  const triggerRad = cpuDifficulty === 'hard' ? 0.56 : cpuDifficulty === 'normal' ? 0.72 : 0.92;
                  if (d < triggerRad && aiCooldown <= 0) {
                    // Easy AI occasionally whiffs slightly off-center
                    if (cpuDifficulty === 'easy' && Math.random() < 0.25) {
                      aimRef.current.x += (Math.random() - 0.5) * 1.1;
                    }
                    performScoop();
                    aiCooldown =
                      cpuDifficulty === 'hard' ? 0.54 : cpuDifficulty === 'normal' ? 0.78 : 1.12;
                  }
                }
              } else {
                let ix = 0;
                let iz = 0;
                if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) ix -= 1;
                if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) ix += 1;
                if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) iz -= 1;
                if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) iz += 1;
                const POI_MOVE_SPEED = 7.2;
                if (ix !== 0 || iz !== 0) {
                  pointerTargetRef.current = null;
                  const len = Math.hypot(ix, iz);
                  aimRef.current.x = THREE.MathUtils.clamp(
                    aimRef.current.x + (ix / len) * POI_MOVE_SPEED * dt,
                    -BASIN_HALF_X,
                    BASIN_HALF_X,
                  );
                  aimRef.current.z = THREE.MathUtils.clamp(
                    aimRef.current.z + (iz / len) * POI_MOVE_SPEED * dt,
                    -BASIN_HALF_Z,
                    BASIN_HALF_Z,
                  );
                } else if (pointerTargetRef.current) {
                  const next = moveToward2D(
                    aimRef.current.x,
                    aimRef.current.z,
                    pointerTargetRef.current.x,
                    pointerTargetRef.current.z,
                    POI_MOVE_SPEED,
                    dt,
                  );
                  aimRef.current.x = next.x;
                  aimRef.current.z = next.y;
                  if (queuedScoopTimerRef.current > 0 && next.distRemaining <= 0.45) {
                    queuedScoopTimerRef.current = 0;
                    scoopReqRef.current = true;
                  }
                }
                if (queuedScoopTimerRef.current > 0) {
                  queuedScoopTimerRef.current = Math.max(0, queuedScoopTimerRef.current - dt);
                }
                if (scoopReqRef.current) {
                  scoopReqRef.current = false;
                  queuedScoopTimerRef.current = 0;
                  performScoop();
                }
              }

              // Animate Poi net dip
              if (dipAnim > 0) {
                dipAnim = Math.max(0, dipAnim - dt * 4.2);
              }
              const dipY = dipAnim > 0 ? 0.35 - Math.sin(dipAnim * Math.PI) * 0.42 : 0.35;
              poiGroup.position.set(aimRef.current.x, dipY, aimRef.current.z);

              // Animate player character following the Poi horizontally and leaning in on scoop
              const targetPawnX = THREE.MathUtils.clamp(aimRef.current.x * 0.72, -3.0, 3.0);
              playerPawn.position.x = THREE.MathUtils.lerp(playerPawn.position.x, targetPawnX, 1 - Math.exp(-10 * dt));
              playerPawn.position.y = Math.abs(Math.sin(elapsed * 4.5)) * 0.06;
              playerPawn.rotation.x = dipAnim > 0 ? Math.sin(dipAnim * Math.PI) * 0.28 : 0.08;
              playerPawn.rotation.y = Math.PI + THREE.MathUtils.clamp((aimRef.current.x - playerPawn.position.x) * 0.16, -0.35, 0.35);

              if (rippleAnim > 0) {
                rippleAnim = Math.max(0, rippleAnim - dt * 2.4);
                rippleMat.opacity = rippleAnim * 0.75;
                const sc = 1 + (1 - rippleAnim) * 2.0;
                ripple.scale.setScalar(sc);
              } else {
                rippleMat.opacity = 0;
              }

              // Swim goldfish smoothly around basin
              for (const f of fishes) {
                f.turnTimer -= dt;
                if (f.turnTimer <= 0) {
                  f.turnTimer = 1.0 + Math.random() * 1.8;
                  const ang = Math.atan2(f.vz, f.vx) + (Math.random() - 0.5) * 1.3;
                  f.vx = Math.cos(ang) * f.speed;
                  f.vz = Math.sin(ang) * f.speed;
                }
                f.x += f.vx * dt;
                f.z += f.vz * dt;
                if (f.x > BASIN_HALF_X || f.x < -BASIN_HALF_X) {
                  f.vx *= -1;
                  f.x = THREE.MathUtils.clamp(f.x, -BASIN_HALF_X, BASIN_HALF_X);
                }
                if (f.z > BASIN_HALF_Z || f.z < -BASIN_HALF_Z) {
                  f.vz *= -1;
                  f.z = THREE.MathUtils.clamp(f.z, -BASIN_HALF_Z, BASIN_HALF_Z);
                }
                f.mesh.position.set(f.x, -0.04 + Math.sin(elapsed * 4 + f.speed) * 0.03, f.z);
                f.mesh.rotation.y = Math.atan2(f.vx, f.vz);
                f.tail.rotation.y = Math.sin(elapsed * 14 * f.speed * 0.6) * 0.45;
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
          <MobileDPad keysRef={keysRef} fourWay label="ポイ移動パッド" />
          <button
            type="button"
            data-testid="mobile-scoop-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              scoopReqRef.current = true;
            }}
            className="h-24 w-28 shrink-0 rounded-2xl border-2 border-[#0369A1] bg-[#0284C7] font-display text-lg font-black text-white shadow-md active:scale-95 active:bg-[#0369A1] touch-none select-none"
          >
            すくう！
          </button>
        </div>
      )}

      <p className="text-xs font-bold text-[#57605A]">
        {isMobileMode
          ? '画面スライド / 移動パッドでポイを動かし「すくう！」をタップ！空振りはポイ耐久が減るので確実に狙おう'
          : 'マウス/WASDでポイ移動 · クリック / Space ですくう！空振りはポイ耐久が減るので確実に狙おう'}
      </p>
    </div>
  );
};

/* 16. タヌキ叩き！お祭りモグラ (3D 3×3) */
type MoleKind = 'tanuki' | 'kitsune_gold' | 'bomb';

interface MoleSlot3D {
  idx: number;
  x: number;
  z: number;
  state: 'hidden' | 'up';
  kind: MoleKind;
  timer: number;
  height: number;
  hitFlash: number;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  earL: THREE.Mesh;
  earR: THREE.Mesh;
  fuseMesh: THREE.Mesh;
}

const WHACK_DURATION = 14.0;
const GRID_X = [-2.2, 0, 2.2] as const;
const GRID_Z = [-1.7, 0.25, 2.2] as const;

export const WhackTanukiGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [timeLeft, setTimeLeft] = useState(WHACK_DURATION);
  const [score, setScore] = useState(0);
  const [statusMsg, setStatusMsg] = useState(
    isCpuControlled
      ? `${player.name} がタヌキ叩きに挑戦中…`
      : isMobileMode
        ? 'タヌキ+15 · 金キツネ+35 · 爆弾-15 (穴 or 数字ボタンをタップ)'
        : 'タヌキ+15 · 金キツネ+35 · 爆弾-15 (クリック / 1〜9キー)',
  );

  const scoreRef = useRef(0);
  const hitReqIdxRef = useRef<number | null>(null);
  const pointerWorldRef = useRef<{ x: number; z: number } | null>(null);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const m = /^Digit([1-9])$/.exec(e.code) || /^Numpad([1-9])$/.exec(e.code);
      if (m && !e.repeat) {
        e.preventDefault();
        hitReqIdxRef.current = Number(m[1]) - 1;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1 gap-2">
        <span className="shrink-0">
          残り: <span className="font-num text-lg text-[#D9381E]">{timeLeft.toFixed(1)}s</span>
        </span>
        <span className="text-[#1F2421] truncate text-center text-xs sm:text-sm">{statusMsg}</span>
        <span className="shrink-0">
          得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="3Dタヌキ叩きお祭り屋台ステージ"
        skyHex={0x78350f}
        timeScale={timeScale}
        className={`h-64 sm:h-72 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-pointer'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 6.2, 7.65);
          camera.lookAt(0, 0.15, -0.25);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const table = new THREE.Mesh(
            track(new THREE.BoxGeometry(8.2, 0.6, 6.8)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 })),
          );
          table.position.set(0, -0.32, 0.25);
          scene.add(table);

          const holeMat = track(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.95 }));
          const rimMat = track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 }));
          const tanukiMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.5 }));
          const goldKitsuneMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.35, metalness: 0.68, roughness: 0.22 }),
          );
          const bombMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.6 }));
          const fuseMat = track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 }));

          const headGeo = track(new THREE.SphereGeometry(0.42, 14, 12));
          const earGeo = track(new THREE.ConeGeometry(0.14, 0.28, 8));
          const fuseGeo = track(new THREE.SphereGeometry(0.12, 8, 8));

          const slots: MoleSlot3D[] = [];
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
              const idx = r * 3 + c;
              const x = GRID_X[c];
              const z = GRID_Z[r];

              const hole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 20)), holeMat);
              hole.position.set(x, 0.02, z);
              const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.66, 0.09, 8, 22)), rimMat);
              rim.rotation.x = Math.PI / 2;
              rim.position.set(x, 0.06, z);
              scene.add(hole, rim);

              const g = new THREE.Group();
              const bodyMesh = new THREE.Mesh(headGeo, tanukiMat);
              bodyMesh.position.y = 0.36;
              const earL = new THREE.Mesh(earGeo, tanukiMat);
              earL.position.set(-0.24, 0.76, 0);
              earL.rotation.z = 0.3;
              const earR = new THREE.Mesh(earGeo, tanukiMat);
              earR.position.set(0.24, 0.76, 0);
              earR.rotation.z = -0.3;
              const fuseMesh = new THREE.Mesh(fuseGeo, fuseMat);
              fuseMesh.position.set(0, 0.85, 0);
              fuseMesh.visible = false;
              g.add(bodyMesh, earL, earR, fuseMesh);
              g.position.set(x, -0.82, z);
              scene.add(g);

              slots.push({
                idx,
                x,
                z,
                state: 'hidden',
                kind: 'tanuki',
                timer: 0,
                height: 0,
                hitFlash: 0,
                group: g,
                bodyMesh,
                earL,
                earR,
                fuseMesh,
              });
            }
          }

          // Visible 3D wooden mallet that swings over the clicked / AI-targeted hole
          const malletGroup = new THREE.Group();
          const malletHead = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.28, 0.28, 0.78, 12)),
            track(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42 })),
          );
          malletHead.rotation.z = Math.PI / 2;
          malletHead.position.y = 1.05;
          const malletHandle = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.07, 0.09, 1.35, 10)),
            track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 })),
          );
          malletHandle.position.set(0, 1.05, 0.65);
          malletHandle.rotation.x = Math.PI / 2;
          malletGroup.add(malletHead, malletHandle);
          malletGroup.position.set(0, 0.35, 0.25);
          scene.add(malletGroup);

          // Player's own character pawn behind the north edge of the table cheering & tracking the mallet
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const playerPawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          playerPawn.scale.setScalar(1.0);
          playerPawn.position.set(0, 0, -3.55);
          playerPawn.rotation.y = 0;
          scene.add(playerPawn);

          let malletSwing = 0;
          const malletTarget = { x: 0, z: 0.25 };

          const popRandomSlot = () => {
            const hidden = slots.filter((s) => s.state === 'hidden');
            if (hidden.length === 0) return;
            const slot = hidden[Math.floor(Math.random() * hidden.length)];
            const r = Math.random();
            slot.kind = r < 0.22 ? 'kitsune_gold' : r < 0.76 ? 'tanuki' : 'bomb';
            slot.state = 'up';
            slot.timer = slot.kind === 'kitsune_gold' ? 1.1 : 1.45 + Math.random() * 0.45;
            const mat =
              slot.kind === 'kitsune_gold'
                ? goldKitsuneMat
                : slot.kind === 'bomb'
                  ? bombMat
                  : tanukiMat;
            slot.bodyMesh.material = mat;
            slot.earL.material = mat;
            slot.earR.material = mat;
            slot.earL.visible = slot.kind !== 'bomb';
            slot.earR.visible = slot.kind !== 'bomb';
            slot.fuseMesh.visible = slot.kind === 'bomb';
          };

          const whackSlot = (idx: number) => {
            if (finishedRef.current) return;
            const slot = slots[idx];
            if (!slot) return;
            malletTarget.x = slot.x;
            malletTarget.z = slot.z;
            malletSwing = 1.0;

            if (slot.state !== 'up' || slot.height < 0.35) {
              sfx.playStep();
              return;
            }
            slot.state = 'hidden';
            slot.hitFlash = 1.0;
            if (slot.kind === 'kitsune_gold') {
              scoreRef.current += 35;
              sfx.playSuccess();
              setStatusMsg('金のキツネヒット！！ +35点！');
            } else if (slot.kind === 'bomb') {
              scoreRef.current = Math.max(0, scoreRef.current - 15);
              sfx.playMinus();
              setStatusMsg('爆弾を叩いた！ -15点…');
            } else {
              scoreRef.current += 15;
              sfx.playDrum('don');
              setStatusMsg('タヌキ命中！ +15点');
            }
            setScore(scoreRef.current);
          };

          // Open with 2 characters already popping up
          popRandomSlot();
          popRandomSlot();

          let gameTime = 0;
          let spawnTimer = 0;
          let aiCooldown = cpuDifficulty === 'hard' ? 0.44 : cpuDifficulty === 'easy' ? 0.92 : 0.66;
          const aiBombMistake = cpuDifficulty === 'hard' ? 0.03 : cpuDifficulty === 'easy' ? 0.24 : 0.1;

          const rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.15);
          const raycaster = new THREE.Raycaster();
          const pointer = new THREE.Vector2();
          const hitPt = new THREE.Vector3();

          const findNearestSlot = (wx: number, wz: number): number => {
            let best = -1;
            let bestD = 1.15;
            for (const s of slots) {
              const d = Math.hypot(s.x - wx, s.z - wz);
              if (d < bestD) {
                bestD = d;
                best = s.idx;
              }
            }
            return best;
          };

          return {
            onPointerMove: (ndcX, ndcY, cam) => {
              if (isCpuControlled) return;
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              if (raycaster.ray.intersectPlane(rayPlane, hitPt)) {
                pointerWorldRef.current = { x: hitPt.x, z: hitPt.z };
                malletTarget.x = THREE.MathUtils.clamp(hitPt.x, -2.8, 2.8);
                malletTarget.z = THREE.MathUtils.clamp(hitPt.z, -2.2, 2.6);
              }
            },
            onPointerDown: (ndcX, ndcY, cam) => {
              if (isCpuControlled) return;
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              if (raycaster.ray.intersectPlane(rayPlane, hitPt)) {
                const idx = findNearestSlot(hitPt.x, hitPt.z);
                if (idx >= 0) whackSlot(idx);
              }
            },
            onFrame: (dt) => {
              if (finishedRef.current) return;
              gameTime += dt;
              const rem = Math.max(0, WHACK_DURATION - gameTime);
              setTimeLeft(rem);

              if (!isCpuControlled && hitReqIdxRef.current !== null) {
                const idx = hitReqIdxRef.current;
                hitReqIdxRef.current = null;
                whackSlot(idx);
              }

              spawnTimer += dt;
              const spawnInterval = Math.max(0.46, 0.78 - gameTime * 0.02);
              const activeCount = slots.filter((s) => s.state === 'up').length;
              if (spawnTimer >= spawnInterval && activeCount < 4 && rem > 0.6) {
                spawnTimer = 0;
                popRandomSlot();
              }

              // Real AI picks the highest-value popped target & visibly swings the mallet
              if (isCpuControlled) {
                aiCooldown -= dt;
                if (aiCooldown <= 0) {
                  const pickBomb = Math.random() < aiBombMistake;
                  let chosen: MoleSlot3D | null = null;
                  let bestVal = -999;
                  for (const s of slots) {
                    if (s.state !== 'up' || s.height < 0.45) continue;
                    if (s.kind === 'bomb' && !pickBomb) continue;
                    const val =
                      s.kind === 'kitsune_gold' ? 50 : s.kind === 'bomb' ? 35 : 22;
                    if (val > bestVal) {
                      bestVal = val;
                      chosen = s;
                    }
                  }
                  if (chosen) {
                    whackSlot(chosen.idx);
                    aiCooldown =
                      cpuDifficulty === 'hard'
                        ? 0.46
                        : cpuDifficulty === 'normal'
                          ? 0.68
                          : 0.96;
                  }
                }
              }

              for (const s of slots) {
                if (s.state === 'up') {
                  s.timer -= dt;
                  s.height = THREE.MathUtils.lerp(s.height, 1.0, 1 - Math.exp(-14 * dt));
                  if (s.timer <= 0) s.state = 'hidden';
                } else {
                  s.height = THREE.MathUtils.lerp(s.height, 0.0, 1 - Math.exp(-14 * dt));
                }
                if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt * 5);
                s.group.position.y = -0.82 + s.height * 0.9;
                s.group.scale.y = s.hitFlash > 0 ? 0.55 : 1.0;
              }

              // Smooth mallet glide + slam rotation
              malletGroup.position.x = THREE.MathUtils.lerp(malletGroup.position.x, malletTarget.x, 1 - Math.exp(-18 * dt));
              malletGroup.position.z = THREE.MathUtils.lerp(malletGroup.position.z, malletTarget.z, 1 - Math.exp(-18 * dt));
              if (malletSwing > 0) {
                malletSwing = Math.max(0, malletSwing - dt * 6.5);
                malletGroup.rotation.x = Math.sin(malletSwing * Math.PI) * 0.85;
              } else {
                malletGroup.rotation.x = 0;
              }

              // Track player character smoothly behind the board and hop on every whack
              const targetPawnX = THREE.MathUtils.clamp(malletTarget.x * 0.78, -2.8, 2.8);
              playerPawn.position.x = THREE.MathUtils.lerp(playerPawn.position.x, targetPawnX, 1 - Math.exp(-10 * dt));
              playerPawn.position.y = Math.abs(Math.sin(gameTime * 4.5)) * 0.08 + (malletSwing > 0 ? Math.sin(malletSwing * Math.PI) * 0.32 : 0);
              playerPawn.rotation.y = THREE.MathUtils.clamp((malletTarget.x - playerPawn.position.x) * 0.22, -0.4, 0.4);

              if (rem <= 0) {
                finishedRef.current = true;
                sfx.playSuccess();
                finishRef.current(scoreRef.current);
              }
            },
          };
        }}
      />

      {!isCpuControlled && (
        <div
          data-testid="mobile-whack-pad"
          className={`grid grid-cols-3 gap-2 w-full max-w-[240px] mx-auto touch-none select-none ${
            isMobileMode ? '' : 'sm:hidden'
          }`}
        >
          {Array.from({ length: 9 }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                hitReqIdxRef.current = idx;
              }}
              className="h-11 rounded-xl border-2 border-[#B45309]/50 bg-white font-num text-sm font-black text-[#1F2421] shadow-sm active:scale-95 active:bg-[#FEF3C7] touch-none select-none"
            >
              {idx + 1}
            </button>
          ))}
        </div>
      )}

      <p className="text-xs font-bold text-[#57605A]">
        {isMobileMode
          ? '穴 または 1〜9の数字ボタンをタップで叩く！爆弾は避けて金のキツネ(+35点)を狙おう'
          : '穴をクリック または 数字キー 1〜9 で叩く！爆弾は避けて金のキツネ(+35点)を狙おう'}
      </p>
    </div>
  );
};
