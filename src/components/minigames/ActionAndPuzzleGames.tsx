import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { sound } from '../../game/sound';
import {
  createDarumaFaceTexture,
  createEmaKanjiTexture,
  createWoodBoardTexture,
} from '../../three/textures';
import { MiniGamePlayProps } from './MochiAndTimingGames';
import { MiniGame3DStage } from './MiniGame3DStage';

/* 4. 落ちてくる小判キャッチ (3D) */
interface FallingItem3D {
  x: number; // -4.5 .. 4.5
  y: number; // 4.8 .. -0.4
  speed: number;
  kind: 'koban' | 'daruma' | 'iron';
  mesh: THREE.Group;
  shadow: THREE.Mesh;
}

export const KobanCatchGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12.0);
  const basketXRef = useRef(0); // -4.4 .. 4.4
  const scoreRef = useRef(0);
  const keysRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
        e.preventDefault();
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
  }, []);

  return (
    <div className="flex flex-col items-center gap-3 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>残り: <span className="font-num text-lg text-[#D9381E]">{timeLeft.toFixed(1)}s</span></span>
        <span className="text-xs text-[#57605A]">小判+10 · 達磨+25 · 鉄球-15 (← → / マウス移動)</span>
        <span>得点: <span className="font-num text-xl text-[#1F2421]">{score}</span></span>
      </div>

      <MiniGame3DStage
        ariaLabel="3D小判キャッチステージ"
        skyHex={0xbae6fd}
        className="h-64 sm:h-72 w-full max-w-xl cursor-ew-resize"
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

          // 3D Woven Bamboo Basket
          const basketGroup = new THREE.Group();
          const bambooMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }));
          const rimMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 }));
          const cupGeo = track(new THREE.CylinderGeometry(0.92, 0.68, 0.68, 18));
          const cup = new THREE.Mesh(cupGeo, bambooMat);
          cup.position.y = 0.34;
          cup.castShadow = true;
          const rimGeo = track(new THREE.TorusGeometry(0.92, 0.08, 8, 20));
          const rim = new THREE.Mesh(rimGeo, rimMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.y = 0.68;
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
              basketXRef.current = Math.max(-4.3, Math.min(4.3, ndcX * 4.8));
            },
            onFrame: (dt, elapsed) => {
              gameTime += dt;
              const rem = Math.max(0, 12.0 - gameTime);
              setTimeLeft(rem);

              let dir = 0;
              if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) dir -= 1;
              if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) dir += 1;
              if (dir !== 0) {
                basketXRef.current = Math.max(-4.3, Math.min(4.3, basketXRef.current + dir * 7.2 * dt));
              }

              basketGroup.position.x = THREE.MathUtils.lerp(
                basketGroup.position.x,
                basketXRef.current,
                1 - Math.exp(-16 * dt),
              );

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

                const caught = it.y <= 0.9 && it.y >= 0.15 && Math.abs(it.x - basketGroup.position.x) <= 1.1;
                if (caught) {
                  if (it.kind === 'koban') {
                    scoreRef.current += 10;
                    sound.playCoin();
                  } else if (it.kind === 'daruma') {
                    scoreRef.current += 25;
                    sound.playSuccess();
                  } else {
                    scoreRef.current = Math.max(0, scoreRef.current - 15);
                    sound.playMinus();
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
                onFinish(scoreRef.current);
              }
            },
          };
        }}
      />
    </div>
  );
};

/* 5. 瞬間！早撃ち侍 (3D) */
export const QuickDrawGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [stage, setStage] = useState<'wait' | 'ready' | 'done'>('wait');
  const [totalScore, setTotalScore] = useState(0);
  const [feedback, setFeedback] = useState('合図が出るまで待機…');
  const signalTimeRef = useRef(0);
  const scoreRef = useRef(0);
  const stageRef = useRef<'wait' | 'ready' | 'done'>('wait');
  const timerRef = useRef<number | null>(null);
  const dashRef = useRef(0);

  const startRound = (nextRound: number) => {
    setRound(nextRound);
    stageRef.current = 'wait';
    setStage('wait');
    dashRef.current = 0;
    setFeedback('構えて……まだ動くな！');
    const delay = 1100 + Math.random() * 1700;
    timerRef.current = window.setTimeout(() => {
      stageRef.current = 'ready';
      setStage('ready');
      signalTimeRef.current = performance.now();
      sound.playDrum('ka');
      setFeedback('今だ！！抜け！！');
    }, delay);
  };

  useEffect(() => {
    startRound(1);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleDraw = () => {
    if (stageRef.current === 'done') return;

    if (stageRef.current === 'wait') {
      if (timerRef.current) clearTimeout(timerRef.current);
      sound.playFail();
      stageRef.current = 'done';
      setStage('done');
      setFeedback('お手つき！フライングで +0点');
    } else if (stageRef.current === 'ready') {
      const ms = Math.round(performance.now() - signalTimeRef.current);
      const pts = Math.max(15, Math.round(115 - ms / 6));
      scoreRef.current += pts;
      setTotalScore(scoreRef.current);
      stageRef.current = 'done';
      setStage('done');
      dashRef.current = 1.0;
      sound.playSuccess();
      setFeedback(`${ms}ms で抜刀！ +${pts}点`);
    }

    setTimeout(() => {
      if (round >= 3) {
        onFinish(scoreRef.current);
      } else {
        startRound(round + 1);
      }
    }, 950);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) handleDraw();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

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
        className="h-56 sm:h-64 w-full max-w-xl cursor-pointer"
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

          const buildSamurai = (colorHex: number, dirSign: number) => {
            const g = new THREE.Group();
            const bodyMat = track(new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45 }));
            const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xfed7aa, roughness: 0.5 }));
            const bladeMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 }));

            const torso = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.45, 0.9, 16)), bodyMat);
            torso.position.y = 0.45;
            const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.34, 16, 14)), skinMat);
            head.position.y = 1.12;
            const hat = new THREE.Mesh(track(new THREE.ConeGeometry(0.55, 0.28, 16)), bodyMat);
            hat.position.y = 1.42;
            const sword = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.08, 0.06)), bladeMat);
            sword.position.set(0.55 * dirSign, 0.68, 0.25);
            g.add(torso, head, hat, sword);
            return { g, sword };
          };

          const playerSamurai = buildSamurai(0xd9381e, 1);
          playerSamurai.g.position.set(-2.1, 0, 0);
          const rivalSamurai = buildSamurai(0x1d4e89, -1);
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
            onPointerDown: () => handleDraw(),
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
        onClick={handleDraw}
        className={`w-64 rounded-xl py-3.5 font-display text-lg font-black shadow-sm transition-colors ${
          stage === 'ready'
            ? 'bg-[#D9381E] text-white'
            : 'bg-[#1F2421] text-white hover:bg-[#343B37]'
        }`}
      >
        {stage === 'ready' ? '抜け！！(クリック/Space)' : '構えて待機…'}
      </button>
    </div>
  );
};

/* 6. 記憶力！お寿司オーダー (3D) */
const SUSHI_MENU = [
  { id: 'maguro', label: 'マグロ', color: '#D9381E', hex: 0xd9381e },
  { id: 'tamago', label: '玉子', color: '#D99B26', hex: 0xfacc15 },
  { id: 'ebi', label: 'エビ', color: '#E86F52', hex: 0xfb7185 },
  { id: 'ika', label: 'イカ', color: '#4A5568', hex: 0xf1f5f9 },
  { id: 'matcha', label: '抹茶', color: '#2E7D5B', hex: 0x10b981 },
  { id: 'ikura', label: 'イクラ', color: '#C46218', hex: 0xf97316 },
];

export const SushiMemoryGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [targetOrder, setTargetOrder] = useState<string[]>([]);
  const [userInput, setUserInput] = useState<string[]>([]);
  const [phase, setPhase] = useState<'memorize' | 'input' | 'feedback'>('memorize');
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);

  const displayIdsRef = useRef<string[]>([]);
  displayIdsRef.current = phase === 'input' ? userInput : targetOrder;

  const setupRound = (r: number) => {
    const len = r === 1 ? 4 : 5;
    const seq: string[] = [];
    for (let i = 0; i < len; i++) {
      seq.push(SUSHI_MENU[Math.floor(Math.random() * SUSHI_MENU.length)].id);
    }
    setRound(r);
    setTargetOrder(seq);
    setUserInput([]);
    setPhase('memorize');
    setTimeout(() => {
      setPhase('input');
    }, 2400);
  };

  useEffect(() => {
    setupRound(1);
  }, []);

  const pickSushi = (id: string) => {
    if (phase !== 'input') return;
    sound.playStep();
    const nextInput = [...userInput, id];
    setUserInput(nextInput);

    if (nextInput.length === targetOrder.length) {
      let roundPts = 0;
      let allMatch = true;
      nextInput.forEach((val, idx) => {
        if (val === targetOrder[idx]) roundPts += 12;
        else allMatch = false;
      });
      if (allMatch) {
        roundPts += 15;
        sound.playSuccess();
      } else {
        sound.playMinus();
      }
      scoreRef.current += roundPts;
      setScore(scoreRef.current);
      setPhase('feedback');

      setTimeout(() => {
        if (round >= 2) {
          onFinish(scoreRef.current);
        } else {
          setupRound(2);
        }
      }, 1000);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 py-1 select-none">
      <div className="flex items-center justify-between w-full max-w-xl text-sm font-bold px-1">
        <span>注文 <span className="font-num">{round}</span> / 2</span>
        <span className="text-[#D9381E]">
          {phase === 'memorize'
            ? 'この順番を覚えて！(2.4秒)'
            : phase === 'input'
              ? `順番通りに握ろう (${userInput.length}/${targetOrder.length})`
              : '答え合わせ！'}
        </span>
        <span>得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>点</span>
      </div>

      <MiniGame3DStage
        ariaLabel="3Dお寿司カウンターステージ"
        skyHex={0xfef3c7}
        className="h-44 sm:h-48 w-full max-w-xl"
        onSetup={({ scene, camera, maxAniso, track }) => {
          camera.position.set(0, 3.6, 5.4);
          camera.lookAt(0, 0.5, 0);

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const getaMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.65 }));
          const getaGeo = track(new THREE.BoxGeometry(7.6, 0.36, 2.2));
          const geta = new THREE.Mesh(getaGeo, getaMat);
          geta.position.y = 0.18;
          geta.receiveShadow = true;
          scene.add(geta);

          const backbarMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 }));
          const backbar = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 0.95, 0.3)), backbarMat);
          backbar.position.set(0, 0.48, -1.35);
          scene.add(backbar);

          const riceMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
          const noriMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 }));
          const plateMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 }));
          const riceGeo = track(new THREE.BoxGeometry(0.65, 0.32, 0.92));
          const topGeo = track(new THREE.BoxGeometry(0.7, 0.18, 1.05));
          const plateGeo = track(new THREE.CylinderGeometry(0.65, 0.55, 0.08, 18));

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
              const spacing = 1.45;
              const startX = -((count - 1) * spacing) / 2;
              slot.position.set(startX + idx * spacing, 0.4, 0);

              const plate = new THREE.Mesh(plateGeo, plateMat);
              slot.add(plate);

              if (id === 'matcha') {
                const cupMat = track(new THREE.MeshStandardMaterial({ color: info.hex, roughness: 0.35 }));
                const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.35, 0.28, 0.65, 16)), cupMat);
                cup.position.y = 0.36;
                slot.add(cup);
              } else {
                const rice = new THREE.Mesh(riceGeo, riceMat);
                rice.position.y = 0.22;
                slot.add(rice);

                const topMat = track(new THREE.MeshStandardMaterial({ color: info.hex, roughness: 0.35 }));
                const top = new THREE.Mesh(topGeo, topMat);
                top.position.y = 0.44;
                slot.add(top);

                if (id === 'tamago' || id === 'ikura') {
                  const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.74, 0.34, 0.22)), noriMat);
                  belt.position.y = 0.34;
                  slot.add(belt);
                }
              }
              sushiGroup.add(slot);
            });
          };

          return {
            onFrame: (_dt, elapsed) => {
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
      <div className="flex items-center justify-center gap-2 flex-wrap min-h-[30px]">
        {(phase === 'memorize' || phase === 'feedback' ? targetOrder : userInput).map((id, idx) => {
          const item = SUSHI_MENU.find((s) => s.id === id)!;
          return (
            <span
              key={idx}
              style={{ backgroundColor: item.color }}
              className="rounded-lg px-2.5 py-1 text-xs font-black text-white shadow-sm"
            >
              {idx + 1}. {item.label}
            </span>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
        {SUSHI_MENU.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={phase !== 'input'}
            onClick={() => pickSushi(item.id)}
            style={{ borderColor: item.color }}
            className="rounded-xl border-2 bg-white py-2.5 text-sm font-black text-[#1F2421] shadow-sm transition-transform active:scale-95 hover:bg-[#FBF7EE] disabled:opacity-50"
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

export const KanjiHuntGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [stage, setStage] = useState(1);
  const [timeLeft, setTimeLeft] = useState(15.0);
  const [grid, setGrid] = useState<{ chars: string[]; oddIdx: number }>({ chars: [], oddIdx: 0 });
  const [score, setScore] = useState(0);
  const [cursorIdx, setCursorIdx] = useState(0);
  const scoreRef = useRef(0);
  const stageRef = useRef(1);
  const gridRef = useRef<{ chars: string[]; oddIdx: number }>({ chars: [], oddIdx: 0 });
  const cursorRef = useRef(0);
  const finishedRef = useRef(false);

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

  useEffect(() => {
    buildStage(1);
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (finishedRef.current) return;
      const rem = Math.max(0, 15.0 - (now - start) / 1000);
      setTimeLeft(rem);
      if (rem <= 0) {
        finishedRef.current = true;
        onFinish(scoreRef.current);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onFinish]);

  const handlePick = (idx: number) => {
    if (finishedRef.current) return;
    if (idx === gridRef.current.oddIdx) {
      sound.playSuccess();
      scoreRef.current += 35;
      setScore(scoreRef.current);
      if (stageRef.current >= 3) {
        finishedRef.current = true;
        onFinish(scoreRef.current + Math.round(timeLeft * 3));
      } else {
        buildStage(stageRef.current + 1);
      }
    } else {
      sound.playMinus();
      scoreRef.current = Math.max(0, scoreRef.current - 5);
      setScore(scoreRef.current);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (finishedRef.current) return;
      let next = cursorRef.current;
      if (e.code === 'ArrowRight') next = (next + 1) % 16;
      else if (e.code === 'ArrowLeft') next = (next + 15) % 16;
      else if (e.code === 'ArrowDown') next = (next + 4) % 16;
      else if (e.code === 'ArrowUp') next = (next + 12) % 16;
      else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        handlePick(cursorRef.current);
        return;
      } else return;
      e.preventDefault();
      cursorRef.current = next;
      setCursorIdx(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
        className="h-72 w-full max-w-xl cursor-pointer"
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

          return {
            onPointerMove: (ndcX, ndcY, cam) => {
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
              pointer.set(ndcX, ndcY);
              raycaster.setFromCamera(pointer, cam);
              const hits = raycaster.intersectObjects(blocks, false);
              if (hits.length > 0) {
                const idx = hits[0].object.userData.index as number;
                handlePick(idx);
              }
            },
            onFrame: (dt, elapsed) => {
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
        3D絵馬をクリック（または ↑↓←→ ＋ Space）で違う漢字を選ぼう！ (選択中: {grid.chars[cursorIdx] ?? ''})
      </p>
    </div>
  );
};
