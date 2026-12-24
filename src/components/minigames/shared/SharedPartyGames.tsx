import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS } from '../../../game/boardData';
import { useControlMode } from '../../../game/controlMode';
import { getDiceEulerForValue } from '../../../three/boardLayout';
import { createCharacterPawnGroup, createDiceAssembly } from '../../../three/models';
import {
  createContactShadowTexture,
  createDarumaFaceTexture,
  createDiceMaterials,
  createWoodBoardTexture,
} from '../../../three/textures';
import { createInputRateGate, DEFAULT_MASH_COOLDOWN_MS } from '../inputFairness';
import { MiniGame3DStage, useMiniGameSfx } from '../MiniGame3DStage';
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
import { SharedScoreStrip } from './SharedScoreStrip';
import { getCpuSkillFactor, getParticipantAccent, SharedMiniGameProps } from './sharedTypes';

/* =========================================================
 * 6. 連打で餅つき！みんな並んで大餅つき (SharedMochiMashGame)
 * ========================================================= */
const SHARED_MOCHI_TIME = 9.0;

export const SharedMochiMashGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();
  const [timeLeft, setTimeLeft] = useState(SHARED_MOCHI_TIME);
  const [bombActive, setBombActive] = useState(false);
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );

  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const myHitsRef = useRef(0);
  const bombRef = useRef(false);
  const animsRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const fxQueueRef = useRef<{ id: number; bomb: boolean }[]>([]);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const mashGateRef = useRef(createInputRateGate(DEFAULT_MASH_COOLDOWN_MS));

  const strikeHuman = () => {
    if (humanPlayerId === null || finishedRef.current) return;
    if (!mashGateRef.current.allow()) return;
    animsRef.current[humanPlayerId] = 1.0;
    myHitsRef.current += 1;
    const hitBomb = bombRef.current;
    if (hitBomb) {
      scoresRef.current[humanPlayerId] = Math.max(0, (scoresRef.current[humanPlayerId] ?? 0) - 18);
      fxQueueRef.current.push({ id: humanPlayerId, bomb: true });
      sfx.playMinus();
    } else {
      scoresRef.current[humanPlayerId] = (scoresRef.current[humanPlayerId] ?? 0) + 6;
      fxQueueRef.current.push({ id: humanPlayerId, bomb: false });
      sfx.playClick();
    }
    setScores({ ...scoresRef.current });
    if (liveSync.isOnlineLive) {
      liveSync.publishState({
        score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
        x: 0,
        z: Math.min(200, myHitsRef.current),
        flag: hitBomb ? 2 : 1,
        action: hitBomb ? 'bomb' : 'hit',
        immediate: hitBomb,
      });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        strikeHuman();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className={bombActive ? 'text-[#DC2626] font-black' : 'text-[#475569]'}>
          {bombActive ? '爆弾出現中！叩くな！！' : '全員同時に連打！爆弾の瞬間だけ止めろ！'}
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！並んで大餅つき"
        skyHex={0xfde68a}
        className="h-64 sm:h-72 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 3.85, 9.2);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.0, 0);

          addFestivalLighting(scene, { skyHex: 0xfffbeb, groundHex: 0x78350f, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 84);
          const rings = createRingPool(scene, track, 16);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          // Yatai wooden deck + festival backdrop
          const floor = new THREE.Mesh(
            track(new THREE.BoxGeometry(11.6, 0.35, 5.2)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xd97706, roughness: 0.72 })),
          );
          floor.position.y = -0.18;
          scene.add(floor);

          // Skirt & backdrop bunting
          addBuntingBanner(scene, track, maxAniso, { width: 11.6, height: 0.6, y: -0.05, z: 2.62 });
          addBuntingBanner(scene, track, maxAniso, { width: 11.4, height: 1.4, y: 1.0, z: -2.45 });

          // Corner wooden pillars + canopy beam
          const pillarGeo = track(new THREE.BoxGeometry(0.24, 4.1, 0.24));
          const pillarMat = track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 }));
          [-5.2, 5.2].forEach((px) => {
            const pBack = new THREE.Mesh(pillarGeo, pillarMat);
            pBack.position.set(px, 2.0, -2.25);
            const pFront = new THREE.Mesh(pillarGeo, pillarMat);
            pFront.position.set(px, 2.0, 1.95);
            scene.add(pBack, pFront);
          });
          const roofBeam = new THREE.Mesh(
            track(new THREE.BoxGeometry(11.4, 0.45, 0.6)),
            track(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.6 })),
          );
          roofBeam.position.set(0, 3.85, -2.1);
          scene.add(roofBeam);

          const lanterns = addLanternString(scene, track, {
            width: 10.2,
            y: 3.65,
            z: -1.45,
            count: 7,
            colors: [0xef4444, 0xfef08a],
          });

          // Floating steam puffs rising from mortars
          const steamGeo = track(new THREE.SphereGeometry(0.18, 8, 8));
          const steamMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }));
          const steamPuffs: { mesh: THREE.Mesh; baseX: number; phase: number }[] = [];

          const count = participants.length;
          const rigs = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -3.1 + (idx * 6.2) / (count - 1);
            const g = new THREE.Group();
            g.position.set(x, 0, 0.15);

            // Wooden mortar (usu) with iron hoops
            const mortar = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.7, 0.58, 0.84, 18)),
              track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb45309, roughness: 0.66 })),
            );
            mortar.position.y = 0.42;
            const hoop = new THREE.Mesh(
              track(new THREE.TorusGeometry(0.65, 0.045, 8, 22)),
              track(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 })),
            );
            hoop.rotation.x = Math.PI / 2;
            hoop.position.y = 0.62;

            // Mochi blob (turns dark bomb with glowing fuse!)
            const mochiMat = track(
              new THREE.MeshStandardMaterial({
                color: 0xffffff,
                emissive: 0x000000,
                emissiveIntensity: 0,
                roughness: 0.28,
              }),
            );
            const mochi = new THREE.Mesh(track(new THREE.SphereGeometry(0.48, 16, 12)), mochiMat);
            mochi.scale.set(1.16, 0.55, 1.16);
            mochi.position.y = 0.88;

            const fuse = new THREE.Mesh(
              track(new THREE.SphereGeometry(0.14, 10, 8)),
              track(new THREE.MeshBasicMaterial({ color: 0xef4444 })),
            );
            fuse.position.set(0, 1.28, 0);
            fuse.visible = false;

            const accentHex = new THREE.Color(getParticipantAccent(p.characterId)).getHex();
            const hammer = new THREE.Group();
            hammer.position.set(0.45, 1.12, 0.05);
            const handle = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.055, 0.055, 0.96, 8)),
              track(new THREE.MeshStandardMaterial({ color: 0xd97706 })),
            );
            handle.position.y = 0.42;
            const head = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.24, 0.24, 0.56, 14)),
              track(new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4 })),
            );
            head.rotation.z = Math.PI / 2;
            head.position.y = 0.88;
            hammer.add(handle, head);

            const pawn = createCharacterPawnGroup(
              p.characterId,
              CHARACTERS[p.characterId].color,
              shadowTex,
            );
            pawn.scale.setScalar(0.72);
            pawn.position.set(0, 0, -1.08);

            // Base ring highlight for human
            if (p.id === humanPlayerId) {
              const marker = new THREE.Mesh(
                track(new THREE.RingGeometry(0.72, 0.88, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })),
              );
              marker.rotation.x = -Math.PI / 2;
              marker.position.y = 0.02;
              g.add(marker);
            }

            g.add(mortar, hoop, mochi, fuse, hammer, pawn);
            scene.add(g);

            for (let s = 0; s < 2; s++) {
              const puff = new THREE.Mesh(steamGeo, steamMat);
              puff.position.set(x + (s - 0.5) * 0.25, 1.0 + s * 0.7, 0.15);
              scene.add(puff);
              steamPuffs.push({ mesh: puff, baseX: x, phase: s * 0.5 + idx * 0.37 });
            }

            return { id: p.id, x, mochi, mochiMat, fuse, hammer, pawn, accentHex, aiTimer: 0.16 + Math.random() * 0.2 };
          });

          const skill = getCpuSkillFactor(cpuDifficulty);
          const bombRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 805) : Math.random;
          const aiRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 806) : Math.random;
          const remoteSeqSeen: Record<string, number> = {};
          let elapsed = 0;
          let bombTimer = 2.6;
          let lastUi = SHARED_MOCHI_TIME;

          return {
            onPointerDown: strikeHuman,
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, SHARED_MOCHI_TIME - elapsed);
              if (Math.abs(rem - lastUi) >= 0.1 || rem <= 0) {
                lastUi = rem;
                setTimeLeft(rem);
              }

              bombTimer -= dt;
              if (bombTimer <= 0) {
                bombRef.current = !bombRef.current;
                setBombActive(bombRef.current);
                bombTimer = bombRef.current ? 1.15 : 2.5 + bombRng() * 1.1;
                rigs.forEach((r) => {
                  r.mochiMat.color.setHex(bombRef.current ? 0x1e293b : 0xffffff);
                  r.mochiMat.emissive.setHex(bombRef.current ? 0x991b1b : 0x000000);
                  r.mochiMat.emissiveIntensity = bombRef.current ? 0.65 : 0;
                  r.fuse.visible = bombRef.current;
                });
              }

              // Drain human FX queue
              while (fxQueueRef.current.length > 0) {
                const ev = fxQueueRef.current.shift()!;
                const rig = rigs.find((r) => r.id === ev.id);
                if (rig) {
                  const p = new THREE.Vector3(rig.x, 1.0, 0.15);
                  if (ev.bomb) {
                    bursts.emit(p, 0xef4444, 18, 5.2);
                    bursts.emit(p, 0xf97316, 12, 4.0);
                    rings.emit(p, 0xef4444, 3.0, 0.05);
                    shake.add(0.85);
                  } else {
                    bursts.emit(p, 0xffffff, 7, 3.2);
                    bursts.emit(p, 0xfacc15, 5, 3.6);
                    rings.emit(p, rig.accentHex, 1.7, 0.05);
                    shake.add(0.18);
                  }
                }
              }

              // Sway lanterns & flash red during bomb
              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.2 + i) * 0.09;
                const mat = l.material as THREE.MeshStandardMaterial;
                if (bombRef.current) {
                  const pulse = 0.55 + Math.sin(elapsed * 18) * 0.45;
                  mat.emissive.setHex(0xef4444);
                  mat.emissiveIntensity = pulse;
                } else {
                  const isRed = i % 2 === 0;
                  mat.emissive.setHex(isRed ? 0xef4444 : 0xfef08a);
                  mat.emissiveIntensity = isRed ? 0.48 : 0.65;
                }
              });

              steamPuffs.forEach((s) => {
                const cyc = (elapsed * 0.55 + s.phase) % 1;
                s.mesh.position.set(
                  s.baseX + Math.sin(elapsed * 2.2 + s.phase * 6) * 0.16,
                  0.95 + cyc * 1.45,
                  0.15,
                );
                s.mesh.scale.setScalar(0.7 + cyc * 1.2);
              });

              rigs.forEach((r) => {
                if (r.fuse.visible) {
                  r.fuse.scale.setScalar(0.8 + Math.sin(elapsed * 24) * 0.35);
                }
                const isRemote = isRemoteHumanSeat(liveSync, r.id);
                if (isRemote) {
                  // Mirror real remote friend strikes — NEVER run CPU AI!
                  const uid = getSeatUid(liveSync, r.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (rs && rs.seq !== (remoteSeqSeen[uid] ?? 0)) {
                    remoteSeqSeen[uid] = rs.seq;
                    animsRef.current[r.id] = 1.0;
                    scoresRef.current[r.id] = Math.max(0, Math.min(2000, rs.score));
                    const pos = new THREE.Vector3(r.x, 1.0, 0.15);
                    if (rs.flag === 2) {
                      bursts.emit(pos, 0xef4444, 12, 4.4);
                      rings.emit(pos, 0xef4444, 2.4, 0.05);
                    } else {
                      bursts.emit(pos, 0xffffff, 6, 3.0);
                      rings.emit(pos, r.accentHex, 1.5, 0.05);
                    }
                    setScores({ ...scoresRef.current });
                  }
                } else if (r.id !== humanPlayerId) {
                  r.aiTimer -= dt;
                  if (r.aiTimer <= 0) {
                    const hitDuringBomb = bombRef.current && aiRng() < 0.11 / skill;
                    if (!bombRef.current || hitDuringBomb) {
                      animsRef.current[r.id] = 1.0;
                      const delta = bombRef.current ? -18 : 6;
                      scoresRef.current[r.id] = Math.max(0, (scoresRef.current[r.id] ?? 0) + delta);
                      const pos = new THREE.Vector3(r.x, 1.0, 0.15);
                      if (bombRef.current) {
                        bursts.emit(pos, 0xef4444, 10, 4.2);
                        rings.emit(pos, 0xef4444, 2.2, 0.05);
                      } else {
                        bursts.emit(pos, 0xffffff, 4, 2.5);
                        rings.emit(pos, r.accentHex, 1.3, 0.05);
                      }
                      setScores({ ...scoresRef.current });
                    }
                    r.aiTimer = Math.max(0.14, 0.26 / skill) + aiRng() * 0.14;
                  }
                }
                const a = animsRef.current[r.id] ?? 0;
                if (a > 0) {
                  animsRef.current[r.id] = Math.max(0, a - dt * 6.5);
                  r.hammer.rotation.z = Math.sin(a * Math.PI) * 1.25;
                  r.mochi.scale.set(1.16 + a * 0.32, Math.max(0.24, 0.55 - a * 0.28), 1.16 + a * 0.32);
                  r.pawn.position.y = Math.sin(a * Math.PI) * 0.22;
                } else {
                  r.hammer.rotation.z = 0;
                  r.mochi.scale.set(1.16, 0.55, 1.16);
                  r.pawn.position.y = 0;
                }
              });

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0) {
                finishedRef.current = true;
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: 0,
                    z: Math.min(200, myHitsRef.current),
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
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            strikeHuman();
          }}
          className={`w-full max-w-md rounded-xl border-2 font-display font-black shadow-sm transition-transform active:scale-95 touch-none ${
            isMobileMode ? 'py-4 text-lg' : 'py-3 text-base'
          } ${
            bombActive
              ? 'border-[#C93B2B] bg-[#FCECEC] text-[#9B2418]'
              : 'border-[#1F2421] bg-[#D9381E] text-white'
          }`}
        >
          {bombActive ? 'ストップ！爆弾待機！' : isMobileMode ? 'お餅を叩く！（タップ連打！）' : 'お餅を叩く！(連打 / Space)'}
        </button>
      )}
    </div>
  );
};

/* =========================================================
 * 7. リズムで祭り太鼓！全員同時セッション (SharedTaikoRhythmGame)
 *    カメラを高めに配置し、全4キャラの顔が太鼓越しにハッキリ見える！
 * ========================================================= */
const SHARED_TAIKO_TIME = 14.0;

export const SharedTaikoRhythmGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();
  const [timeLeft, setTimeLeft] = useState(SHARED_TAIKO_TIME);
  const [judge, setJudge] = useState('全員同じ譜面！ドン(赤)とカッ(青)を叩き抜け！');
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );

  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const myHitsRef = useRef(0);
  const hitReqRef = useRef<'don' | 'ka' | null>(null);
  const flashRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyF' && !e.repeat) {
        e.preventDefault();
        hitReqRef.current = 'don';
      } else if (e.code === 'KeyJ' && !e.repeat) {
        e.preventDefault();
        hitReqRef.current = 'ka';
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#1F2421] truncate max-w-[340px]">{judge}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！リズム祭り太鼓セッション"
        skyHex={0x0f172a}
        className="h-64 sm:h-72 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          // Elevated camera so ALL 4 festival pawns peek clearly over their drums!
          const baseCamPos = new THREE.Vector3(0, 5.65, 8.75);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.05, 0.3);

          addFestivalLighting(scene, { skyHex: 0xc7d2fe, groundHex: 0x312e81, keyIntensity: 1.45, warm: true });
          const bursts = createBurstPool(scene, track, 84);
          const rings = createRingPool(scene, track, 18);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          // Yagura wooden festival stage + bunting skirt
          const stage = new THREE.Mesh(
            track(new THREE.BoxGeometry(11.4, 0.4, 5.0)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7c2d12, roughness: 0.72 })),
          );
          stage.position.set(0, -0.2, 0.6);
          scene.add(stage);

          addBuntingBanner(scene, track, maxAniso, { width: 11.4, height: 0.7, y: -0.02, z: 3.1 });
          const lanterns = addLanternString(scene, track, {
            width: 10.6,
            y: 4.55,
            z: -1.65,
            count: 8,
            colors: [0xef4444, 0xfef08a, 0x38bdf8],
          });

          // Shared note highway across upper stage
          const trackBar = new THREE.Mesh(
            track(new THREE.BoxGeometry(11.2, 0.28, 1.15)),
            track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.3 })),
          );
          trackBar.position.set(0, 2.7, -0.9);
          scene.add(trackBar);

          const railMat = track(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
          [-0.56, 0.56].forEach((rz) => {
            const rail = new THREE.Mesh(track(new THREE.BoxGeometry(11.2, 0.06, 0.06)), railMat);
            rail.position.set(0, 2.86, -0.9 + rz);
            scene.add(rail);
          });

          const hitZone = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.48, 0.09, 12, 26)),
            track(new THREE.MeshBasicMaterial({ color: 0xfacc15 })),
          );
          hitZone.position.set(-2.5, 2.95, -0.35);
          scene.add(hitZone);

          // Side-by-side drummers raised slightly behind lower drums
          const count = participants.length;
          const drummers = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -3.0 + (idx * 6.0) / (count - 1);
            const g = new THREE.Group();
            g.position.set(x, 0, 1.15);

            // Drum stand + red taiko body
            const stand = new THREE.Mesh(
              track(new THREE.BoxGeometry(0.88, 0.35, 0.58)),
              track(new THREE.MeshStandardMaterial({ color: 0x78350f })),
            );
            stand.position.set(0, 0.17, 0.28);

            const drum = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.56, 0.56, 0.42, 20)),
              track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.42 })),
            );
            drum.rotation.x = Math.PI / 2 - 0.5;
            drum.position.set(0, 0.62, 0.32);

            const faceMat = track(
              new THREE.MeshStandardMaterial({
                color: 0xfef3c7,
                emissive: 0x000000,
                emissiveIntensity: 0,
                roughness: 0.55,
              }),
            );
            const face = new THREE.Mesh(track(new THREE.CircleGeometry(0.47, 20)), faceMat);
            face.position.set(0, 0.72, 0.51);
            face.rotation.x = -0.5;

            // Animated wooden bachi drumsticks
            const bachiGeo = track(new THREE.CylinderGeometry(0.032, 0.045, 0.78, 8));
            const bachiMat = track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.4 }));
            const leftBachi = new THREE.Mesh(bachiGeo, bachiMat);
            leftBachi.position.set(-0.34, 1.05, 0.1);
            leftBachi.rotation.set(0.65, 0, -0.35);
            const rightBachi = new THREE.Mesh(bachiGeo, bachiMat);
            rightBachi.position.set(0.34, 1.05, 0.1);
            rightBachi.rotation.set(0.65, 0, 0.35);

            // Tall visible character standing right behind drum on a raised riser
            const riser = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.56, 0.62, 0.42, 16)),
              track(new THREE.MeshStandardMaterial({ color: new THREE.Color(getParticipantAccent(p.characterId)).getHex(), roughness: 0.5 })),
            );
            riser.position.set(0, 0.21, -0.52);

            const pawn = createCharacterPawnGroup(
              p.characterId,
              CHARACTERS[p.characterId].color,
              shadowTex,
            );
            pawn.scale.setScalar(0.8);
            pawn.position.set(0, 0.42, -0.52);

            if (p.id === humanPlayerId) {
              const marker = new THREE.Mesh(
                track(new THREE.RingGeometry(0.68, 0.84, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })),
              );
              marker.rotation.x = -Math.PI / 2;
              marker.position.set(0, 0.03, 0.02);
              g.add(marker);
            }

            g.add(stand, drum, face, leftBachi, rightBachi, riser, pawn);
            scene.add(g);
            return { id: p.id, x, drum, faceMat, leftBachi, rightBachi, pawn };
          });

          const noteGeo = track(new THREE.SphereGeometry(0.38, 16, 14));
          const donMat = track(
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.5 }),
          );
          const kaMat = track(
            new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x2563eb, emissiveIntensity: 0.5 }),
          );
          const notes: { kind: 'don' | 'ka'; x: number; mesh: THREE.Mesh; hitBy: Set<number> }[] = [];

          const skill = getCpuSkillFactor(cpuDifficulty);
          const noteRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 906) : Math.random;
          const aiRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 907) : Math.random;
          const remoteSeqSeen: Record<string, number> = {};
          let elapsed = 0;
          let spawnTimer = 0.4;
          let lastUi = SHARED_TAIKO_TIME;

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, SHARED_TAIKO_TIME - elapsed);
              if (Math.abs(rem - lastUi) >= 0.1 || rem <= 0) {
                lastUi = rem;
                setTimeLeft(rem);
              }

              hitZone.scale.setScalar(1 + Math.sin(elapsed * 8) * 0.06);

              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.5 + i * 0.8) * 0.1;
              });

              spawnTimer -= dt;
              if (spawnTimer <= 0 && rem > 1.2) {
                const kind: 'don' | 'ka' = noteRng() < 0.52 ? 'don' : 'ka';
                const mesh = new THREE.Mesh(noteGeo, kind === 'don' ? donMat : kaMat);
                mesh.position.set(5.2, 2.95, -0.35);
                scene.add(mesh);
                notes.push({ kind, x: 5.2, mesh, hitBy: new Set() });
                spawnTimer = Math.max(0.42, 0.72 - elapsed * 0.018);
              }

              // Mirror real remote friend drum hits — NEVER run CPU AI for remote friends!
              if (liveSync.isOnlineLive) {
                drummers.forEach((d) => {
                  if (!isRemoteHumanSeat(liveSync, d.id)) return;
                  const uid = getSeatUid(liveSync, d.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (rs && rs.seq !== (remoteSeqSeen[uid] ?? 0)) {
                    remoteSeqSeen[uid] = rs.seq;
                    scoresRef.current[d.id] = Math.max(0, Math.min(2000, rs.score));
                    flashRef.current[d.id] = 1;
                    bursts.emit(
                      new THREE.Vector3(d.x, 1.0, 1.35),
                      rs.x < 0 ? 0xef4444 : 0x3b82f6,
                      8,
                      3.6,
                    );
                    rings.emit(new THREE.Vector3(d.x, 0.75, 1.45), 0xfacc15, 1.8, 0.04);
                    setScores({ ...scoresRef.current });
                  }
                });
              }

              const noteSpeed = 3.8 + elapsed * 0.16;
              for (let i = notes.length - 1; i >= 0; i--) {
                const n = notes[i];
                n.x -= noteSpeed * dt;
                n.mesh.position.x = n.x;
                n.mesh.rotation.z += dt * 4;

                drummers.forEach((d) => {
                  // Only simulate CPU drummers; never overwrite local or remote human seats!
                  if (d.id === humanPlayerId || hasRealOnlinePlayer(liveSync, d.id) || n.hitBy.has(d.id)) return;
                  if (Math.abs(n.x - -2.5) < 0.26) {
                    n.hitBy.add(d.id);
                    const acc = Math.min(0.95, 0.72 * skill);
                    if (aiRng() < acc) {
                      scoresRef.current[d.id] = (scoresRef.current[d.id] ?? 0) + 12;
                      flashRef.current[d.id] = 1;
                      bursts.emit(new THREE.Vector3(d.x, 1.0, 1.35), n.kind === 'don' ? 0xef4444 : 0x3b82f6, 6, 3.2);
                      rings.emit(new THREE.Vector3(d.x, 0.75, 1.45), 0xfacc15, 1.4, 0.04);
                      setScores({ ...scoresRef.current });
                    }
                  }
                });

                if (n.x < -5.5) {
                  scene.remove(n.mesh);
                  notes.splice(i, 1);
                }
              }

              if (humanPlayerId !== null && hitReqRef.current) {
                const kind = hitReqRef.current;
                hitReqRef.current = null;
                myHitsRef.current += 1;
                flashRef.current[humanPlayerId] = 1;
                const cand = notes.find(
                  (n) => !n.hitBy.has(humanPlayerId) && Math.abs(n.x - -2.5) < 0.82,
                );
                const hd = drummers.find((d) => d.id === humanPlayerId);
                let wasGood = false;
                if (cand && cand.kind === kind) {
                  wasGood = true;
                  cand.hitBy.add(humanPlayerId);
                  const pts = Math.abs(cand.x - -2.5) < 0.32 ? 16 : 10;
                  scoresRef.current[humanPlayerId] = (scoresRef.current[humanPlayerId] ?? 0) + pts;
                  bursts.emit(
                    new THREE.Vector3(-2.5, 2.95, -0.35),
                    pts === 16 ? 0xfacc15 : kind === 'don' ? 0xef4444 : 0x38bdf8,
                    pts === 16 ? 18 : 10,
                    4.6,
                  );
                  if (hd) {
                    bursts.emit(new THREE.Vector3(hd.x, 1.05, 1.35), 0xfacc15, 10, 3.8);
                    rings.emit(new THREE.Vector3(hd.x, 0.75, 1.45), 0xfacc15, 2.2, 0.06);
                  }
                  shake.add(pts === 16 ? 0.32 : 0.16);
                  sfx.playSuccess();
                  setJudge(pts === 16 ? '良！ +16点！' : '可！ +10点！');
                } else {
                  scoresRef.current[humanPlayerId] = Math.max(0, (scoresRef.current[humanPlayerId] ?? 0) - 4);
                  shake.add(0.24);
                  sfx.playMinus();
                  setJudge('空振り… -4点');
                }
                setScores({ ...scoresRef.current });
                if (liveSync.isOnlineLive) {
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: kind === 'don' ? -1 : 1,
                    z: Math.min(200, myHitsRef.current),
                    flag: wasGood ? 1 : 2,
                    action: wasGood ? kind : 'miss',
                  });
                }
              }

              drummers.forEach((d) => {
                const f = flashRef.current[d.id] ?? 0;
                if (f > 0) {
                  flashRef.current[d.id] = Math.max(0, f - dt * 5.8);
                  d.faceMat.color.setHex(0xfacc15);
                  d.faceMat.emissive.setHex(0xf59e0b);
                  d.faceMat.emissiveIntensity = f * 0.6;
                  d.pawn.position.y = 0.42 + f * 0.28;
                  d.drum.scale.setScalar(1 + f * 0.12);
                  d.leftBachi.rotation.x = 0.65 + Math.sin(f * Math.PI) * 0.9;
                  d.rightBachi.rotation.x = 0.65 + Math.sin(f * Math.PI) * 0.9;
                } else {
                  d.faceMat.color.setHex(0xfef3c7);
                  d.faceMat.emissiveIntensity = 0;
                  d.pawn.position.y = 0.42;
                  d.drum.scale.setScalar(1);
                  d.leftBachi.rotation.x = 0.65;
                  d.rightBachi.rotation.x = 0.65;
                }
              });

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0) {
                finishedRef.current = true;
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  liveSync.publishState({
                    score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
                    x: 0,
                    z: Math.min(200, myHitsRef.current),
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
        <div className="grid grid-cols-2 gap-3 w-full max-w-md touch-none select-none">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              hitReqRef.current = 'don';
            }}
            className={`rounded-xl bg-[#D9381E] font-display font-black text-white shadow active:scale-95 touch-none ${
              isMobileMode ? 'py-5 text-xl' : 'py-3 text-lg'
            }`}
          >
            {isMobileMode ? 'ドン (赤)' : 'ドン (赤 · Fキー)'}
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              hitReqRef.current = 'ka';
            }}
            className={`rounded-xl bg-[#1D4E89] font-display font-black text-white shadow active:scale-95 touch-none ${
              isMobileMode ? 'py-5 text-xl' : 'py-3 text-lg'
            }`}
          >
            {isMobileMode ? 'カッ (青)' : 'カッ (青 · Jキー)'}
          </button>
        </div>
      )}
    </div>
  );
};

/* =========================================================
 * 8. バランス！だるま落とし (SharedDarumaDropGame)
 *    全員のだるまタワーが並んで同時チャレンジ！
 * ========================================================= */
const SHARED_DARUMA_ROUNDS = 5;

export const SharedDarumaDropGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [round, setRound] = useState(0);
  const [pos, setPos] = useState(50);
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const [msg, setMsg] = useState('緑のゾーンで全員同時に小槌を振れ！');

  const posRef = useRef(50);
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const roundRef = useRef(0);
  const actedRef = useRef<Set<number>>(new Set());
  const roundLockRef = useRef(false);
  const hitFxRef = useRef<{ layerIdx: number; perfect: boolean } | null>(null);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const timersRef = useRef<number[]>([]);

  const resolveRound = (perfect = false) => {
    if (roundLockRef.current || finishedRef.current) return;
    roundLockRef.current = true;
    hitFxRef.current = { layerIdx: roundRef.current, perfect };
    const skill = getCpuSkillFactor(cpuDifficulty);
    participants.forEach((p) => {
      if (actedRef.current.has(p.id) || p.id === humanPlayerId) return;
      const err = Math.abs(Math.random() - 0.5) * (42 / skill);
      const pts = err <= 8 ? 25 : err <= 18 ? 15 : 6;
      scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + pts;
      actedRef.current.add(p.id);
    });
    setScores({ ...scoresRef.current });

    const t = window.setTimeout(() => {
      if (roundRef.current + 1 >= SHARED_DARUMA_ROUNDS) {
        finishedRef.current = true;
        sfx.playSuccess();
        finishRef.current(scoresRef.current);
      } else {
        roundRef.current += 1;
        setRound(roundRef.current);
        actedRef.current.clear();
        roundLockRef.current = false;
      }
    }, 650);
    timersRef.current.push(t);
  };

  const humanHit = () => {
    if (humanPlayerId === null || roundLockRef.current || actedRef.current.has(humanPlayerId)) return;
    actedRef.current.add(humanPlayerId);
    const diff = Math.abs(posRef.current - 50);
    const pts = diff <= 10 ? 25 : diff <= 20 ? 15 : 5;
    scoresRef.current[humanPlayerId] = (scoresRef.current[humanPlayerId] ?? 0) + pts;
    setScores({ ...scoresRef.current });
    if (pts === 25) {
      sfx.playSuccess();
      setMsg('ど真ん中！スパッと +25点！');
    } else if (pts === 15) {
      sfx.playClick();
      setMsg('ナイス！ +15点！');
    } else {
      sfx.playMinus();
      setMsg('少しズレた… +5点');
    }
    resolveRound(pts === 25);
  };

  useEffect(() => {
    let dir = 1;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!roundLockRef.current && !finishedRef.current) {
        const speed = 78 + roundRef.current * 24;
        posRef.current += dir * speed * dt;
        if (posRef.current >= 98) {
          posRef.current = 98;
          dir = -1;
        } else if (posRef.current <= 2) {
          posRef.current = 2;
          dir = 1;
        }
        setPos(posRef.current);
        if (humanPlayerId === null && Math.abs(posRef.current - 50) < 3) {
          resolveRound(true);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        humanHit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      timersRef.current.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="text-[#0369A1]">段 {round + 1} / {SHARED_DARUMA_ROUNDS}</span>
        <span className="text-[#1F2421]">{msg}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！だるま落とし"
        skyHex={0xfde68a}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 3.35, 8.9);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.2, 0);

          addFestivalLighting(scene, { skyHex: 0xfffbeb, groundHex: 0x78350f, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const darumaTex = track(createDarumaFaceTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const table = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.6, 0.35, 4.4)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb45309, roughness: 0.7 })),
          );
          table.position.y = -0.18;
          scene.add(table);

          addBuntingBanner(scene, track, maxAniso, { width: 10.6, height: 0.6, y: -0.04, z: 2.22 });
          const lanterns = addLanternString(scene, track, {
            width: 9.8,
            y: 3.4,
            z: -1.65,
            count: 7,
          });

          const colors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0x8b5cf6];
          const count = participants.length;
          const flyingDiscs: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];

          const towers = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -2.85 + (idx * 5.7) / (count - 1);
            const g = new THREE.Group();
            g.position.set(x, 0, 0);
            const layers: THREE.Mesh[] = [];
            for (let l = 0; l < 5; l++) {
              const disc = new THREE.Mesh(
                track(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 18)),
                track(new THREE.MeshStandardMaterial({ color: colors[l], roughness: 0.42 })),
              );
              disc.position.y = 0.15 + l * 0.32;
              g.add(disc);
              layers.push(disc);
            }
            const head = new THREE.Mesh(
              track(new THREE.SphereGeometry(0.46, 18, 14)),
              track(new THREE.MeshStandardMaterial({ map: darumaTex, roughness: 0.38 })),
            );
            head.position.y = 1.95;
            g.add(head);

            // Side mallet swinging into bottom layer
            const mallet = new THREE.Group();
            mallet.position.set(-0.92, 0.25, 0.18);
            const mHead = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.16, 0.16, 0.36, 10)),
              track(new THREE.MeshStandardMaterial({ color: 0xfde68a })),
            );
            mHead.rotation.z = Math.PI / 2;
            const mStick = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.035, 0.035, 0.65, 8)),
              track(new THREE.MeshStandardMaterial({ color: 0x92400e })),
            );
            mStick.position.set(-0.28, 0, 0);
            mStick.rotation.z = Math.PI / 2;
            mallet.add(mHead, mStick);
            g.add(mallet);

            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.66);
            pawn.position.set(0, 0, -0.98);
            g.add(pawn);
            scene.add(g);
            return { x, layers, head, mallet, pawn };
          });

          let swingTimer = 0;

          return {
            onPointerDown: humanHit,
            onFrame: (dt, elapsed) => {
              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.1 + i) * 0.08;
              });

              if (hitFxRef.current) {
                const { layerIdx, perfect } = hitFxRef.current;
                hitFxRef.current = null;
                swingTimer = 0.45;
                shake.add(perfect ? 0.55 : 0.28);
                towers.forEach((tw, idx) => {
                  const p = new THREE.Vector3(tw.x, 0.25, 0.1);
                  rings.emit(p, perfect ? 0xfacc15 : colors[layerIdx] ?? 0xef4444, perfect ? 2.4 : 1.7, 0.02);
                  bursts.emit(p, perfect ? 0xfacc15 : colors[layerIdx] ?? 0xffffff, perfect ? 14 : 8, 4.2);
                  const clone = new THREE.Mesh(
                    track(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12)),
                    track(new THREE.MeshStandardMaterial({ color: colors[layerIdx] ?? 0xef4444 })),
                  );
                  clone.position.set(tw.x, 0.16, 0.1);
                  scene.add(clone);
                  flyingDiscs.push({
                    mesh: clone,
                    vel: new THREE.Vector3((idx % 2 === 0 ? 1 : -1) * (6.2 + Math.random() * 2), 2.1, 2.5),
                    life: 0.9,
                  });
                });
              }

              if (swingTimer > 0) swingTimer = Math.max(0, swingTimer - dt);

              for (let i = flyingDiscs.length - 1; i >= 0; i--) {
                const d = flyingDiscs[i];
                d.life -= dt;
                d.vel.y -= 9.8 * dt;
                d.mesh.position.addScaledVector(d.vel, dt);
                d.mesh.rotation.x += dt * 10;
                d.mesh.rotation.z += dt * 12;
                if (d.life <= 0) {
                  scene.remove(d.mesh);
                  flyingDiscs.splice(i, 1);
                }
              }

              towers.forEach((tw, idx) => {
                tw.layers.forEach((m, l) => {
                  m.visible = l >= roundRef.current;
                  if (m.visible) m.position.y = 0.15 + (l - roundRef.current) * 0.32;
                });
                const bounce = swingTimer > 0 ? Math.sin((swingTimer / 0.45) * Math.PI) * 0.38 : 0;
                tw.head.position.y =
                  0.44 + (5 - roundRef.current) * 0.32 + bounce + Math.abs(Math.sin(elapsed * 3 + idx)) * 0.03;
                tw.mallet.position.x = -0.92 + (swingTimer > 0 ? Math.sin((swingTimer / 0.45) * Math.PI) * 0.72 : 0);
                tw.pawn.position.y = bounce * 0.55;
              });

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);
            },
          };
        }}
      />

      <div className="relative h-6 w-full max-w-md overflow-hidden rounded-full border-2 border-[#1F2421] bg-[#E2E8F0]">
        <div className="absolute top-0 bottom-0 left-[35%] w-[30%] bg-[#86EFAC]" />
        <div className="absolute top-0 bottom-0 left-1/2 w-1 -translate-x-1/2 bg-[#F59E0B]" />
        <div
          className="absolute top-0.5 bottom-0.5 w-3 -translate-x-1/2 rounded-full bg-[#D9381E] border border-white"
          style={{ left: `${pos}%` }}
        />
      </div>

      {humanPlayerId !== null && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            humanHit();
          }}
          className={`w-64 rounded-xl bg-[#1F2421] font-display font-black text-white shadow touch-none ${
            isMobileMode ? 'py-4 text-lg' : 'py-3 text-base'
          }`}
        >
          {isMobileMode ? '叩き落とす！' : '叩き落とす！(Space)'}
        </button>
      )}
    </div>
  );
};

/* =========================================================
 * 9. 瞬間！早抜き侍 (SharedQuickDrawGame)
 *    夕焼けの竹林道場で閃光＆斬撃リング炸裂！
 * ========================================================= */
export const SharedQuickDrawGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [round, setRound] = useState(1);
  const [stage, setStage] = useState<'wait' | 'ready' | 'show'>('wait');
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const [msg, setMsg] = useState('全員同じ合図で早抜き！フライング減点！');

  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const readyAtRef = useRef(0);
  const stageRef = useRef<'wait' | 'ready' | 'show'>('wait');
  stageRef.current = stage;
  const slashQueueRef = useRef<'draw' | 'foul' | null>(null);
  const timersRef = useRef<number[]>([]);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  const scheduleRound = (r: number) => {
    setRound(r);
    setStage('wait');
    setMsg('「抜け！」が出るまで構えて待機…');
    const waitMs = 1500 + Math.random() * 1900;
    const t = window.setTimeout(() => {
      setStage('ready');
      readyAtRef.current = performance.now();
      sfx.playClick();
      setMsg('抜け！！！今だ！！');
    }, waitMs);
    timersRef.current.push(t);
  };

  const resolveDraw = (humanMs: number | null, foul: boolean) => {
    if (finishedRef.current || stageRef.current === 'show') return;
    setStage('show');
    slashQueueRef.current = foul ? 'foul' : 'draw';
    const skill = getCpuSkillFactor(cpuDifficulty);
    participants.forEach((p) => {
      if (p.id === humanPlayerId) {
        if (foul) {
          scoresRef.current[p.id] = Math.max(0, (scoresRef.current[p.id] ?? 0) - 10);
        } else if (humanMs !== null) {
          const pts = Math.max(10, Math.round(60 - humanMs * 0.08));
          scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + pts;
        }
      } else {
        const aiMs = Math.max(160, 340 / skill + (Math.random() - 0.3) * 180);
        const pts = Math.max(10, Math.round(60 - aiMs * 0.08));
        scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + pts;
      }
    });
    setScores({ ...scoresRef.current });

    const t = window.setTimeout(() => {
      if (round >= 3) {
        finishedRef.current = true;
        sfx.playSuccess();
        finishRef.current(scoresRef.current);
      } else {
        scheduleRound(round + 1);
      }
    }, 950);
    timersRef.current.push(t);
  };

  const handleDraw = () => {
    if (humanPlayerId === null || stageRef.current === 'show') return;
    if (stageRef.current === 'wait') {
      sfx.playMinus();
      setMsg('フライング！ -10点！');
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      resolveDraw(null, true);
    } else {
      const ms = Math.round(performance.now() - readyAtRef.current);
      sfx.playSuccess();
      setMsg(`抜刀！！ ${ms}ms！`);
      resolveDraw(ms, false);
    }
  };

  useEffect(() => {
    scheduleRound(1);
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        handleDraw();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      timersRef.current.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (humanPlayerId === null && stage === 'ready') {
      const t = window.setTimeout(() => resolveDraw(null, false), 550);
      timersRef.current.push(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId, stage]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="text-[#0369A1]">第 {round} / 3 本勝負</span>
        <span className={stage === 'ready' ? 'text-[#D9381E] font-black' : 'text-[#1F2421]'}>{msg}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！早抜き侍"
        skyHex={stage === 'ready' ? 0x991b1b : 0xfb923c}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 3.05, 8.8);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.0, 0);

          addFestivalLighting(scene, { skyHex: 0xffedd5, groundHex: 0x451a03, keyIntensity: 1.45, warm: true });
          const bursts = createBurstPool(scene, track, 84);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();

          const shadowTex = track(createContactShadowTexture());
          const floor = new THREE.Mesh(
            track(new THREE.BoxGeometry(11.5, 0.3, 4.8)),
            track(new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.8 })),
          );
          floor.position.y = -0.15;
          scene.add(floor);

          addBuntingBanner(scene, track, maxAniso, { width: 11.4, height: 0.55, y: -0.02, z: 2.4 });

          // Bamboo grove poles in sunset background
          const bambooGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 6.2, 8));
          const bambooMat = track(new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.65 }));
          for (let i = 0; i < 12; i++) {
            const b = new THREE.Mesh(bambooGeo, bambooMat);
            b.position.set(-5.5 + i * 1.0, 2.8, -2.5 - (i % 2) * 0.6);
            b.rotation.z = ((i % 3) - 1) * 0.04;
            scene.add(b);
          }

          // Glowing stone lanterns flanking the dojo
          [-4.2, 4.2].forEach((lx) => {
            const base = new THREE.Mesh(
              track(new THREE.BoxGeometry(0.55, 1.05, 0.55)),
              track(new THREE.MeshStandardMaterial({ color: 0x57534e })),
            );
            base.position.set(lx, 0.52, -1.35);
            const lamp = new THREE.Mesh(
              track(new THREE.BoxGeometry(0.36, 0.36, 0.36)),
              track(new THREE.MeshBasicMaterial({ color: 0xfef08a })),
            );
            lamp.position.set(lx, 1.22, -1.35);
            const roof = new THREE.Mesh(
              track(new THREE.ConeGeometry(0.52, 0.35, 4)),
              track(new THREE.MeshStandardMaterial({ color: 0x44403c })),
            );
            roof.position.set(lx, 1.56, -1.35);
            roof.rotation.y = Math.PI / 4;
            scene.add(base, lamp, roof);
          });

          // Glowing sunset sun orb behind dojo
          const sunOrb = new THREE.Mesh(
            track(new THREE.SphereGeometry(1.5, 24, 18)),
            track(new THREE.MeshBasicMaterial({ color: 0xfef08a })),
          );
          sunOrb.position.set(0, 2.5, -4.5);
          scene.add(sunOrb);

          const count = participants.length;
          const samurais = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -2.85 + (idx * 5.7) / (count - 1);
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.8);
            pawn.position.set(x, 0, 0);

            // Katana blade flashing on draw
            const blade = new THREE.Mesh(
              track(new THREE.BoxGeometry(1.3, 0.06, 0.14)),
              track(new THREE.MeshBasicMaterial({ color: 0xfef9c3 })),
            );
            blade.position.set(0.15, 0.9, 0.5);
            blade.rotation.z = 0.25;
            blade.visible = false;
            pawn.add(blade);
            scene.add(pawn);
            return { id: p.id, x, pawn, blade };
          });

          let slashFlash = 0;

          return {
            onPointerDown: handleDraw,
            onFrame: (dt, elapsed) => {
              const isReady = stageRef.current === 'ready';
              sunOrb.material = sunOrb.material as THREE.MeshBasicMaterial;
              (sunOrb.material as THREE.MeshBasicMaterial).color.setHex(isReady ? 0xef4444 : 0xfef08a);
              sunOrb.scale.setScalar(isReady ? 1.25 + Math.sin(elapsed * 20) * 0.08 : 1.0);

              if (slashQueueRef.current) {
                const kind = slashQueueRef.current;
                slashQueueRef.current = null;
                slashFlash = 0.5;
                shake.add(kind === 'draw' ? 0.9 : 0.5);
                samurais.forEach((s) => {
                  const p = new THREE.Vector3(s.x, 0.9, 0.2);
                  bursts.emit(p, kind === 'draw' ? 0xfacc15 : 0xef4444, kind === 'draw' ? 18 : 12, 5.5);
                  rings.emit(p, kind === 'draw' ? 0xffffff : 0xef4444, 2.8, 0.05);
                });
              }

              if (slashFlash > 0) slashFlash = Math.max(0, slashFlash - dt);

              const dynamicBase = new THREE.Vector3(
                baseCamPos.x,
                baseCamPos.y - (isReady || slashFlash > 0 ? 0.25 : 0),
                baseCamPos.z - (isReady ? 1.2 : slashFlash > 0 ? 0.65 : 0),
              );

              samurais.forEach((s, idx) => {
                s.blade.visible = slashFlash > 0;
                s.blade.rotation.z = 0.25 + (0.5 - slashFlash) * 3.8;
                s.pawn.position.y = isReady
                  ? 0.28
                  : slashFlash > 0
                    ? Math.sin((slashFlash / 0.5) * Math.PI) * 0.45
                    : Math.sin(elapsed * 2.5 + idx) * 0.03;
              });

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, dynamicBase, dt);
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            handleDraw();
          }}
          className={`w-64 rounded-xl font-display text-lg font-black text-white shadow touch-none ${
            isMobileMode ? 'py-4' : 'py-3.5'
          } ${stage === 'ready' ? 'bg-[#D9381E]' : 'bg-[#1F2421]'}`}
        >
          {stage === 'ready' ? (isMobileMode ? '抜け！！（タップ！）' : '抜け！！(Space)') : '構えて待機…'}
        </button>
      )}
    </div>
  );
};

/* =========================================================
 * 10. ピッタリ！タイムストップ (SharedTimeStopGame)
 *     3D障子カーテンが開閉するお祭りステージ！
 * ========================================================= */
export const SharedTimeStopGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const [targetSec] = useState(() => [4.5, 5.0, 5.5][Math.floor(Math.random() * 3)]);
  const [sec, setSec] = useState(0);
  const [stoppedMap, setStoppedMap] = useState<Record<number, number>>({});
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );

  const secRef = useRef(0);
  const stoppedRef = useRef<Record<number, number>>({});
  const finishedRef = useRef(false);
  const hideClockRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const finishTimerRef = useRef<number | null>(null);

  const lockPlayer = (id: number, val: number) => {
    if (stoppedRef.current[id] !== undefined) return;
    stoppedRef.current[id] = val;
    setStoppedMap({ ...stoppedRef.current });
    const pts = Math.max(0, Math.round(100 - Math.abs(val - targetSec) * 45));
    setScores((prev) => ({ ...prev, [id]: pts }));

    if (participants.every((p) => stoppedRef.current[p.id] !== undefined) && !finishedRef.current) {
      finishedRef.current = true;
      const finalScores: Record<number, number> = {};
      participants.forEach((p) => {
        finalScores[p.id] = Math.max(0, Math.round(100 - Math.abs(stoppedRef.current[p.id] - targetSec) * 45));
      });
      sfx.playSuccess();
      finishTimerRef.current = window.setTimeout(() => finishRef.current(finalScores), 900);
    }
  };

  useEffect(() => {
    const skill = getCpuSkillFactor(cpuDifficulty);
    const cpuTargets: Record<number, number> = {};
    participants.forEach((p) => {
      if (p.id !== humanPlayerId) {
        cpuTargets[p.id] = targetSec + (Math.random() - 0.5) * (1.2 / skill);
      }
    });
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      secRef.current += dt;
      setSec(secRef.current);
      participants.forEach((p) => {
        if (p.id !== humanPlayerId && secRef.current >= (cpuTargets[p.id] ?? targetSec)) {
          lockPlayer(p.id, secRef.current);
        }
      });
      if (secRef.current >= targetSec + 3.0 && humanPlayerId !== null && stoppedRef.current[humanPlayerId] === undefined) {
        lockPlayer(humanPlayerId, secRef.current);
      }
      if (!finishedRef.current) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && humanPlayerId !== null) {
        e.preventDefault();
        sfx.playClick();
        lockPlayer(humanPlayerId, secRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      if (finishTimerRef.current !== null) clearTimeout(finishTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId, targetSec]);

  const humanStopped = humanPlayerId !== null && stoppedMap[humanPlayerId] !== undefined;
  const hideClock = sec >= 2.0 && !finishedRef.current;
  hideClockRef.current = hideClock;

  return (
    <div className="flex flex-col items-center gap-2.5 w-full">
      <SharedScoreStrip
        participants={participants}
        humanPlayerId={humanPlayerId}
        scores={scores}
        statuses={Object.fromEntries(
          participants.map((p) => [p.id, stoppedMap[p.id] !== undefined ? 'done' : 'playing']),
        )}
      />

      <div className="relative w-full">
        <MiniGame3DStage
          ariaLabel="全員参加！タイムストップ障子ステージ"
          skyHex={0x1e1b4b}
          className="h-56 sm:h-64 w-full"
          onSetup={({ scene, camera, maxAniso, track }) => {
            const baseCamPos = new THREE.Vector3(0, 3.3, 8.8);
            camera.position.copy(baseCamPos);
            camera.lookAt(0, 1.15, 0);

            addFestivalLighting(scene, { skyHex: 0xfef3c7, groundHex: 0x312e81, keyIntensity: 1.35, warm: true });
            const bursts = createBurstPool(scene, track, 72);
            const rings = createRingPool(scene, track, 12);
            const shake = createCameraShake();

            const woodTex = track(createWoodBoardTexture(maxAniso));
            const shadowTex = track(createContactShadowTexture());

            const stage = new THREE.Mesh(
              track(new THREE.BoxGeometry(11.4, 0.35, 4.6)),
              track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb45309, roughness: 0.7 })),
            );
            stage.position.y = -0.18;
            scene.add(stage);

            addBuntingBanner(scene, track, maxAniso, { width: 11.4, height: 0.55, y: -0.02, z: 2.32 });
            const lanterns = addLanternString(scene, track, { width: 10.0, y: 3.75, z: -1.4, count: 7 });

            // Giant glowing clock ring behind curtains
            const clockDisc = new THREE.Mesh(
              track(new THREE.TorusGeometry(1.55, 0.12, 12, 36)),
              track(new THREE.MeshBasicMaterial({ color: 0xfacc15 })),
            );
            clockDisc.position.set(0, 1.85, -1.65);
            scene.add(clockDisc);

            // Sliding shoji curtain doors that slam shut at 2.0s!
            const shojiMat = track(
              new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xd97706, emissiveIntensity: 0.18, roughness: 0.5 }),
            );
            const leftDoor = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 3.1, 0.16)), shojiMat);
            leftDoor.position.set(-4.0, 1.55, -0.75);
            const rightDoor = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 3.1, 0.16)), shojiMat);
            rightDoor.position.set(4.0, 1.55, -0.75);
            scene.add(leftDoor, rightDoor);

            const count = participants.length;
            const pawns = participants.map((p, idx) => {
              const x = count === 1 ? 0 : -2.9 + (idx * 5.8) / (count - 1);
              const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
              pawn.scale.setScalar(0.75);
              pawn.position.set(x, 0, 0.65);
              scene.add(pawn);
              return { id: p.id, x, pawn };
            });

            let wasClosed = false;
            let revealed = false;

            return {
              onFrame: (dt, elapsed) => {
                const closed = hideClockRef.current;
                const targetX = closed ? 1.32 : 4.2;
                leftDoor.position.x = THREE.MathUtils.lerp(leftDoor.position.x, -targetX, 1 - Math.exp(-9 * dt));
                rightDoor.position.x = THREE.MathUtils.lerp(rightDoor.position.x, targetX, 1 - Math.exp(-9 * dt));

                if (closed && !wasClosed) {
                  wasClosed = true;
                  shake.add(0.45);
                  rings.emit(new THREE.Vector3(0, 1.5, -0.6), 0xfacc15, 3.4, 0);
                }
                if (finishedRef.current && !revealed) {
                  revealed = true;
                  bursts.emit(new THREE.Vector3(0, 2.0, 0.2), 0xfacc15, 28, 5.8);
                  bursts.emit(new THREE.Vector3(-1.5, 2.0, 0.2), 0x38bdf8, 16, 4.8);
                  bursts.emit(new THREE.Vector3(1.5, 2.0, 0.2), 0xf43f5e, 16, 4.8);
                  shake.add(0.4);
                }

                clockDisc.rotation.z = -secRef.current * (Math.PI / 3);
                lanterns.forEach((l, i) => {
                  l.rotation.z = Math.sin(elapsed * 2.2 + i) * 0.08;
                });

                pawns.forEach((pw, idx) => {
                  const locked = stoppedRef.current[pw.id] !== undefined;
                  pw.pawn.position.y = locked
                    ? 0.25 + Math.abs(Math.sin(elapsed * 6 + idx)) * 0.22
                    : Math.sin(elapsed * 3.2 + idx) * 0.04;
                });

                bursts.update(dt);
                rings.update(dt);
                shake.update(camera, baseCamPos, dt);
              },
            };
          }}
        />

        {/* Crisp clock overlay directly centered in front of the shoji stage */}
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
          <div className="rounded-xl border-2 border-[#1F2421] bg-[#FFFDF8]/95 px-5 py-2 text-center shadow-lg">
            <div className="text-[11px] font-black text-[#0284C7]">
              目標：{targetSec.toFixed(1)} 秒ぴったり！
            </div>
            <div className="font-num text-3xl sm:text-4xl font-black text-[#D9381E] leading-tight">
              {hideClock ? '?.??s' : `${sec.toFixed(2)}s`}
            </div>
            <div className="text-[10px] font-bold text-[#64748B]">
              {hideClock ? '障子が閉まった！心の中で数えて止めろ！' : 'よく見てリズムを覚えよう…'}
            </div>
          </div>
        </div>
      </div>

      {humanPlayerId !== null && (
        <button
          type="button"
          disabled={humanStopped}
          onPointerDown={(e) => {
            e.preventDefault();
            if (!humanStopped) {
              sfx.playClick();
              lockPlayer(humanPlayerId, secRef.current);
            }
          }}
          className={`w-64 rounded-xl bg-[#D9381E] font-display text-lg font-black text-white shadow disabled:opacity-50 touch-none ${
            isMobileMode ? 'py-4' : 'py-3.5'
          }`}
        >
          {humanStopped ? 'ストップ確定！' : isMobileMode ? 'ここでストップ！' : 'ここでストップ！(Space)'}
        </button>
      )}
    </div>
  );
};

/* =========================================================
 * 11. ハイ＆ロー！丁半ダイス (SharedChohanDiceGame)
 *     緑ラシャ張りのお座敷ダイステーブル＆全員着席！
 * ========================================================= */
export const SharedChohanDiceGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const liveSync = useLiveSync();
  const [round, setRound] = useState(1);
  const [dice, setDice] = useState<[number, number]>([1, 1]);
  const [rolling, setRolling] = useState(false);
  const [msg, setMsg] = useState('全員同じ2個のサイコロを予想！');
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const diceRef = useRef<[number, number]>(dice);
  diceRef.current = dice;
  const rollingRef = useRef(rolling);
  rollingRef.current = rolling;
  const burstQueueRef = useRef<'win' | 'miss' | null>(null);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const timersRef = useRef<number[]>([]);

  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  // Mirror remote online friends' real live scores & choices (never fake them with CPU!)
  useEffect(() => {
    if (!liveSync.isOnlineLive) return;
    let changed = false;
    const next = { ...scoresRef.current };
    participants.forEach((p) => {
      if (!isRemoteHumanSeat(liveSync, p.id)) return;
      const uid = getSeatUid(liveSync, p.id);
      const rs = liveSync.remoteStates[uid];
      if (rs && rs.score > (next[p.id] ?? 0)) {
        next[p.id] = Math.min(2000, rs.score);
        changed = true;
      }
    });
    if (changed) {
      scoresRef.current = next;
      setScores(next);
    }
  }, [liveSync, liveSync.remoteStates, participants]);

  const choose = (pick: 'low' | 'seven' | 'high') => {
    if (rolling) return;
    setRolling(true);
    const rng = liveSync.isOnlineLive
      ? createSeededRng(liveSync.roundSeed + 1007 + round * 31)
      : Math.random;
    const d1 = 1 + Math.floor(rng() * 6);
    const d2 = 1 + Math.floor(rng() * 6);
    const sum = d1 + d2;
    const ans: 'low' | 'seven' | 'high' = sum < 7 ? 'low' : sum === 7 ? 'seven' : 'high';
    setDice([d1, d2]);

    if (liveSync.isOnlineLive && humanPlayerId !== null) {
      const pickCode = pick === 'low' ? 1 : pick === 'seven' ? 2 : 3;
      liveSync.publishState({
        score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
        x: pickCode,
        z: round,
        flag: 1,
        action: pick,
        immediate: true,
      });
    }

    const t1 = window.setTimeout(() => {
      const skill = getCpuSkillFactor(cpuDifficulty);
      const aiRng = liveSync.isOnlineLive
        ? createSeededRng(liveSync.roundSeed + 1051 + round * 37)
        : Math.random;
      let humanWon = false;
      participants.forEach((p) => {
        if (isRemoteHumanSeat(liveSync, p.id)) {
          // Trust remote friend's own pick & live score instead of guessing with CPU AI!
          const uid = getSeatUid(liveSync, p.id);
          const rs = liveSync.remoteStatesRef.current[uid];
          if (rs && rs.score > (scoresRef.current[p.id] ?? 0)) {
            scoresRef.current[p.id] = Math.min(2000, rs.score);
          } else if (rs && rs.z === round) {
            const rp: 'low' | 'seven' | 'high' | null =
              rs.x === 1 ? 'low' : rs.x === 2 ? 'seven' : rs.x === 3 ? 'high' : null;
            if (rp === ans) {
              scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + (ans === 'seven' ? 60 : 35);
            }
          }
          return;
        }
        const pChoice: 'low' | 'seven' | 'high' =
          p.id === humanPlayerId
            ? pick
            : aiRng() < 0.32 * skill
              ? ans
              : (['low', 'seven', 'high'] as const)[Math.floor(aiRng() * 3)];
        if (pChoice === ans) {
          const gain = ans === 'seven' ? 60 : 35;
          scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + gain;
          if (p.id === humanPlayerId) {
            humanWon = true;
            sfx.playSuccess();
          }
        } else if (p.id === humanPlayerId) {
          sfx.playMinus();
        }
      });
      if (liveSync.isOnlineLive && humanPlayerId !== null) {
        liveSync.publishState({
          score: Math.min(2000, scoresRef.current[humanPlayerId] ?? 0),
          x: pick === 'low' ? 1 : pick === 'seven' ? 2 : 3,
          z: round,
          flag: humanWon ? 2 : 1,
          action: round >= 3 ? 'goal' : pick,
          immediate: true,
        });
      }
      burstQueueRef.current = humanWon ? 'win' : 'miss';
      setScores({ ...scoresRef.current });
      setMsg(`出目 ${d1} + ${d2} = ${sum}（${ans === 'low' ? 'ロー' : ans === 'seven' ? '7ピッタリ' : 'ハイ'}）`);

      const t2 = window.setTimeout(() => {
        if (round >= 3) {
          finishRef.current(scoresRef.current);
        } else {
          setRound((r) => r + 1);
          setRolling(false);
        }
      }, 950);
      timersRef.current.push(t2);
    }, 560);
    timersRef.current.push(t1);
  };

  useEffect(() => {
    if (humanPlayerId === null && !rolling) {
      const t = window.setTimeout(() => choose('high'), 600);
      timersRef.current.push(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId, rolling, round]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="text-[#0369A1]">第 {round} / 3 ラウンド</span>
        <span className="text-[#1F2421]">{msg}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="全員参加！丁半ダイス"
        skyHex={0x064e3b}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 4.85, 7.85);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.55, 0);

          addFestivalLighting(scene, { skyHex: 0xfef3c7, groundHex: 0x064e3b, keyIntensity: 1.45, warm: true });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 12);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          // Edo wood tray + emerald felt mat + bunting skirt
          const tray = new THREE.Mesh(
            track(new THREE.BoxGeometry(8.4, 0.35, 4.8)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x78350f, roughness: 0.65 })),
          );
          tray.position.y = -0.18;
          scene.add(tray);

          const felt = new THREE.Mesh(
            track(new THREE.BoxGeometry(7.2, 0.08, 3.6)),
            track(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })),
          );
          felt.position.y = 0.04;
          scene.add(felt);

          addBuntingBanner(scene, track, maxAniso, { width: 8.4, height: 0.55, y: -0.04, z: 2.42 });
          const lanterns = addLanternString(scene, track, { width: 9.2, y: 3.4, z: -2.0, count: 6 });

          // All 4 festival pawns gathered around the dice tray!
          const count = participants.length;
          const pawns = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -2.6 + (idx * 5.2) / (count - 1);
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.7);
            pawn.position.set(x, 0, -1.75);
            scene.add(pawn);
            return pawn;
          });

          const mats = createDiceMaterials(false, maxAniso);
          mats.textures.forEach(track);
          mats.materials.forEach(track);
          const die1 = createDiceAssembly(mats.materials, false);
          const die2 = createDiceAssembly(mats.materials, false);
          die1.holder.position.set(-1.15, 0.9, 0.1);
          die2.holder.position.set(1.15, 0.9, 0.1);
          scene.add(die1.holder, die2.holder);

          let hop = 0;

          return {
            onFrame: (dt, elapsed) => {
              const [e1x, e1y, e1z] = getDiceEulerForValue(diceRef.current[0]);
              const [e2x, e2y, e2z] = getDiceEulerForValue(diceRef.current[1]);
              if (rollingRef.current) {
                hop = Math.min(1, hop + dt * 3.5);
                die1.inner.rotation.x += dt * 11;
                die1.inner.rotation.y += dt * 9;
                die2.inner.rotation.x += dt * 10;
                die2.inner.rotation.z += dt * 11;
                die1.holder.position.y = 0.9 + Math.abs(Math.sin(elapsed * 14)) * 0.85;
                die2.holder.position.y = 0.9 + Math.abs(Math.cos(elapsed * 14)) * 0.85;
              } else {
                die1.holder.position.y = THREE.MathUtils.lerp(die1.holder.position.y, 0.72, 1 - Math.exp(-10 * dt));
                die2.holder.position.y = THREE.MathUtils.lerp(die2.holder.position.y, 0.72, 1 - Math.exp(-10 * dt));
                die1.inner.rotation.x = THREE.MathUtils.lerp(die1.inner.rotation.x, e1x, 1 - Math.exp(-9 * dt));
                die1.inner.rotation.y = THREE.MathUtils.lerp(die1.inner.rotation.y, e1y, 1 - Math.exp(-9 * dt));
                die1.inner.rotation.z = THREE.MathUtils.lerp(die1.inner.rotation.z, e1z, 1 - Math.exp(-9 * dt));
                die2.inner.rotation.x = THREE.MathUtils.lerp(die2.inner.rotation.x, e2x, 1 - Math.exp(-9 * dt));
                die2.inner.rotation.y = THREE.MathUtils.lerp(die2.inner.rotation.y, e2y, 1 - Math.exp(-9 * dt));
                die2.inner.rotation.z = THREE.MathUtils.lerp(die2.inner.rotation.z, e2z, 1 - Math.exp(-9 * dt));
              }

              if (burstQueueRef.current) {
                const win = burstQueueRef.current === 'win';
                burstQueueRef.current = null;
                rings.emit(new THREE.Vector3(0, 0.12, 0.1), win ? 0xfacc15 : 0x94a3b8, 3.0, 0);
                bursts.emit(new THREE.Vector3(0, 0.8, 0.1), win ? 0xfacc15 : 0xef4444, win ? 24 : 10, 4.8);
                shake.add(win ? 0.35 : 0.2);
              }

              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2 + i) * 0.08;
              });
              pawns.forEach((p, idx) => {
                p.position.y = Math.sin(elapsed * 3.2 + idx) * 0.06;
              });

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        <div className="grid grid-cols-3 gap-2 w-full max-w-md">
          <button
            type="button"
            disabled={rolling}
            onClick={() => choose('low')}
            className="rounded-xl bg-[#1D4E89] py-3 font-display text-sm font-black text-white disabled:opacity-50"
          >
            ロー (2〜6)
          </button>
          <button
            type="button"
            disabled={rolling}
            onClick={() => choose('seven')}
            className="rounded-xl bg-[#D99B26] py-3 font-display text-sm font-black text-white disabled:opacity-50"
          >
            7ピッタリ (+60)
          </button>
          <button
            type="button"
            disabled={rolling}
            onClick={() => choose('high')}
            className="rounded-xl bg-[#D9381E] py-3 font-display text-sm font-black text-white disabled:opacity-50"
          >
            ハイ (8〜12)
          </button>
        </div>
      )}
    </div>
  );
};

/* =========================================================
 * 12. 記憶力！お寿司オーダー (SharedSushiMemoryGame)
 *     3D回転寿司レーンをお皿とネタが流れるお祭りカウンター！
 * ========================================================= */
const SUSHI_ITEMS = [
  { id: 'maguro', label: 'マグロ', color: '#D9381E', hex: 0xd9381e },
  { id: 'tamago', label: '玉子', color: '#D99B26', hex: 0xfacc15 },
  { id: 'ebi', label: 'エビ', color: '#E86F52', hex: 0xfb7185 },
  { id: 'ika', label: 'イカ', color: '#475569', hex: 0xf8fafc },
  { id: 'matcha', label: '抹茶', color: '#2E7D5B', hex: 0x22c55e },
  { id: 'ikura', label: 'イクラ', color: '#EA580C', hex: 0xea580c },
];

export const SharedSushiMemoryGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const [round, setRound] = useState(1);
  const [phase, setPhase] = useState<'show' | 'input'>('show');
  const [order, setOrder] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const orderRef = useRef<string[]>([]);
  orderRef.current = order;
  const phaseRef = useRef<'show' | 'input'>('show');
  phaseRef.current = phase;
  const fxRef = useRef<'ok' | 'bad' | null>(null);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const timersRef = useRef<number[]>([]);

  const startRound = (r: number) => {
    const len = 3 + r;
    const seq = Array.from({ length: len }, () => SUSHI_ITEMS[Math.floor(Math.random() * SUSHI_ITEMS.length)].id);
    setOrder(seq);
    setPicked([]);
    setRound(r);
    setPhase('show');
    const t = window.setTimeout(() => setPhase('input'), 2400);
    timersRef.current.push(t);
  };

  useEffect(() => {
    startRound(1);
    return () => timersRef.current.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finishRound = (correct: boolean) => {
    fxRef.current = correct ? 'ok' : 'bad';
    const skill = getCpuSkillFactor(cpuDifficulty);
    participants.forEach((p) => {
      if (p.id === humanPlayerId) {
        if (correct) scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + 45;
      } else if (Math.random() < 0.62 * skill) {
        scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + 35;
      }
    });
    setScores({ ...scoresRef.current });
    const t = window.setTimeout(() => {
      if (round >= 3) finishRef.current(scoresRef.current);
      else startRound(round + 1);
    }, 650);
    timersRef.current.push(t);
  };

  useEffect(() => {
    if (humanPlayerId === null && phase === 'input') {
      const t = window.setTimeout(() => finishRound(true), 800);
      timersRef.current.push(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId, phase, round]);

  const handleTap = (id: string) => {
    if (phase !== 'input' || humanPlayerId === null) return;
    const idx = picked.length;
    if (order[idx] !== id) {
      sfx.playMinus();
      finishRound(false);
      return;
    }
    sfx.playClick();
    const next = [...picked, id];
    setPicked(next);
    if (next.length === order.length) {
      sfx.playSuccess();
      finishRound(true);
    }
  };

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="text-xs font-black text-[#0369A1]">第 {round} / 3 問 · 全員共通オーダー！</div>

      <MiniGame3DStage
        ariaLabel="全員参加！3D回転寿司カウンター"
        skyHex={0xfef3c7}
        className="h-44 sm:h-52 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 3.6, 8.2);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.9, 0);

          addFestivalLighting(scene, { skyHex: 0xfffbeb, groundHex: 0x78350f, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 64);
          const rings = createRingPool(scene, track, 10);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          // Wooden sushi counter + conveyor lane
          const counter = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.8, 0.7, 3.2)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xd97706, roughness: 0.65 })),
          );
          counter.position.set(0, 0.05, 0.15);
          scene.add(counter);

          const belt = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.8, 0.12, 1.3)),
            track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })),
          );
          belt.position.set(0, 0.44, 0.35);
          scene.add(belt);

          addBuntingBanner(scene, track, maxAniso, { width: 10.8, height: 0.55, y: 0.05, z: 1.77 });
          const lanterns = addLanternString(scene, track, { width: 9.8, y: 3.1, z: -1.5, count: 6 });

          // Pawns seated behind the counter watching sushi roll past
          const count = participants.length;
          const pawns = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -2.8 + (idx * 5.6) / (count - 1);
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.68);
            pawn.position.set(x, 0.4, -0.85);
            scene.add(pawn);
            return pawn;
          });

          // Pool of 3D sushi plates (plate + shari rice + colored neta topping)
          const plateGeo = track(new THREE.CylinderGeometry(0.48, 0.4, 0.08, 16));
          const plateMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }));
          const riceGeo = track(new THREE.BoxGeometry(0.46, 0.18, 0.26));
          const riceMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
          const netaGeo = track(new THREE.BoxGeometry(0.54, 0.13, 0.3));

          const sushiPlates = Array.from({ length: 7 }, () => {
            const g = new THREE.Group();
            const plate = new THREE.Mesh(plateGeo, plateMat);
            const rice = new THREE.Mesh(riceGeo, riceMat);
            rice.position.y = 0.13;
            const netaMat = track(new THREE.MeshStandardMaterial({ color: 0xd9381e, roughness: 0.35 }));
            const neta = new THREE.Mesh(netaGeo, netaMat);
            neta.position.y = 0.26;
            g.add(plate, rice, neta);
            g.visible = false;
            scene.add(g);
            return { group: g, netaMat };
          });

          return {
            onFrame: (dt, elapsed) => {
              const seq = orderRef.current;
              const showing = phaseRef.current === 'show';
              sushiPlates.forEach((sp, i) => {
                if (showing && i < seq.length) {
                  const meta = SUSHI_ITEMS.find((x) => x.id === seq[i]) ?? SUSHI_ITEMS[0];
                  sp.group.visible = true;
                  sp.netaMat.color.setHex(meta.hex);
                  const spacing = 1.4;
                  const startX = -((seq.length - 1) * spacing) / 2;
                  sp.group.position.set(
                    startX + i * spacing + Math.sin(elapsed * 2 + i) * 0.04,
                    0.56 + Math.abs(Math.sin(elapsed * 3.5 + i * 0.7)) * 0.08,
                    0.35,
                  );
                } else {
                  sp.group.visible = false;
                }
              });

              if (fxRef.current) {
                const ok = fxRef.current === 'ok';
                fxRef.current = null;
                bursts.emit(new THREE.Vector3(0, 1.4, 0.3), ok ? 0xfacc15 : 0xef4444, ok ? 24 : 12, 4.5);
                rings.emit(new THREE.Vector3(0, 0.6, 0.3), ok ? 0x22c55e : 0xef4444, 2.8, 0);
                shake.add(ok ? 0.25 : 0.4);
              }

              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2 + i) * 0.08;
              });
              pawns.forEach((p, idx) => {
                p.position.y = 0.4 + Math.sin(elapsed * 3 + idx) * 0.05;
              });

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);
            },
          };
        }}
      />

      <div className="w-full max-w-lg rounded-2xl border-2 border-[#1F2421] bg-white p-3.5 text-center space-y-2.5">
        {phase === 'show' ? (
          <>
            <div className="text-xs font-black text-[#D9381E]">順番を覚えろ！</div>
            <div className="flex flex-wrap justify-center gap-2">
              {order.map((id, i) => {
                const it = SUSHI_ITEMS.find((x) => x.id === id)!;
                return (
                  <span
                    key={i}
                    className="rounded-xl px-3 py-1.5 text-sm font-black text-white shadow"
                    style={{ backgroundColor: it.color }}
                  >
                    {i + 1}. {it.label}
                  </span>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="text-xs font-black text-[#0284C7]">
              進捗 {picked.length} / {order.length}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {SUSHI_ITEMS.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  disabled={humanPlayerId === null}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleTap(it.id);
                  }}
                  className="rounded-xl py-3 text-sm font-black text-white shadow active:scale-95 touch-none"
                  style={{ backgroundColor: it.color }}
                >
                  {it.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* =========================================================
 * 13. 仲間はずれ漢字探し (SharedKanjiHuntGame)
 *     3D神社ステージで全員ジャンプ応援＆正解紙吹雪！
 * ========================================================= */
const KANJI_PAIRS: [string, string][] = [
  ['犬', '太'],
  ['木', '本'],
  ['大', '犬'],
  ['猫', '描'],
  ['未', '末'],
  ['白', '百'],
];

export const SharedKanjiHuntGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const [stage, setStage] = useState(1);
  const [grid, setGrid] = useState<{ chars: string[]; oddIdx: number }>({ chars: [], oddIdx: 0 });
  const [scores, setScores] = useState<Record<number, number>>(() =>
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const scoresRef = useRef<Record<number, number>>(
    Object.fromEntries(participants.map((p) => [p.id, 0])),
  );
  const startAtRef = useRef(performance.now());
  const fxRef = useRef<'hit' | 'miss' | null>(null);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;
  const timersRef = useRef<number[]>([]);

  const loadStage = (st: number) => {
    const [common, odd] = KANJI_PAIRS[Math.floor(Math.random() * KANJI_PAIRS.length)];
    const size = 16;
    const oddIdx = Math.floor(Math.random() * size);
    setGrid({ chars: Array.from({ length: size }, (_, i) => (i === oddIdx ? odd : common)), oddIdx });
    setStage(st);
    startAtRef.current = performance.now();
  };

  useEffect(() => {
    loadStage(1);
    return () => timersRef.current.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickCell = (idx: number) => {
    if (humanPlayerId === null) return;
    if (idx !== grid.oddIdx) {
      fxRef.current = 'miss';
      sfx.playMinus();
      scoresRef.current[humanPlayerId] = Math.max(0, (scoresRef.current[humanPlayerId] ?? 0) - 5);
      setScores({ ...scoresRef.current });
      return;
    }
    fxRef.current = 'hit';
    sfx.playSuccess();
    const ms = performance.now() - startAtRef.current;
    const bonus = Math.max(20, Math.round(55 - ms * 0.008));
    scoresRef.current[humanPlayerId] = (scoresRef.current[humanPlayerId] ?? 0) + bonus;
    const skill = getCpuSkillFactor(cpuDifficulty);
    participants.forEach((p) => {
      if (p.id !== humanPlayerId) {
        scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + Math.round(25 * skill + Math.random() * 14);
      }
    });
    setScores({ ...scoresRef.current });
    if (stage >= 3) {
      finishRef.current(scoresRef.current);
    } else {
      loadStage(stage + 1);
    }
  };

  useEffect(() => {
    if (humanPlayerId === null && grid.chars.length > 0) {
      const t = window.setTimeout(() => {
        fxRef.current = 'hit';
        participants.forEach((p) => {
          scoresRef.current[p.id] = (scoresRef.current[p.id] ?? 0) + 25 + Math.floor(Math.random() * 20);
        });
        setScores({ ...scoresRef.current });
        if (stage >= 3) finishRef.current(scoresRef.current);
        else loadStage(stage + 1);
      }, 950);
      timersRef.current.push(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId, stage, grid.chars.length]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <SharedScoreStrip participants={participants} humanPlayerId={humanPlayerId} scores={scores} />
      <div className="text-xs font-black text-[#0369A1]">第 {stage} / 3 問 · 違う漢字を全員で早押し！</div>

      <MiniGame3DStage
        ariaLabel="全員参加！神社境内の漢字探し"
        skyHex={0xfde68a}
        className="h-32 sm:h-36 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 2.5, 7.6);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.9, 0);

          addFestivalLighting(scene, { skyHex: 0xfffbeb, groundHex: 0x991b1b, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 64);
          const rings = createRingPool(scene, track, 10);
          const shake = createCameraShake();

          const shadowTex = track(createContactShadowTexture());
          const floor = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.6, 0.3, 3.6)),
            track(new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.75 })),
          );
          floor.position.y = -0.15;
          scene.add(floor);

          // Red torii shrine gate behind players
          const toriiMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }));
          [-2.2, 2.2].forEach((tx) => {
            const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.19, 3.2, 10)), toriiMat);
            p.position.set(tx, 1.5, -1.3);
            scene.add(p);
          });
          const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.3, 0.34)), toriiMat);
          lintel.position.set(0, 2.95, -1.3);
          scene.add(lintel);

          addBuntingBanner(scene, track, maxAniso, { width: 10.6, height: 0.45, y: 0.0, z: 1.8 });
          const lanterns = addLanternString(scene, track, { width: 9.2, y: 2.55, z: -0.9, count: 6 });

          const count = participants.length;
          const pawns = participants.map((p, idx) => {
            const x = count === 1 ? 0 : -2.6 + (idx * 5.2) / (count - 1);
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.65);
            pawn.position.set(x, 0, 0.25);
            scene.add(pawn);
            return pawn;
          });

          let cheer = 0;

          return {
            onFrame: (dt, elapsed) => {
              if (fxRef.current) {
                const hit = fxRef.current === 'hit';
                fxRef.current = null;
                cheer = hit ? 0.55 : 0;
                bursts.emit(new THREE.Vector3(0, 1.2, 0.3), hit ? 0xfacc15 : 0xef4444, hit ? 22 : 10, 4.6);
                rings.emit(new THREE.Vector3(0, 0.08, 0.3), hit ? 0x22c55e : 0xef4444, 2.8, 0);
                shake.add(hit ? 0.28 : 0.35);
              }
              if (cheer > 0) cheer = Math.max(0, cheer - dt);

              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.2 + i) * 0.08;
              });
              pawns.forEach((p, idx) => {
                p.position.y = (cheer > 0 ? Math.sin((cheer / 0.55) * Math.PI) * 0.45 : 0) + Math.abs(Math.sin(elapsed * 3.5 + idx)) * 0.04;
              });

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);
            },
          };
        }}
      />

      <div className="grid grid-cols-4 gap-2 w-full max-w-xs">
        {grid.chars.map((ch, idx) => (
          <button
            key={idx}
            type="button"
            disabled={humanPlayerId === null}
            onPointerDown={(e) => {
              e.preventDefault();
              pickCell(idx);
            }}
            className="h-12 sm:h-14 rounded-xl border-2 border-[#1F2421]/20 bg-white font-display text-2xl font-black text-[#1F2421] shadow-sm active:scale-95 hover:border-[#D9381E] touch-none"
          >
            {ch}
          </button>
        ))}
      </div>
    </div>
  );
};
