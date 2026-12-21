import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHARACTERS } from '../../../game/boardData';
import { useControlMode } from '../../../game/controlMode';
import { createCharacterPawnGroup } from '../../../three/models';
import {
  createContactShadowTexture,
  createDarumaFaceTexture,
  createWoodBoardTexture,
} from '../../../three/textures';
import { MiniGame3DStage, useMiniGameSfx } from '../MiniGame3DStage';
import {
  addBuntingBanner,
  addFestivalLighting,
  addLanternString,
  createBurstPool,
  createCameraShake,
  createRingPool,
} from './sharedSceneFx';
import { getCpuSkillFactor, SharedMiniGameProps, TeamAssignment } from './sharedTypes';
import { PlayerState } from '../../../game/types';

function makeBalancedTeams(
  participants: PlayerState[],
  mode: '2v2' | '1v3',
  humanPlayerId: number | null,
  bossSeed: number,
): TeamAssignment {
  const ordered = [...participants];
  let teamA: PlayerState[] = [];
  let teamB: PlayerState[] = [];

  if (mode === '2v2') {
    ordered.forEach((p, idx) => {
      if (idx % 2 === 0) teamA.push(p);
      else teamB.push(p);
    });
  } else {
    const bossIdx = ordered.length > 0 ? bossSeed % ordered.length : 0;
    const boss = ordered[bossIdx];
    if (boss) teamA = [boss];
    teamB = ordered.filter((_, i) => i !== bossIdx);
    if (teamB.length === 0 && boss) teamB = [boss];
  }

  const teamAIds = new Set(teamA.map((p) => p.id));
  const teamBIds = new Set(teamB.map((p) => p.id));
  const humanTeam =
    humanPlayerId === null
      ? null
      : teamAIds.has(humanPlayerId)
        ? 'A'
        : teamBIds.has(humanPlayerId)
          ? 'B'
          : null;

  return { teamA, teamB, teamAIds, teamBIds, humanTeam };
}

const TeamVersusHeader: React.FC<{
  mode: '2v2' | '1v3';
  labelA: string;
  labelB: string;
  teams: TeamAssignment;
  humanPlayerId: number | null;
  scoreA: number;
  scoreB: number;
  unit?: string;
}> = ({ mode, labelA, labelB, teams, humanPlayerId, scoreA, scoreB, unit = '点' }) => (
  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-2 w-full">
    <div className="flex flex-col gap-0.5 rounded-xl border-2 border-[#DC2626]/40 bg-[#FEF2F2] px-2 sm:px-3 py-1.5 min-w-0">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] sm:text-xs font-black text-[#B91C1C] truncate">{labelA}</span>
        <span className="font-num text-xs sm:text-sm font-black text-[#991B1B] shrink-0">
          {scoreA}
          {unit}
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        {teams.teamA.map((p) => (
          <span
            key={p.id}
            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold truncate max-w-full ${
              p.id === humanPlayerId
                ? 'bg-[#DC2626] text-white'
                : 'bg-white/90 text-[#7F1D1D] border border-[#DC2626]/20'
            }`}
          >
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: CHARACTERS[p.characterId].color }}
            />
            <span className="truncate">{p.id === humanPlayerId ? 'あなた' : p.name}</span>
          </span>
        ))}
      </div>
    </div>

    <div className="rounded-lg bg-[#1F2421] px-2 py-1 text-[10px] sm:text-xs font-black text-[#FACC15] tracking-wider shrink-0">
      {mode === '2v2' ? '2 VS 2' : '1 VS 3'}
    </div>

    <div className="flex flex-col gap-0.5 rounded-xl border-2 border-[#2563EB]/40 bg-[#EFF6FF] px-2 sm:px-3 py-1.5 min-w-0">
      <div className="flex items-center justify-between gap-1">
        <span className="font-num text-xs sm:text-sm font-black text-[#1E40AF] shrink-0">
          {scoreB}
          {unit}
        </span>
        <span className="text-[10px] sm:text-xs font-black text-[#1D4ED8] truncate">{labelB}</span>
      </div>
      <div className="flex flex-wrap justify-end gap-1">
        {teams.teamB.map((p) => (
          <span
            key={p.id}
            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold truncate max-w-full ${
              p.id === humanPlayerId
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/90 text-[#1E3A8A] border border-[#2563EB]/20'
            }`}
          >
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: CHARACTERS[p.characterId].color }}
            />
            <span className="truncate">{p.id === humanPlayerId ? 'あなた' : p.name}</span>
          </span>
        ))}
      </div>
    </div>
  </div>
);

/* =========================================================
 * 1. 2vs2 紅白・大綱引きバトル (TeamTugWarGame)
 * ========================================================= */
const TUG_WAR_TIME = 11.0;

export const TeamTugWarGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const teams = useMemo(
    () => makeBalancedTeams(participants, '2v2', humanPlayerId, 0),
    [participants, humanPlayerId],
  );
  const [timeLeft, setTimeLeft] = useState(TUG_WAR_TIME);
  const [ropePos, setRopePos] = useState(0); // -100 (Red wins) .. +100 (Blue wins)
  const ropeRef = useRef(0);
  const pullFxRef = useRef<'A' | 'B' | null>(null);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  const pullHuman = () => {
    if (humanPlayerId === null || finishedRef.current || !teams.humanTeam) return;
    const dir = teams.humanTeam === 'A' ? -1 : 1;
    ropeRef.current = Math.max(-100, Math.min(100, ropeRef.current + dir * 7.5));
    pullFxRef.current = teams.humanTeam;
    sfx.playClick();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        pullHuman();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanPlayerId, teams.humanTeam]);

  const finishMatch = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const r = ropeRef.current;
    const redScore = Math.round(50 - r * 0.5);
    const blueScore = Math.round(50 + r * 0.5);
    const out: Record<number, number> = {};
    participants.forEach((p) => {
      const isA = teams.teamAIds.has(p.id);
      if (Math.abs(r) < 4) out[p.id] = 60;
      else if (isA) out[p.id] = r < 0 ? 100 + Math.round(Math.abs(r) * 0.3) : Math.max(15, redScore);
      else out[p.id] = r > 0 ? 100 + Math.round(Math.abs(r) * 0.3) : Math.max(15, blueScore);
    });
    sfx.playSuccess();
    finishRef.current(out);
  };

  const pctA = Math.max(0, Math.min(100, Math.round(50 - ropePos * 0.5)));
  const pctB = 100 - pctA;

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <TeamVersusHeader
        mode="2v2"
        labelA="紅組 (左)"
        labelB="白組 (右)"
        teams={teams}
        humanPlayerId={humanPlayerId}
        scoreA={pctA}
        scoreB={pctB}
        unit="%"
      />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#475569]">連打で仲間に協力！自分の陣地へ綱を引き抜け！</span>
      </div>

      <MiniGame3DStage
        ariaLabel="2対2 紅白・大綱引きバトル"
        skyHex={0xbae6fd}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 4.1, 9.6);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.85, 0);

          addFestivalLighting(scene, { skyHex: 0xe0f2fe, groundHex: 0x365314, keyIntensity: 1.45 });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();

          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          // Sunny grass field + wooden center line pit
          const grass = new THREE.Mesh(
            track(new THREE.BoxGeometry(16, 0.3, 8)),
            track(new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.9 })),
          );
          grass.position.y = -0.15;
          scene.add(grass);

          // Red & Blue territory mats
          const matA = new THREE.Mesh(
            track(new THREE.BoxGeometry(5.5, 0.06, 3.6)),
            track(new THREE.MeshStandardMaterial({ color: 0xfca5a5, roughness: 0.85 })),
          );
          matA.position.set(-3.1, 0.02, 0);
          const matB = new THREE.Mesh(
            track(new THREE.BoxGeometry(5.5, 0.06, 3.6)),
            track(new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.85 })),
          );
          matB.position.set(3.1, 0.02, 0);
          const centerLine = new THREE.Mesh(
            track(new THREE.BoxGeometry(0.18, 0.08, 3.9)),
            track(new THREE.MeshBasicMaterial({ color: 0xfacc15 })),
          );
          centerLine.position.y = 0.03;
          scene.add(matA, matB, centerLine);

          addBuntingBanner(scene, track, maxAniso, { width: 12.2, height: 0.7, y: 0.1, z: -2.4 });
          const lanterns = addLanternString(scene, track, { width: 11.2, y: 3.6, z: -2.1, count: 8 });

          // Sliding Tug Group (rope + ribbon + all 4 pulling characters!)
          const tugGroup = new THREE.Group();
          const rope = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.14, 0.14, 9.6, 12)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xfbbf24, roughness: 0.6 })),
          );
          rope.rotation.z = Math.PI / 2;
          rope.position.y = 0.78;
          tugGroup.add(rope);

          const ribbon = new THREE.Mesh(
            track(new THREE.BoxGeometry(0.18, 0.72, 0.24)),
            track(new THREE.MeshBasicMaterial({ color: 0xef4444 })),
          );
          ribbon.position.y = 0.65;
          tugGroup.add(ribbon);

          const teamPawns: { pawn: THREE.Group; team: 'A' | 'B'; baseX: number }[] = [];
          teams.teamA.forEach((p, i) => {
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            const x = -2.2 - i * 1.15;
            pawn.scale.setScalar(0.75);
            pawn.position.set(x, 0, i % 2 === 0 ? 0.45 : -0.45);
            pawn.rotation.y = Math.PI / 2;
            tugGroup.add(pawn);
            teamPawns.push({ pawn, team: 'A', baseX: x });
          });
          teams.teamB.forEach((p, i) => {
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            const x = 2.2 + i * 1.15;
            pawn.scale.setScalar(0.75);
            pawn.position.set(x, 0, i % 2 === 0 ? 0.45 : -0.45);
            pawn.rotation.y = -Math.PI / 2;
            tugGroup.add(pawn);
            teamPawns.push({ pawn, team: 'B', baseX: x });
          });
          scene.add(tugGroup);

          const skill = getCpuSkillFactor(cpuDifficulty);
          let elapsed = 0;
          let lastUi = 0;
          let cpuTick = 0.18;

          return {
            onPointerDown: pullHuman,
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, TUG_WAR_TIME - elapsed);

              // CPU teams pull rhythmically
              cpuTick -= dt;
              if (cpuTick <= 0) {
                cpuTick = 0.18 + Math.random() * 0.08;
                const cpuA = teams.teamA.filter((p) => p.id !== humanPlayerId).length;
                const cpuB = teams.teamB.filter((p) => p.id !== humanPlayerId).length;
                const forceA = cpuA * (4.1 * (teams.humanTeam === 'A' ? 0.92 : skill)) * (0.7 + Math.random() * 0.6);
                const forceB = cpuB * (4.1 * (teams.humanTeam === 'B' ? 0.92 : skill)) * (0.7 + Math.random() * 0.6);
                ropeRef.current = Math.max(-100, Math.min(100, ropeRef.current + (forceB - forceA)));
              }

              if (pullFxRef.current) {
                const side = pullFxRef.current;
                pullFxRef.current = null;
                const bx = tugGroup.position.x + (side === 'A' ? -2.4 : 2.4);
                bursts.emit(new THREE.Vector3(bx, 0.5, 0), side === 'A' ? 0xef4444 : 0x3b82f6, 8, 3.6);
                rings.emit(new THREE.Vector3(bx, 0.08, 0), side === 'A' ? 0xfacc15 : 0x38bdf8, 1.8, 0);
                shake.add(0.2);
              }

              const targetX = (ropeRef.current / 100) * 2.85;
              tugGroup.position.x = THREE.MathUtils.lerp(tugGroup.position.x, targetX, 1 - Math.exp(-10 * dt));

              teamPawns.forEach((tp, idx) => {
                tp.pawn.rotation.z =
                  (tp.team === 'A' ? 1 : -1) * (0.14 + Math.abs(Math.sin(elapsed * 9 + idx)) * 0.12);
                tp.pawn.position.y = Math.abs(Math.sin(elapsed * 10 + idx)) * 0.09;
              });
              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.2 + i) * 0.08;
              });

              if (Math.abs(elapsed - lastUi) >= 0.08 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setRopePos(ropeRef.current);
              }

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (Math.abs(ropeRef.current) >= 99 || rem <= 0) {
                finishMatch();
              }
            },
          };
        }}
      />

      {/* Live tug gauge */}
      <div className="relative h-4 w-full max-w-md overflow-hidden rounded-full border-2 border-[#1F2421] bg-[#2563EB]">
        <div
          className="absolute inset-y-0 left-0 bg-[#DC2626] transition-all duration-75"
          style={{ width: `${pctA}%` }}
        />
        <div className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 bg-[#FACC15]" />
      </div>

      {humanPlayerId !== null && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            pullHuman();
          }}
          className={`w-full max-w-md rounded-xl border-2 border-[#1F2421] font-display font-black text-white shadow active:scale-95 touch-none ${
            isMobileMode ? 'py-4 text-xl' : 'py-3 text-base'
          } ${teams.humanTeam === 'B' ? 'bg-[#2563EB]' : 'bg-[#DC2626]'}`}
        >
          {isMobileMode ? '引っ張れ！！（タップ連打！）' : '引っ張れ！！(連打 / Space)'}
        </button>
      )}
    </div>
  );
};

/* =========================================================
 * 2. 2vs2 ペア呼吸！大餅つきリレー (TeamRelayMochiGame)
 * ========================================================= */
const RELAY_MOCHI_TIME = 12.0;

export const TeamRelayMochiGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const teams = useMemo(
    () => makeBalancedTeams(participants, '2v2', humanPlayerId, 0),
    [participants, humanPlayerId],
  );
  const [timeLeft, setTimeLeft] = useState(RELAY_MOCHI_TIME);
  const [gauge, setGauge] = useState(50);
  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);
  const [comboLabel, setComboLabel] = useState('光るゾーンで息を合わせて大連打！');

  const gaugeRef = useRef(50);
  const scoreARef = useRef(0);
  const scoreBRef = useRef(0);
  const comboRef = useRef(0);
  const slamFxRef = useRef<{ team: 'A' | 'B'; perfect: boolean } | null>(null);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  const strikeHuman = () => {
    if (humanPlayerId === null || finishedRef.current || !teams.humanTeam) return;
    const dist = Math.abs(gaugeRef.current - 50);
    const perfect = dist <= 13;
    const ok = dist <= 26;
    const pts = perfect ? 20 + Math.min(20, comboRef.current * 4) : ok ? 10 : 0;
    if (ok) {
      comboRef.current += 1;
      sfx.playSuccess();
      setComboLabel(perfect ? `阿吽の呼吸！+${pts}点（${comboRef.current}コンボ）` : `ナイス！+${pts}点`);
    } else {
      comboRef.current = 0;
      sfx.playMinus();
      setComboLabel('タイミングズレ… コンボリセット！');
    }
    if (teams.humanTeam === 'A') {
      scoreARef.current += pts;
      setScoreA(scoreARef.current);
    } else {
      scoreBRef.current += pts;
      setScoreB(scoreBRef.current);
    }
    slamFxRef.current = { team: teams.humanTeam, perfect };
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
  }, [humanPlayerId, teams.humanTeam]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <TeamVersusHeader
        mode="2v2"
        labelA="紅組 (左臼)"
        labelB="白組 (右臼)"
        teams={teams}
        humanPlayerId={humanPlayerId}
        scoreA={scoreA}
        scoreB={scoreB}
      />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#1F2421] truncate max-w-[300px]">{comboLabel}</span>
      </div>

      <MiniGame3DStage
        ariaLabel="2対2 ペア餅つきリレー"
        skyHex={0xfde68a}
        className="h-56 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 3.8, 8.8);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.0, 0);

          addFestivalLighting(scene, { skyHex: 0xfffbeb, groundHex: 0x78350f, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 84);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();
          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const floor = new THREE.Mesh(
            track(new THREE.BoxGeometry(11.4, 0.35, 5.2)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb45309, roughness: 0.72 })),
          );
          floor.position.y = -0.18;
          scene.add(floor);
          addBuntingBanner(scene, track, maxAniso, { width: 11.4, height: 0.65, y: -0.02, z: 2.6 });
          addBuntingBanner(scene, track, maxAniso, { width: 11.2, height: 1.3, y: 1.0, z: -2.4 });
          const lanterns = addLanternString(scene, track, { width: 10.2, y: 3.55, z: -1.6, count: 7 });

          const makeStation = (x: number, colorHex: number, members: PlayerState[]) => {
            const g = new THREE.Group();
            g.position.set(x, 0, 0);
            const mortar = new THREE.Mesh(
              track(new THREE.CylinderGeometry(1.05, 0.88, 0.88, 20)),
              track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x92400e, roughness: 0.65 })),
            );
            mortar.position.y = 0.44;
            const ring = new THREE.Mesh(
              track(new THREE.TorusGeometry(1.02, 0.06, 8, 28)),
              track(new THREE.MeshBasicMaterial({ color: colorHex })),
            );
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 0.82;
            const mochi = new THREE.Mesh(
              track(new THREE.SphereGeometry(0.76, 18, 12)),
              track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })),
            );
            mochi.scale.set(1.12, 0.52, 1.12);
            mochi.position.y = 0.96;

            const hammer = new THREE.Group();
            hammer.position.set(0.95, 1.45, 0);
            const stick = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 8)),
              track(new THREE.MeshStandardMaterial({ color: 0xd97706 })),
            );
            stick.position.y = 0.55;
            const head = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.28, 0.28, 0.68, 14)),
              track(new THREE.MeshStandardMaterial({ color: colorHex })),
            );
            head.rotation.z = Math.PI / 2;
            head.position.y = 1.15;
            hammer.add(stick, head);

            const pawns = members.map((m, i) => {
              const p = createCharacterPawnGroup(m.characterId, CHARACTERS[m.characterId].color, shadowTex);
              p.scale.setScalar(0.7);
              p.position.set(i === 0 ? -1.45 : 1.45, 0, -0.35);
              g.add(p);
              return p;
            });

            g.add(mortar, ring, mochi, hammer);
            scene.add(g);
            return { x, mochi, hammer, pawns, anim: 0 };
          };

          const stA = makeStation(-2.65, 0xdc2626, teams.teamA);
          const stB = makeStation(2.65, 0x2563eb, teams.teamB);
          const skill = getCpuSkillFactor(cpuDifficulty);
          let elapsed = 0;
          let dir = 1;
          let aiTimer = 0.95;
          let lastUi = 0;

          return {
            onPointerDown: strikeHuman,
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, RELAY_MOCHI_TIME - elapsed);
              const speed = 105 + elapsed * 7;
              gaugeRef.current += dir * speed * dt;
              if (gaugeRef.current >= 98) {
                gaugeRef.current = 98;
                dir = -1;
              } else if (gaugeRef.current <= 2) {
                gaugeRef.current = 2;
                dir = 1;
              }

              aiTimer -= dt;
              if (aiTimer <= 0) {
                aiTimer = 0.95 + Math.random() * 0.4;
                if (teams.humanTeam !== 'A') {
                  const pts = Math.random() < 0.55 * skill ? 20 : 10;
                  scoreARef.current += pts;
                  stA.anim = 1;
                  bursts.emit(new THREE.Vector3(stA.x, 1.15, 0), 0xfacc15, 10, 3.8);
                  rings.emit(new THREE.Vector3(stA.x, 0.95, 0), 0xef4444, 2.0, 0);
                  setScoreA(scoreARef.current);
                }
                if (teams.humanTeam !== 'B') {
                  const pts = Math.random() < 0.55 * skill ? 20 : 10;
                  scoreBRef.current += pts;
                  stB.anim = 1;
                  bursts.emit(new THREE.Vector3(stB.x, 1.15, 0), 0x38bdf8, 10, 3.8);
                  rings.emit(new THREE.Vector3(stB.x, 0.95, 0), 0x2563eb, 2.0, 0);
                  setScoreB(scoreBRef.current);
                }
              }

              if (slamFxRef.current) {
                const { team, perfect } = slamFxRef.current;
                slamFxRef.current = null;
                const st = team === 'A' ? stA : stB;
                st.anim = 1;
                bursts.emit(
                  new THREE.Vector3(st.x, 1.15, 0),
                  perfect ? 0xfacc15 : 0xffffff,
                  perfect ? 22 : 10,
                  perfect ? 5.2 : 3.4,
                );
                rings.emit(
                  new THREE.Vector3(st.x, 0.95, 0),
                  perfect ? 0xfacc15 : team === 'A' ? 0xef4444 : 0x3b82f6,
                  perfect ? 2.8 : 1.9,
                  0,
                );
                shake.add(perfect ? 0.5 : 0.22);
              }

              [stA, stB].forEach((st) => {
                if (st.anim > 0) {
                  st.anim = Math.max(0, st.anim - dt * 4.5);
                  st.hammer.rotation.z = Math.sin(st.anim * Math.PI) * 1.35;
                  st.mochi.scale.set(1.12 + st.anim * 0.35, Math.max(0.28, 0.52 - st.anim * 0.22), 1.12 + st.anim * 0.35);
                  st.pawns.forEach((p) => (p.position.y = Math.sin(st.anim * Math.PI) * 0.28));
                } else {
                  st.hammer.rotation.z = 0;
                  st.mochi.scale.set(1.12, 0.52, 1.12);
                  st.pawns.forEach((p) => (p.position.y = 0));
                }
              });

              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.2 + i) * 0.08;
              });

              if (Math.abs(elapsed - lastUi) >= 0.04 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setGauge(gaugeRef.current);
              }

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0) {
                finishedRef.current = true;
                const out: Record<number, number> = {};
                participants.forEach((p) => {
                  out[p.id] = teams.teamAIds.has(p.id) ? scoreARef.current : scoreBRef.current;
                });
                sfx.playSuccess();
                finishRef.current(out);
              }
            },
          };
        }}
      />

      <div className="relative h-6 w-full max-w-md overflow-hidden rounded-full border-2 border-[#1F2421] bg-[#E2E8F0]">
        <div className="absolute inset-y-0 left-[24%] w-[52%] bg-[#86EFAC]/70" />
        <div className="absolute inset-y-0 left-[37%] w-[26%] bg-[#FACC15]" />
        <div
          className="absolute top-0.5 bottom-0.5 w-3.5 -translate-x-1/2 rounded-full border border-white bg-[#D9381E]"
          style={{ left: `${gauge}%` }}
        />
      </div>

      {humanPlayerId !== null && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            strikeHuman();
          }}
          className={`w-full max-w-md rounded-xl border-2 border-[#1F2421] bg-[#D9381E] font-display font-black text-white shadow active:scale-95 touch-none ${
            isMobileMode ? 'py-4 text-xl' : 'py-3 text-base'
          }`}
        >
          {isMobileMode ? 'ペアと合わせる！（タップ！）' : '息を合わせて叩く！(Space)'}
        </button>
      )}
    </div>
  );
};

/* =========================================================
 * 3. 2vs2 紅白・お宝陣地争奪 (TeamCoinScrambleGame)
 * ========================================================= */
const SCRAMBLE_TIME = 14.0;

export const TeamCoinScrambleGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const teams = useMemo(
    () => makeBalancedTeams(participants, '2v2', humanPlayerId, 0),
    [participants, humanPlayerId],
  );
  const [timeLeft, setTimeLeft] = useState(SCRAMBLE_TIME);
  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);
  const scoreARef = useRef(0);
  const scoreBRef = useRef(0);
  const moveRef = useRef({ x: 0, z: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const down = (e: KeyboardEvent) => keysRef.current.add(e.code);
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const setPad = (x: number, z: number) => {
    moveRef.current = { x, z };
  };

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <TeamVersusHeader
        mode="2v2"
        labelA="紅組チーム"
        labelB="白組チーム"
        teams={teams}
        humanPlayerId={humanPlayerId}
        scoreA={scoreA}
        scoreB={scoreB}
      />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#475569]">黄金小判(+10)と達磨(+25)を奪い合え！</span>
      </div>

      <MiniGame3DStage
        ariaLabel="2対2 お宝陣地争奪バトル"
        skyHex={0x1e1b4b}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 7.6, 8.2);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0, 0.2);

          addFestivalLighting(scene, { skyHex: 0xc7d2fe, groundHex: 0x1e293b, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 84);
          const rings = createRingPool(scene, track, 16);
          const shake = createCameraShake();
          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const arena = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.6, 0.35, 7.2)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x334155, roughness: 0.7 })),
          );
          arena.position.y = -0.18;
          scene.add(arena);

          addBuntingBanner(scene, track, maxAniso, { width: 10.6, height: 0.55, y: -0.02, z: 3.62 });
          const lanterns = addLanternString(scene, track, { width: 10.2, y: 3.2, z: -3.2, count: 8 });

          const actors = participants.map((p, idx) => {
            const team: 'A' | 'B' = teams.teamAIds.has(p.id) ? 'A' : 'B';
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.68);
            const sx = team === 'A' ? -2.6 : 2.6;
            const sz = idx < 2 ? -1.4 : 1.4;
            pawn.position.set(sx, 0, sz);
            const teamRing = new THREE.Mesh(
              track(new THREE.RingGeometry(0.55, 0.74, 20)),
              track(new THREE.MeshBasicMaterial({ color: team === 'A' ? 0xef4444 : 0x3b82f6, side: THREE.DoubleSide })),
            );
            teamRing.rotation.x = -Math.PI / 2;
            teamRing.position.y = 0.04;
            pawn.add(teamRing);
            scene.add(pawn);
            const speedVar = 0.86 + (idx % 4) * 0.09;
            const homeX = (idx % 2 === 0 ? -1 : 1) * 2.1;
            const homeZ = (idx < 2 ? -1 : 1) * 1.1;
            return { id: p.id, team, pawn, vx: 0, vz: 0, targetIdx: idx, speedVar, homeX, homeZ };
          });

          const coinGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14));
          const coinMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.45, metalness: 0.6 }));
          const gemGeo = track(new THREE.OctahedronGeometry(0.38, 0));
          const gemMat = track(new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xbe123c, emissiveIntensity: 0.55 }));

          const coins: { mesh: THREE.Mesh; big: boolean; x: number; z: number }[] = [];
          const spawnCoin = () => {
            const big = Math.random() < 0.22;
            const x = (Math.random() - 0.5) * 8.4;
            const z = (Math.random() - 0.5) * 5.2;
            const mesh = new THREE.Mesh(big ? gemGeo : coinGeo, big ? gemMat : coinMat);
            if (!big) mesh.rotation.x = Math.PI / 2;
            mesh.position.set(x, 0.42, z);
            scene.add(mesh);
            coins.push({ mesh, big, x, z });
          };
          for (let i = 0; i < 8; i++) spawnCoin();

          const skill = getCpuSkillFactor(cpuDifficulty);
          let elapsed = 0;
          let lastUi = 0;

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, SCRAMBLE_TIME - elapsed);
              const claimedCoins = new Set<number>();

              actors.forEach((a) => {
                let dx = 0;
                let dz = 0;
                if (a.id === humanPlayerId) {
                  dx += moveRef.current.x;
                  dz += moveRef.current.z;
                  if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) dx -= 1;
                  if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) dx += 1;
                  if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) dz -= 1;
                  if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) dz += 1;
                } else if (coins.length > 0) {
                  let bestIdx = 0;
                  let bestD = Infinity;
                  for (let ci = 0; ci < coins.length; ci++) {
                    const c = coins[ci];
                    const dist = Math.hypot(c.x - a.pawn.position.x, c.z - a.pawn.position.z);
                    const homePenalty = Math.hypot(c.x - a.homeX, c.z - a.homeZ) * 0.22;
                    const claimPenalty = claimedCoins.has(ci) ? 4.8 : 0;
                    const scoreDist = (dist + homePenalty + claimPenalty) * (c.big ? 0.72 : 1);
                    if (scoreDist < bestD) {
                      bestD = scoreDist;
                      bestIdx = ci;
                    }
                  }
                  claimedCoins.add(bestIdx);
                  const best = coins[bestIdx];
                  dx = best.x - a.pawn.position.x;
                  dz = best.z - a.pawn.position.z;
                }

                // Pairwise separation force so pawns never stack on top of each other
                let sepX = 0;
                let sepZ = 0;
                for (const other of actors) {
                  if (other === a) continue;
                  const ox = a.pawn.position.x - other.pawn.position.x;
                  const oz = a.pawn.position.z - other.pawn.position.z;
                  const od = Math.hypot(ox, oz);
                  if (od < 1.35 && od > 0.001) {
                    const push = ((1.35 - od) / 1.35) * 3.8;
                    sepX += (ox / od) * push;
                    sepZ += (oz / od) * push;
                  }
                }

                const len = Math.hypot(dx, dz);
                const spd = a.id === humanPlayerId ? 4.8 : 3.35 * skill * a.speedVar;
                let mx = 0;
                let mz = 0;
                if (len > 0.05) {
                  mx = (dx / len) * spd;
                  mz = (dz / len) * spd;
                }
                const fx = mx + (a.id === humanPlayerId ? sepX * 0.25 : sepX);
                const fz = mz + (a.id === humanPlayerId ? sepZ * 0.25 : sepZ);
                if (Math.hypot(fx, fz) > 0.05) {
                  a.pawn.position.x = Math.max(-4.6, Math.min(4.6, a.pawn.position.x + fx * dt));
                  a.pawn.position.z = Math.max(-2.9, Math.min(2.9, a.pawn.position.z + fz * dt));
                  a.pawn.rotation.y = Math.atan2(fx, fz);
                }
                a.pawn.position.y = Math.abs(Math.sin(elapsed * 8 + a.id)) * 0.1;
              });

              for (let i = coins.length - 1; i >= 0; i--) {
                const c = coins[i];
                c.mesh.rotation.y += dt * 3.5;
                c.mesh.position.y = 0.42 + Math.sin(elapsed * 4 + i) * 0.1;
                const taker = actors.find((a) => Math.hypot(a.pawn.position.x - c.x, a.pawn.position.z - c.z) < 0.78);
                if (taker) {
                  const pts = c.big ? 25 : 10;
                  if (taker.team === 'A') scoreARef.current += pts;
                  else scoreBRef.current += pts;
                  bursts.emit(c.mesh.position, c.big ? 0xf43f5e : 0xfacc15, c.big ? 18 : 10, 4.2);
                  rings.emit(c.mesh.position, taker.team === 'A' ? 0xef4444 : 0x3b82f6, c.big ? 2.4 : 1.6, -0.35);
                  if (taker.id === humanPlayerId) {
                    sfx.playSuccess();
                    if (c.big) shake.add(0.35);
                  }
                  scene.remove(c.mesh);
                  coins.splice(i, 1);
                  spawnCoin();
                }
              }

              lanterns.forEach((l, i) => (l.rotation.z = Math.sin(elapsed * 2 + i) * 0.08));
              if (Math.abs(elapsed - lastUi) >= 0.08 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setScoreA(scoreARef.current);
                setScoreB(scoreBRef.current);
              }
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0) {
                finishedRef.current = true;
                const out: Record<number, number> = {};
                participants.forEach((p) => {
                  out[p.id] = teams.teamAIds.has(p.id) ? scoreARef.current : scoreBRef.current;
                });
                sfx.playSuccess();
                finishRef.current(out);
              }
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        <div className={`grid grid-cols-3 gap-1.5 w-full max-w-[240px] touch-none select-none ${isMobileMode ? 'scale-105 my-1' : ''}`}>
          <div />
          <button
            type="button"
            onPointerDown={() => setPad(0, -1)}
            onPointerUp={() => setPad(0, 0)}
            onPointerLeave={() => setPad(0, 0)}
            className="rounded-lg border-2 border-[#1F2421] bg-white py-2.5 text-sm font-black shadow-sm active:bg-[#FEF08A] touch-none"
          >
            ▲
          </button>
          <div />
          <button
            type="button"
            onPointerDown={() => setPad(-1, 0)}
            onPointerUp={() => setPad(0, 0)}
            onPointerLeave={() => setPad(0, 0)}
            className="rounded-lg border-2 border-[#1F2421] bg-white py-2.5 text-sm font-black shadow-sm active:bg-[#FEF08A] touch-none"
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={() => setPad(0, 1)}
            onPointerUp={() => setPad(0, 0)}
            onPointerLeave={() => setPad(0, 0)}
            className="rounded-lg border-2 border-[#1F2421] bg-white py-2.5 text-sm font-black shadow-sm active:bg-[#FEF08A] touch-none"
          >
            ▼
          </button>
          <button
            type="button"
            onPointerDown={() => setPad(1, 0)}
            onPointerUp={() => setPad(0, 0)}
            onPointerLeave={() => setPad(0, 0)}
            className="rounded-lg border-2 border-[#1F2421] bg-white py-2.5 text-sm font-black shadow-sm active:bg-[#FEF08A] touch-none"
          >
            ▶
          </button>
        </div>
      )}
    </div>
  );
};

/* =========================================================
 * 4. 1vs3 殿様大砲！回避サバイバル (BossCannonDodgeGame)
 * ========================================================= */
const CANNON_TIME = 13.0;
const CANNON_LANES = [-2.4, 0, 2.4];

export const BossCannonDodgeGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const bossSeed = useMemo(() => Math.floor(Math.random() * Math.max(1, participants.length)), [participants.length]);
  const teams = useMemo(
    () => makeBalancedTeams(participants, '1v3', humanPlayerId, bossSeed),
    [participants, humanPlayerId, bossSeed],
  );
  const isHumanBoss = teams.humanTeam === 'A';
  const [timeLeft, setTimeLeft] = useState(CANNON_TIME);
  const [scoreA, setScoreA] = useState(0); // Boss hits
  const [scoreB, setScoreB] = useState(0); // Survivors intact
  const bossFireRef = useRef<number | null>(null);
  const runnerLaneRef = useRef<number>(1);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isHumanBoss) {
        if (e.code === 'ArrowLeft' || e.code === 'Digit1') bossFireRef.current = 0;
        if (e.code === 'ArrowDown' || e.code === 'Digit2') bossFireRef.current = 1;
        if (e.code === 'ArrowRight' || e.code === 'Digit3') bossFireRef.current = 2;
      } else {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') runnerLaneRef.current = Math.max(0, runnerLaneRef.current - 1);
        if (e.code === 'ArrowRight' || e.code === 'KeyD') runnerLaneRef.current = Math.min(2, runnerLaneRef.current + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHumanBoss]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <TeamVersusHeader
        mode="1v3"
        labelA="殿様大砲 (1)"
        labelB="逃げ手組 (3)"
        teams={teams}
        humanPlayerId={humanPlayerId}
        scoreA={scoreA}
        scoreB={scoreB}
      />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#475569]">
          {isHumanBoss ? 'あなたは殿様！3つのレーンに大砲を撃ち込め！' : 'あなたは逃げ手！大砲レーンから左右に避けろ！'}
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="1対3 殿様大砲回避サバイバル"
        skyHex={0x312e81}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 5.2, 8.8);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.4, -0.3);

          addFestivalLighting(scene, { skyHex: 0xc7d2fe, groundHex: 0x312e81, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 84);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();
          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          // Bridge deck with 3 glowing lane stripes
          const bridge = new THREE.Mesh(
            track(new THREE.BoxGeometry(8.6, 0.35, 7.6)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x92400e, roughness: 0.72 })),
          );
          bridge.position.y = -0.18;
          scene.add(bridge);

          CANNON_LANES.forEach((lx) => {
            const lane = new THREE.Mesh(
              track(new THREE.BoxGeometry(1.7, 0.04, 7.2)),
              track(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 })),
            );
            lane.position.set(lx, 0.01, 0);
            scene.add(lane);
          });

          addBuntingBanner(scene, track, maxAniso, { width: 8.6, height: 0.55, y: -0.02, z: 3.82 });
          const lanterns = addLanternString(scene, track, { width: 9.8, y: 3.5, z: -3.6, count: 7 });

          // Boss & cannon at far end
          const bossPawn = teams.teamA[0];
          const bossGroup = new THREE.Group();
          bossGroup.position.set(0, 0, -3.2);
          if (bossPawn) {
            const bp = createCharacterPawnGroup(bossPawn.characterId, CHARACTERS[bossPawn.characterId].color, shadowTex);
            bp.scale.setScalar(0.82);
            bp.position.y = 0.25;
            bossGroup.add(bp);
          }
          const cannon = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.32, 0.42, 1.35, 16)),
            track(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.3 })),
          );
          cannon.rotation.x = Math.PI / 2;
          cannon.position.set(0, 0.65, 0.7);
          bossGroup.add(cannon);
          scene.add(bossGroup);

          const runners = teams.teamB.map((p, idx) => {
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.68);
            const lane = idx % 3;
            const baseZ = 1.25 + idx * 0.58;
            const xOff = (idx - 1) * 0.24;
            pawn.position.set(CANNON_LANES[lane] + xOff, 0, baseZ);
            scene.add(pawn);
            return {
              id: p.id,
              pawn,
              lane,
              baseZ,
              xOff,
              lerpRate: 9.5 + idx * 2.2,
              aiTimer: 0.45 + idx * 0.22 + Math.random() * 0.3,
              aliveHits: 0,
            };
          });

          const ballGeo = track(new THREE.SphereGeometry(0.45, 14, 12));
          const ballMat = track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xf97316, emissiveIntensity: 0.75 }));
          const balls: { mesh: THREE.Mesh; lane: number; z: number }[] = [];

          let bossHits = 0;
          let runnerPts = 0;
          let fireCooldown = 0;
          let aiFireTimer = 0.85;
          let elapsed = 0;
          let lastUi = 0;
          const skill = getCpuSkillFactor(cpuDifficulty);

          const fireLane = (lane: number) => {
            if (fireCooldown > 0) return;
            fireCooldown = isHumanBoss ? 0.58 : 0.82 / skill;
            bossGroup.position.x = CANNON_LANES[lane];
            const mesh = new THREE.Mesh(ballGeo, ballMat);
            mesh.position.set(CANNON_LANES[lane], 0.65, -2.35);
            scene.add(mesh);
            balls.push({ mesh, lane, z: -2.35 });
            bursts.emit(new THREE.Vector3(CANNON_LANES[lane], 0.7, -2.1), 0xf97316, 12, 4.2);
            rings.emit(new THREE.Vector3(CANNON_LANES[lane], 0.08, -2.2), 0xfacc15, 1.6, 0);
            sfx.playClick();
          };

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, CANNON_TIME - elapsed);
              if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);

              if (isHumanBoss) {
                if (bossFireRef.current !== null) {
                  fireLane(bossFireRef.current);
                  bossFireRef.current = null;
                }
              } else {
                aiFireTimer -= dt;
                if (aiFireTimer <= 0) {
                  aiFireTimer = 0.78 + Math.random() * 0.45;
                  fireLane(Math.floor(Math.random() * 3));
                }
              }

              const occupiedLanes = new Set<number>();
              runners.forEach((r) => {
                if (r.id === humanPlayerId && !isHumanBoss) {
                  r.lane = runnerLaneRef.current;
                  occupiedLanes.add(r.lane);
                } else {
                  r.aiTimer -= dt;
                  if (r.aiTimer <= 0) {
                    const danger = balls.some((b) => b.lane === r.lane && b.z < 2.2 && b.z > -1.8);
                    const otherTaken = occupiedLanes.has(r.lane);
                    if (danger || otherTaken) {
                      const safe = [0, 1, 2].filter((l) => !balls.some((b) => b.lane === l && b.z < 2.1));
                      const safeUnoccupied = safe.filter((l) => !occupiedLanes.has(l));
                      const pool = safeUnoccupied.length > 0 ? safeUnoccupied : safe.length > 0 ? safe : [0, 1, 2];
                      r.lane = pool[Math.floor(Math.random() * pool.length)] ?? r.lane;
                    } else if (Math.random() < 0.3) {
                      const freeLanes = [0, 1, 2].filter((l) => !occupiedLanes.has(l));
                      if (freeLanes.length > 0) {
                        r.lane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
                      }
                    }
                    r.aiTimer = 0.4 + Math.random() * 0.42;
                  }
                  occupiedLanes.add(r.lane);
                }
                const targetX = CANNON_LANES[r.lane] + r.xOff;
                r.pawn.position.x = THREE.MathUtils.lerp(r.pawn.position.x, targetX, 1 - Math.exp(-r.lerpRate * dt));
                r.pawn.position.z = r.baseZ;
                r.pawn.position.y = Math.abs(Math.sin(elapsed * 7 + r.id)) * 0.08;
              });

              for (let i = balls.length - 1; i >= 0; i--) {
                const b = balls[i];
                b.z += (7.6 + elapsed * 0.25) * dt;
                b.mesh.position.z = b.z;
                b.mesh.rotation.x += dt * 8;

                if (b.z > 1.3 && b.z < 2.2) {
                  const victims = runners.filter((r) => r.lane === b.lane && Math.abs(r.pawn.position.x - CANNON_LANES[b.lane]) < 0.72);
                  if (victims.length > 0) {
                    bossHits += victims.length * 25;
                    bursts.emit(b.mesh.position, 0xef4444, 18, 5.2);
                    rings.emit(b.mesh.position, 0xf97316, 2.8, -0.5);
                    shake.add(0.65);
                    sfx.playMinus();
                    scene.remove(b.mesh);
                    balls.splice(i, 1);
                    continue;
                  }
                }
                if (b.z > 3.6) {
                  runnerPts += 12;
                  bursts.emit(b.mesh.position, 0x38bdf8, 6, 3.0);
                  scene.remove(b.mesh);
                  balls.splice(i, 1);
                }
              }

              lanterns.forEach((l, i) => (l.rotation.z = Math.sin(elapsed * 2 + i) * 0.08));
              if (Math.abs(elapsed - lastUi) >= 0.08 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setScoreA(bossHits);
                setScoreB(runnerPts);
              }

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0) {
                finishedRef.current = true;
                const out: Record<number, number> = {};
                participants.forEach((p) => {
                  out[p.id] = teams.teamAIds.has(p.id) ? bossHits : runnerPts;
                });
                sfx.playSuccess();
                finishRef.current(out);
              }
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        <div className="grid grid-cols-3 gap-2 w-full max-w-md touch-none select-none">
          {isHumanBoss ? (
            <>
              <button
                type="button"
                onPointerDown={() => (bossFireRef.current = 0)}
                className={`rounded-xl bg-[#DC2626] font-display font-black text-white shadow active:scale-95 touch-none ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-sm'}`}
              >
                左レーン発射
              </button>
              <button
                type="button"
                onPointerDown={() => (bossFireRef.current = 1)}
                className={`rounded-xl bg-[#DC2626] font-display font-black text-white shadow active:scale-95 touch-none ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-sm'}`}
              >
                中央発射
              </button>
              <button
                type="button"
                onPointerDown={() => (bossFireRef.current = 2)}
                className={`rounded-xl bg-[#DC2626] font-display font-black text-white shadow active:scale-95 touch-none ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-sm'}`}
              >
                右レーン発射
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onPointerDown={() => (runnerLaneRef.current = 0)}
                className={`rounded-xl bg-[#2563EB] font-display font-black text-white shadow active:scale-95 touch-none ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-sm'}`}
              >
                ◀ 左へ
              </button>
              <button
                type="button"
                onPointerDown={() => (runnerLaneRef.current = 1)}
                className={`rounded-xl bg-[#2563EB] font-display font-black text-white shadow active:scale-95 touch-none ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-sm'}`}
              >
                ● 中央
              </button>
              <button
                type="button"
                onPointerDown={() => (runnerLaneRef.current = 2)}
                className={`rounded-xl bg-[#2563EB] font-display font-black text-white shadow active:scale-95 touch-none ${isMobileMode ? 'py-4 text-lg' : 'py-3 text-sm'}`}
              >
                右へ ▶
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

/* =========================================================
 * 5. 1vs3 暗闇の提灯ハンター (BossSpotlightHuntGame)
 * ========================================================= */
const SPOTLIGHT_TIME = 13.0;

export const BossSpotlightHuntGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const bossSeed = useMemo(() => Math.floor(Math.random() * Math.max(1, participants.length)), [participants.length]);
  const teams = useMemo(
    () => makeBalancedTeams(participants, '1v3', humanPlayerId, bossSeed),
    [participants, humanPlayerId, bossSeed],
  );
  const isHumanHunter = teams.humanTeam === 'A';
  const [timeLeft, setTimeLeft] = useState(SPOTLIGHT_TIME);
  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);
  const moveRef = useRef({ x: 0, z: 0 });
  const flashReqRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keysRef.current.add(e.code);
      if ((e.code === 'Space' || e.code === 'Enter') && isHumanHunter && !e.repeat) {
        e.preventDefault();
        flashReqRef.current = true;
      }
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [isHumanHunter]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <TeamVersusHeader
        mode="1v3"
        labelA="提灯ハンター (1)"
        labelB="隠れ忍組 (3)"
        teams={teams}
        humanPlayerId={humanPlayerId}
        scoreA={scoreA}
        scoreB={scoreB}
      />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#475569]">
          {isHumanHunter ? '光の輪を動かして「フラッシュ！」で忍を照らし出せ！' : '提灯の光から逃げ続けて最後まで隠れ抜け！'}
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="1対3 暗闇の提灯ハンター"
        skyHex={0x020617}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 7.8, 7.8);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0, 0);

          addFestivalLighting(scene, { skyHex: 0x334155, groundHex: 0x0f172a, keyIntensity: 0.72 });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();
          const shadowTex = track(createContactShadowTexture());

          const ground = new THREE.Mesh(
            track(new THREE.BoxGeometry(10.8, 0.35, 7.2)),
            track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })),
          );
          ground.position.y = -0.18;
          scene.add(ground);

          addBuntingBanner(scene, track, maxAniso, { width: 10.8, height: 0.5, y: 0.0, z: 3.6 });
          addLanternString(scene, track, { width: 10.2, y: 3.3, z: -3.2, count: 6 });

          // Glowing golden spotlight beam & ground disc controlled by Hunter
          const spotDisc = new THREE.Mesh(
            track(new THREE.CircleGeometry(1.45, 28)),
            track(new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.38, side: THREE.DoubleSide })),
          );
          spotDisc.rotation.x = -Math.PI / 2;
          spotDisc.position.set(0, 0.05, 0);
          scene.add(spotDisc);

          const spotCone = new THREE.Mesh(
            track(new THREE.ConeGeometry(1.45, 3.8, 22, 1, true)),
            track(new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.14, side: THREE.DoubleSide })),
          );
          spotCone.position.set(0, 1.9, 0);
          scene.add(spotCone);

          const spotLight = new THREE.PointLight(0xfef08a, 3.5, 6);
          spotLight.position.set(0, 2.2, 0);
          scene.add(spotLight);

          // Hunter (Boss) 3D character pawn visibly holding a glowing lantern at north edge
          const hunterMember = teams.teamA[0];
          const hunterGroup = new THREE.Group();
          hunterGroup.position.set(0, 0, -3.15);
          if (hunterMember) {
            const hp = createCharacterPawnGroup(hunterMember.characterId, CHARACTERS[hunterMember.characterId].color, shadowTex);
            hp.scale.setScalar(0.84);
            hunterGroup.add(hp);
          }
          const heldLantern = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.22, 12, 10)),
            track(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.4 })),
          );
          heldLantern.position.set(0.45, 0.95, 0.55);
          hunterGroup.add(heldLantern);
          scene.add(hunterGroup);

          const runnerAnchors: [number, number][] = [
            [-2.8, -1.3],
            [2.8, -1.0],
            [0.0, 1.85],
          ];
          const runners = teams.teamB.map((p, idx) => {
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.72);
            const [ax, az] = runnerAnchors[idx % runnerAnchors.length];
            pawn.position.set(ax, 0, az);
            if (p.id === humanPlayerId && !isHumanHunter) {
              const marker = new THREE.Mesh(
                track(new THREE.RingGeometry(0.56, 0.72, 24)),
                track(new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })),
              );
              marker.rotation.x = -Math.PI / 2;
              marker.position.y = 0.04;
              pawn.add(marker);
            }
            scene.add(pawn);
            const ang = idx * 2.1 + 0.6;
            const spd = 2.0 + idx * 0.45;
            return {
              id: p.id,
              pawn,
              vx: Math.cos(ang) * spd,
              vz: Math.sin(ang) * spd,
              anchorX: ax,
              anchorZ: az,
              speedVar: 0.88 + idx * 0.14,
              phase: idx * 2.3,
              cooldown: 0,
            };
          });

          const skill = getCpuSkillFactor(cpuDifficulty);
          let hunterPts = 0;
          let survivorPts = 0;
          let flashCd = 0;
          let elapsed = 0;
          let lastUi = 0;

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, SPOTLIGHT_TIME - elapsed);
              if (flashCd > 0) flashCd = Math.max(0, flashCd - dt);

              let hx = spotDisc.position.x;
              let hz = spotDisc.position.z;
              if (isHumanHunter) {
                let dx = moveRef.current.x;
                let dz = moveRef.current.z;
                if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) dx -= 1;
                if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) dx += 1;
                if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) dz -= 1;
                if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) dz += 1;
                const len = Math.hypot(dx, dz);
                if (len > 0.05) {
                  hx = Math.max(-4.2, Math.min(4.2, hx + (dx / len) * 5.2 * dt));
                  hz = Math.max(-2.6, Math.min(2.6, hz + (dz / len) * 5.2 * dt));
                }
              } else {
                const target = runners[Math.floor(elapsed * 0.45) % runners.length];
                if (target) {
                  const dx = target.pawn.position.x - hx;
                  const dz = target.pawn.position.z - hz;
                  const d = Math.hypot(dx, dz);
                  if (d > 0.1) {
                    hx += (dx / d) * 3.1 * skill * dt;
                    hz += (dz / d) * 3.1 * skill * dt;
                  }
                  if (d < 1.25 && flashCd <= 0) flashReqRef.current = true;
                }
              }
              spotDisc.position.set(hx, 0.05, hz);
              spotCone.position.set(hx, 1.9, hz);
              spotLight.position.set(hx, 2.2, hz);
              hunterGroup.position.x = THREE.MathUtils.lerp(hunterGroup.position.x, hx * 0.82, 1 - Math.exp(-8 * dt));
              hunterGroup.rotation.y = Math.atan2(hx - hunterGroup.position.x, hz - hunterGroup.position.z);
              hunterGroup.position.y = Math.abs(Math.sin(elapsed * 4.5)) * 0.08;

              if (flashReqRef.current && flashCd <= 0) {
                flashReqRef.current = false;
                flashCd = 0.7;
                rings.emit(new THREE.Vector3(hx, 0.12, hz), 0xfacc15, 3.8, 0);
                bursts.emit(new THREE.Vector3(hx, 0.6, hz), 0xfef08a, 18, 5.0);
                shake.add(0.45);
                let caught = 0;
                runners.forEach((r) => {
                  if (r.cooldown <= 0 && Math.hypot(r.pawn.position.x - hx, r.pawn.position.z - hz) < 1.6) {
                    caught += 1;
                    r.cooldown = 1.1;
                    hunterPts += 35;
                    bursts.emit(r.pawn.position, 0xef4444, 16, 4.5);
                  }
                });
                if (caught > 0) sfx.playSuccess();
                else sfx.playClick();
              }

              runners.forEach((r) => {
                if (r.cooldown > 0) r.cooldown = Math.max(0, r.cooldown - dt);
                if (r.id === humanPlayerId && !isHumanHunter) {
                  let dx = moveRef.current.x;
                  let dz = moveRef.current.z;
                  if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) dx -= 1;
                  if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) dx += 1;
                  if (keysRef.current.has('ArrowUp') || keysRef.current.has('KeyW')) dz -= 1;
                  if (keysRef.current.has('ArrowDown') || keysRef.current.has('KeyS')) dz += 1;
                  const len = Math.hypot(dx, dz);
                  if (len > 0.05) {
                    r.pawn.position.x = Math.max(-4.5, Math.min(4.5, r.pawn.position.x + (dx / len) * 4.4 * dt));
                    r.pawn.position.z = Math.max(-2.9, Math.min(2.9, r.pawn.position.z + (dz / len) * 4.4 * dt));
                    r.pawn.rotation.y = Math.atan2(dx, dz);
                  }
                } else {
                  const awayX = r.pawn.position.x - hx;
                  const awayZ = r.pawn.position.z - hz;
                  const d = Math.hypot(awayX, awayZ);
                  const tx = r.anchorX + Math.cos(elapsed * 0.75 + r.phase) * 1.4;
                  const tz = r.anchorZ + Math.sin(elapsed * 0.92 + r.phase) * 1.0;
                  let desiredVx = (tx - r.pawn.position.x) * 1.4;
                  let desiredVz = (tz - r.pawn.position.z) * 1.4;
                  if (d < 2.8 && d > 0.05) {
                    desiredVx += (awayX / d) * 3.8 * r.speedVar;
                    desiredVz += (awayZ / d) * 3.8 * r.speedVar;
                  }
                  // Strong pairwise separation so runners never overlap
                  for (const other of runners) {
                    if (other === r) continue;
                    const ox = r.pawn.position.x - other.pawn.position.x;
                    const oz = r.pawn.position.z - other.pawn.position.z;
                    const od = Math.hypot(ox, oz);
                    if (od < 1.6 && od > 0.001) {
                      const push = ((1.6 - od) / 1.6) * 4.5;
                      desiredVx += (ox / od) * push;
                      desiredVz += (oz / od) * push;
                    }
                  }
                  r.vx = THREE.MathUtils.lerp(r.vx, desiredVx, 1 - Math.exp(-5 * dt));
                  r.vz = THREE.MathUtils.lerp(r.vz, desiredVz, 1 - Math.exp(-5 * dt));
                  r.pawn.position.x = Math.max(-4.5, Math.min(4.5, r.pawn.position.x + r.vx * dt));
                  r.pawn.position.z = Math.max(-2.9, Math.min(2.9, r.pawn.position.z + r.vz * dt));
                  if (Math.hypot(r.vx, r.vz) > 0.1) {
                    r.pawn.rotation.y = Math.atan2(r.vx, r.vz);
                  }
                }
                const lit = Math.hypot(r.pawn.position.x - hx, r.pawn.position.z - hz) < 1.7;
                r.pawn.visible = lit || r.id === humanPlayerId || r.cooldown > 0;
              });

              survivorPts = Math.round(elapsed * 8);
              if (Math.abs(elapsed - lastUi) >= 0.08 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setScoreA(hunterPts);
                setScoreB(survivorPts);
              }
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0) {
                finishedRef.current = true;
                const out: Record<number, number> = {};
                participants.forEach((p) => {
                  out[p.id] = teams.teamAIds.has(p.id) ? hunterPts : survivorPts;
                });
                sfx.playSuccess();
                finishRef.current(out);
              }
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        <div className="flex items-center justify-center gap-4 w-full touch-none select-none">
          <div className="grid grid-cols-3 gap-1 w-[165px]">
            <div />
            <button type="button" onPointerDown={() => (moveRef.current = { x: 0, z: -1 })} onPointerUp={() => (moveRef.current = { x: 0, z: 0 })} onPointerLeave={() => (moveRef.current = { x: 0, z: 0 })} className="rounded-lg border-2 border-[#1F2421] bg-white py-2 text-xs font-black touch-none">▲</button>
            <div />
            <button type="button" onPointerDown={() => (moveRef.current = { x: -1, z: 0 })} onPointerUp={() => (moveRef.current = { x: 0, z: 0 })} onPointerLeave={() => (moveRef.current = { x: 0, z: 0 })} className="rounded-lg border-2 border-[#1F2421] bg-white py-2 text-xs font-black touch-none">◀</button>
            <button type="button" onPointerDown={() => (moveRef.current = { x: 0, z: 1 })} onPointerUp={() => (moveRef.current = { x: 0, z: 0 })} onPointerLeave={() => (moveRef.current = { x: 0, z: 0 })} className="rounded-lg border-2 border-[#1F2421] bg-white py-2 text-xs font-black touch-none">▼</button>
            <button type="button" onPointerDown={() => (moveRef.current = { x: 1, z: 0 })} onPointerUp={() => (moveRef.current = { x: 0, z: 0 })} onPointerLeave={() => (moveRef.current = { x: 0, z: 0 })} className="rounded-lg border-2 border-[#1F2421] bg-white py-2 text-xs font-black touch-none">▶</button>
          </div>
          {isHumanHunter && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                flashReqRef.current = true;
              }}
              className={`rounded-xl border-2 border-[#1F2421] bg-[#FACC15] px-5 font-display font-black text-[#1F2421] shadow active:scale-95 touch-none ${
                isMobileMode ? 'py-5 text-base' : 'py-4 text-sm'
              }`}
            >
              フラッシュ！
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/* =========================================================
 * 6. 1vs3 鬼だるまさんがころんだ！ (BossDrumFreezeGame)
 * ========================================================= */
const FREEZE_TIME = 14.0;

export const BossDrumFreezeGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const bossSeed = useMemo(() => Math.floor(Math.random() * Math.max(1, participants.length)), [participants.length]);
  const teams = useMemo(
    () => makeBalancedTeams(participants, '1v3', humanPlayerId, bossSeed),
    [participants, humanPlayerId, bossSeed],
  );
  const isHumanBoss = teams.humanTeam === 'A';
  const [timeLeft, setTimeLeft] = useState(FREEZE_TIME);
  const [looking, setLooking] = useState(false);
  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);

  const lookingRef = useRef(false);
  const runnerPressRef = useRef(false);
  const toggleLookRef = useRef(false);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (isHumanBoss && !e.repeat) toggleLookRef.current = true;
        else runnerPressRef.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') runnerPressRef.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [isHumanBoss]);

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <TeamVersusHeader
        mode="1v3"
        labelA="鬼だるま (1)"
        labelB="駆け抜け組 (3)"
        teams={teams}
        humanPlayerId={humanPlayerId}
        scoreA={scoreA}
        scoreB={scoreB}
      />
      <div className="flex items-center justify-between w-full text-xs font-bold">
        <span className="font-num text-[#D9381E]">残り {timeLeft.toFixed(1)}s</span>
        <span className={looking ? 'text-[#DC2626] font-black' : 'text-[#15803D] font-black'}>
          {looking ? '鬼が振り向いた！止まれ！！' : '青信号！今のうちに前進だ！'}
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="1対3 鬼だるまさんがころんだ"
        skyHex={looking ? 0xfecaca : 0xfde68a}
        className="h-60 sm:h-64 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 4.4, 8.8);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 1.0, -0.8);

          addFestivalLighting(scene, { skyHex: 0xfffbeb, groundHex: 0x7c2d12, keyIntensity: 1.4, warm: true });
          const bursts = createBurstPool(scene, track, 72);
          const rings = createRingPool(scene, track, 14);
          const shake = createCameraShake();
          const woodTex = track(createWoodBoardTexture(maxAniso));
          const darumaTex = track(createDarumaFaceTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const trackFloor = new THREE.Mesh(
            track(new THREE.BoxGeometry(9.6, 0.35, 9.2)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xd6d3d1, roughness: 0.78 })),
          );
          trackFloor.position.y = -0.18;
          scene.add(trackFloor);

          // Red torii goal line
          const toriiMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
          [-2.8, 2.8].forEach((tx) => {
            const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 10)), toriiMat);
            p.position.set(tx, 1.8, -3.2);
            scene.add(p);
          });
          const bar = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 0.34, 0.36)), toriiMat);
          bar.position.set(0, 3.45, -3.2);
          scene.add(bar);

          const lanterns = addLanternString(scene, track, { width: 9.2, y: 2.95, z: -2.9, count: 6 });

          // Giant Oni Daruma rotating between away (green) and facing (red)
          const oni = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.92, 20, 16)),
            track(new THREE.MeshStandardMaterial({ map: darumaTex, roughness: 0.38 })),
          );
          oni.position.set(0, 1.0, -3.25);
          oni.rotation.y = Math.PI;
          scene.add(oni);

          const runners = teams.teamB.map((p, idx) => {
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.68);
            const x = teams.teamB.length === 1 ? 0 : -2.2 + (idx * 4.4) / Math.max(1, teams.teamB.length - 1);
            pawn.position.set(x, 0, 2.9);
            scene.add(pawn);
            return { id: p.id, pawn, progress: 0, stunned: 0, speedVar: 0.84 + idx * 0.14, riskProb: 0.025 + idx * 0.015 };
          });

          const skill = getCpuSkillFactor(cpuDifficulty);
          let elapsed = 0;
          let turnTimer = 1.6;
          let bossPts = 0;
          let lastUi = 0;

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, FREEZE_TIME - elapsed);

              if (isHumanBoss) {
                if (toggleLookRef.current) {
                  toggleLookRef.current = false;
                  lookingRef.current = !lookingRef.current;
                  setLooking(lookingRef.current);
                  rings.emit(new THREE.Vector3(0, 0.2, -3.1), lookingRef.current ? 0xef4444 : 0x22c55e, 3.6, 0);
                  shake.add(lookingRef.current ? 0.35 : 0.15);
                  sfx.playClick();
                }
              } else {
                turnTimer -= dt;
                if (turnTimer <= 0) {
                  lookingRef.current = !lookingRef.current;
                  setLooking(lookingRef.current);
                  turnTimer = lookingRef.current ? 1.1 + Math.random() * 0.7 : 1.5 + Math.random() * 1.1;
                  rings.emit(new THREE.Vector3(0, 0.2, -3.1), lookingRef.current ? 0xef4444 : 0x22c55e, 3.4, 0);
                  shake.add(lookingRef.current ? 0.3 : 0.1);
                }
              }

              oni.rotation.y = THREE.MathUtils.lerp(
                oni.rotation.y,
                lookingRef.current ? 0 : Math.PI,
                1 - Math.exp(-12 * dt),
              );

              runners.forEach((r) => {
                if (r.stunned > 0) r.stunned = Math.max(0, r.stunned - dt);
                const moving =
                  r.stunned <= 0 &&
                  (r.id === humanPlayerId && !isHumanBoss
                    ? runnerPressRef.current
                    : !lookingRef.current || Math.random() < r.riskProb / skill);

                if (moving) {
                  if (lookingRef.current) {
                    r.stunned = 0.75;
                    r.progress = Math.max(0, r.progress - 18);
                    bossPts += 28;
                    bursts.emit(r.pawn.position, 0xef4444, 16, 4.5);
                    rings.emit(r.pawn.position, 0xef4444, 2.2, 0.05);
                    shake.add(0.45);
                    sfx.playMinus();
                  } else {
                    r.progress = Math.min(100, r.progress + (r.id === humanPlayerId ? 28 : 22 * skill * r.speedVar) * dt);
                  }
                }
                r.pawn.position.z = 2.9 - (r.progress / 100) * 5.2;
                r.pawn.position.y = moving && !lookingRef.current ? Math.abs(Math.sin(elapsed * 12 + r.id)) * 0.2 : 0;
              });

              const maxRunner = Math.max(0, ...runners.map((r) => Math.round(r.progress)));
              lanterns.forEach((l, i) => (l.rotation.z = Math.sin(elapsed * 2.2 + i) * 0.08));

              if (Math.abs(elapsed - lastUi) >= 0.08 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setScoreA(bossPts);
                setScoreB(maxRunner);
              }
              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0 || maxRunner >= 100) {
                finishedRef.current = true;
                const out: Record<number, number> = {};
                participants.forEach((p) => {
                  out[p.id] = teams.teamAIds.has(p.id) ? bossPts : maxRunner;
                });
                sfx.playSuccess();
                finishRef.current(out);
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
            if (isHumanBoss) toggleLookRef.current = true;
            else runnerPressRef.current = true;
          }}
          onPointerUp={() => {
            runnerPressRef.current = false;
          }}
          onPointerLeave={() => {
            runnerPressRef.current = false;
          }}
          className={`w-full max-w-md rounded-xl border-2 border-[#1F2421] font-display font-black text-white shadow active:scale-95 touch-none ${
            isMobileMode ? 'py-4 text-xl' : 'py-3.5 text-base'
          } ${isHumanBoss ? 'bg-[#DC2626]' : looking ? 'bg-[#64748B]' : 'bg-[#15803D]'}`}
        >
          {isHumanBoss
            ? looking
              ? '前を向かせる！(切替)'
              : '振り向いて捕まえろ！(切替)'
            : isMobileMode
              ? '押しっぱなしで前進！（赤で離せ！）'
              : '長押しで前進！(Space / 赤で離せ！)'}
        </button>
      )}
    </div>
  );
};
