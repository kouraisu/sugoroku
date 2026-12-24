import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS } from '../../game/boardData';
import { createCharacterPawnGroup } from '../../three/models';
import {
  createContactShadowTexture,
  createDarumaFaceTexture,
  createEmaKanjiTexture,
  createWoodBoardTexture,
} from '../../three/textures';
import { useControlMode } from '../../game/controlMode';
import { makeInstantButtonHandlers, moveToward1D } from './inputFairness';
import { MiniGamePlayProps } from './MochiAndTimingGames';
import { MiniGame3DStage, useMiniGameSfx } from './MiniGame3DStage';
import { MobileDPad } from './MobileTouchControls';

/* 4. 落ちてくる小判キャッチ (3D) */
interface FallingItem3D {
  x: number; // -4.5 .. 4.5
  y: number; // 4.8 .. -0.4
  speed: number;
  kind: 'koban' | 'daruma' | 'iron';
  mesh: THREE.Group;
  shadow: THREE.Mesh;
}

export const KobanCatchGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12.0);
  const basketXRef = useRef(0); // -4.4 .. 4.4
  const pointerTargetXRef = useRef<number | null>(null);
  const scoreRef = useRef(0);
  const keysRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);
  const catchBounceRef = useRef(0);
  const hurtRecoilRef = useRef(0);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        pointerTargetXRef.current = null;
        keysRef.current.add(e.code);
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
    <div className="flex flex-col items-center gap-3 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>残り: <span className="font-num text-lg text-[#D9381E]">{timeLeft.toFixed(1)}s</span></span>
        <span className="text-xs text-[#57605A]">
          {isCpuControlled
            ? `AI (${player.name}) がカゴを操作中…`
            : '小判+10 · 達磨+25 · 鉄球-15 (← → / マウス移動)'}
        </span>
        <span>得点: <span className="font-num text-xl text-[#1F2421]">{score}</span></span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D小判キャッチステージ"
        skyHex={0xbae6fd}
        timeScale={timeScale}
        className={`h-64 sm:h-72 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-ew-resize'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 3.6, 8.6);
          camera.lookAt(0, 1.8, 0);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const floorMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.75 }));
          const floorGeo = track(new THREE.BoxGeometry(12, 0.35, 3.6));
          const floor = new THREE.Mesh(floorGeo, floorMat);
          floor.position.y = -0.175;
          floor.receiveShadow = true;
          scene.add(floor);

          // Festive festival lantern posts at stage corners
          const postMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }));
          const lanternMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.5 }),
          );
          const postGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 4.6, 10));
          const lanternGeo = track(new THREE.SphereGeometry(0.36, 12, 10));
          [-4.9, 4.9].forEach((px) => {
            const post = new THREE.Mesh(postGeo, postMat);
            post.position.set(px, 2.3, -1.4);
            const lant = new THREE.Mesh(lanternGeo, lanternMat);
            lant.position.set(px, 4.3, -1.0);
            lant.scale.set(1, 1.25, 1);
            scene.add(post, lant);
          });

          // 3D Woven Bamboo Basket carried by the Player's Character Pawn
          const basketGroup = new THREE.Group();
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const carrierPawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          carrierPawn.scale.setScalar(1.22);
          carrierPawn.position.set(0, 0, -0.78);
          basketGroup.add(carrierPawn);
          const carrierBody = carrierPawn.getObjectByName('bodyGroup') ?? carrierPawn;

          const bambooMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }));
          const rimMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 }));
          const cupGeo = track(new THREE.CylinderGeometry(0.92, 0.68, 0.68, 18));
          const cup = new THREE.Mesh(cupGeo, bambooMat);
          cup.position.set(0, 0.42, 0.12);
          cup.castShadow = true;
          const rimGeo = track(new THREE.TorusGeometry(0.92, 0.08, 8, 20));
          const rim = new THREE.Mesh(rimGeo, rimMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.set(0, 0.76, 0.12);
          basketGroup.add(cup, rim);
          scene.add(basketGroup);

          // Shared geometries/materials for falling 3D props
          const kobanMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.85 }));
          const darumaTex = track(createDarumaFaceTexture(maxAniso));
          const darumaMat = track(new THREE.MeshStandardMaterial({ map: darumaTex, roughness: 0.3 }));
          const ironMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 }));
          const shadowMat = track(
            new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.25 }),
          );

          const kobanGeo = track(new THREE.CylinderGeometry(0.38, 0.38, 0.1, 16));
          const darumaGeo = track(new THREE.SphereGeometry(0.38, 16, 14));
          const ironGeo = track(new THREE.DodecahedronGeometry(0.38, 0));
          const shadowGeo = track(new THREE.CircleGeometry(0.42, 14));

          const activeItems: FallingItem3D[] = [];
          let spawnTimer = 0.15;
          let gameTime = 0;

          const spawnItem = () => {
            const r = Math.random();
            const kind: FallingItem3D['kind'] = r < 0.6 ? 'koban' : r < 0.8 ? 'daruma' : 'iron';
            const group = new THREE.Group();
            if (kind === 'koban') {
              const m = new THREE.Mesh(kobanGeo, kobanMat);
              m.rotation.x = Math.PI / 2;
              m.scale.set(0.78, 1, 1.25);
              group.add(m);
            } else if (kind === 'daruma') {
              const m = new THREE.Mesh(darumaGeo, darumaMat);
              m.rotation.y = -Math.PI / 2;
              group.add(m);
            } else {
              const m = new THREE.Mesh(ironGeo, ironMat);
              group.add(m);
            }
            const x = -4.2 + Math.random() * 8.4;
            group.position.set(x, 5.2, 0);
            scene.add(group);

            const shadow = new THREE.Mesh(shadowGeo, shadowMat);
            shadow.rotation.x = -Math.PI / 2;
            shadow.position.set(x, 0.02, 0);
            scene.add(shadow);

            activeItems.push({
              x,
              y: 5.2,
              speed: 2.3 + Math.random() * 1.4,
              kind,
              mesh: group,
              shadow,
            });
          };

          return {
            onPointerMove: (ndcX) => {
              if (!isCpuControlled) {
                pointerTargetXRef.current = Math.max(-4.3, Math.min(4.3, ndcX * 4.8));
              }
            },
            onFrame: (dt, elapsed) => {
              gameTime += dt;
              const rem = Math.max(0, 12.0 - gameTime);
              setTimeLeft(rem);

              if (isCpuControlled) {
                // Real AI evaluates falling items on screen and steers basket
                const dodgeIron = cpuDifficulty === 'hard' ? 1.0 : cpuDifficulty === 'normal' ? 0.72 : 0.3;
                const moveSpeed = cpuDifficulty === 'hard' ? 8.2 : cpuDifficulty === 'normal' ? 5.9 : 3.9;
                const senseY = cpuDifficulty === 'hard' ? 4.8 : cpuDifficulty === 'normal' ? 3.8 : 2.9;

                let bestTargetX = basketXRef.current;
                let bestScore = -999;
                let nearestIron: FallingItem3D | null = null;
                let nearestIronTime = 99;

                for (const it of activeItems) {
                  if (it.y > senseY || it.y < 0.25) continue;
                  const eta = Math.max(0.05, (it.y - 0.7) / Math.max(0.8, it.speed));
                  const distX = Math.abs(it.x - basketXRef.current);
                  if (it.kind === 'iron') {
                    if (eta < nearestIronTime && distX < 1.35 && dodgeIron > 0.35) {
                      nearestIronTime = eta;
                      nearestIron = it;
                    }
                    continue;
                  }
                  const value = it.kind === 'daruma' ? (cpuDifficulty === 'easy' ? 14 : 26) : 12;
                  const reachablePenalty = distX * 1.4 + eta * 5.0;
                  const priority = value - reachablePenalty;
                  if (priority > bestScore) {
                    bestScore = priority;
                    bestTargetX = it.x;
                  }
                }

                if (nearestIron && nearestIronTime < 0.55) {
                  const escapeDir = basketXRef.current >= nearestIron.x ? 1 : -1;
                  bestTargetX = nearestIron.x + escapeDir * 1.9;
                }

                bestTargetX = Math.max(-4.3, Math.min(4.3, bestTargetX));
                const diff = bestTargetX - basketXRef.current;
                if (Math.abs(diff) > 0.08) {
                  const step = Math.sign(diff) * Math.min(Math.abs(diff), moveSpeed * dt);
                  basketXRef.current = Math.max(-4.3, Math.min(4.3, basketXRef.current + step));
                }
              } else {
                let dir = 0;
                if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) dir -= 1;
                if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) dir += 1;
                if (dir !== 0) {
                  pointerTargetXRef.current = null;
                  basketXRef.current = Math.max(-4.3, Math.min(4.3, basketXRef.current + dir * 7.2 * dt));
                } else if (pointerTargetXRef.current !== null) {
                  basketXRef.current = Math.max(
                    -4.3,
                    Math.min(4.3, moveToward1D(basketXRef.current, pointerTargetXRef.current, 7.2, dt)),
                  );
                }
              }

              const prevX = basketGroup.position.x;
              basketGroup.position.x = THREE.MathUtils.lerp(
                basketGroup.position.x,
                basketXRef.current,
                1 - Math.exp(-16 * dt),
              );
              const moveVx = (basketGroup.position.x - prevX) / Math.max(0.008, dt);
              catchBounceRef.current = Math.max(0, catchBounceRef.current - dt * 5.2);
              hurtRecoilRef.current = Math.max(0, hurtRecoilRef.current - dt * 3.8);

              // Dynamic lean & bounce makes it feel like controlling your character
              const leanTarget = THREE.MathUtils.clamp(-moveVx * 0.032, -0.26, 0.26);
              carrierBody.rotation.z = THREE.MathUtils.lerp(
                carrierBody.rotation.z,
                leanTarget,
                1 - Math.exp(-12 * dt),
              );
              carrierBody.rotation.x = -hurtRecoilRef.current * 0.42;
              carrierPawn.position.y =
                catchBounceRef.current * 0.32 +
                Math.min(0.14, Math.abs(moveVx) * 0.015) * Math.abs(Math.sin(elapsed * 14));
              carrierPawn.rotation.y = THREE.MathUtils.clamp(moveVx * 0.045, -0.45, 0.45);

              spawnTimer += dt;
              if (spawnTimer >= 0.44 && rem > 0.6) {
                spawnTimer = 0;
                spawnItem();
              }

              for (let i = activeItems.length - 1; i >= 0; i--) {
                const it = activeItems[i];
                it.y -= it.speed * dt;
                it.mesh.position.y = it.y;
                it.mesh.rotation.y = elapsed * 2.5;
                const sScale = Math.max(0.35, 1 - it.y / 6.5);
                it.shadow.scale.setScalar(sScale);

                const caught = it.y <= 0.95 && it.y >= 0.15 && Math.abs(it.x - basketGroup.position.x) <= 1.15;
                if (caught) {
                  if (it.kind === 'koban') {
                    scoreRef.current += 10;
                    catchBounceRef.current = 0.7;
                    sfx.playCoin();
                  } else if (it.kind === 'daruma') {
                    scoreRef.current += 25;
                    catchBounceRef.current = 1.0;
                    sfx.playSuccess();
                  } else {
                    scoreRef.current = Math.max(0, scoreRef.current - 15);
                    hurtRecoilRef.current = 1.0;
                    sfx.playMinus();
                  }
                  setScore(scoreRef.current);
                  scene.remove(it.mesh, it.shadow);
                  activeItems.splice(i, 1);
                  continue;
                }

                if (it.y < -0.4) {
                  scene.remove(it.mesh, it.shadow);
                  activeItems.splice(i, 1);
                }
              }

              if (rem <= 0 && !finishedRef.current) {
                finishedRef.current = true;
                finishRef.current(scoreRef.current);
              }
            },
          };
        }}
      />
      {isMobileMode && !isCpuControlled && (
        <MobileDPad keysRef={keysRef} label="移動パッド" />
      )}
    </div>
  );
};

/* 5. 瞬間！早撃ち侍 (3D) */
export const QuickDrawGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  rivalPlayers = [],
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [round, setRound] = useState(1);
  const [stage, setStage] = useState<'wait' | 'ready' | 'done'>('wait');
  const [totalScore, setTotalScore] = useState(0);
  const [cpuFlash, setCpuFlash] = useState(false);
  const [feedback, setFeedback] = useState('合図が出るまで待機…');
  const scoreRef = useRef(0);
  const roundRef = useRef(1);
  const stageRef = useRef<'wait' | 'ready' | 'done'>('wait');
  const dashRef = useRef(0);
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  // Virtual clock state inside rAF so 1x/2x/4x speed applies live
  const phaseTimerRef = useRef(0);
  const readyDelayRef = useRef(1.5);
  const readyElapsedRef = useRef(0);
  const doneDelayRef = useRef(0.95);
  const cpuReactRef = useRef(0.32);
  const cpuFoulAtRef = useRef<number | null>(null);
  const handleDrawRef = useRef<() => void>(() => {});
  const lastBtnPointerRef = useRef(-Infinity);

  const setupRoundState = (nextRound: number) => {
    roundRef.current = nextRound;
    setRound(nextRound);
    stageRef.current = 'wait';
    setStage('wait');
    dashRef.current = 0;
    phaseTimerRef.current = 0;
    readyElapsedRef.current = 0;
    readyDelayRef.current = 1.1 + Math.random() * 1.5;
    doneDelayRef.current = 0.95;
    setFeedback(isCpuControlled ? `${player.name} が構えて待機中…` : '構えて……まだ動くな！');

    const foulProb = cpuDifficulty === 'hard' ? 0.02 : cpuDifficulty === 'easy' ? 0.18 : 0.07;
    cpuFoulAtRef.current =
      isCpuControlled && Math.random() < foulProb ? 0.55 + Math.random() * 0.45 : null;
    cpuReactRef.current =
      cpuDifficulty === 'hard'
        ? 0.16 + Math.random() * 0.14
        : cpuDifficulty === 'easy'
          ? 0.36 + Math.random() * 0.24
          : 0.26 + Math.random() * 0.18;
  };

  const handleDraw = () => {
    if (stageRef.current === 'done') return;

    if (isCpuControlled) {
      setCpuFlash(true);
      window.setTimeout(() => setCpuFlash(false), 140);
    }

    if (stageRef.current === 'wait') {
      sfx.playFail();
      stageRef.current = 'done';
      setStage('done');
      phaseTimerRef.current = 0;
      setFeedback('お手つき！フライングで +0点');
    } else if (stageRef.current === 'ready') {
      const ms = Math.round(readyElapsedRef.current * 1000);
      const pts = Math.max(15, Math.round(115 - ms / 6));
      scoreRef.current += pts;
      setTotalScore(scoreRef.current);
      stageRef.current = 'done';
      setStage('done');
      phaseTimerRef.current = 0;
      dashRef.current = 1.0;
      sfx.playSuccess();
      setFeedback(`${ms}ms で抜刀！ +${pts}点`);
    }
  };
  handleDrawRef.current = handleDraw;

  useEffect(() => {
    setupRoundState(1);
    let lastNow = performance.now();
    let raf = 0;
    let finished = false;
    const tick = (now: number) => {
      if (finished) return;
      const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      const dt = rawDt * timeScaleRef.current;

      if (stageRef.current === 'wait') {
        phaseTimerRef.current += dt;
        if (cpuFoulAtRef.current !== null && phaseTimerRef.current >= cpuFoulAtRef.current) {
          cpuFoulAtRef.current = null;
          handleDrawRef.current();
        } else if (phaseTimerRef.current >= readyDelayRef.current) {
          stageRef.current = 'ready';
          setStage('ready');
          readyElapsedRef.current = 0;
          sfx.playDrum('ka');
          setFeedback('今だ！！抜け！！');
        }
      } else if (stageRef.current === 'ready') {
        readyElapsedRef.current += dt;
        if (isCpuControlled && readyElapsedRef.current >= cpuReactRef.current) {
          handleDrawRef.current();
        }
      } else if (stageRef.current === 'done') {
        phaseTimerRef.current += dt;
        if (phaseTimerRef.current >= doneDelayRef.current) {
          if (roundRef.current >= 3) {
            finished = true;
            finishRef.current(scoreRef.current);
            return;
          }
          setupRoundState(roundRef.current + 1);
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpuDifficulty, isCpuControlled]);

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) handleDrawRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>第 <span className="font-num">{round}</span> / 3 勝負</span>
        <span className={stage === 'ready' ? 'text-[#D9381E] font-black text-base' : 'text-[#57605A]'}>
          {feedback}
        </span>
        <span>合計: <span className="font-num text-xl text-[#D9381E]">{totalScore}</span>点</span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D早撃ち侍道場ステージ"
        skyHex={0xfde68a}
        timeScale={timeScale}
        className={`h-56 sm:h-64 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-pointer'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 2.5, 6.8);
          camera.lookAt(0, 1.0, 0);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const floorMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 }));
          const floorGeo = track(new THREE.CylinderGeometry(5.5, 5.8, 0.3, 32));
          const floor = new THREE.Mesh(floorGeo, floorMat);
          floor.position.y = -0.15;
          floor.receiveShadow = true;
          scene.add(floor);

          const shadowTex = track(createContactShadowTexture());
          const bladeMat = track(
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 }),
          );
          const rivalId = rivalPlayers[0]?.characterId ?? (player.characterId === 'kitsune' ? 'tanuki' : 'kitsune');

          const buildDuelist = (charId: typeof player.characterId, dirSign: number) => {
            const meta = CHARACTERS[charId];
            const g = createCharacterPawnGroup(charId, meta.color, shadowTex);
            g.scale.setScalar(1.38);
            g.rotation.y = dirSign > 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
            const sword = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 1.1)), bladeMat);
            sword.position.set(0.32 * dirSign, 0.68, 0.56);
            g.add(sword);
            return { g, sword };
          };

          const playerSamurai = buildDuelist(player.characterId, 1);
          playerSamurai.g.position.set(-2.1, 0, 0);
          const rivalSamurai = buildDuelist(rivalId, -1);
          rivalSamurai.g.position.set(2.1, 0, 0);
          scene.add(playerSamurai.g, rivalSamurai.g);

          // Falling 3D Sakura Petals (InstancedMesh)
          const petalCount = 24;
          const petalGeo = track(new THREE.BoxGeometry(0.14, 0.03, 0.1));
          const petalMat = track(new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.6 }));
          const petals = new THREE.InstancedMesh(petalGeo, petalMat, petalCount);
          scene.add(petals);
          const dummy = new THREE.Object3D();

          // Dramatic slash ring
          const slashGeo = track(new THREE.TorusGeometry(1.2, 0.06, 8, 24, Math.PI));
          const slashMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.9 }),
          );
          const slashArc = new THREE.Mesh(slashGeo, slashMat);
          slashArc.position.set(0.2, 1.0, 0.2);
          slashArc.visible = false;
          scene.add(slashArc);

          return {
            onPointerDown: () => {
              if (!isCpuControlled) handleDrawRef.current();
            },
            onFrame: (dt, elapsed) => {
              const st = stageRef.current;
              const bgHex = st === 'ready' ? 0xfca5a5 : st === 'wait' ? 0x1e293b : 0xfde68a;
              (scene.background as THREE.Color).lerp(new THREE.Color(bgHex), 1 - Math.exp(-12 * dt));

              if (dashRef.current > 0) {
                dashRef.current = Math.max(0, dashRef.current - dt * 1.4);
                playerSamurai.g.position.x = THREE.MathUtils.lerp(playerSamurai.g.position.x, 0.9, 1 - Math.exp(-16 * dt));
                rivalSamurai.g.rotation.z = THREE.MathUtils.lerp(rivalSamurai.g.rotation.z, -0.45, 1 - Math.exp(-12 * dt));
                slashArc.visible = dashRef.current > 0.45;
              } else {
                playerSamurai.g.position.x = THREE.MathUtils.lerp(playerSamurai.g.position.x, -2.1, 1 - Math.exp(-10 * dt));
                rivalSamurai.g.rotation.z = THREE.MathUtils.lerp(rivalSamurai.g.rotation.z, 0, 1 - Math.exp(-10 * dt));
                slashArc.visible = false;
              }

              for (let i = 0; i < petalCount; i++) {
                const px = ((i * 1.7 + elapsed * 0.6) % 10) - 5;
                const py = 4.2 - ((elapsed * 1.1 + i * 0.45) % 4.3);
                const pz = ((i * 0.9) % 4) - 2;
                dummy.position.set(px, py, pz);
                dummy.rotation.set(elapsed + i, elapsed * 1.4, i);
                dummy.updateMatrix();
                petals.setMatrixAt(i, dummy.matrix);
              }
              petals.instanceMatrix.needsUpdate = true;
            },
          };
        }}
      />

      <button
        type="button"
        disabled={isCpuControlled}
        {...makeInstantButtonHandlers(handleDraw, lastBtnPointerRef, isCpuControlled)}
        className={`w-64 rounded-xl ${isMobileMode ? 'py-4' : 'py-3.5'} font-display text-lg font-black shadow-sm transition-all touch-none select-none ${
          cpuFlash ? 'scale-95 ring-4 ring-[#FACC15]' : ''
        } ${
          stage === 'ready'
            ? 'bg-[#D9381E] text-white'
            : 'bg-[#1F2421] text-white hover:bg-[#343B37]'
        }`}
      >
        {isCpuControlled
          ? stage === 'ready'
            ? 'AIが反応中！！'
            : stage === 'done'
              ? '決着！'
              : `AIが集中中…`
          : stage === 'ready'
            ? isMobileMode
              ? '抜け！！（タップ！）'
              : '抜け！！(クリック/Space)'
            : '構えて待機…'}
      </button>
    </div>
  );
};

/* 6. 記憶力！お寿司オーダー (3D・難度強化) */
const SUSHI_MENU = [
  { id: 'maguro', label: 'マグロ', color: '#D9381E', hex: 0xd9381e },
  { id: 'tamago', label: '玉子', color: '#D99B26', hex: 0xfacc15 },
  { id: 'ebi', label: 'エビ', color: '#E86F52', hex: 0xfb7185 },
  { id: 'ika', label: 'イカ', color: '#4A5568', hex: 0xf1f5f9 },
  { id: 'matcha', label: '抹茶', color: '#2E7D5B', hex: 0x10b981 },
  { id: 'ikura', label: 'イクラ', color: '#C46218', hex: 0xf97316 },
  { id: 'salmon', label: 'サーモン', color: '#EA580C', hex: 0xfb923c },
  { id: 'uni', label: 'ウニ', color: '#92400E', hex: 0xd97706 },
];

const SUSHI_ROUND_LENGTHS = [5, 6, 7] as const;
const SUSHI_MEMORIZE_SECS = [2.0, 1.9, 1.8] as const;

export const SushiMemoryGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const [round, setRound] = useState(1);
  const [targetOrder, setTargetOrder] = useState<string[]>([]);
  const [userInput, setUserInput] = useState<string[]>([]);
  const [phase, setPhase] = useState<'memorize' | 'input' | 'feedback'>('memorize');
  const [memorizeRatio, setMemorizeRatio] = useState(1);
  const [score, setScore] = useState(0);
  const [roundFeedback, setRoundFeedback] = useState('');
  const [cpuPickedId, setCpuPickedId] = useState<string | null>(null);

  const scoreRef = useRef(0);
  const chefBounceRef = useRef(0);
  const roundRef = useRef(1);
  const phaseRef = useRef<'memorize' | 'input' | 'feedback'>('memorize');
  const targetOrderRef = useRef<string[]>([]);
  const userInputRef = useRef<string[]>([]);
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const phaseTimerRef = useRef(0);
  const cpuTapTimerRef = useRef(0);

  const displayIdsRef = useRef<string[]>([]);
  displayIdsRef.current = phase === 'input' ? userInput : targetOrder;

  const setupRound = (r: number) => {
    const len = SUSHI_ROUND_LENGTHS[r - 1] ?? 5;
    const seq: string[] = [];
    for (let i = 0; i < len; i++) {
      seq.push(SUSHI_MENU[Math.floor(Math.random() * SUSHI_MENU.length)].id);
    }
    roundRef.current = r;
    targetOrderRef.current = seq;
    userInputRef.current = [];
    phaseRef.current = 'memorize';
    phaseTimerRef.current = 0;
    cpuTapTimerRef.current = 0.4;
    setRound(r);
    setTargetOrder(seq);
    setUserInput([]);
    setMemorizeRatio(1);
    setRoundFeedback('');
    setPhase('memorize');
  };

  const pickSushiRef = useRef<(id: string) => void>(() => {});
  const pickSushi = (id: string) => {
    if (phaseRef.current !== 'input') return;
    sfx.playStep();
    chefBounceRef.current = 0.85;
    if (isCpuControlled) {
      setCpuPickedId(id);
      window.setTimeout(() => setCpuPickedId(null), 150);
    }
    const nextInput = [...userInputRef.current, id];
    userInputRef.current = nextInput;
    setUserInput(nextInput);

    if (nextInput.length === targetOrderRef.current.length) {
      let correctCount = 0;
      let wrongCount = 0;
      nextInput.forEach((val, idx) => {
        if (val === targetOrderRef.current[idx]) correctCount += 1;
        else wrongCount += 1;
      });
      const perfect = wrongCount === 0;
      const roundDelta = correctCount * 10 - wrongCount * 3 + (perfect ? 20 : 0);
      scoreRef.current = Math.max(0, scoreRef.current + roundDelta);
      setScore(scoreRef.current);
      if (perfect) {
        chefBounceRef.current = 1.35;
        sfx.playSuccess();
        setRoundFeedback(`全問正解！パーフェクト +${roundDelta}点`);
      } else {
        sfx.playMinus();
        setRoundFeedback(`正解${correctCount} / ミス${wrongCount} (${roundDelta >= 0 ? '+' : ''}${roundDelta}点)`);
      }
      phaseRef.current = 'feedback';
      phaseTimerRef.current = 0;
      setPhase('feedback');
    }
  };
  pickSushiRef.current = pickSushi;

  useEffect(() => {
    setupRound(1);
    const recallProb = cpuDifficulty === 'hard' ? 0.86 : cpuDifficulty === 'easy' ? 0.42 : 0.65;
    let lastNow = performance.now();
    let raf = 0;
    let finished = false;
    const tick = (now: number) => {
      if (finished) return;
      const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      const dt = rawDt * timeScaleRef.current;

      if (phaseRef.current === 'memorize') {
        const memDur = SUSHI_MEMORIZE_SECS[roundRef.current - 1] ?? 1.9;
        phaseTimerRef.current += dt;
        setMemorizeRatio(Math.max(0, 1 - phaseTimerRef.current / memDur));
        if (phaseTimerRef.current >= memDur) {
          phaseRef.current = 'input';
          setMemorizeRatio(0);
          setPhase('input');
          cpuTapTimerRef.current = 0.42;
        }
      } else if (phaseRef.current === 'input' && isCpuControlled) {
        cpuTapTimerRef.current -= dt;
        if (cpuTapTimerRef.current <= 0) {
          const slotIdx = userInputRef.current.length;
          const correctId = targetOrderRef.current[slotIdx];
          if (correctId) {
            const pickId =
              Math.random() < recallProb
                ? correctId
                : SUSHI_MENU[Math.floor(Math.random() * SUSHI_MENU.length)].id;
            pickSushiRef.current(pickId);
          }
          cpuTapTimerRef.current = 0.42;
        }
      } else if (phaseRef.current === 'feedback') {
        phaseTimerRef.current += dt;
        if (phaseTimerRef.current >= 1.05) {
          if (roundRef.current >= 3) {
            finished = true;
            finishRef.current(scoreRef.current);
            return;
          }
          setupRound(roundRef.current + 1);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cpuDifficulty, isCpuControlled]);

  const currentMemDur = SUSHI_MEMORIZE_SECS[round - 1] ?? 1.9;

  return (
    <div className="flex flex-col items-center gap-2.5 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1 gap-2">
        <span className="shrink-0">注文 <span className="font-num">{round}</span> / 3</span>
        <span className="text-[#D9381E] text-center truncate">
          {phase === 'memorize'
            ? isCpuControlled
              ? `${player.name} が暗記中… (${targetOrder.length}貫)`
              : `順番を覚えて！(${currentMemDur.toFixed(1)}秒 · ${targetOrder.length}貫)`
            : phase === 'input'
              ? isCpuControlled
                ? `AIが握り中 (${userInput.length}/${targetOrder.length})`
                : `順番通りに握ろう (${userInput.length}/${targetOrder.length} · ミス-3点)`
              : roundFeedback || '答え合わせ！'}
        </span>
        <span className="shrink-0">得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>点</span>
      </div>

      {/* Memorize countdown bar */}
      <div className="w-full max-w-xl h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
        <div
          className="h-full bg-[#D9381E] transition-none"
          style={{ width: `${phase === 'memorize' ? memorizeRatio * 100 : 0}%` }}
        />
      </div>

      <MiniGame3DStage
        ariaLabel="3Dお寿司カウンターステージ"
        skyHex={0xfef3c7}
        timeScale={timeScale}
        className="h-44 sm:h-48 w-full max-w-xl"
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 3.6, 5.9);
          camera.lookAt(0, 0.5, 0);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const getaMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.65 }));
          const getaGeo = track(new THREE.BoxGeometry(8.8, 0.36, 2.2));
          const geta = new THREE.Mesh(getaGeo, getaMat);
          geta.position.y = 0.18;
          geta.receiveShadow = true;
          scene.add(geta);

          const backbarMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 }));
          const backbar = new THREE.Mesh(track(new THREE.BoxGeometry(9.2, 0.95, 0.3)), backbarMat);
          backbar.position.set(0, 0.48, -1.35);
          scene.add(backbar);

          const riceMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
          const noriMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 }));
          const plateMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 }));
          const riceGeo = track(new THREE.BoxGeometry(0.58, 0.3, 0.86));
          const topGeo = track(new THREE.BoxGeometry(0.62, 0.18, 0.98));
          const plateGeo = track(new THREE.CylinderGeometry(0.54, 0.46, 0.08, 18));

          const sushiGroup = new THREE.Group();
          scene.add(sushiGroup);

          let renderedKey = '';

          const rebuildSushiDisplay = (ids: string[]) => {
            while (sushiGroup.children.length > 0) {
              sushiGroup.remove(sushiGroup.children[0]);
            }
            const count = ids.length;
            ids.forEach((id, idx) => {
              const info = SUSHI_MENU.find((s) => s.id === id) ?? SUSHI_MENU[0];
              const slot = new THREE.Group();
              const spacing = Math.min(1.36, 7.6 / Math.max(count, 1));
              const startX = -((count - 1) * spacing) / 2;
              slot.position.set(startX + idx * spacing, 0.4, 0);

              const plate = new THREE.Mesh(plateGeo, plateMat);
              slot.add(plate);

              if (id === 'matcha') {
                const cupMat = track(new THREE.MeshStandardMaterial({ color: info.hex, roughness: 0.35 }));
                const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.25, 0.62, 16)), cupMat);
                cup.position.y = 0.34;
                slot.add(cup);
              } else {
                const rice = new THREE.Mesh(riceGeo, riceMat);
                rice.position.y = 0.22;
                slot.add(rice);

                const topMat = track(new THREE.MeshStandardMaterial({ color: info.hex, roughness: 0.35 }));
                const top = new THREE.Mesh(topGeo, topMat);
                top.position.y = 0.42;
                slot.add(top);

                if (id === 'tamago' || id === 'ikura' || id === 'uni') {
                  const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.66, 0.32, 0.22)), noriMat);
                  belt.position.y = 0.32;
                  slot.add(belt);
                }
              }
              sushiGroup.add(slot);
            });
          };

          // Active Player 3D Character Pawn as Sushi Chef behind the counter
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const chefPawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          chefPawn.scale.setScalar(1.18);
          chefPawn.position.set(0, 0.25, -1.78);
          scene.add(chefPawn);
          const chefBody = chefPawn.getObjectByName('bodyGroup') ?? chefPawn;

          return {
            onFrame: (dt, elapsed) => {
              chefBounceRef.current = Math.max(0, chefBounceRef.current - dt * 3.8);
              chefPawn.position.y = 0.25 + chefBounceRef.current * 0.42 + Math.abs(Math.sin(elapsed * 3.2)) * 0.05;
              chefBody.rotation.z = Math.sin(elapsed * 3.5) * 0.06;

              const ids = displayIdsRef.current;
              const key = ids.join(',');
              if (key !== renderedKey) {
                renderedKey = key;
                rebuildSushiDisplay(ids);
              }
              sushiGroup.children.forEach((ch, idx) => {
                ch.position.y = 0.4 + Math.abs(Math.sin(elapsed * 4 + idx * 0.7)) * 0.14;
              });
            },
          };
        }}
      />

      {/* Order Tags (readability alongside 3D) */}
      <div className="flex items-center justify-center gap-1.5 flex-wrap min-h-[30px]">
        {(phase === 'memorize' || phase === 'feedback' ? targetOrder : userInput).map((id, idx) => {
          const item = SUSHI_MENU.find((s) => s.id === id)!;
          return (
            <span
              key={idx}
              style={{ backgroundColor: item.color }}
              className="rounded-lg px-2 py-1 text-xs font-black text-white shadow-sm"
            >
              {idx + 1}. {item.label}
            </span>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full max-w-xl">
        {SUSHI_MENU.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={isCpuControlled || phase !== 'input'}
            onClick={() => pickSushi(item.id)}
            style={{ borderColor: item.color }}
            className={`rounded-xl border-2 bg-white py-2 text-sm font-black text-[#1F2421] shadow-sm transition-transform hover:bg-[#FBF7EE] disabled:opacity-55 ${
              cpuPickedId === item.id ? 'scale-95 ring-4 ring-[#FACC15] opacity-100!' : 'active:scale-95'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};

/* 7. 一瞬を見抜け！仲間はずれ探し (3D) */
const KANJI_PAIRS: [string, string][] = [
  ['待', '侍'],
  ['猫', '描'],
  ['祭', '察'],
  ['太', '犬'],
  ['未', '末'],
  ['白', '百'],
];

export const KanjiHuntGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [stage, setStage] = useState(1);
  const [timeLeft, setTimeLeft] = useState(15.0);
  const [grid, setGrid] = useState<{ chars: string[]; oddIdx: number }>({ chars: [], oddIdx: 0 });
  const [score, setScore] = useState(0);
  const [cursorIdx, setCursorIdx] = useState(0);
  const scoreRef = useRef(0);
  const stageRef = useRef(1);
  const gridRef = useRef<{ chars: string[]; oddIdx: number }>({ chars: [], oddIdx: 0 });
  const cursorRef = useRef(0);
  const timeLeftRef = useRef(15.0);
  const finishedRef = useRef(false);
  const cheerRef = useRef(0);
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  const buildStage = (st: number) => {
    const [common, odd] = KANJI_PAIRS[Math.floor(Math.random() * KANJI_PAIRS.length)];
    const size = 16;
    const oddIdx = Math.floor(Math.random() * size);
    const chars = Array.from({ length: size }, (_, i) => (i === oddIdx ? odd : common));
    const next = { chars, oddIdx };
    gridRef.current = next;
    setGrid(next);
    stageRef.current = st;
    setStage(st);
  };

  const handlePickRef = useRef<(idx: number) => void>(() => {});
  const handlePick = (idx: number) => {
    if (finishedRef.current) return;
    if (idx === gridRef.current.oddIdx) {
      sfx.playSuccess();
      cheerRef.current = 1.0;
      scoreRef.current += 35;
      setScore(scoreRef.current);
      if (stageRef.current >= 3) {
        finishedRef.current = true;
        finishRef.current(scoreRef.current + Math.round(timeLeftRef.current * 3));
      } else {
        buildStage(stageRef.current + 1);
      }
    } else {
      sfx.playMinus();
      scoreRef.current = Math.max(0, scoreRef.current - 5);
      setScore(scoreRef.current);
    }
  };
  handlePickRef.current = handlePick;

  useEffect(() => {
    buildStage(1);
    let lastNow = performance.now();
    let elapsed = 0;
    let scanTimer = cpuDifficulty === 'hard' ? 0.25 : cpuDifficulty === 'easy' ? 0.52 : 0.36;
    let targetCell = Math.floor(Math.random() * 16);
    let raf = 0;
    const scanInterval = cpuDifficulty === 'hard' ? 0.22 : cpuDifficulty === 'easy' ? 0.5 : 0.34;
    const lockProb = cpuDifficulty === 'hard' ? 0.42 : cpuDifficulty === 'easy' ? 0.14 : 0.25;
    const wrongClickProb = cpuDifficulty === 'hard' ? 0.02 : cpuDifficulty === 'easy' ? 0.22 : 0.09;

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      const dt = rawDt * timeScaleRef.current;
      elapsed += dt;
      const rem = Math.max(0, 15.0 - elapsed);
      timeLeftRef.current = rem;
      setTimeLeft(rem);

      if (isCpuControlled && rem > 0) {
        scanTimer -= dt;
        if (scanTimer <= 0) {
          scanTimer = scanInterval;
          if (cursorRef.current === targetCell) {
            if (targetCell === gridRef.current.oddIdx || Math.random() < wrongClickProb) {
              handlePickRef.current(cursorRef.current);
            }
            if (Math.random() < lockProb) {
              targetCell = gridRef.current.oddIdx;
            } else {
              targetCell = Math.floor(Math.random() * 16);
            }
          } else {
            // Move cursor visibly one step closer to targetCell
            const curR = Math.floor(cursorRef.current / 4);
            const curC = cursorRef.current % 4;
            const tR = Math.floor(targetCell / 4);
            const tC = targetCell % 4;
            const nR = curR + Math.sign(tR - curR);
            const nC = curC === tC ? curC : curC + Math.sign(tC - curC);
            const nextIdx = nR * 4 + nC;
            cursorRef.current = nextIdx;
            setCursorIdx(nextIdx);
          }
        }
      }

      if (rem <= 0) {
        finishedRef.current = true;
        finishRef.current(scoreRef.current);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cpuDifficulty, isCpuControlled]);

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (finishedRef.current) return;
      let next = cursorRef.current;
      if (e.code === 'ArrowRight') next = (next + 1) % 16;
      else if (e.code === 'ArrowLeft') next = (next + 15) % 16;
      else if (e.code === 'ArrowDown') next = (next + 4) % 16;
      else if (e.code === 'ArrowUp') next = (next + 12) % 16;
      else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        handlePickRef.current(cursorRef.current);
        return;
      } else return;
      e.preventDefault();
      cursorRef.current = next;
      setCursorIdx(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-2.5 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>ステージ <span className="font-num">{stage}</span> / 3</span>
        <span>残り: <span className="font-num text-[#D9381E]">{timeLeft.toFixed(1)}s</span></span>
        <span>得点: <span className="font-num text-xl">{score}</span></span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D漢字絵馬パネルステージ"
        skyHex={0xfef3c7}
        timeScale={timeScale}
        className={`h-72 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-pointer'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0.45, -0.35, 6.45);
          camera.lookAt(0, 0, 0);

          const boardMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 }));
          const boardFrame = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 5.4, 0.18)), boardMat);
          boardFrame.position.set(0, 0, -0.26);
          scene.add(boardFrame);

          const raycaster = new THREE.Raycaster();
          const pointer = new THREE.Vector2();
          const emaGeo = track(new THREE.BoxGeometry(1.05, 1.05, 0.22));
          const sideMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }));

          const blocks: THREE.Mesh[] = [];
          const frontMats: THREE.MeshStandardMaterial[] = [];

          for (let i = 0; i < 16; i++) {
            const row = Math.floor(i / 4);
            const col = i % 4;
            const frontMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }));
            frontMats.push(frontMat);
            const mesh = new THREE.Mesh(emaGeo, [
              sideMat,
              sideMat,
              sideMat,
              sideMat,
              frontMat,
              sideMat,
            ]);
            mesh.position.set((col - 1.5) * 1.24, (1.5 - row) * 1.24, 0);
            mesh.userData.index = i;
            scene.add(mesh);
            blocks.push(mesh);
          }

          let lastSignature = '';
          let lastCursor = -1;

          const syncTextures = (chars: string[], cursor: number) => {
            chars.forEach((ch, idx) => {
              const oldTex = frontMats[idx].map;
              const newTex = track(createEmaKanjiTexture(ch, idx === cursor, maxAniso));
              frontMats[idx].map = newTex;
              frontMats[idx].needsUpdate = true;
              if (oldTex) oldTex.dispose();
            });
          };

          // Active Player 3D Character Pawn watching & pointing beside the Ema board
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const scoutPawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          scoutPawn.scale.setScalar(1.1);
          scoutPawn.position.set(-3.35, -2.5, 0.55);
          scoutPawn.rotation.y = 0.58;
          scene.add(scoutPawn);

          return {
            onPointerMove: (ndcX, ndcY, cam) => {
              if (isCpuControlled) return;
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              const hits = raycaster.intersectObjects(blocks, false);
              if (hits.length > 0) {
                const idx = hits[0].object.userData.index as number;
                if (idx !== cursorRef.current) {
                  cursorRef.current = idx;
                  setCursorIdx(idx);
                }
              }
            },
            onPointerDown: (ndcX, ndcY, cam) => {
              if (isCpuControlled) return;
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              const hits = raycaster.intersectObjects(blocks, false);
              if (hits.length > 0) {
                const idx = hits[0].object.userData.index as number;
                handlePickRef.current(idx);
              }
            },
            onFrame: (dt, elapsed) => {
              cheerRef.current = Math.max(0, cheerRef.current - dt * 3.5);
              const col = cursorRef.current % 4;
              scoutPawn.rotation.y = THREE.MathUtils.lerp(
                scoutPawn.rotation.y,
                0.3 + col * 0.2,
                1 - Math.exp(-8 * dt),
              );
              scoutPawn.position.y = -2.5 + cheerRef.current * 0.55 + Math.abs(Math.sin(elapsed * 4)) * 0.06;

              const sig = gridRef.current.chars.join('');
              if (sig && (sig !== lastSignature || cursorRef.current !== lastCursor)) {
                lastSignature = sig;
                lastCursor = cursorRef.current;
                syncTextures(gridRef.current.chars, cursorRef.current);
              }

              blocks.forEach((b, idx) => {
                const isHover = idx === cursorRef.current;
                const targetZ = isHover ? 0.32 : 0;
                const targetScale = isHover ? 1.09 : 1.0;
                b.position.z = THREE.MathUtils.lerp(b.position.z, targetZ, 1 - Math.exp(-14 * dt));
                b.scale.setScalar(THREE.MathUtils.lerp(b.scale.x, targetScale, 1 - Math.exp(-14 * dt)));
                b.rotation.y = Math.sin(elapsed * 1.8 + idx * 0.4) * 0.08;
              });
            },
          };
        }}
      />
      <p className="text-xs font-bold text-[#57605A]">
        {isCpuControlled
          ? `AI (${player.name}) が絵馬を探索中… (注目中: ${grid.chars[cursorIdx] ?? ''})`
          : isMobileMode
            ? `違う漢字の3D絵馬をタップして選ぼう！ (選択中: ${grid.chars[cursorIdx] ?? ''})`
            : `3D絵馬をクリック（または ↑↓←→ ＋ Space）で違う漢字を選ぼう！ (選択中: ${grid.chars[cursorIdx] ?? ''})`}
      </p>
    </div>
  );
};
