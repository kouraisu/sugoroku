import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { sound } from '../../game/sound';
import { getDiceEulerForValue } from '../../three/boardLayout';
import { createCharacterPawnGroup, createDiceAssembly } from '../../three/models';
import { createContactShadowTexture, createDiceMaterials } from '../../three/textures';
import { MiniGamePlayProps } from './MochiAndTimingGames';
import { MiniGame3DStage } from './MiniGame3DStage';

/* 8. ハイ＆ロー！丁半ダイス (3D) */
export const ChohanDiceGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [score, setScore] = useState(0);
  const [dice, setDice] = useState<[number, number] | null>(null);
  const [resultMsg, setResultMsg] = useState('2個のサイコロの合計を予想しよう！');
  const scoreRef = useRef(0);
  const lockedRef = useRef(false);
  const diceRef = useRef<[number, number] | null>(null);
  diceRef.current = dice;

  const bet = (choice: 'low' | 'seven' | 'high') => {
    if (lockedRef.current) return;
    lockedRef.current = true;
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
      sound.playSuccess();
      scoreRef.current += pts;
      setScore(scoreRef.current);
      setResultMsg(`出目 ${d1}+${d2}=${sum}！的中 +${pts}点！`);
    } else {
      sound.playFail();
      setResultMsg(`出目 ${d1}+${d2}=${sum}…残念ハズレ！`);
    }

    setTimeout(() => {
      if (round >= 3) {
        onFinish(scoreRef.current);
      } else {
        setRound(round + 1);
        setDice(null);
        setResultMsg('次の出目を予想しよう！');
        lockedRef.current = false;
      }
    }, 1150);
  };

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

          const targetQuat = new THREE.Quaternion();
          const targetEuler = new THREE.Euler();

          return {
            onFrame: (dt, elapsed) => {
              const rolled = diceRef.current;
              const cupTargetY = rolled ? 4.2 : 1.0;
              cup.position.y = THREE.MathUtils.lerp(cup.position.y, cupTargetY, 1 - Math.exp(-10 * dt));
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
          onClick={() => bet('low')}
          className="rounded-xl border-2 border-[#1D4E89] bg-[#EBF2FA] py-2.5 text-center font-bold text-[#163B68] hover:bg-[#DCE9F7]"
        >
          <div className="text-base font-black">ロー (2〜6)</div>
          <div className="text-xs">+25点</div>
        </button>
        <button
          type="button"
          onClick={() => bet('seven')}
          className="rounded-xl border-2 border-[#D99B26] bg-[#FEF6E4] py-2.5 text-center font-bold text-[#8A5B06] hover:bg-[#FDEBC2]"
        >
          <div className="text-base font-black">ピタリ 7</div>
          <div className="text-xs">+55点</div>
        </button>
        <button
          type="button"
          onClick={() => bet('high')}
          className="rounded-xl border-2 border-[#D9381E] bg-[#FEF2EE] py-2.5 text-center font-bold text-[#A5230F] hover:bg-[#FCE0D6]"
        >
          <div className="text-base font-black">ハイ (8〜12)</div>
          <div className="text-xs">+25点</div>
        </button>
      </div>
    </div>
  );
};

/* 9. リズムで祭り太鼓！ (3D) */
interface TaikoNote3D {
  kind: 'don' | 'ka';
  x: number; // +5.0 -> -5.0 (hit zone at -2.4)
  hit: boolean;
  mesh: THREE.Group;
}

export const TaikoRhythmGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12.0);
  const [judge, setJudge] = useState('流れてくる音符に合わせて叩こう！');

  const notesRef = useRef<TaikoNote3D[]>([]);
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const finishedRef = useRef(false);
  const bachiHitRef = useRef<{ don: number; ka: number }>({ don: 0, ka: 0 });

  const hitDrum = (kind: 'don' | 'ka') => {
    if (finishedRef.current) return;
    sound.playDrum(kind);
    bachiHitRef.current[kind] = 1.0;

    const target = notesRef.current.find(
      (n) => !n.hit && n.kind === kind && Math.abs(n.x - -2.4) <= 1.05,
    );
    if (target) {
      target.hit = true;
      const diff = Math.abs(target.x - -2.4);
      comboRef.current += 1;
      setCombo(comboRef.current);
      const pts = diff <= 0.45 ? 18 : 10;
      scoreRef.current += pts;
      setScore(scoreRef.current);
      setJudge(diff <= 0.45 ? `良！ +${pts} (${comboRef.current}連)` : `可 +${pts}`);
    } else {
      comboRef.current = 0;
      setCombo(0);
      setJudge('空振り！');
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyF' || e.code === 'ArrowLeft') {
        e.preventDefault();
        hitDrum('don');
      } else if (e.code === 'KeyJ' || e.code === 'ArrowRight') {
        e.preventDefault();
        hitDrum('ka');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>残り: <span className="font-num text-[#D9381E]">{timeLeft.toFixed(1)}s</span></span>
        <span className="text-[#1F2421]">{combo > 1 ? `${combo} コンボ` : judge}</span>
        <span>得点: <span className="font-num text-xl">{score}</span></span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D祭り太鼓ステージ"
        skyHex={0x1e293b}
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
              emissiveIntensity: 0.65,
            }),
          );
          const hitRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.62, 0.08, 10, 24)), ringMat);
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
          const orbGeo = track(new THREE.SphereGeometry(0.42, 16, 14));
          const orbRimGeo = track(new THREE.TorusGeometry(0.46, 0.06, 8, 20));

          let spawnAccum = 0.4;
          let gameTime = 0;

          const spawnNote = () => {
            const kind: 'don' | 'ka' = Math.random() < 0.55 ? 'don' : 'ka';
            const g = new THREE.Group();
            const orb = new THREE.Mesh(orbGeo, kind === 'don' ? donMat : kaMat);
            const rim = new THREE.Mesh(orbRimGeo, rimWhiteMat);
            rim.rotation.x = Math.PI / 2;
            g.add(orb, rim);
            g.position.set(5.2, 0.72, 0);
            scene.add(g);
            notesRef.current.push({ kind, x: 5.2, hit: false, mesh: g });
          };

          return {
            onFrame: (dt, elapsed) => {
              gameTime += dt;
              const rem = Math.max(0, 12.0 - gameTime);
              setTimeLeft(rem);

              bachiHitRef.current.don = Math.max(0, bachiHitRef.current.don - dt * 8);
              bachiHitRef.current.ka = Math.max(0, bachiHitRef.current.ka - dt * 8);
              bachiL.rotation.x = 0.65 + Math.sin(bachiHitRef.current.don * Math.PI) * 0.75;
              bachiR.rotation.x = 0.65 + Math.sin(bachiHitRef.current.ka * Math.PI) * 0.75;
              drumSkin.scale.setScalar(
                1 + Math.max(bachiHitRef.current.don, bachiHitRef.current.ka) * 0.08,
              );

              spawnAccum += dt;
              if (spawnAccum >= 0.7 && rem > 1.1) {
                spawnAccum = 0;
                spawnNote();
              }

              for (let i = notesRef.current.length - 1; i >= 0; i--) {
                const n = notesRef.current[i];
                n.x -= 4.2 * dt;
                n.mesh.position.x = n.x;
                n.mesh.position.y = 0.72 + Math.abs(Math.sin(elapsed * 6 + i)) * 0.1;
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
                onFinish(scoreRef.current);
              }
            },
          };
        }}
      />

      <div className="grid grid-cols-2 gap-3 w-full max-w-md">
        <button
          type="button"
          onClick={() => hitDrum('don')}
          className="rounded-xl bg-[#D9381E] py-3.5 font-display text-lg font-black text-white shadow hover:bg-[#C02E16] active:scale-95"
        >
          ドン (赤 · Fキー)
        </button>
        <button
          type="button"
          onClick={() => hitDrum('ka')}
          className="rounded-xl bg-[#1D4E89] py-3.5 font-display text-lg font-black text-white shadow hover:bg-[#163B68] active:scale-95"
        >
          カッ (青 · Jキー)
        </button>
      </div>
    </div>
  );
};

/* 10. 風船割り！ギリギリポンプ (3D) */
export const BalloonPumpGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [limit] = useState(() => 14 + Math.floor(Math.random() * 11));
  const [air, setAir] = useState(0);
  const [score, setScore] = useState(0);
  const [status, setStatus] = useState('空気を入れるか、安全に降りるか選ぼう！');
  const [ended, setEnded] = useState(false);

  const airRef = useRef(0);
  const endedRef = useRef(false);
  const pumpAnimRef = useRef(0);

  airRef.current = air;
  endedRef.current = ended;

  const pump = (amount: number) => {
    if (ended) return;
    pumpAnimRef.current = 1.0;
    const nextAir = air + amount;
    setAir(nextAir);

    if (nextAir >= limit) {
      sound.playFail();
      setEnded(true);
      setStatus('バンッ！！風船が割れた！ (10点)');
      setTimeout(() => onFinish(10), 1100);
      return;
    }

    sound.playStep();
    const nextScore = score + amount * 12;
    setScore(nextScore);

    const cpuPump = Math.random() < 0.5 ? 1 : 2;
    const afterCpu = nextAir + cpuPump;
    if (afterCpu >= limit) {
      sound.playSuccess();
      setEnded(true);
      setStatus('ライバルのターンで破裂！大勝利ボーナス +40点！');
      setTimeout(() => onFinish(nextScore + 40), 1100);
    } else {
      setAir(afterCpu);
      setStatus(`あなたは+${amount}、ライバルは+${cpuPump}空気を入れた！まだ耐えてる…`);
    }
  };

  const cashOut = () => {
    if (ended) return;
    sound.playCoin();
    setEnded(true);
    setStatus(`安全に降りた！ ${score}点 確定！`);
    setTimeout(() => onFinish(score), 900);
  };

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>膨らみ: <span className="font-num">{air}</span> ポンプ</span>
        <span className="text-[#1F2421]">{status}</span>
        <span>確保中: <span className="font-num text-xl text-[#2E7D5B]">{score}</span>点</span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D風船ポンプステージ"
        skyHex={0xe0f2fe}
        className="h-52 sm:h-56 w-full max-w-xl"
        onSetup={({ scene, camera, track }) => {
          camera.position.set(0, 3.0, 6.4);
          camera.lookAt(0, 1.3, 0);

          const podiumMat = track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.65 }));
          const podium = new THREE.Mesh(track(new THREE.CylinderGeometry(3.8, 4.1, 0.32, 28)), podiumMat);
          podium.position.y = -0.16;
          podium.receiveShadow = true;
          scene.add(podium);

          // Flanking Player & Rival 3D Toy Pawns
          const shadowTex = track(createContactShadowTexture());
          const pPawn = createCharacterPawnGroup('kitsune', '#D9381E', shadowTex);
          pPawn.position.set(-2.3, 0, 0.4);
          pPawn.rotation.y = 0.45;
          const rPawn = createCharacterPawnGroup('tanuki', '#B46218', shadowTex);
          rPawn.position.set(2.3, 0, 0.4);
          rPawn.rotation.y = -0.45;
          scene.add(pPawn, rPawn);

          // 3D Air Pump Cylinder & Piston
          const pumpBodyMat = track(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 }));
          const handleMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 }));
          const pumpBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.32, 1.1, 14)), pumpBodyMat);
          pumpBody.position.set(-1.1, 0.55, 0);
          const piston = new THREE.Group();
          const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8)), handleMat);
          const tBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.12, 0.12)), handleMat);
          tBar.position.y = 0.4;
          piston.add(rod, tBar);
          piston.position.set(-1.1, 1.25, 0);
          scene.add(pumpBody, piston);

          // Glossy 3D Red Balloon
          const balloonMat = track(
            new THREE.MeshPhysicalMaterial({
              color: 0xef4444,
              roughness: 0.18,
              clearcoat: 1.0,
            }),
          );
          const balloon = new THREE.Mesh(track(new THREE.SphereGeometry(0.62, 24, 20)), balloonMat);
          balloon.position.set(0, 1.65, 0);
          scene.add(balloon);

          return {
            onFrame: (dt, elapsed) => {
              pumpAnimRef.current = Math.max(0, pumpAnimRef.current - dt * 5);
              piston.position.y = 1.3 - Math.sin(pumpAnimRef.current * Math.PI) * 0.48;

              const ratio = Math.min(1.1, airRef.current / limit);
              const popped = endedRef.current && airRef.current >= limit;

              if (popped) {
                balloon.visible = false;
              } else {
                balloon.visible = true;
                const wobble = ratio > 0.65 ? Math.sin(elapsed * 26) * 0.06 : Math.sin(elapsed * 4) * 0.02;
                const targetS = 0.85 + ratio * 1.45 + wobble;
                balloon.scale.setScalar(THREE.MathUtils.lerp(balloon.scale.x, targetS, 1 - Math.exp(-10 * dt)));
                balloon.position.y = 1.2 + balloon.scale.y * 0.55;
                balloonMat.emissive.setHex(ratio > 0.72 ? 0xdc2626 : 0x000000);
                balloonMat.emissiveIntensity = ratio > 0.72 ? 0.35 + Math.sin(elapsed * 18) * 0.25 : 0;
              }
            },
          };
        }}
      />

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            disabled={ended}
            onClick={() => pump(n)}
            className="rounded-xl bg-[#D9381E] px-4 py-2.5 font-display text-sm font-black text-white hover:bg-[#C02E16] disabled:opacity-50"
          >
            +{n}回 入れる
          </button>
        ))}
        <button
          type="button"
          disabled={ended || score === 0}
          onClick={cashOut}
          className="rounded-xl border-2 border-[#2E7D5B] bg-[#E8F3EE] px-4 py-2.5 font-display text-sm font-black text-[#1B5E42] hover:bg-[#D5EBE1] disabled:opacity-50"
        >
          降りて確定 ({score}点)
        </button>
      </div>
    </div>
  );
};
