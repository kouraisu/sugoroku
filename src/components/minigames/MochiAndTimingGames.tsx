import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS } from '../../game/boardData';
import { CpuDifficulty, PlayerState } from '../../game/types';
import { createCharacterPawnGroup } from '../../three/models';
import {
  createContactShadowTexture,
  createDarumaFaceTexture,
  createWoodBoardTexture,
} from '../../three/textures';
import { useControlMode } from '../../game/controlMode';
import { createInputRateGate, DEFAULT_MASH_COOLDOWN_MS, makeInstantButtonHandlers } from './inputFairness';
import { MiniGame3DStage, useMiniGameSfx } from './MiniGame3DStage';

export interface MiniGamePlayProps {
  onFinish: (score: number) => void;
  player: PlayerState;
  rivalPlayers?: PlayerState[];
  isCpuControlled?: boolean;
  cpuDifficulty?: CpuDifficulty;
  timeScale?: 1 | 2 | 4;
}

/* 1. 連打で餅つき！ (3D) */
export const MochiMashGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [timeLeft, setTimeLeft] = useState(8.0);
  const [count, setCount] = useState(0);
  const [bombActive, setBombActive] = useState(false);
  const [cpuFlash, setCpuFlash] = useState(false);
  const [feedback, setFeedback] = useState(
    isCpuControlled ? `${player.name} が餅つきに挑戦中…` : '連打で美味しいお餅をつこう！',
  );

  const countRef = useRef(0);
  const finishedRef = useRef(false);
  const bombRef = useRef(false);
  const hammerAnimRef = useRef(0);
  const squashRef = useRef(0);
  const recoilRef = useRef(0);
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const strikeRef = useRef<() => void>(() => {});
  const mashGateRef = useRef(createInputRateGate(DEFAULT_MASH_COOLDOWN_MS));
  const lastBtnPointerRef = useRef(-Infinity);

  const strike = () => {
    if (finishedRef.current) return;
    if (!isCpuControlled && !mashGateRef.current.allow()) return;
    hammerAnimRef.current = 1.0;

    if (bombRef.current) {
      sfx.playFail();
      recoilRef.current = 1.0;
      countRef.current = Math.max(0, countRef.current - 3);
      setCount(countRef.current);
      setFeedback('ドカン！ -3回！');
    } else {
      sfx.playDrum('don');
      squashRef.current = 1.0;
      countRef.current += 1;
      setCount(countRef.current);
    }
    if (isCpuControlled) {
      setCpuFlash(true);
      window.setTimeout(() => setCpuFlash(false), 90);
    }
  };
  strikeRef.current = strike;

  useEffect(() => {
    let lastNow = performance.now();
    let elapsed = 0;
    let nextCpuTap =
      cpuDifficulty === 'hard'
        ? 0.16 + Math.random() * 0.08
        : cpuDifficulty === 'easy'
          ? 0.34 + Math.random() * 0.14
          : 0.22 + Math.random() * 0.1;
    let bombMistakeDone1 = false;
    let bombMistakeDone2 = false;
    const mistakeProb = cpuDifficulty === 'hard' ? 0.06 : cpuDifficulty === 'easy' ? 0.48 : 0.22;
    let raf = 0;

    const tick = (now: number) => {
      const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      elapsed += rawDt * timeScaleRef.current;

      const rem = Math.max(0, 8.0 - elapsed);
      setTimeLeft(rem);

      const inBomb = (elapsed > 2.8 && elapsed < 3.9) || (elapsed > 5.6 && elapsed < 6.6);
      if (inBomb !== bombRef.current) {
        bombRef.current = inBomb;
        setBombActive(inBomb);
        setFeedback(inBomb ? '爆弾出現！今は叩くな！' : '今だ！連打連打！');
      }

      if (isCpuControlled && !finishedRef.current && rem > 0.05) {
        if (elapsed >= nextCpuTap) {
          const interval =
            cpuDifficulty === 'hard'
              ? 0.145 + Math.random() * 0.065
              : cpuDifficulty === 'easy'
                ? 0.30 + Math.random() * 0.16
                : 0.21 + Math.random() * 0.1;
          nextCpuTap = elapsed + interval;
          if (!inBomb) {
            strikeRef.current();
          } else if (elapsed < 4.5 && !bombMistakeDone1 && Math.random() < mistakeProb) {
            bombMistakeDone1 = true;
            strikeRef.current();
          } else if (elapsed >= 5.0 && !bombMistakeDone2 && Math.random() < mistakeProb) {
            bombMistakeDone2 = true;
            strikeRef.current();
          }
        }
      }

      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        finishRef.current(Math.max(0, countRef.current));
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
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) strikeRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl px-1">
        <div className="text-sm font-bold text-[#57605A]">
          残り時間: <span className="font-num text-xl text-[#D9381E]">{timeLeft.toFixed(1)}s</span>
        </div>
        <p className={`text-sm font-black ${bombActive ? 'text-[#C93B2B]' : 'text-[#2E7D5B]'}`}>
          {feedback}
        </p>
        <div className="text-sm font-bold text-[#57605A]">
          ついた数: <span className="font-num text-2xl font-black text-[#1F2421]">{count}</span> 回
        </div>
      </div>

      <MiniGame3DStage
        ariaLabel="3D餅つきステージ"
        skyHex={0xfef3c7}
        timeScale={timeScale}
        className={`h-60 sm:h-64 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-pointer'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 3.6, 6.2);
          camera.lookAt(0, 1.05, 0);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const floorMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78 }));
          const floorGeo = track(new THREE.CylinderGeometry(5.5, 5.8, 0.3, 32));
          const floor = new THREE.Mesh(floorGeo, floorMat);
          floor.position.y = -0.15;
          floor.receiveShadow = true;
          scene.add(floor);

          // 3D Wooden Usu (Mortar)
          const usuMat = track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68 }));
          const usuRimMat = track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 }));
          const usuGeo = track(new THREE.CylinderGeometry(1.35, 1.05, 1.35, 24));
          const usu = new THREE.Mesh(usuGeo, usuMat);
          usu.position.y = 0.675;
          usu.castShadow = true;
          usu.receiveShadow = true;
          scene.add(usu);

          const usuRimGeo = track(new THREE.TorusGeometry(1.22, 0.14, 10, 24));
          const usuRim = new THREE.Mesh(usuRimGeo, usuRimMat);
          usuRim.rotation.x = Math.PI / 2;
          usuRim.position.y = 1.32;
          scene.add(usuRim);

          // Squishy 3D Mochi sphere
          const mochiMat = track(
            new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.65 }),
          );
          const mochiGeo = track(new THREE.SphereGeometry(0.75, 20, 16));
          const mochi = new THREE.Mesh(mochiGeo, mochiMat);
          mochi.position.y = 1.35;
          mochi.scale.set(1.15, 0.62, 1.15);
          mochi.castShadow = true;
          scene.add(mochi);

          // Smoking 3D Fuse Bomb
          const bombGroup = new THREE.Group();
          const bombMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.4 }));
          const bombGeo = track(new THREE.SphereGeometry(0.58, 18, 16));
          const bombBody = new THREE.Mesh(bombGeo, bombMat);
          const fuseGeo = track(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 8));
          const fuse = new THREE.Mesh(fuseGeo, usuRimMat);
          fuse.position.set(0.18, 0.62, 0);
          fuse.rotation.z = -0.35;
          const sparkMat = track(
            new THREE.MeshStandardMaterial({
              color: 0xfacc15,
              emissive: 0xef4444,
              emissiveIntensity: 1.2,
            }),
          );
          const sparkGeo = track(new THREE.OctahedronGeometry(0.16, 0));
          const spark = new THREE.Mesh(sparkGeo, sparkMat);
          spark.position.set(0.28, 0.84, 0);
          bombGroup.add(bombBody, fuse, spark);
          bombGroup.position.set(0, 1.65, 0);
          bombGroup.visible = false;
          scene.add(bombGroup);

          // Hazard ring around Usu that pulses red when Bomb appears
          const warnRingMat = track(
            new THREE.MeshStandardMaterial({
              color: 0xef4444,
              emissive: 0xdc2626,
              emissiveIntensity: 0.9,
            }),
          );
          const warnRingGeo = track(new THREE.TorusGeometry(1.58, 0.11, 10, 28));
          const warnRing = new THREE.Mesh(warnRingGeo, warnRingMat);
          warnRing.rotation.x = Math.PI / 2;
          warnRing.position.y = 0.08;
          warnRing.visible = false;
          scene.add(warnRing);

          // 3D Wooden Kine Mallet (raised clearly aside when resting)
          const malletPivot = new THREE.Group();
          malletPivot.position.set(1.92, 2.55, 0);
          const handleGeo = track(new THREE.CylinderGeometry(0.09, 0.09, 2.1, 10));
          const handle = new THREE.Mesh(handleGeo, usuRimMat);
          handle.position.set(-0.7, 0.15, 0);
          handle.rotation.z = Math.PI / 2 - 0.15;
          const headGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 1.1, 16));
          const head = new THREE.Mesh(headGeo, usuMat);
          head.position.set(-1.55, 0.25, 0);
          head.castShadow = true;
          malletPivot.add(handle, head);
          scene.add(malletPivot);

          // Active Player 3D Character Pawn standing right beside the Usu
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const pawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          pawn.scale.setScalar(1.38);
          pawn.position.set(1.95, 0, 0.25);
          pawn.rotation.y = -Math.PI * 0.42;
          scene.add(pawn);
          const pawnBody = pawn.getObjectByName('bodyGroup') ?? pawn;

          return {
            onPointerDown: () => strike(),
            onFrame: (dt, elapsed) => {
              hammerAnimRef.current = Math.max(0, hammerAnimRef.current - dt * 8.5);
              squashRef.current = Math.max(0, squashRef.current - dt * 6.0);
              recoilRef.current = Math.max(0, recoilRef.current - dt * 3.2);

              const swing = hammerAnimRef.current > 0 ? Math.sin(hammerAnimRef.current * Math.PI) : 0;
              malletPivot.rotation.z = -0.62 + swing * 1.12;

              // Animate player character swinging & hopping with every strike
              const recoil = recoilRef.current;
              pawn.position.y = swing * 0.32 + Math.abs(Math.sin(elapsed * 4.2)) * 0.05;
              pawn.position.x = 1.95 + recoil * 0.45;
              pawnBody.rotation.z = swing * 0.24 - recoil * 0.52;
              pawnBody.scale.set(
                1 + squashRef.current * 0.14,
                1 - squashRef.current * 0.16,
                1 + squashRef.current * 0.14,
              );

              const isBomb = bombRef.current;
              bombGroup.visible = isBomb;
              warnRing.visible = isBomb;
              mochi.visible = !isBomb;

              if (isBomb) {
                bombGroup.position.y = 1.65 + Math.abs(Math.sin(elapsed * 9)) * 0.24;
                warnRing.scale.setScalar(1 + Math.sin(elapsed * 16) * 0.08);
                spark.rotation.y = elapsed * 10;
                spark.scale.setScalar(0.9 + Math.sin(elapsed * 24) * 0.35);
              } else {
                const sq = squashRef.current;
                mochi.scale.set(1.15 + sq * 0.38, 0.62 - sq * 0.25, 1.15 + sq * 0.38);
                mochi.position.y = 1.35 - sq * 0.12;
              }
            },
          };
        }}
      />

      <button
        type="button"
        data-testid="mochi-hit-btn"
        disabled={isCpuControlled}
        {...makeInstantButtonHandlers(strike, lastBtnPointerRef, isCpuControlled)}
        className={`w-full max-w-md rounded-xl border-2 ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-base'} font-display font-black shadow-sm transition-transform touch-none select-none ${
          cpuFlash ? 'scale-95 ring-4 ring-[#FACC15]' : 'active:scale-95'
        } ${
          bombActive
            ? 'border-[#C93B2B] bg-[#FCECEC] text-[#9B2418]'
            : 'border-[#1F2421] bg-[#D9381E] text-white hover:bg-[#C02E16]'
        }`}
      >
        {isCpuControlled
          ? bombActive
            ? `AI様子見中（爆弾出現）`
            : `AIが連打中！ (${player.name})`
          : bombActive
            ? 'ストップ！爆弾が消えるまで待て！'
            : isMobileMode
              ? 'お餅を叩く！（タップ連打！）'
              : 'お餅を叩く！(連打 / Space)'}
      </button>
    </div>
  );
};

/* 2. ピッタリ！タイムストップ (3D) */
export const TimeStopGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [targetSec] = useState(() => [4.5, 5.0, 5.5, 6.0][Math.floor(Math.random() * 4)]);
  const [elapsed, setElapsed] = useState(0);
  const [stoppedTime, setStoppedTime] = useState<number | null>(null);
  const virtualSecRef = useRef(0);
  const stoppedRef = useRef(false);
  const stoppedValRef = useRef<number | null>(null);
  const scoreOutcomeRef = useRef<number | null>(null);
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const finishTimerRef = useRef<number | null>(null);
  const lastBtnPointerRef = useRef(-Infinity);

  const cpuStopTargetRef = useRef<number>((() => {
    const sign = Math.random() < 0.5 ? -1 : 1;
    const err =
      cpuDifficulty === 'hard'
        ? 0.08 + Math.random() * 0.24
        : cpuDifficulty === 'easy'
          ? 0.52 + Math.random() * 0.72
          : 0.26 + Math.random() * 0.42;
    return Math.max(2.0, targetSec + sign * err);
  })());

  const handleStopRef = useRef<() => void>(() => {});
  const handleStop = () => {
    if (stoppedRef.current) return;
    stoppedRef.current = true;
    const finalSec = virtualSecRef.current;
    stoppedValRef.current = finalSec;
    setStoppedTime(finalSec);
    const diff = Math.abs(finalSec - targetSec);
    const score = Math.max(0, Math.round(100 - diff * 45));
    scoreOutcomeRef.current = score;
    if (score >= 80) sfx.playSuccess();
    else sfx.playStep();
    finishTimerRef.current = window.setTimeout(
      () => finishRef.current(score),
      Math.max(300, Math.round(1300 / timeScaleRef.current)),
    );
  };
  handleStopRef.current = handleStop;

  useEffect(() => {
    let lastNow = performance.now();
    virtualSecRef.current = 0;
    let raf = 0;
    const tick = (now: number) => {
      if (stoppedRef.current) return;
      const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      virtualSecRef.current += rawDt * timeScaleRef.current;
      const sec = virtualSecRef.current;
      setElapsed(sec);

      if (isCpuControlled && sec >= cpuStopTargetRef.current) {
        handleStopRef.current();
        return;
      }

      if (sec >= targetSec + 4.0) {
        stoppedRef.current = true;
        stoppedValRef.current = sec;
        setStoppedTime(sec);
        finishTimerRef.current = window.setTimeout(
          () => finishRef.current(0),
          Math.max(250, Math.round(1000 / timeScaleRef.current)),
        );
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, [isCpuControlled, targetSec]);

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) handleStopRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  const isHidden = stoppedTime === null && elapsed > 1.6;

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl px-2">
        <div>
          <span className="text-xs font-bold text-[#57605A]">目標タイム: </span>
          <span className="font-num text-2xl font-black text-[#D9381E]">
            {targetSec.toFixed(2)} 秒
          </span>
        </div>
        <div className="rounded-xl bg-[#1F2421] px-4 py-1.5 text-white font-num text-lg font-black">
          {stoppedTime !== null
            ? `${stoppedTime.toFixed(2)} 秒 (誤差 ${Math.abs(stoppedTime - targetSec).toFixed(2)}s)`
            : isHidden
              ? '?.?? 秒 (心で数えて！)'
              : `${elapsed.toFixed(2)} 秒`}
        </div>
      </div>

      <MiniGame3DStage
        ariaLabel="3D大時計ステージ"
        skyHex={0xe0f2fe}
        timeScale={timeScale}
        className={`h-56 sm:h-64 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : ''}`}
        onSetup={({ scene, camera, track }) => {
          camera.position.set(0, 2.2, 6.2);
          camera.lookAt(0, 1.5, 0);

          const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.78 }));
          const redMat = track(new THREE.MeshStandardMaterial({ color: 0xd9381e, roughness: 0.35 }));
          const faceMat = track(new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.5 }));
          const shutterMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }));

          // Clock Pedestal & Frame
          const plinthGeo = track(new THREE.BoxGeometry(3.2, 0.5, 1.2));
          const plinth = new THREE.Mesh(plinthGeo, redMat);
          plinth.position.y = 0.25;
          scene.add(plinth);

          const bezelGeo = track(new THREE.TorusGeometry(1.65, 0.22, 14, 36));
          const bezel = new THREE.Mesh(bezelGeo, goldMat);
          bezel.position.set(0, 2.0, 0);
          scene.add(bezel);

          const dialGeo = track(new THREE.CylinderGeometry(1.55, 1.55, 0.22, 32));
          const dial = new THREE.Mesh(dialGeo, faceMat);
          dial.rotation.x = Math.PI / 2;
          dial.position.set(0, 2.0, -0.05);
          scene.add(dial);

          // 12 Tick markers
          const tickGeo = track(new THREE.BoxGeometry(0.1, 0.26, 0.08));
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            const t = new THREE.Mesh(tickGeo, redMat);
            t.position.set(Math.sin(ang) * 1.25, 2.0 + Math.cos(ang) * 1.25, 0.08);
            t.rotation.z = -ang;
            scene.add(t);
          }

          // Spinning 3D Hand
          const handPivot = new THREE.Group();
          handPivot.position.set(0, 2.0, 0.14);
          const handGeo = track(new THREE.BoxGeometry(0.14, 1.15, 0.08));
          const hand = new THREE.Mesh(handGeo, redMat);
          hand.position.y = 0.45;
          const capGeo = track(new THREE.SphereGeometry(0.16, 12, 12));
          const cap = new THREE.Mesh(capGeo, goldMat);
          handPivot.add(hand, cap);
          scene.add(handPivot);

          // Flanking Rotating Gears
          const gearGeo = track(new THREE.TorusGeometry(0.65, 0.14, 8, 12));
          const gearL = new THREE.Mesh(gearGeo, goldMat);
          gearL.position.set(-2.2, 2.0, -0.35);
          const gearR = new THREE.Mesh(gearGeo, goldMat);
          gearR.position.set(2.2, 2.0, -0.35);
          scene.add(gearL, gearR);

          // Sliding Shutters that cover dial after 1.6s
          const shutterGeo = track(new THREE.BoxGeometry(1.7, 3.2, 0.12));
          const shutterL = new THREE.Mesh(shutterGeo, shutterMat);
          const shutterR = new THREE.Mesh(shutterGeo, shutterMat);
          shutterL.position.set(-2.6, 2.0, 0.28);
          shutterR.position.set(2.6, 2.0, 0.28);
          scene.add(shutterL, shutterR);

          // Active Player 3D Character Pawn reacting beside the giant clock
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const pawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          pawn.scale.setScalar(1.32);
          pawn.position.set(-2.35, 0, 1.05);
          pawn.rotation.y = 0.42;
          scene.add(pawn);
          const pawnBody = pawn.getObjectByName('bodyGroup') ?? pawn;

          return {
            onPointerDown: () => {
              if (!isCpuControlled) handleStopRef.current();
            },
            onFrame: (dt, elapsedNow) => {
              const sec = stoppedValRef.current ?? virtualSecRef.current;
              handPivot.rotation.z = -(sec / 6.0) * Math.PI * 2;
              gearL.rotation.z += dt * 1.6;
              gearR.rotation.z -= dt * 1.6;

              const closed = stoppedValRef.current === null && sec > 1.6;
              const targetX = closed ? 0.85 : 2.65;
              const k = 1 - Math.exp(-10 * dt);
              shutterL.position.x = THREE.MathUtils.lerp(shutterL.position.x, -targetX, k);
              shutterR.position.x = THREE.MathUtils.lerp(shutterR.position.x, targetX, k);

              const outcome = scoreOutcomeRef.current;
              if (outcome !== null) {
                if (outcome >= 70) {
                  pawn.position.y = Math.abs(Math.sin(elapsedNow * 10)) * 0.52;
                  pawnBody.rotation.z = Math.sin(elapsedNow * 12) * 0.14;
                } else {
                  pawn.position.y = 0;
                  pawnBody.rotation.x = THREE.MathUtils.lerp(pawnBody.rotation.x, 0.35, k);
                }
              } else {
                pawn.position.y = Math.abs(Math.sin(elapsedNow * (closed ? 8 : 4))) * (closed ? 0.16 : 0.08);
                pawnBody.rotation.z = Math.sin(elapsedNow * (closed ? 10 : 3.5)) * 0.08;
              }
            },
          };
        }}
      />

      <button
        type="button"
        disabled={isCpuControlled || stoppedTime !== null}
        {...makeInstantButtonHandlers(handleStop, lastBtnPointerRef, isCpuControlled || stoppedTime !== null)}
        className={`w-64 rounded-xl ${isMobileMode ? 'py-4' : 'py-3.5'} font-display text-lg font-black text-white shadow-sm disabled:opacity-65 touch-none select-none ${
          stoppedTime !== null ? 'bg-[#2E7D5B]' : 'bg-[#D9381E] hover:bg-[#C02E16]'
        }`}
      >
        {isCpuControlled
          ? stoppedTime !== null
            ? `ストップ！ (${Math.max(0, Math.round(100 - Math.abs(stoppedTime - targetSec) * 45))}点)`
            : `AIが心でカウント中…`
          : isMobileMode
            ? 'ここでストップ！'
            : 'ここでストップ！(Space)'}
      </button>
    </div>
  );
};

/* 3. バランス！だるま落とし (3D) */
export const DarumaDropGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [round, setRound] = useState(0);
  const [pos, setPos] = useState(50);
  const [score, setScore] = useState(0);
  const [cpuFlash, setCpuFlash] = useState(false);
  const [message, setMessage] = useState(
    isCpuControlled ? `${player.name} が狙いを定め中…` : '緑のゾーンで小槌を振ろう！',
  );
  const posRef = useRef(50);
  const scoreRef = useRef(0);
  const roundRef = useRef(0);
  const lockedRef = useRef(false);
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const hitBlockRef = useRef<() => void>(() => {});
  const finishTimerRef = useRef<number | null>(null);
  const lastBtnPointerRef = useRef(-Infinity);

  const hitEventsRef = useRef<{ roundIdx: number; success: boolean } | null>(null);
  const wobbleRef = useRef(0);
  const hammerSwingRef = useRef(0);

  const zoneHalfWidth = Math.max(8, 17 - round * 2);

  const hitBlock = () => {
    if (lockedRef.current) return;
    const dist = Math.abs(posRef.current - 50);
    const half = Math.max(8, 17 - roundRef.current * 2);
    let gained = 0;
    let success = false;
    if (dist <= 4.5) {
      gained = 30;
      success = true;
      sfx.playSuccess();
      setMessage('ドンピシャ大成功！ +30点');
    } else if (dist <= half) {
      gained = 20;
      success = true;
      sfx.playDrum('ka');
      setMessage('ナイス一撃！ +20点');
    } else {
      sfx.playFail();
      wobbleRef.current = 1.0;
      setMessage('ズレた！だるまグラグラ…');
    }

    hammerSwingRef.current = 1.0;
    hitEventsRef.current = { roundIdx: roundRef.current, success };

    if (isCpuControlled) {
      setCpuFlash(true);
      window.setTimeout(() => setCpuFlash(false), 120);
    }

    scoreRef.current += gained;
    setScore(scoreRef.current);

    if (roundRef.current >= 4) {
      lockedRef.current = true;
      finishTimerRef.current = window.setTimeout(
        () => finishRef.current(scoreRef.current),
        Math.max(250, Math.round(750 / timeScaleRef.current)),
      );
    } else {
      roundRef.current += 1;
      setRound(roundRef.current);
    }
  };
  hitBlockRef.current = hitBlock;

  useEffect(() => {
    let lastNow = performance.now();
    let t = 0;
    let roundCooldown = 0.7;
    const aimTolForRound = () => {
      const base =
        cpuDifficulty === 'hard'
          ? 2.8 + Math.random() * 5.2
          : cpuDifficulty === 'easy'
            ? 10 + Math.random() * 19
            : 4.5 + Math.random() * 11;
      return base;
    };
    let currentAimTol = aimTolForRound();
    let raf = 0;
    const tick = (now: number) => {
      const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      const dt = rawDt * timeScaleRef.current;
      const speed = 2.4 + roundRef.current * 0.55;
      t += dt * speed;
      const p = 50 + Math.sin(t) * 46;
      posRef.current = p;
      setPos(p);

      if (isCpuControlled && !lockedRef.current) {
        roundCooldown -= dt;
        if (roundCooldown <= 0 && Math.abs(p - 50) <= currentAimTol) {
          hitBlockRef.current();
          roundCooldown = 0.65 + Math.random() * 0.3;
          currentAimTol = aimTolForRound();
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, [cpuDifficulty, isCpuControlled]);

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) hitBlockRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>残り段数: <span className="font-num text-lg">{5 - round}</span>段</span>
        <span className="text-[#1F2421]">{message}</span>
        <span>スコア: <span className="font-num text-xl text-[#D9381E]">{score}</span>点</span>
      </div>

      <MiniGame3DStage
        ariaLabel="3Dだるま落としステージ"
        skyHex={0xfef3c7}
        timeScale={timeScale}
        className={`h-52 sm:h-56 w-full max-w-xl ${isCpuControlled ? 'pointer-events-none' : 'cursor-pointer'}`}
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 2.8, 6.4);
          camera.lookAt(0, 1.4, 0);

          const tatamiMat = track(new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.85 }));
          const tatamiGeo = track(new THREE.CylinderGeometry(4.5, 4.8, 0.3, 32));
          const tatami = new THREE.Mesh(tatamiGeo, tatamiMat);
          tatami.position.y = -0.15;
          tatami.receiveShadow = true;
          scene.add(tatami);

          const goldRimMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.6 }));
          const rimRing = new THREE.Mesh(track(new THREE.TorusGeometry(4.52, 0.12, 8, 36)), goldRimMat);
          rimRing.rotation.x = Math.PI / 2;
          rimRing.position.y = 0.02;
          scene.add(rimRing);

          const pillarMat = track(new THREE.MeshStandardMaterial({ color: 0xd9381e, roughness: 0.45 }));
          const pillarGeo = track(new THREE.CylinderGeometry(0.22, 0.24, 3.6, 12));
          [-2.9, 2.9].forEach((px) => {
            const pil = new THREE.Mesh(pillarGeo, pillarMat);
            pil.position.set(px, 1.8, -1.9);
            scene.add(pil);
          });

          const stackPivot = new THREE.Group();
          scene.add(stackPivot);

          const discColors = [0xfacc15, 0x22c55e, 0x3b82f6, 0xf97316, 0x8b5cf6];
          const discGeo = track(new THREE.CylinderGeometry(0.95, 0.95, 0.42, 24));
          const discs: { mesh: THREE.Mesh; knocked: boolean; vx: number }[] = [];

          for (let i = 0; i < 5; i++) {
            const mat = track(new THREE.MeshStandardMaterial({ color: discColors[i], roughness: 0.4 }));
            const m = new THREE.Mesh(discGeo, mat);
            m.position.y = 0.21 + i * 0.44;
            m.castShadow = true;
            stackPivot.add(m);
            discs.push({ mesh: m, knocked: false, vx: 0 });
          }

          // Glossy 3D Daruma Head on top of stack
          const darumaTex = track(createDarumaFaceTexture(maxAniso));
          const darumaMat = track(
            new THREE.MeshPhysicalMaterial({ map: darumaTex, roughness: 0.28, clearcoat: 0.7 }),
          );
          const darumaGeo = track(new THREE.SphereGeometry(0.82, 24, 20));
          const daruma = new THREE.Mesh(darumaGeo, darumaMat);
          daruma.rotation.y = -Math.PI / 2;
          daruma.position.y = 0.21 + 5 * 0.44 + 0.48;
          daruma.castShadow = true;
          stackPivot.add(daruma);

          // Side Wooden Hammer
          const hammerMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 }));
          const handleMat = track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.65 }));
          const hammerGroup = new THREE.Group();
          const hHeadGeo = track(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 14));
          const hHead = new THREE.Mesh(hHeadGeo, hammerMat);
          hHead.rotation.z = Math.PI / 2;
          const hStickGeo = track(new THREE.CylinderGeometry(0.07, 0.07, 1.5, 10));
          const hStick = new THREE.Mesh(hStickGeo, handleMat);
          hStick.rotation.z = Math.PI / 2;
          hStick.position.x = 0.9;
          hammerGroup.add(hHead, hStick);
          hammerGroup.position.set(2.3, 0.3, 0);
          scene.add(hammerGroup);

          // Active Player 3D Character Pawn swinging the Daruma hammer
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const pawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          pawn.scale.setScalar(1.3);
          pawn.position.set(2.55, 0, 0.55);
          pawn.rotation.y = -Math.PI * 0.44;
          scene.add(pawn);
          const pawnBody = pawn.getObjectByName('bodyGroup') ?? pawn;

          let processedRound = -1;
          return {
            onPointerDown: () => {
              if (!isCpuControlled) hitBlockRef.current();
            },
            onFrame: (dt, elapsed) => {
              hammerSwingRef.current = Math.max(0, hammerSwingRef.current - dt * 7);
              wobbleRef.current = Math.max(0, wobbleRef.current - dt * 1.8);

              if (hitEventsRef.current && hitEventsRef.current.roundIdx !== processedRound) {
                const ev = hitEventsRef.current;
                processedRound = ev.roundIdx;
                const d = discs[ev.roundIdx];
                if (d) {
                  d.knocked = true;
                  d.vx = ev.success ? -11.5 : -6.5;
                }
              }

              const swing = Math.sin(hammerSwingRef.current * Math.PI);
              hammerGroup.position.x = 2.4 - swing * 1.7;
              pawn.position.x = 2.55 - swing * 0.65;
              pawn.position.y = swing * 0.25 + Math.abs(Math.sin(elapsed * 4.5)) * 0.05;
              pawnBody.rotation.z = swing * 0.25 - wobbleRef.current * 0.24;

              // Update disc drops & lateral flying out
              let remainingBelow = 0;
              for (let i = 0; i < discs.length; i++) {
                const d = discs[i];
                if (d.knocked) {
                  d.mesh.position.x += d.vx * dt;
                  d.mesh.rotation.z += dt * 7;
                } else {
                  const targetY = 0.21 + remainingBelow * 0.44;
                  d.mesh.position.y = THREE.MathUtils.lerp(d.mesh.position.y, targetY, 1 - Math.exp(-14 * dt));
                  remainingBelow++;
                }
              }

              const darumaTargetY = 0.21 + remainingBelow * 0.44 + 0.48;
              daruma.position.y = THREE.MathUtils.lerp(daruma.position.y, darumaTargetY, 1 - Math.exp(-14 * dt));
              stackPivot.rotation.z = Math.sin(elapsed * 22) * wobbleRef.current * 0.22;
            },
          };
        }}
      />

      {/* Timing Bar */}
      <div className="relative h-7 w-full max-w-md rounded-full border-2 border-[#1F2421] bg-[#F2ECE0] overflow-hidden">
        <div
          className="absolute top-0 bottom-0 bg-[#2E7D5B]/80"
          style={{
            left: `${50 - zoneHalfWidth}%`,
            width: `${zoneHalfWidth * 2}%`,
          }}
        />
        <div className="absolute top-0 bottom-0 left-1/2 w-1 -translate-x-1/2 bg-[#FFD166]" />
        <div
          className="absolute top-0.5 bottom-0.5 w-3 -translate-x-1/2 rounded-full bg-[#D9381E] border border-[#1F2421]"
          style={{ left: `${pos}%` }}
        />
      </div>

      <button
        type="button"
        disabled={isCpuControlled}
        {...makeInstantButtonHandlers(hitBlock, lastBtnPointerRef, isCpuControlled)}
        className={`w-60 rounded-xl bg-[#1F2421] ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-base'} font-display font-black text-white hover:bg-[#343B37] transition-transform touch-none select-none ${
          cpuFlash ? 'scale-95 ring-4 ring-[#FACC15]' : ''
        }`}
      >
        {isCpuControlled
          ? `AIタイミング待ち (${player.name})`
          : isMobileMode
            ? '叩き落とす！'
            : '叩き落とす！(Space)'}
      </button>
    </div>
  );
};
