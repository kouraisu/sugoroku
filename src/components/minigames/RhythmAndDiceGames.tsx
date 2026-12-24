import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS } from '../../game/boardData';
import {
  applyBalloonPumpAction,
  BalloonPumpGameState,
  chooseCpuBalloonAction,
  createBalloonPumpState,
  getBalloonFinalScores,
  shuffleTurnOrder,
} from '../../game/rules';
import { sound } from '../../game/sound';
import { CpuDifficulty, PlayerState } from '../../game/types';
import { getDiceEulerForValue } from '../../three/boardLayout';
import { createCharacterPawnGroup, createDiceAssembly } from '../../three/models';
import { createContactShadowTexture, createDiceMaterials } from '../../three/textures';
import { useControlMode } from '../../game/controlMode';
import { MiniGamePlayProps } from './MochiAndTimingGames';
import { MiniGame3DStage, useMiniGameSfx } from './MiniGame3DStage';
import {
  createSeededRng,
  getSeatUid,
  hasRealOnlinePlayer,
  isRemoteHumanSeat,
  useLiveSync,
} from './shared/LiveSyncContext';

/* 8. ハイ＆ロー！丁半ダイス (3D) */
export const ChohanDiceGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const [round, setRound] = useState(1);
  const [score, setScore] = useState(0);
  const [dice, setDice] = useState<[number, number] | null>(null);
  const [cpuChoice, setCpuChoice] = useState<'low' | 'seven' | 'high' | null>(null);
  const [resultMsg, setResultMsg] = useState(
    isCpuControlled ? `${player.name} が予想中…` : '2個のサイコロの合計を予想しよう！',
  );
  const scoreRef = useRef(0);
  const roundRef = useRef(1);
  const lockedRef = useRef(false);
  const diceRef = useRef<[number, number] | null>(null);
  const outcomeRef = useRef<'none' | 'win' | 'lose'>('none');
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const phaseTimerRef = useRef(0);
  diceRef.current = dice;

  const betRef = useRef<(choice: 'low' | 'seven' | 'high') => void>(() => {});
  const bet = (choice: 'low' | 'seven' | 'high') => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    if (isCpuControlled) setCpuChoice(choice);
    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    const sum = d1 + d2;
    setDice([d1, d2]);

    let won = false;
    let pts = 0;
    if (choice === 'low' && sum <= 6) {
      won = true;
      pts = 25;
    } else if (choice === 'high' && sum >= 8) {
      won = true;
      pts = 25;
    } else if (choice === 'seven' && sum === 7) {
      won = true;
      pts = 55;
    }

    if (won) {
      sfx.playSuccess();
      outcomeRef.current = 'win';
      scoreRef.current += pts;
      setScore(scoreRef.current);
      setResultMsg(`出目 ${d1}+${d2}=${sum}！的中 +${pts}点！`);
    } else {
      sfx.playFail();
      outcomeRef.current = 'lose';
      setResultMsg(`出目 ${d1}+${d2}=${sum}…残念ハズレ！`);
    }
    phaseTimerRef.current = 0;
  };
  betRef.current = bet;

  useEffect(() => {
    let lastNow = performance.now();
    let raf = 0;
    let finished = false;
    phaseTimerRef.current = 0;

    const tick = (now: number) => {
      if (finished) return;
      const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      const dt = rawDt * timeScaleRef.current;

      if (!lockedRef.current && isCpuControlled) {
        phaseTimerRef.current += dt;
        if (phaseTimerRef.current >= 0.85) {
          const r = Math.random();
          let pick: 'low' | 'seven' | 'high';
          if (cpuDifficulty === 'hard') {
            pick = r < 0.46 ? 'low' : r < 0.92 ? 'high' : 'seven';
          } else if (cpuDifficulty === 'easy') {
            pick = r < 0.34 ? 'low' : r < 0.68 ? 'high' : 'seven';
          } else {
            pick = r < 0.41 ? 'low' : r < 0.82 ? 'high' : 'seven';
          }
          betRef.current(pick);
        }
      } else if (lockedRef.current) {
        phaseTimerRef.current += dt;
        if (phaseTimerRef.current >= 1.15) {
          if (roundRef.current >= 3) {
            finished = true;
            finishRef.current(scoreRef.current);
            return;
          }
          roundRef.current += 1;
          setRound(roundRef.current);
          setDice(null);
          setCpuChoice(null);
          outcomeRef.current = 'none';
          setResultMsg(isCpuControlled ? `${player.name} が次の出目を予想中…` : '次の出目を予想しよう！');
          lockedRef.current = false;
          phaseTimerRef.current = 0;
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cpuDifficulty, isCpuControlled, player.name]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>第 <span className="font-num">{round}</span> / 3 回</span>
        <span className="text-[#1F2421]">{resultMsg}</span>
        <span>獲得: <span className="font-num text-xl text-[#D9381E]">{score}</span>点</span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D丁半ダイスアリーナ"
        skyHex={0x064e3b}
        timeScale={timeScale}
        className="h-52 sm:h-56 w-full max-w-xl"
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 4.2, 5.2);
          camera.lookAt(0, 0.5, 0);

          const feltMat = track(new THREE.MeshStandardMaterial({ color: 0x0f5132, roughness: 0.9 }));
          const railMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 }));
          const table = new THREE.Mesh(track(new THREE.CylinderGeometry(4.2, 4.4, 0.3, 32)), feltMat);
          table.position.y = -0.15;
          table.receiveShadow = true;
          const ring = new THREE.Mesh(track(new THREE.TorusGeometry(4.15, 0.24, 10, 32)), railMat);
          ring.rotation.x = Math.PI / 2;
          scene.add(table, ring);

          // 3D Dice Pair
          const diceData = createDiceMaterials(false, maxAniso);
          diceData.textures.forEach((t) => track(t));
          diceData.materials.forEach((m) => track(m));
          const d1 = createDiceAssembly(diceData.materials, false);
          const d2 = createDiceAssembly(diceData.materials, true);
          d1.holder.rotation.x = 0;
          d2.holder.rotation.x = 0;
          d1.holder.position.set(-1.1, 0.62, 0);
          d2.holder.position.set(1.1, 0.62, 0);
          scene.add(d1.holder, d2.holder);

          // Bamboo Shaker Cup (Tsubo) with dark bamboo hoops
          const bambooMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.62 }));
          const hoopMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.55 }));
          const cup = new THREE.Group();
          const cupMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(1.38, 1.82, 2.0, 22)), bambooMat);
          const hoopTop = new THREE.Mesh(track(new THREE.TorusGeometry(1.42, 0.09, 8, 24)), hoopMat);
          hoopTop.rotation.x = Math.PI / 2;
          hoopTop.position.y = 0.75;
          const hoopMid = new THREE.Mesh(track(new THREE.TorusGeometry(1.62, 0.09, 8, 24)), hoopMat);
          hoopMid.rotation.x = Math.PI / 2;
          hoopMid.position.y = 0;
          const hoopBot = new THREE.Mesh(track(new THREE.TorusGeometry(1.82, 0.09, 8, 24)), hoopMat);
          hoopBot.rotation.x = Math.PI / 2;
          hoopBot.position.y = -0.78;
          cup.add(cupMesh, hoopTop, hoopMid, hoopBot);
          cup.position.set(0, 1.0, 0);
          scene.add(cup);

          // Active Player 3D Character Pawn reacting beside the dice table
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const pawn = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          pawn.scale.setScalar(1.25);
          pawn.position.set(-2.55, 0, 0.85);
          pawn.rotation.y = 0.55;
          scene.add(pawn);
          const pawnBody = pawn.getObjectByName('bodyGroup') ?? pawn;

          const targetQuat = new THREE.Quaternion();
          const targetEuler = new THREE.Euler();

          return {
            onFrame: (dt, elapsed) => {
              const rolled = diceRef.current;
              const cupTargetY = rolled ? 4.2 : 1.0;
              cup.position.y = THREE.MathUtils.lerp(cup.position.y, cupTargetY, 1 - Math.exp(-10 * dt));

              if (outcomeRef.current === 'win') {
                pawn.position.y = Math.abs(Math.sin(elapsed * 11)) * 0.5;
                pawnBody.rotation.z = Math.sin(elapsed * 14) * 0.14;
              } else if (outcomeRef.current === 'lose') {
                pawn.position.y = 0;
                pawnBody.rotation.z = THREE.MathUtils.lerp(pawnBody.rotation.z, -0.35, 1 - Math.exp(-10 * dt));
              } else {
                pawn.position.y = Math.abs(Math.sin(elapsed * 5.2)) * 0.1;
                pawnBody.rotation.z = THREE.MathUtils.lerp(pawnBody.rotation.z, 0, 1 - Math.exp(-10 * dt));
              }

              if (!rolled) {
                cup.position.x = Math.sin(elapsed * 22) * 0.16;
                cup.rotation.z = Math.sin(elapsed * 18) * 0.12;
                d1.holder.visible = false;
                d2.holder.visible = false;
              } else {
                cup.position.x = THREE.MathUtils.lerp(cup.position.x, 0, 1 - Math.exp(-10 * dt));
                cup.rotation.z = THREE.MathUtils.lerp(cup.rotation.z, 0, 1 - Math.exp(-10 * dt));
                d1.holder.visible = true;
                d2.holder.visible = true;

                const [r1x, r1y, r1z] = getDiceEulerForValue(rolled[0]);
                targetEuler.set(r1x, r1y, r1z, 'XYZ');
                targetQuat.setFromEuler(targetEuler);
                d1.inner.quaternion.slerp(targetQuat, 1 - Math.exp(-12 * dt));

                const [r2x, r2y, r2z] = getDiceEulerForValue(rolled[1]);
                targetEuler.set(r2x, r2y, r2z, 'XYZ');
                targetQuat.setFromEuler(targetEuler);
                d2.inner.quaternion.slerp(targetQuat, 1 - Math.exp(-12 * dt));
              }
            },
          };
        }}
      />

      <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
        <button
          type="button"
          disabled={isCpuControlled}
          onClick={() => bet('low')}
          className={`rounded-xl border-2 border-[#1D4E89] bg-[#EBF2FA] py-2.5 text-center font-bold text-[#163B68] hover:bg-[#DCE9F7] transition-transform ${
            cpuChoice === 'low' ? 'scale-95 ring-4 ring-[#FACC15]' : ''
          }`}
        >
          <div className="text-base font-black">ロー (2〜6)</div>
          <div className="text-xs">+25点</div>
        </button>
        <button
          type="button"
          disabled={isCpuControlled}
          onClick={() => bet('seven')}
          className={`rounded-xl border-2 border-[#D99B26] bg-[#FEF6E4] py-2.5 text-center font-bold text-[#8A5B06] hover:bg-[#FDEBC2] transition-transform ${
            cpuChoice === 'seven' ? 'scale-95 ring-4 ring-[#FACC15]' : ''
          }`}
        >
          <div className="text-base font-black">ピタリ 7</div>
          <div className="text-xs">+55点</div>
        </button>
        <button
          type="button"
          disabled={isCpuControlled}
          onClick={() => bet('high')}
          className={`rounded-xl border-2 border-[#D9381E] bg-[#FEF2EE] py-2.5 text-center font-bold text-[#A5230F] hover:bg-[#FCE0D6] transition-transform ${
            cpuChoice === 'high' ? 'scale-95 ring-4 ring-[#FACC15]' : ''
          }`}
        >
          <div className="text-base font-black">ハイ (8〜12)</div>
          <div className="text-xs">+25点</div>
        </button>
      </div>
    </div>
  );
};

/* 9. リズムで祭り太鼓！ (3D・難度強化) */
interface TaikoNote3D {
  kind: 'don' | 'ka';
  x: number; // +5.2 -> -4.2 (hit zone at -2.4)
  hit: boolean;
  mesh: THREE.Group;
}

const TAIKO_DURATION = 14.0;
const TAIKO_HIT_WINDOW = 0.72;
const TAIKO_GOOD_WINDOW = 0.28;

export const TaikoRhythmGame: React.FC<MiniGamePlayProps> = ({
  onFinish,
  player,
  isCpuControlled = false,
  cpuDifficulty = 'normal',
  timeScale = 1,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(TAIKO_DURATION);
  const [fastMode, setFastMode] = useState(false);
  const [cpuHitKind, setCpuHitKind] = useState<'don' | 'ka' | null>(null);
  const [judge, setJudge] = useState(
    isCpuControlled ? `${player.name} が演奏中…` : '高速音符を正確に叩こう！(空振り-4点)',
  );

  const notesRef = useRef<TaikoNote3D[]>([]);
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const finishedRef = useRef(false);
  const bachiHitRef = useRef<{ don: number; ka: number }>({ don: 0, ka: 0 });
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const hitDrumRef = useRef<(kind: 'don' | 'ka') => void>(() => {});

  const hitDrum = (kind: 'don' | 'ka') => {
    if (finishedRef.current) return;
    sfx.playDrum(kind);
    bachiHitRef.current[kind] = 1.0;
    if (isCpuControlled) {
      setCpuHitKind(kind);
      window.setTimeout(() => setCpuHitKind(null), 100);
    }

    const target = notesRef.current.find(
      (n) => !n.hit && n.kind === kind && Math.abs(n.x - -2.4) <= TAIKO_HIT_WINDOW,
    );
    if (target) {
      target.hit = true;
      const diff = Math.abs(target.x - -2.4);
      comboRef.current += 1;
      setCombo(comboRef.current);
      const pts = diff <= TAIKO_GOOD_WINDOW ? 20 : 10;
      scoreRef.current += pts;
      setScore(scoreRef.current);
      setJudge(diff <= TAIKO_GOOD_WINDOW ? `良！ +${pts} (${comboRef.current}連)` : `可 +${pts}`);
    } else {
      comboRef.current = 0;
      setCombo(0);
      scoreRef.current = Math.max(0, scoreRef.current - 4);
      setScore(scoreRef.current);
      sfx.playMinus();
      setJudge('空振り / 逆色！ -4');
    }
  };
  hitDrumRef.current = hitDrum;

  useEffect(() => {
    if (isCpuControlled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyF' || e.code === 'ArrowLeft') {
        e.preventDefault();
        hitDrumRef.current('don');
      } else if (e.code === 'KeyJ' || e.code === 'ArrowRight') {
        e.preventDefault();
        hitDrumRef.current('ka');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCpuControlled]);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1 gap-2">
        <span className="shrink-0">
          残り: <span className="font-num text-[#D9381E]">{timeLeft.toFixed(1)}s</span>
          {fastMode && <span className="ml-1.5 text-[11px] font-black text-[#EA580C]">加速中!</span>}
        </span>
        <span className="text-[#1F2421] truncate">{combo > 1 ? `${combo} コンボ · ${judge}` : judge}</span>
        <span className="shrink-0">得点: <span className="font-num text-xl">{score}</span></span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D祭り太鼓ステージ"
        skyHex={0x1e293b}
        timeScale={timeScale}
        className="h-52 sm:h-56 w-full max-w-xl"
        onSetup={({ scene, camera, track }) => {
          camera.position.set(0, 3.8, 7.2);
          camera.lookAt(0, 1.0, 0);

          // Wooden Track Lane
          const laneMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }));
          const lane = new THREE.Mesh(track(new THREE.BoxGeometry(11.5, 0.25, 2.2)), laneMat);
          lane.position.set(0, 0.125, 0);
          scene.add(lane);

          // Glowing Hit Ring at x = -2.4
          const ringMat = track(
            new THREE.MeshStandardMaterial({
              color: 0xfacc15,
              emissive: 0xf59e0b,
              emissiveIntensity: 0.72,
            }),
          );
          const hitRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.56, 0.08, 10, 24)), ringMat);
          hitRing.rotation.x = Math.PI / 2;
          hitRing.position.set(-2.4, 0.35, 0);
          scene.add(hitRing);

          // 3D Taiko Drum beside hit zone
          const barrelMat = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4 }));
          const headMat = track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 }));
          const drum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 0.95, 0.9, 20)), barrelMat);
          drum.position.set(-2.4, 0.5, -1.65);
          const drumSkin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.88, 0.88, 0.06, 20)), headMat);
          drumSkin.position.set(-2.4, 0.97, -1.65);
          scene.add(drum, drumSkin);

          // Twin 3D Bachi Drumsticks
          const stickGeo = track(new THREE.CylinderGeometry(0.06, 0.05, 1.3, 10));
          const bachiL = new THREE.Mesh(stickGeo, headMat);
          const bachiR = new THREE.Mesh(stickGeo, headMat);
          bachiL.position.set(-2.8, 1.65, -1.2);
          bachiR.position.set(-2.0, 1.65, -1.2);
          scene.add(bachiL, bachiR);

          // Glowing Festival Lanterns framing the drum track
          const lantMat = track(
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf97316, emissiveIntensity: 0.85 }),
          );
          const lantGeo = track(new THREE.SphereGeometry(0.42, 12, 10));
          [-4.2, 0.4, 4.2].forEach((lx) => {
            const l = new THREE.Mesh(lantGeo, lantMat);
            l.position.set(lx, 2.6, -2.0);
            l.scale.set(1, 1.3, 1);
            scene.add(l);
          });

          // Shared Note Orb Geometries
          const donMat = track(new THREE.MeshStandardMaterial({ color: 0xd9381e, roughness: 0.3 }));
          const kaMat = track(new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.3 }));
          const rimWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }));
          const orbGeo = track(new THREE.SphereGeometry(0.4, 16, 14));
          const orbRimGeo = track(new THREE.TorusGeometry(0.44, 0.06, 8, 20));

          // Active Player 3D Character Pawn drumming behind the Taiko!
          const shadowTex = track(createContactShadowTexture());
          const charMeta = CHARACTERS[player.characterId];
          const drummer = createCharacterPawnGroup(player.characterId, charMeta.color, shadowTex);
          drummer.scale.setScalar(1.3);
          drummer.position.set(-2.4, 0, -2.8);
          scene.add(drummer);
          const drummerBody = drummer.getObjectByName('bodyGroup') ?? drummer;

          let spawnAccum = 0.25;
          let gameTime = 0;
          let lastKind: 'don' | 'ka' = 'don';
          let fastTriggered = false;

          const spawnNote = (forcedKind?: 'don' | 'ka', offsetX = 0) => {
            const kind: 'don' | 'ka' =
              forcedKind ?? (Math.random() < 0.6 ? (lastKind === 'don' ? 'ka' : 'don') : Math.random() < 0.5 ? 'don' : 'ka');
            lastKind = kind;
            const g = new THREE.Group();
            const orb = new THREE.Mesh(orbGeo, kind === 'don' ? donMat : kaMat);
            const rim = new THREE.Mesh(orbRimGeo, rimWhiteMat);
            rim.rotation.x = Math.PI / 2;
            g.add(orb, rim);
            g.position.set(5.2 + offsetX, 0.72, 0);
            scene.add(g);
            notesRef.current.push({ kind, x: 5.2 + offsetX, hit: false, mesh: g });
          };

          const attemptedNotes = new WeakSet<TaikoNote3D>();
          const missProb = cpuDifficulty === 'hard' ? 0.1 : cpuDifficulty === 'easy' ? 0.45 : 0.24;
          const perfectWindow = cpuDifficulty === 'hard' ? 0.2 : cpuDifficulty === 'easy' ? 0.62 : 0.42;

          return {
            onFrame: (dt, elapsed) => {
              gameTime += dt;
              const progress = Math.min(1, gameTime / TAIKO_DURATION);
              const rem = Math.max(0, TAIKO_DURATION - gameTime);
              setTimeLeft(rem);
              if (!fastTriggered && gameTime >= TAIKO_DURATION * 0.5) {
                fastTriggered = true;
                setFastMode(true);
              }

              const noteSpeed = 5.6 + progress * 2.6;
              const spawnInterval = Math.max(0.31, 0.56 - progress * 0.25);

              bachiHitRef.current.don = Math.max(0, bachiHitRef.current.don - dt * 9);
              bachiHitRef.current.ka = Math.max(0, bachiHitRef.current.ka - dt * 9);
              const hitPulse = Math.max(bachiHitRef.current.don, bachiHitRef.current.ka);
              bachiL.rotation.x = 0.65 + Math.sin(bachiHitRef.current.don * Math.PI) * 0.75;
              bachiR.rotation.x = 0.65 + Math.sin(bachiHitRef.current.ka * Math.PI) * 0.75;
              drumSkin.scale.setScalar(1 + hitPulse * 0.08);
              drummer.position.y = hitPulse * 0.28 + Math.abs(Math.sin(elapsed * 5.8)) * 0.08;
              drummerBody.rotation.z =
                (bachiHitRef.current.don - bachiHitRef.current.ka) * 0.22 + Math.sin(elapsed * 4.2) * 0.05;

              spawnAccum += dt;
              if (spawnAccum >= spawnInterval && rem > 1.05) {
                spawnAccum = 0;
                if (progress > 0.45 && Math.random() < 0.28) {
                  const first: 'don' | 'ka' = Math.random() < 0.5 ? 'don' : 'ka';
                  spawnNote(first, 0);
                  spawnNote(first === 'don' ? 'ka' : 'don', 1.45);
                  spawnAccum = -0.18;
                } else {
                  spawnNote();
                }
              }

              for (let i = notesRef.current.length - 1; i >= 0; i--) {
                const n = notesRef.current[i];
                n.x -= noteSpeed * dt;
                n.mesh.position.x = n.x;
                n.mesh.position.y = 0.72 + Math.abs(Math.sin(elapsed * 7 + i)) * 0.1;

                // Real AI watches each note approach the tighter hit zone at x = -2.4
                if (isCpuControlled && !n.hit && !attemptedNotes.has(n) && n.x <= -2.4 + perfectWindow) {
                  attemptedNotes.add(n);
                  if (Math.random() >= missProb) {
                    const wrongChance = cpuDifficulty === 'easy' ? 0.24 : cpuDifficulty === 'normal' ? 0.08 : 0;
                    const pickKind = Math.random() < wrongChance ? (n.kind === 'don' ? 'ka' : 'don') : n.kind;
                    hitDrumRef.current(pickKind);
                  }
                }

                if (n.hit || n.x < -4.2) {
                  if (!n.hit) {
                    comboRef.current = 0;
                    setCombo(0);
                    setJudge('ミス！');
                  }
                  scene.remove(n.mesh);
                  notesRef.current.splice(i, 1);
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

      <div className="grid grid-cols-2 gap-3 w-full max-w-md touch-none select-none">
        <button
          type="button"
          data-testid="taiko-don-btn"
          disabled={isCpuControlled}
          onPointerDown={(e) => {
            if (isMobileMode && !isCpuControlled) {
              e.preventDefault();
              hitDrum('don');
            }
          }}
          onClick={() => {
            if (!isMobileMode) hitDrum('don');
          }}
          className={`rounded-xl bg-[#D9381E] font-display font-black text-white shadow hover:bg-[#C02E16] transition-transform touch-none select-none ${
            isMobileMode ? 'py-5 text-xl' : 'py-3.5 text-lg'
          } ${
            cpuHitKind === 'don' ? 'scale-95 ring-4 ring-[#FACC15]' : 'active:scale-95'
          }`}
        >
          {isMobileMode ? 'ドン (赤)' : 'ドン (赤 · Fキー)'}
        </button>
        <button
          type="button"
          data-testid="taiko-ka-btn"
          disabled={isCpuControlled}
          onPointerDown={(e) => {
            if (isMobileMode && !isCpuControlled) {
              e.preventDefault();
              hitDrum('ka');
            }
          }}
          onClick={() => {
            if (!isMobileMode) hitDrum('ka');
          }}
          className={`rounded-xl bg-[#1D4E89] font-display font-black text-white shadow hover:bg-[#163B68] transition-transform touch-none select-none ${
            isMobileMode ? 'py-5 text-xl' : 'py-3.5 text-lg'
          } ${
            cpuHitKind === 'ka' ? 'scale-95 ring-4 ring-[#FACC15]' : 'active:scale-95'
          }`}
        >
          {isMobileMode ? 'カッ (青)' : 'カッ (青 · Jキー)'}
        </button>
      </div>
    </div>
  );
};

/* 10. 風船割り！ギリギリポンプ (全員同時参加3Dバトル) */
export interface BalloonPumpGameProps {
  participants: PlayerState[];
  cpuDifficulty?: CpuDifficulty;
  onFinishAll: (scoresByPlayerId: Record<number, number>) => void;
}

export const BalloonPumpGame: React.FC<BalloonPumpGameProps> = ({
  participants,
  cpuDifficulty = 'normal',
  onFinishAll,
}) => {
  const liveSync = useLiveSync();
  const [gameState, setGameState] = useState<BalloonPumpGameState>(() => {
    const orderRng = liveSync.isOnlineLive
      ? createSeededRng(liveSync.roundSeed + 1107)
      : Math.random;
    const shuffledParticipants = shuffleTurnOrder(participants, orderRng);
    return createBalloonPumpState(
      shuffledParticipants,
      undefined,
      liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 1108) : Math.random,
    );
  });
  const [cpuSpeed, setCpuSpeed] = useState<1 | 2 | 4>(1);
  const stateRef = useRef<BalloonPumpGameState>(gameState);
  stateRef.current = gameState;

  const actionStepRef = useRef(0);
  const appliedRemoteSeqRef = useRef<Record<string, number>>({});
  const pumpAnimsRef = useRef<Record<number, number>>({});
  const finishedSentRef = useRef(false);
  const finishCbRef = useRef(onFinishAll);
  finishCbRef.current = onFinishAll;

  const activeActor = gameState.participants[gameState.turnIndex];
  const hasCpuParticipant = liveSync.isOnlineLive
    ? gameState.participants.some((p) => !hasRealOnlinePlayer(liveSync, p.playerId))
    : gameState.participants.some((p) => p.isCpu);

  const handleAction = useCallback(
    (
      playerId: number,
      action: { type: 'pump'; amount: 1 | 2 | 3 } | { type: 'cash_out' },
      broadcast = true,
    ) => {
      const prev = stateRef.current;
      if (prev.ended) return;
      const next = applyBalloonPumpAction(prev, playerId, action);
      if (next === prev) return;

      actionStepRef.current += 1;
      const stepNum = actionStepRef.current;
      stateRef.current = next;

      if (action.type === 'pump') {
        pumpAnimsRef.current[playerId] = 1.0;
        if (next.poppedByPlayerId !== null) {
          sound.playFail();
        } else {
          sound.playStep();
        }
      } else {
        sound.playCoin();
      }
      setGameState(next);

      if (broadcast && liveSync.isOnlineLive && playerId === liveSync.mySeatIndex) {
        const me = next.participants.find((pp) => pp.playerId === playerId);
        const popped = next.poppedByPlayerId === playerId;
        liveSync.publishState({
          score: Math.min(2000, me?.score ?? 0),
          x: action.type === 'cash_out' ? 0 : action.amount,
          z: Math.min(200, stepNum),
          flag: popped ? 2 : action.type === 'cash_out' ? 3 : 1,
          action: popped ? 'bust' : action.type === 'cash_out' ? 'cash' : 'pump',
          immediate: true,
        });
      }
    },
    [liveSync],
  );

  // Trigger final callback cleanly after brief burst/cashout reveal
  useEffect(() => {
    if (!gameState.ended || finishedSentRef.current) return;
    finishedSentRef.current = true;
    const timer = window.setTimeout(() => {
      finishCbRef.current(getBalloonFinalScores(stateRef.current));
    }, Math.max(250, Math.round(1350 / cpuSpeed)));
    return () => clearTimeout(timer);
  }, [gameState.ended, cpuSpeed]);

  // Replay real remote online friend's pump / cash_out action on their turn
  useEffect(() => {
    if (!liveSync.isOnlineLive || gameState.ended) return;
    const actor = gameState.participants[gameState.turnIndex];
    if (!actor || actor.status !== 'active' || !isRemoteHumanSeat(liveSync, actor.playerId)) return;
    const uid = getSeatUid(liveSync, actor.playerId);
    const rs = liveSync.remoteStates[uid];
    if (!rs) return;
    const prevSeq = appliedRemoteSeqRef.current[uid] ?? 0;
    if (rs.seq <= prevSeq || rs.z !== actionStepRef.current + 1) return;

    appliedRemoteSeqRef.current[uid] = rs.seq;
    const action: { type: 'pump'; amount: 1 | 2 | 3 } | { type: 'cash_out' } =
      rs.x === 0
        ? { type: 'cash_out' }
        : { type: 'pump', amount: Math.max(1, Math.min(3, Math.round(rs.x))) as 1 | 2 | 3 };
    handleAction(actor.playerId, action, false);
  }, [liveSync, liveSync.remoteStates, gameState.ended, gameState.turnIndex, gameState.participants, handleAction]);

  // Automatic CPU turn orchestration ONLY for genuine CPU seats (never remote friends!)
  useEffect(() => {
    if (gameState.ended) return;
    const actor = gameState.participants[gameState.turnIndex];
    if (!actor || actor.status !== 'active') return;
    const isGenuineCpu = liveSync.isOnlineLive
      ? !hasRealOnlinePlayer(liveSync, actor.playerId)
      : actor.isCpu;
    if (!isGenuineCpu) return;

    const timer = window.setTimeout(() => {
      const cpuRng = liveSync.isOnlineLive
        ? createSeededRng(liveSync.roundSeed + 1200 + actionStepRef.current * 17 + actor.playerId)
        : Math.random;
      const action = chooseCpuBalloonAction(stateRef.current, actor.playerId, cpuDifficulty, cpuRng);
      handleAction(actor.playerId, action, false);
    }, Math.max(100, Math.round(620 / (liveSync.isOnlineLive ? 1 : cpuSpeed))));
    return () => clearTimeout(timer);
  }, [
    liveSync,
    gameState.ended,
    gameState.turnIndex,
    gameState.air,
    gameState.participants,
    cpuDifficulty,
    cpuSpeed,
    handleAction,
  ]);

  // Keyboard shortcuts for active local human player (1/2/3 to pump, Space to cash out)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const cur = stateRef.current;
      if (cur.ended) return;
      const actor = cur.participants[cur.turnIndex];
      if (!actor || actor.status !== 'active') return;
      const isLocalHuman = liveSync.isOnlineLive
        ? actor.playerId === liveSync.mySeatIndex
        : !actor.isCpu;
      if (!isLocalHuman) return;

      if (e.code === 'Digit1' || e.code === 'Numpad1') {
        e.preventDefault();
        handleAction(actor.playerId, { type: 'pump', amount: 1 });
      } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
        e.preventDefault();
        handleAction(actor.playerId, { type: 'pump', amount: 2 });
      } else if (e.code === 'Digit3' || e.code === 'Numpad3') {
        e.preventDefault();
        handleAction(actor.playerId, { type: 'pump', amount: 3 });
      } else if (e.code === 'Space' && actor.score > 0) {
        e.preventDefault();
        handleAction(actor.playerId, { type: 'cash_out' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAction, liveSync.isOnlineLive, liveSync.mySeatIndex]);

  const canHumanAct = Boolean(
    !gameState.ended &&
      activeActor &&
      (liveSync.isOnlineLive ? activeActor.playerId === liveSync.mySeatIndex : !activeActor.isCpu),
  );

  return (
    <div className="flex flex-col items-center gap-2.5 py-1 select-none">
      {/* Top Status Strip */}
      <div className="flex items-center justify-between gap-2 w-full max-w-2xl text-xs sm:text-sm font-bold px-1">
        <span className="shrink-0">
          合計膨らみ: <span className="font-num text-base text-[#D9381E]">{gameState.air}</span>
        </span>
        <span className="text-center text-[#1F2421] truncate">{gameState.statusText}</span>
        <span className="shrink-0 text-[#2E7D5B]">
          ランダム順 · 参加: <span className="font-num">{gameState.participants.length}</span>人
        </span>
      </div>

      {/* Live Participant Status Cards */}
      <div
        data-testid="balloon-participants"
        className={`grid gap-2 w-full max-w-2xl ${
          gameState.participants.length === 2
            ? 'grid-cols-2'
            : gameState.participants.length === 3
              ? 'grid-cols-3'
              : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        {gameState.participants.map((p, idx) => {
          const meta = CHARACTERS[p.characterId];
          const isTurn = !gameState.ended && idx === gameState.turnIndex && p.status === 'active';
          return (
            <div
              key={p.playerId}
              className={`flex items-center justify-between rounded-xl border-2 px-2.5 py-1.5 transition-colors ${
                p.status === 'busted'
                  ? 'border-[#C93B2B] bg-[#FCECEC]'
                  : p.status === 'cashed_out'
                    ? 'border-[#2E7D5B] bg-[#E8F3EE]'
                    : isTurn
                      ? 'border-[#D99B26] bg-[#FEF6E4] shadow-sm'
                      : 'border-[#1F2421]/15 bg-white'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="truncate text-xs font-black text-[#1F2421]">
                    {p.name}
                  </span>
                  {!p.isCpu && (
                    <span className="rounded bg-[#1F2421] px-1 text-[9px] font-black text-white shrink-0">
                      操作
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-bold text-[#57605A]">
                  {p.status === 'busted'
                    ? '破裂 0点'
                    : p.status === 'cashed_out'
                      ? '安全確保'
                      : isTurn
                        ? liveSync.isOnlineLive
                          ? p.playerId === liveSync.mySeatIndex
                            ? 'あなたの番'
                            : isRemoteHumanSeat(liveSync, p.playerId)
                              ? '友達の操作待ち'
                              : 'CPU思考中'
                          : p.isCpu
                            ? 'CPU思考中'
                            : 'あなたの番'
                        : '待機中'}
                </div>
              </div>
              <div className="font-num text-sm font-black text-[#1F2421] pl-1 shrink-0">
                {p.score}点
              </div>
            </div>
          );
        })}
      </div>

      {/* 3D Shared Balloon Arena */}
      <MiniGame3DStage
        ariaLabel="3D全員参加風船ポンプステージ"
        skyHex={0xe0f2fe}
        className="h-52 sm:h-56 w-full max-w-2xl"
        onSetup={({ scene, camera, track }) => {
          camera.position.set(0, 3.6, 7.8);
          camera.lookAt(0, 1.35, 0);

          const podiumMat = track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.65 }));
          const podium = new THREE.Mesh(track(new THREE.CylinderGeometry(4.8, 5.2, 0.34, 32)), podiumMat);
          podium.position.y = -0.17;
          podium.receiveShadow = true;
          scene.add(podium);

          const centerPadMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
          const centerPad = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.3, 0.14, 24)), centerPadMat);
          centerPad.position.set(0, 0.07, -0.35);
          scene.add(centerPad);

          const shadowTex = track(createContactShadowTexture());
          const count = participants.length;
          const arcAngles =
            count === 2
              ? [-0.72, 0.72]
              : count === 3
                ? [-0.95, 0, 0.95]
                : [-1.15, -0.38, 0.38, 1.15];

          const actorRigs: {
            playerId: number;
            pawn: THREE.Group;
            piston: THREE.Group;
            baseZ: number;
            baseX: number;
          }[] = [];

          const pumpGeo = track(new THREE.CylinderGeometry(0.22, 0.25, 0.92, 14));
          const rodGeo = track(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 8));
          const barGeo = track(new THREE.BoxGeometry(0.56, 0.1, 0.1));
          const handleMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 }));
          const hoseMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }));

          participants.forEach((p, idx) => {
            const char = CHARACTERS[p.characterId];
            const ang = arcAngles[idx] ?? 0;
            const radiusPawn = count >= 4 ? 3.35 : 2.9;
            const px = Math.sin(ang) * radiusPawn;
            const pz = Math.cos(ang) * 1.55 + 0.15;

            const pawn = createCharacterPawnGroup(p.characterId, char.color, shadowTex);
            pawn.position.set(px, 0, pz);
            pawn.rotation.y = Math.atan2(-px, -0.35 - pz);
            scene.add(pawn);

            // Individual colored 3D pump in front of each player
            const pumpX = px * 0.64;
            const pumpZ = pz * 0.55 - 0.15;
            const pumpMat = track(
              new THREE.MeshStandardMaterial({ color: new THREE.Color(char.color), roughness: 0.38 }),
            );
            const pumpBody = new THREE.Mesh(pumpGeo, pumpMat);
            pumpBody.position.set(pumpX, 0.46, pumpZ);
            scene.add(pumpBody);

            const piston = new THREE.Group();
            const rod = new THREE.Mesh(rodGeo, handleMat);
            const tBar = new THREE.Mesh(barGeo, handleMat);
            tBar.position.y = 0.32;
            piston.add(rod, tBar);
            piston.position.set(pumpX, 1.02, pumpZ);
            scene.add(piston);

            // Air hose linking pump to central balloon pedestal
            const hoseCurve = new THREE.LineCurve3(
              new THREE.Vector3(pumpX, 0.08, pumpZ),
              new THREE.Vector3(0, 0.1, -0.35),
            );
            const hoseGeo = track(new THREE.TubeGeometry(hoseCurve, 6, 0.045, 6, false));
            const hose = new THREE.Mesh(hoseGeo, hoseMat);
            scene.add(hose);

            actorRigs.push({
              playerId: p.id,
              pawn,
              piston,
              baseX: px,
              baseZ: pz,
            });
          });

          // Glowing golden ring highlighting current active player
          const turnRingMat = track(
            new THREE.MeshStandardMaterial({
              color: 0xfacc15,
              emissive: 0xf59e0b,
              emissiveIntensity: 0.85,
            }),
          );
          const turnRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.68, 0.07, 8, 24)), turnRingMat);
          turnRing.rotation.x = Math.PI / 2;
          scene.add(turnRing);

          // Central Glossy Giant 3D Balloon
          const balloonMat = track(
            new THREE.MeshPhysicalMaterial({
              color: 0xef4444,
              roughness: 0.16,
              clearcoat: 1.0,
            }),
          );
          const balloon = new THREE.Mesh(track(new THREE.SphereGeometry(0.68, 24, 20)), balloonMat);
          balloon.position.set(0, 1.65, -0.35);
          scene.add(balloon);

          // Popped balloon confetti shards
          const shardMat = track(new THREE.MeshStandardMaterial({ color: 0xf87171, roughness: 0.4 }));
          const shardGeo = track(new THREE.OctahedronGeometry(0.18, 0));
          const shards: { mesh: THREE.Mesh; vx: number; vy: number; vz: number }[] = [];
          for (let i = 0; i < 10; i++) {
            const m = new THREE.Mesh(shardGeo, shardMat);
            m.visible = false;
            m.position.set(0, 2.0, -0.35);
            scene.add(m);
            const a = (i / 10) * Math.PI * 2;
            shards.push({
              mesh: m,
              vx: Math.cos(a) * 4.5,
              vy: 3.0 + (i % 3) * 1.2,
              vz: Math.sin(a) * 4.5,
            });
          }
          let burstElapsed = 0;

          return {
            onFrame: (dt, elapsed) => {
              const cur = stateRef.current;
              const curActor = cur.participants[cur.turnIndex];

              if (!cur.ended && curActor) {
                const rig = actorRigs.find((r) => r.playerId === curActor.playerId);
                if (rig) {
                  turnRing.visible = true;
                  turnRing.position.set(rig.baseX, 0.05, rig.baseZ);
                  const pulse = 1 + Math.sin(elapsed * 7) * 0.08;
                  turnRing.scale.set(pulse, pulse, 1);
                }
              } else {
                turnRing.visible = false;
              }

              // Animate every participant's pump piston & pawn pose
              for (const rig of actorRigs) {
                const pState = cur.participants.find((pp) => pp.playerId === rig.playerId);
                const anim = Math.max(0, (pumpAnimsRef.current[rig.playerId] ?? 0) - dt * 4.5);
                pumpAnimsRef.current[rig.playerId] = anim;
                rig.piston.position.y = 1.05 - Math.sin(anim * Math.PI) * 0.45;

                if (pState?.status === 'busted') {
                  rig.pawn.rotation.x = THREE.MathUtils.lerp(rig.pawn.rotation.x, -0.65, 1 - Math.exp(-10 * dt));
                  rig.pawn.position.y = 0;
                } else if (pState?.status === 'cashed_out') {
                  rig.pawn.position.y = 0;
                  rig.pawn.position.z = THREE.MathUtils.lerp(
                    rig.pawn.position.z,
                    rig.baseZ + 0.35,
                    1 - Math.exp(-6 * dt),
                  );
                } else if (!cur.ended && curActor?.playerId === rig.playerId) {
                  rig.pawn.position.y = Math.abs(Math.sin(elapsed * 5)) * 0.14;
                } else {
                  rig.pawn.position.y = Math.abs(Math.sin(elapsed * 2 + rig.playerId)) * 0.04;
                }
              }

              const ratio = Math.min(1.15, cur.air / cur.limit);
              const popped = cur.ended && cur.poppedByPlayerId !== null;

              if (popped) {
                balloon.visible = false;
                burstElapsed += dt;
                shards.forEach((s) => {
                  s.mesh.visible = true;
                  s.mesh.position.x = s.vx * burstElapsed;
                  s.mesh.position.y = Math.max(0.1, 2.2 + s.vy * burstElapsed - 5.5 * burstElapsed * burstElapsed);
                  s.mesh.position.z = -0.35 + s.vz * burstElapsed;
                  s.mesh.rotation.x += dt * 8;
                  s.mesh.rotation.y += dt * 6;
                });
              } else {
                balloon.visible = true;
                const wobble = ratio > 0.65 ? Math.sin(elapsed * 26) * 0.06 : Math.sin(elapsed * 4) * 0.02;
                const targetS = 0.85 + ratio * 1.55 + wobble;
                balloon.scale.setScalar(THREE.MathUtils.lerp(balloon.scale.x, targetS, 1 - Math.exp(-10 * dt)));
                balloon.position.y = 1.25 + balloon.scale.y * 0.58;
                balloonMat.emissive.setHex(ratio > 0.72 ? 0xdc2626 : 0x000000);
                balloonMat.emissiveIntensity = ratio > 0.72 ? 0.35 + Math.sin(elapsed * 18) * 0.25 : 0;
              }
            },
          };
        }}
      />

      {/* Action Buttons for Active Player */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            disabled={!canHumanAct}
            onClick={() =>
              activeActor && handleAction(activeActor.playerId, { type: 'pump', amount: n as 1 | 2 | 3 })
            }
            className="rounded-xl bg-[#D9381E] px-4 py-2.5 font-display text-sm font-black text-white shadow-sm hover:bg-[#C02E16] disabled:opacity-45"
          >
            +{n}回 入れる
          </button>
        ))}
        <button
          type="button"
          disabled={!canHumanAct || (activeActor?.score ?? 0) === 0}
          onClick={() => activeActor && handleAction(activeActor.playerId, { type: 'cash_out' })}
          className="rounded-xl border-2 border-[#2E7D5B] bg-[#E8F3EE] px-4 py-2.5 font-display text-sm font-black text-[#1B5E42] hover:bg-[#D5EBE1] disabled:opacity-45"
        >
          降りて確定 ({activeActor?.score ?? 0}点)
        </button>
        {!liveSync.isOnlineLive && hasCpuParticipant && !gameState.ended && (
          <div className="flex items-center gap-1 rounded-xl border border-[#0EA5E9]/30 bg-[#F0F9FF] p-1">
            {([1, 2, 4] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                data-testid={`balloon-speed-${spd}`}
                onClick={() => {
                  sound.playClick();
                  setCpuSpeed(spd);
                }}
                className={`rounded-lg px-2 py-1 text-xs font-black transition-colors cursor-pointer ${
                  cpuSpeed === spd
                    ? 'bg-[#0284C7] text-white shadow-sm'
                    : 'text-[#0284C7] hover:bg-white'
                }`}
              >
                {spd}×
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
