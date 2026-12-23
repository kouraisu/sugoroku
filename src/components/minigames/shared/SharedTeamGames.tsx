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
import {
  createSeededRng,
  getSeatUid,
  hasRealOnlinePlayer,
  isRemoteHumanSeat,
  useLiveSync,
} from './LiveSyncContext';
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
  const liveSync = useLiveSync();
  const teams = useMemo(
    () => makeBalancedTeams(participants, '2v2', humanPlayerId, liveSync.isOnlineLive ? liveSync.roundSeed : 0),
    [participants, humanPlayerId, liveSync.isOnlineLive, liveSync.roundSeed],
  );
  const [timeLeft, setTimeLeft] = useState(TUG_WAR_TIME);
  const [ropePos, setRopePos] = useState(0); // -100 (Red wins) .. +100 (Blue wins)
  const ropeRef = useRef(0);
  const myPullsRef = useRef(0);
  const lastRemotePullsRef = useRef<Record<string, number>>({});
  const pullFxRef = useRef<'A' | 'B' | null>(null);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  const PULL_POWER = liveSync.isOnlineLive ? 6.0 : 7.5;

  const computeTeamScore = (r: number, team: 'A' | 'B') => {
    const base = team === 'A' ? Math.round(50 - r * 0.5) : Math.round(50 + r * 0.5);
    return Math.max(15, Math.min(130, base));
  };

  const pullHuman = () => {
    if (humanPlayerId === null || finishedRef.current || !teams.humanTeam) return;
    const dir = teams.humanTeam === 'A' ? -1 : 1;
    myPullsRef.current += 1;
    ropeRef.current = Math.max(-100, Math.min(100, ropeRef.current + dir * PULL_POWER));
    pullFxRef.current = teams.humanTeam;
    sfx.playClick();

    if (liveSync.isOnlineLive) {
      liveSync.publishState({
        score: computeTeamScore(ropeRef.current, teams.humanTeam),
        x: dir,
        z: myPullsRef.current,
        flag: teams.humanTeam === 'A' ? 1 : 2,
        action: 'pull',
      });
    }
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
  }, [humanPlayerId, teams.humanTeam, liveSync.isOnlineLive]);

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
    if (liveSync.isOnlineLive && humanPlayerId !== null) {
      liveSync.publishState({
        score: out[humanPlayerId] ?? 50,
        x: teams.humanTeam === 'A' ? -1 : 1,
        z: myPullsRef.current,
        flag: 3,
        action: 'goal',
        immediate: true,
      });
    }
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
      <div className="flex items-center justify-between w-full text-xs font-bold gap-2">
        <span className="font-num text-[#D9381E] shrink-0">残り {timeLeft.toFixed(1)}s</span>
        <span className="text-[#475569] truncate">
          {liveSync.isOnlineLive
            ? '全員で同じ綱をリアルタイム引き合い！'
            : '連打で仲間に協力！自分の陣地へ綱を引き抜け！'}
        </span>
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

              // Sum live pulls from ALL online humans onto the shared rope
              if (liveSync.isOnlineLive) {
                const remotes = liveSync.remoteStatesRef.current;
                let cpuPullDelta = 0;
                cpuTick -= dt;
                if (cpuTick <= 0) {
                  cpuTick = 0.25;
                  const onlineUids = liveSync.uidBySeat;
                  const cpuA = teams.teamA.filter((p) => !onlineUids[p.id]).length;
                  const cpuB = teams.teamB.filter((p) => !onlineUids[p.id]).length;
                  // Deterministic gentle CPU force so all clients stay aligned
                  const wave = Math.sin(elapsed * 2.1 + liveSync.roundSeed * 0.13);
                  cpuPullDelta = (cpuB - cpuA) * 3.8 + wave * 1.4;
                }
                let remoteContribution = 0;
                Object.values(remotes).forEach((s) => {
                  if (s.uid === liveSync.myUid) return;
                  const prev = lastRemotePullsRef.current[s.uid] ?? 0;
                  if (s.z > prev) {
                    const diff = s.z - prev;
                    lastRemotePullsRef.current[s.uid] = s.z;
                    const side: 'A' | 'B' = s.x < 0 ? 'A' : 'B';
                    remoteContribution += diff * PULL_POWER * (side === 'A' ? -1 : 1);
                    pullFxRef.current = side;
                  }
                });
                ropeRef.current = Math.max(-100, Math.min(100, ropeRef.current + cpuPullDelta + remoteContribution));
              } else {
                // Offline CPU teams pull rhythmically
                cpuTick -= dt;
                if (cpuTick <= 0) {
                  cpuTick = 0.18 + Math.random() * 0.08;
                  const cpuA = teams.teamA.filter((p) => p.id !== humanPlayerId).length;
                  const cpuB = teams.teamB.filter((p) => p.id !== humanPlayerId).length;
                  const forceA = cpuA * (4.1 * (teams.humanTeam === 'A' ? 0.92 : skill)) * (0.7 + Math.random() * 0.6);
                  const forceB = cpuB * (4.1 * (teams.humanTeam === 'B' ? 0.92 : skill)) * (0.7 + Math.random() * 0.6);
                  ropeRef.current = Math.max(-100, Math.min(100, ropeRef.current + (forceB - forceA)));
                }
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
  const liveSync = useLiveSync();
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
  const myPtsRef = useRef(0);
  const myHitsRef = useRef(0);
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
    myHitsRef.current += 1;
    if (ok) {
      comboRef.current += 1;
      myPtsRef.current += pts;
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
    if (liveSync.isOnlineLive) {
      liveSync.publishState({
        score: Math.min(2000, myPtsRef.current),
        x: teams.humanTeam === 'A' ? -1 : 1,
        z: Math.min(200, myHitsRef.current),
        flag: perfect ? 2 : ok ? 1 : 3,
        action: ok ? 'hit' : 'miss',
        immediate: true,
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
          const aiRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 101) : Math.random;
          const cpuActors = participants
            .filter((p) => p.id !== humanPlayerId && !hasRealOnlinePlayer(liveSync, p.id))
            .map((p, idx) => ({
              id: p.id,
              team: (teams.teamAIds.has(p.id) ? 'A' : 'B') as 'A' | 'B',
              timer: 0.9 + idx * 0.22,
            }));
          const remoteSeqSeen: Record<string, number> = {};
          const remotePtsSeen: Record<string, number> = {};
          let elapsed = 0;
          let dir = 1;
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

              // Mirror real remote human strikes & contributions onto their actual team mortar
              if (liveSync.isOnlineLive) {
                participants.forEach((p) => {
                  if (!isRemoteHumanSeat(liveSync, p.id)) return;
                  const uid = getSeatUid(liveSync, p.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (!rs) return;
                  const prevSeq = remoteSeqSeen[uid] ?? 0;
                  if (rs.seq <= prevSeq) return;
                  remoteSeqSeen[uid] = rs.seq;
                  const prevPts = remotePtsSeen[uid] ?? 0;
                  const delta = Math.max(0, rs.score - prevPts);
                  remotePtsSeen[uid] = Math.max(prevPts, rs.score);
                  const team: 'A' | 'B' = teams.teamAIds.has(p.id) ? 'A' : 'B';
                  const st = team === 'A' ? stA : stB;
                  if (delta > 0) {
                    if (team === 'A') {
                      scoreARef.current += delta;
                      setScoreA(scoreARef.current);
                    } else {
                      scoreBRef.current += delta;
                      setScoreB(scoreBRef.current);
                    }
                  }
                  const isPerfect = rs.flag === 2;
                  st.anim = 1;
                  bursts.emit(
                    new THREE.Vector3(st.x, 1.15, 0),
                    isPerfect ? 0xfacc15 : team === 'A' ? 0xef4444 : 0x38bdf8,
                    isPerfect ? 18 : 10,
                    isPerfect ? 4.8 : 3.6,
                  );
                  rings.emit(
                    new THREE.Vector3(st.x, 0.95, 0),
                    isPerfect ? 0xfacc15 : team === 'A' ? 0xef4444 : 0x2563eb,
                    isPerfect ? 2.5 : 1.9,
                    0,
                  );
                });
              }

              // Only run AI for actual CPU seats (never for remote friends!)
              cpuActors.forEach((cpu) => {
                cpu.timer -= dt;
                if (cpu.timer <= 0) {
                  cpu.timer = 1.05 + aiRng() * 0.45;
                  const pts = aiRng() < 0.52 * skill ? 20 : 10;
                  const st = cpu.team === 'A' ? stA : stB;
                  if (cpu.team === 'A') {
                    scoreARef.current += pts;
                    setScoreA(scoreARef.current);
                  } else {
                    scoreBRef.current += pts;
                    setScoreB(scoreBRef.current);
                  }
                  st.anim = 1;
                  bursts.emit(
                    new THREE.Vector3(st.x, 1.15, 0),
                    cpu.team === 'A' ? 0xfacc15 : 0x38bdf8,
                    10,
                    3.8,
                  );
                  rings.emit(
                    new THREE.Vector3(st.x, 0.95, 0),
                    cpu.team === 'A' ? 0xef4444 : 0x2563eb,
                    2.0,
                    0,
                  );
                }
              });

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
  const liveSync = useLiveSync();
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

          const coinRng = liveSync.isOnlineLive ? createSeededRng(liveSync.roundSeed + 202) : Math.random;
          const coins: { mesh: THREE.Mesh; big: boolean; x: number; z: number }[] = [];
          const spawnCoin = () => {
            const big = coinRng() < 0.22;
            const x = (coinRng() - 0.5) * 8.4;
            const z = (coinRng() - 0.5) * 5.2;
            const mesh = new THREE.Mesh(big ? gemGeo : coinGeo, big ? gemMat : coinMat);
            if (!big) mesh.rotation.x = Math.PI / 2;
            mesh.position.set(x, 0.42, z);
            scene.add(mesh);
            coins.push({ mesh, big, x, z });
          };
          for (let i = 0; i < 8; i++) spawnCoin();

          const skill = getCpuSkillFactor(cpuDifficulty);
          const memberContrib: Record<number, number> = {};
          participants.forEach((p) => {
            memberContrib[p.id] = 0;
          });
          const recomputeTeamScores = () => {
            let a = 0;
            let b = 0;
            participants.forEach((p) => {
              const pts = memberContrib[p.id] ?? 0;
              if (teams.teamAIds.has(p.id)) a += pts;
              else b += pts;
            });
            scoreARef.current = a;
            scoreBRef.current = b;
          };

          let elapsed = 0;
          let lastUi = 0;
          let lastPublish = 0;

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, SCRAMBLE_TIME - elapsed);
              const claimedCoins = new Set<number>();

              actors.forEach((a) => {
                const isHuman = a.id === humanPlayerId;
                const isRemote = isRemoteHumanSeat(liveSync, a.id);

                if (isRemote) {
                  const uid = getSeatUid(liveSync, a.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (rs) {
                    const prevX = a.pawn.position.x;
                    const prevZ = a.pawn.position.z;
                    const nx = Math.max(-4.6, Math.min(4.6, rs.x));
                    const nz = Math.max(-2.9, Math.min(2.9, rs.z));
                    a.pawn.position.x = THREE.MathUtils.lerp(prevX, nx, 1 - Math.exp(-12 * dt));
                    a.pawn.position.z = THREE.MathUtils.lerp(prevZ, nz, 1 - Math.exp(-12 * dt));
                    const mvx = a.pawn.position.x - prevX;
                    const mvz = a.pawn.position.z - prevZ;
                    if (Math.hypot(mvx, mvz) > 0.005) {
                      a.pawn.rotation.y = Math.atan2(mvx, mvz);
                    }
                    memberContrib[a.id] = Math.max(memberContrib[a.id] ?? 0, Math.min(2000, rs.score));
                  }
                  a.pawn.position.y = Math.abs(Math.sin(elapsed * 8 + a.id)) * 0.1;
                  return;
                }

                let dx = 0;
                let dz = 0;
                if (isHuman) {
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
                const spd = isHuman ? 4.8 : 3.35 * skill * a.speedVar;
                let mx = 0;
                let mz = 0;
                if (len > 0.05) {
                  mx = (dx / len) * spd;
                  mz = (dz / len) * spd;
                }
                const fx = mx + (isHuman ? sepX * 0.25 : sepX);
                const fz = mz + (isHuman ? sepZ * 0.25 : sepZ);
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
                  const isRemoteTaker = isRemoteHumanSeat(liveSync, taker.id);
                  const pts = c.big ? 25 : 10;
                  // Remote human's authoritative score comes from their live packet (avoid double-counting)
                  if (!isRemoteTaker) {
                    memberContrib[taker.id] = (memberContrib[taker.id] ?? 0) + pts;
                  }
                  bursts.emit(c.mesh.position, c.big ? 0xf43f5e : 0xfacc15, c.big ? 18 : 10, 4.2);
                  rings.emit(c.mesh.position, taker.team === 'A' ? 0xef4444 : 0x3b82f6, c.big ? 2.4 : 1.6, -0.35);
                  if (taker.id === humanPlayerId) {
                    sfx.playSuccess();
                    if (c.big) shake.add(0.35);
                    if (liveSync.isOnlineLive) {
                      liveSync.publishState({
                        score: Math.min(2000, memberContrib[taker.id] ?? 0),
                        x: taker.pawn.position.x,
                        z: taker.pawn.position.z,
                        flag: c.big ? 2 : 1,
                        action: c.big ? 'gold' : 'move',
                        immediate: true,
                      });
                    }
                  }
                  scene.remove(c.mesh);
                  coins.splice(i, 1);
                  spawnCoin();
                }
              }

              recomputeTeamScores();

              // Throttled live position publish for local human
              if (liveSync.isOnlineLive && humanPlayerId !== null && elapsed - lastPublish >= 0.26) {
                lastPublish = elapsed;
                const me = actors.find((a) => a.id === humanPlayerId);
                if (me) {
                  liveSync.publishState({
                    score: Math.min(2000, memberContrib[humanPlayerId] ?? 0),
                    x: me.pawn.position.x,
                    z: me.pawn.position.z,
                    flag: 1,
                    action: 'move',
                  });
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
                recomputeTeamScores();
                const out: Record<number, number> = {};
                participants.forEach((p) => {
                  out[p.id] = teams.teamAIds.has(p.id) ? scoreARef.current : scoreBRef.current;
                });
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  const me = actors.find((a) => a.id === humanPlayerId);
                  liveSync.publishState({
                    score: Math.min(2000, memberContrib[humanPlayerId] ?? 0),
                    x: me?.pawn.position.x ?? 0,
                    z: me?.pawn.position.z ?? 0,
                    flag: 3,
                    action: 'goal',
                    immediate: true,
                  });
                }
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
 *    - Fast escalating cannonballs (11.8 -> 19.6 m/s) + Hyper shots (1.55x)
 *    - 2-Lane double barrages leaving only 1 safe lane!
 *    - Snappy dodge response + lane danger strips + real-time online sync
 * ========================================================= */
const CANNON_TIME = 13.0;
const CANNON_LANES = [-2.4, 0, 2.4];
const CANNON_DOUBLE_COOLDOWN = 1.6;
const CANNON_SINGLE_COOLDOWN = 0.36;

type CannonShotKind = 'single' | 'double' | 'hyper';

// Encode pattern (0..2 single lane, 3..5 double safe-lane = pattern-3, 6..8 hyper lane = pattern-6)
function encodeShot(kind: CannonShotKind, laneOrSafe: number): number {
  if (kind === 'double') return 3 + laneOrSafe;
  if (kind === 'hyper') return 6 + laneOrSafe;
  return laneOrSafe;
}

function decodeShot(code: number): { lanes: number[]; kind: CannonShotKind } {
  const c = Math.max(0, Math.min(8, Math.round(code)));
  if (c >= 6) return { lanes: [c - 6], kind: 'hyper' };
  if (c >= 3) {
    const safe = c - 3;
    return { lanes: [0, 1, 2].filter((l) => l !== safe), kind: 'double' };
  }
  return { lanes: [c], kind: 'single' };
}

function getDeterministicCannonEvent(elapsed: number, seed: number): {
  seq: number;
  kind: CannonShotKind;
  laneOrSafe: number;
} | null {
  let cursor = 0.55;
  let seq = 0;
  while (seq < 40 && cursor <= CANNON_TIME) {
    const h1 = Math.sin((seed + seq * 19) * 12.9898) * 43758.5453;
    const r1 = h1 - Math.floor(h1);
    const h2 = Math.sin((seed + seq * 37) * 78.233) * 43758.5453;
    const r2 = h2 - Math.floor(h2);
    const interval = Math.max(0.42, 0.78 - cursor * 0.025);
    if (elapsed >= cursor && elapsed < cursor + 0.25) {
      let kind: CannonShotKind = 'single';
      if (seq > 0 && (seq % 3 === 1 || (cursor > 6.5 && r2 > 0.55))) kind = 'double';
      else if (seq > 1 && r2 < 0.34) kind = 'hyper';
      return { seq: seq + 1, kind, laneOrSafe: Math.floor(r1 * 3) };
    }
    cursor += interval;
    seq += 1;
  }
  return null;
}

export const BossCannonDodgeGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();
  const bossSeed = useMemo(
    () =>
      liveSync.isOnlineLive
        ? liveSync.roundSeed % Math.max(1, participants.length)
        : Math.floor(Math.random() * Math.max(1, participants.length)),
    [liveSync.isOnlineLive, liveSync.roundSeed, participants.length],
  );
  const teams = useMemo(
    () => makeBalancedTeams(participants, '1v3', humanPlayerId, bossSeed),
    [participants, humanPlayerId, bossSeed],
  );
  const bossPlayer = teams.teamA[0];
  const bossUid = bossPlayer && liveSync.isOnlineLive ? liveSync.uidBySeat[bossPlayer.id] ?? '' : '';
  const isHumanBoss = teams.humanTeam === 'A';
  const isRemoteHumanBoss = Boolean(!isHumanBoss && liveSync.isOnlineLive && bossUid);

  const [timeLeft, setTimeLeft] = useState(CANNON_TIME);
  const [scoreA, setScoreA] = useState(0); // Boss hits
  const [scoreB, setScoreB] = useState(0); // Best survivor score
  const [doubleReadyPct, setDoubleReadyPct] = useState(1);
  const [waveAlert, setWaveAlert] = useState<'none' | 'double' | 'hyper'>('none');
  const [myLane, setMyLane] = useState(1);

  const bossFireRef = useRef<{ kind: CannonShotKind; laneOrSafe: number } | null>(null);
  const runnerLaneRef = useRef<number>(1);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isHumanBoss) {
        if (e.code === 'ArrowLeft' || e.code === 'Digit1') {
          bossFireRef.current = { kind: 'single', laneOrSafe: 0 };
        } else if (e.code === 'ArrowDown' || e.code === 'Digit2') {
          bossFireRef.current = { kind: 'single', laneOrSafe: 1 };
        } else if (e.code === 'ArrowRight' || e.code === 'Digit3') {
          bossFireRef.current = { kind: 'single', laneOrSafe: 2 };
        } else if (e.code === 'Space' && !e.repeat) {
          e.preventDefault();
          bossFireRef.current = { kind: 'double', laneOrSafe: Math.floor(Math.random() * 3) };
        }
      } else {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          runnerLaneRef.current = Math.max(0, runnerLaneRef.current - 1);
          setMyLane(runnerLaneRef.current);
        }
        if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          runnerLaneRef.current = Math.min(2, runnerLaneRef.current + 1);
          setMyLane(runnerLaneRef.current);
        }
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
      <div
        data-testid="cannon-wave-banner"
        className={`flex items-center justify-between w-full rounded-xl border-2 px-3 py-1.5 text-xs font-black gap-2 transition-colors ${
          waveAlert === 'hyper'
            ? 'border-[#7C3AED] bg-[#F3E8FF] text-[#5B21B6]'
            : waveAlert === 'double'
              ? 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]'
              : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]'
        }`}
      >
        <span className="font-num text-[#D9381E] shrink-0">{timeLeft.toFixed(1)}s</span>
        <span className="truncate text-center flex-1">
          {waveAlert === 'hyper'
            ? '⚡ 超高速雷弾！一瞬でかわせ！'
            : waveAlert === 'double'
              ? '🔥 2レーン同時砲撃！空き1レーンへ逃げろ！'
              : isHumanBoss
                ? '単発＆2連砲撃で逃げ手を追い詰めろ！'
                : '加速する砲弾！先読みしてレーン移動！'}
        </span>
      </div>

      <MiniGame3DStage
        ariaLabel="1対3 殿様大砲回避サバイバル"
        skyHex={0x312e81}
        className="h-48 sm:h-60 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 5.2, 8.6);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.4, -0.35);

          addFestivalLighting(scene, { skyHex: 0xc7d2fe, groundHex: 0x312e81, keyIntensity: 1.45, warm: true });
          const bursts = createBurstPool(scene, track, 96);
          const rings = createRingPool(scene, track, 18);
          const shake = createCameraShake();
          const woodTex = track(createWoodBoardTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const bridge = new THREE.Mesh(
            track(new THREE.BoxGeometry(8.6, 0.35, 7.8)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0x92400e, roughness: 0.72 })),
          );
          bridge.position.y = -0.18;
          scene.add(bridge);

          // 3 lane strips with dynamic danger glow materials
          const laneMats: THREE.MeshStandardMaterial[] = [];
          CANNON_LANES.forEach((lx) => {
            const lm = track(
              new THREE.MeshStandardMaterial({
                color: 0x451a03,
                emissive: 0xef4444,
                emissiveIntensity: 0,
                roughness: 0.8,
              }),
            );
            const lane = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.05, 7.3)), lm);
            lane.position.set(lx, 0.015, 0);
            scene.add(lane);
            laneMats.push(lm);
          });

          addBuntingBanner(scene, track, maxAniso, { width: 8.6, height: 0.55, y: -0.02, z: 3.85 });
          const lanterns = addLanternString(scene, track, { width: 9.8, y: 3.5, z: -3.6, count: 7 });

          // Boss & cannon
          const bossGroup = new THREE.Group();
          bossGroup.position.set(0, 0, -3.15);
          if (bossPlayer) {
            const bp = createCharacterPawnGroup(bossPlayer.characterId, CHARACTERS[bossPlayer.characterId].color, shadowTex);
            bp.scale.setScalar(0.84);
            bp.position.y = 0.24;
            bossGroup.add(bp);
          }
          const cannon = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.32, 0.44, 1.4, 16)),
            track(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.28 })),
          );
          cannon.rotation.x = Math.PI / 2;
          cannon.position.set(0, 0.65, 0.72);
          bossGroup.add(cannon);
          scene.add(bossGroup);

          const runners = teams.teamB.map((p, idx) => {
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.68);
            const lane = idx % 3;
            const baseZ = 0.9 + idx * 0.4;
            const xOff = (idx - 1) * 0.22;
            pawn.position.set(CANNON_LANES[lane] + xOff, 0, baseZ);
            scene.add(pawn);
            const uid = liveSync.isOnlineLive ? liveSync.uidBySeat[p.id] ?? '' : '';
            const isRemoteFriend = Boolean(uid && uid !== liveSync.myUid);
            return {
              id: p.id,
              uid,
              isRemoteFriend,
              pawn,
              lane,
              baseZ,
              xOff,
              score: 0,
              invuln: 0,
              lastRemoteSeq: 0,
              lerpRate: p.id === humanPlayerId && !isHumanBoss ? 19 : 11 + idx * 1.8,
              aiTimer: 0.22 + idx * 0.14,
            };
          });

          const ballGeo = track(new THREE.SphereGeometry(0.47, 14, 12));
          const normalMat = track(
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xf97316, emissiveIntensity: 0.9 }),
          );
          const doubleMat = track(
            new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xfacc15, emissiveIntensity: 1.05 }),
          );
          const hyperMat = track(
            new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0xa855f7, emissiveIntensity: 1.35 }),
          );
          const balls: { mesh: THREE.Mesh; lane: number; z: number; kind: CannonShotKind; hitIds: Set<number> }[] = [];

          let bossHits = 0;
          let fireCooldown = 0;
          let doubleCooldown = 0;
          let aiFireTimer = 0.6;
          let shotSeq = 0;
          let lastRemoteBossSeq = 0;
          let lastDetSeq = 0;
          let lastLanePublished = -1;
          let lastAlertTimer = 0;
          let elapsed = 0;
          let lastUi = 0;
          const skill = getCpuSkillFactor(cpuDifficulty);

          const spawnBall = (lane: number, kind: CannonShotKind) => {
            const mat = kind === 'hyper' ? hyperMat : kind === 'double' ? doubleMat : normalMat;
            const mesh = new THREE.Mesh(ballGeo, mat);
            mesh.position.set(CANNON_LANES[lane], 0.62, -2.35);
            if (kind === 'hyper') mesh.scale.set(0.92, 0.92, 1.38);
            scene.add(mesh);
            balls.push({ mesh, lane, z: -2.35, kind, hitIds: new Set() });
            bursts.emit(
              new THREE.Vector3(CANNON_LANES[lane], 0.7, -2.1),
              kind === 'hyper' ? 0xc084fc : 0xf97316,
              12,
              4.8,
            );
            rings.emit(
              new THREE.Vector3(CANNON_LANES[lane], 0.08, -2.2),
              kind === 'hyper' ? 0xa855f7 : 0xfacc15,
              1.7,
              0,
            );
          };

          const firePattern = (kind: CannonShotKind, laneOrSafe: number, broadcast: boolean) => {
            const code = encodeShot(kind, laneOrSafe);
            const decoded = decodeShot(code);
            shotSeq += 1;
            if (decoded.lanes.length === 1) {
              bossGroup.position.x = CANNON_LANES[decoded.lanes[0]];
            } else {
              bossGroup.position.x = 0;
            }
            decoded.lanes.forEach((l) => spawnBall(l, decoded.kind));
            if (kind === 'double') {
              setWaveAlert('double');
              lastAlertTimer = 0.85;
              shake.add(0.4);
            } else if (kind === 'hyper') {
              setWaveAlert('hyper');
              lastAlertTimer = 0.7;
              shake.add(0.32);
            }
            sfx.playClick();

            if (broadcast && liveSync.isOnlineLive && isHumanBoss) {
              liveSync.publishState({
                score: bossHits,
                x: code,
                z: shotSeq,
                flag: kind === 'double' ? 2 : kind === 'hyper' ? 3 : 1,
                action: kind === 'double' ? 'look' : 'move',
                immediate: true,
              });
            }
          };

          if (liveSync.isOnlineLive) {
            liveSync.publishState({
              score: 0,
              x: isHumanBoss ? 1 : runnerLaneRef.current,
              z: 0,
              flag: 0,
              action: 'stop',
              immediate: true,
            });
          }

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, CANNON_TIME - elapsed);
              if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);
              if (doubleCooldown > 0) doubleCooldown = Math.max(0, doubleCooldown - dt);
              if (lastAlertTimer > 0) {
                lastAlertTimer = Math.max(0, lastAlertTimer - dt);
                if (lastAlertTimer === 0) setWaveAlert('none');
              }

              // -------- 1. Boss Firing (Human / Remote Human / Deterministic CPU / Local CPU) --------
              if (isHumanBoss) {
                if (bossFireRef.current) {
                  const req = bossFireRef.current;
                  bossFireRef.current = null;
                  if (req.kind === 'double' && doubleCooldown <= 0) {
                    doubleCooldown = CANNON_DOUBLE_COOLDOWN;
                    fireCooldown = 0.5;
                    firePattern('double', req.laneOrSafe, true);
                  } else if (req.kind !== 'double' && fireCooldown <= 0) {
                    fireCooldown = CANNON_SINGLE_COOLDOWN;
                    // Every 3rd single shot is a sneaky hyper speed ball!
                    const actualKind: CannonShotKind = shotSeq % 3 === 2 ? 'hyper' : 'single';
                    firePattern(actualKind, req.laneOrSafe, true);
                  }
                }
              } else if (isRemoteHumanBoss) {
                const rb = liveSync.remoteStatesRef.current[bossUid];
                if (rb && rb.z > lastRemoteBossSeq) {
                  lastRemoteBossSeq = rb.z;
                  const decoded = decodeShot(rb.x);
                  const safeOrLane = decoded.kind === 'double' ? [0, 1, 2].find((l) => !decoded.lanes.includes(l)) ?? 1 : decoded.lanes[0] ?? 1;
                  firePattern(decoded.kind, safeOrLane, false);
                }
              } else if (liveSync.isOnlineLive) {
                const ev = getDeterministicCannonEvent(elapsed, liveSync.roundSeed);
                if (ev && ev.seq > lastDetSeq) {
                  lastDetSeq = ev.seq;
                  firePattern(ev.kind, ev.laneOrSafe, false);
                }
              } else {
                aiFireTimer -= dt;
                if (aiFireTimer <= 0) {
                  const nextInterval = Math.max(0.42, (0.78 - elapsed * 0.028) / skill);
                  aiFireTimer = nextInterval;
                  const roll = Math.random();
                  if (roll < 0.34 + elapsed * 0.015) {
                    firePattern('double', Math.floor(Math.random() * 3), false);
                  } else if (roll < 0.62) {
                    firePattern('hyper', Math.floor(Math.random() * 3), false);
                  } else {
                    firePattern('single', Math.floor(Math.random() * 3), false);
                  }
                }
              }

              // Update glowing lane warnings
              laneMats.forEach((lm, li) => {
                const hasDanger = balls.some((b) => b.lane === li && b.z < 2.2);
                const hasHyper = balls.some((b) => b.lane === li && b.kind === 'hyper' && b.z < 2.2);
                lm.emissive.setHex(hasHyper ? 0xa855f7 : 0xef4444);
                lm.emissiveIntensity = hasDanger ? 0.52 + Math.sin(elapsed * 22) * 0.16 : 0;
              });

              // -------- 2. Runners update & remote mirroring --------
              const occupiedLanes = new Set<number>();
              runners.forEach((r) => {
                if (r.invuln > 0) r.invuln = Math.max(0, r.invuln - dt);
                if (r.isRemoteFriend) {
                  const rs = liveSync.remoteStatesRef.current[r.uid];
                  if (rs) {
                    r.lane = Math.max(0, Math.min(2, Math.round(rs.x)));
                    r.score = rs.score;
                    if (rs.flag === 2 && rs.seq !== r.lastRemoteSeq) {
                      r.invuln = 0.35;
                      bossHits = Math.min(250, bossHits + 22);
                      bursts.emit(r.pawn.position, 0xef4444, 16, 5.0);
                    }
                    r.lastRemoteSeq = rs.seq;
                  }
                } else if (r.id === humanPlayerId && !isHumanBoss) {
                  r.lane = runnerLaneRef.current;
                  occupiedLanes.add(r.lane);
                  if (liveSync.isOnlineLive && r.lane !== lastLanePublished) {
                    lastLanePublished = r.lane;
                    liveSync.publishState({
                      score: r.score,
                      x: r.lane,
                      z: elapsed,
                      flag: 1,
                      action: 'move',
                    });
                  }
                } else {
                  r.aiTimer -= dt;
                  if (r.aiTimer <= 0) {
                    // CPU reacts imperfectly to fast/hyper shots so Boss actually scores!
                    const threat = balls.find((b) => b.lane === r.lane && b.z < 1.9 && b.z > -2.3);
                    if (threat && Math.random() < 0.72 * (threat.kind === 'hyper' ? 0.6 : 1)) {
                      const safe = [0, 1, 2].filter((l) => !balls.some((b) => b.lane === l && b.z < 1.8));
                      const pool = safe.length > 0 ? safe : [0, 1, 2];
                      r.lane = pool[Math.floor(Math.random() * pool.length)] ?? r.lane;
                    } else if (occupiedLanes.has(r.lane) && Math.random() < 0.45) {
                      const free = [0, 1, 2].filter((l) => !occupiedLanes.has(l));
                      if (free.length > 0) r.lane = free[Math.floor(Math.random() * free.length)];
                    }
                    r.aiTimer = Math.max(0.2, 0.38 - elapsed * 0.008) + Math.random() * 0.22;
                  }
                  occupiedLanes.add(r.lane);
                }

                const targetX = CANNON_LANES[r.lane] + r.xOff;
                r.pawn.position.x = THREE.MathUtils.lerp(r.pawn.position.x, targetX, 1 - Math.exp(-r.lerpRate * dt));
                r.pawn.position.z = r.baseZ;
                r.pawn.position.y = Math.abs(Math.sin(elapsed * 9 + r.id)) * 0.1;
                r.pawn.rotation.z = r.invuln > 0 ? Math.sin(elapsed * 42) * 0.32 : 0;
              });

              // -------- 3. Fast escalating ball physics & per-runner hit/dodge scoring --------
              const baseSpeed = 11.8 + elapsed * 0.6;
              for (let i = balls.length - 1; i >= 0; i--) {
                const b = balls[i];
                const speed = baseSpeed * (b.kind === 'hyper' ? 1.55 : b.kind === 'double' ? 0.96 : 1.0);
                b.z += speed * dt;
                b.mesh.position.z = b.z;
                b.mesh.rotation.x += dt * (b.kind === 'hyper' ? 16 : 10);

                runners.forEach((r) => {
                  if (b.hitIds.has(r.id) || r.invuln > 0 || r.isRemoteFriend) return;
                  if (Math.abs(b.z - r.baseZ) < 0.62 && Math.abs(r.pawn.position.x - CANNON_LANES[b.lane]) < 0.72) {
                    b.hitIds.add(r.id);
                    r.invuln = 0.38;
                    r.score = Math.max(0, r.score - 18);
                    bossHits = Math.min(250, bossHits + (b.kind === 'double' ? 28 : 22));
                    bursts.emit(r.pawn.position, 0xef4444, 18, 5.4);
                    rings.emit(r.pawn.position, 0xf97316, 2.6, 0.05);
                    shake.add(0.55);
                    sfx.playMinus();
                    if (r.id === humanPlayerId && !isHumanBoss && liveSync.isOnlineLive) {
                      liveSync.publishState({
                        score: r.score,
                        x: r.lane,
                        z: elapsed,
                        flag: 2,
                        action: 'caught',
                        immediate: true,
                      });
                    }
                  }
                });

                if (b.z > 3.6) {
                  // Dodged wave! Reward unscathed runners
                  const dodgePts = b.kind === 'double' ? 12 : b.kind === 'hyper' ? 10 : 8;
                  runners.forEach((r) => {
                    if (!r.isRemoteFriend && !b.hitIds.has(r.id)) {
                      r.score = Math.min(200, r.score + dodgePts);
                    }
                  });
                  bursts.emit(b.mesh.position, b.kind === 'hyper' ? 0xc084fc : 0x38bdf8, 6, 3.0);
                  scene.remove(b.mesh);
                  balls.splice(i, 1);
                }
              }

              const bestRunner = Math.max(0, ...runners.map((r) => r.score));
              lanterns.forEach((l, i) => (l.rotation.z = Math.sin(elapsed * 2 + i) * 0.08));

              if (Math.abs(elapsed - lastUi) >= 0.08 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setScoreA(bossHits);
                setScoreB(bestRunner);
                setDoubleReadyPct(Math.max(0, Math.min(1, 1 - doubleCooldown / CANNON_DOUBLE_COOLDOWN)));
              }

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              if (rem <= 0) {
                finishedRef.current = true;
                const out: Record<number, number> = {};
                participants.forEach((p) => {
                  if (teams.teamAIds.has(p.id)) {
                    out[p.id] = bossHits;
                  } else {
                    const rr = runners.find((r) => r.id === p.id);
                    out[p.id] = rr?.score ?? 0;
                  }
                });
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  liveSync.publishState({
                    score: out[humanPlayerId] ?? 0,
                    x: isHumanBoss ? 1 : runnerLaneRef.current,
                    z: shotSeq,
                    flag: 3,
                    action: 'goal',
                    immediate: true,
                  });
                }
                sfx.playSuccess();
                finishRef.current(out);
              }
            },
          };
        }}
      />

      {humanPlayerId !== null && (
        isHumanBoss ? (
          <div className="flex flex-col gap-1.5 w-full max-w-md touch-none select-none">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  bossFireRef.current = { kind: 'single', laneOrSafe: 0 };
                }}
                className={`rounded-xl bg-[#DC2626] font-display font-black text-white shadow active:scale-95 touch-control-surface ${isMobileMode ? 'py-3.5 text-base' : 'py-3 text-sm'}`}
              >
                左レーン発射
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  bossFireRef.current = { kind: 'single', laneOrSafe: 1 };
                }}
                className={`rounded-xl bg-[#DC2626] font-display font-black text-white shadow active:scale-95 touch-control-surface ${isMobileMode ? 'py-3.5 text-base' : 'py-3 text-sm'}`}
              >
                中央発射
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  bossFireRef.current = { kind: 'single', laneOrSafe: 2 };
                }}
                className={`rounded-xl bg-[#DC2626] font-display font-black text-white shadow active:scale-95 touch-control-surface ${isMobileMode ? 'py-3.5 text-base' : 'py-3 text-sm'}`}
              >
                右レーン発射
              </button>
            </div>
            <button
              type="button"
              disabled={doubleReadyPct < 1}
              onPointerDown={(e) => {
                e.preventDefault();
                if (doubleReadyPct >= 1) {
                  bossFireRef.current = { kind: 'double', laneOrSafe: Math.floor(Math.random() * 3) };
                }
              }}
              className="relative overflow-hidden rounded-xl border-2 border-[#1F2421] bg-[#7C3AED] py-2.5 font-display text-sm font-black text-white shadow active:scale-95 disabled:opacity-65 touch-control-surface"
            >
              {doubleReadyPct < 1 && (
                <span
                  className="absolute inset-y-0 left-0 bg-white/25 pointer-events-none"
                  style={{ width: `${Math.round(doubleReadyPct * 100)}%` }}
                />
              )}
              <span className="relative z-10">
                {doubleReadyPct >= 1 ? '🔥 2レーン同時砲撃！(Space)' : '2連砲撃 チャージ中…'}
              </span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 w-full max-w-md touch-none select-none">
            {[
              { lane: 0, label: '◀ 左レーン' },
              { lane: 1, label: '● 中央' },
              { lane: 2, label: '右レーン ▶' },
            ].map((item) => (
              <button
                key={item.lane}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  runnerLaneRef.current = item.lane;
                  setMyLane(item.lane);
                }}
                className={`rounded-xl border-2 font-display font-black text-white shadow active:scale-95 touch-control-surface ${
                  myLane === item.lane
                    ? 'border-[#FACC15] bg-[#1D4ED8]'
                    : 'border-[#1F2421] bg-[#3B82F6]/85'
                } ${isMobileMode ? 'py-4 text-base' : 'py-3 text-sm'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )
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
  const liveSync = useLiveSync();
  const bossSeed = useMemo(
    () =>
      liveSync.isOnlineLive
        ? liveSync.roundSeed % Math.max(1, participants.length)
        : Math.floor(Math.random() * Math.max(1, participants.length)),
    [liveSync.isOnlineLive, liveSync.roundSeed, participants.length],
  );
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
          const hunterSeatId = teams.teamA[0]?.id ?? -1;
          const isRemoteHunter = hunterSeatId >= 0 && isRemoteHumanSeat(liveSync, hunterSeatId);
          const hunterUid = hunterSeatId >= 0 ? getSeatUid(liveSync, hunterSeatId) : '';
          let lastHunterFlashSeq = 0;
          const lastRunnerSeq: Record<string, number> = {};
          let hunterPts = 0;
          let survivorPts = 0;
          let flashCd = 0;
          let elapsed = 0;
          let lastUi = 0;
          let lastPublish = 0;

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              const rem = Math.max(0, SPOTLIGHT_TIME - elapsed);
              if (flashCd > 0) flashCd = Math.max(0, flashCd - dt);

              let hx = spotDisc.position.x;
              let hz = spotDisc.position.z;
              let flashedNow = false;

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
              } else if (isRemoteHunter && hunterUid) {
                // Mirror remote friend's real spotlight position — NEVER run CPU AI!
                const rs = liveSync.remoteStatesRef.current[hunterUid];
                if (rs) {
                  hx = THREE.MathUtils.lerp(hx, Math.max(-4.2, Math.min(4.2, rs.x)), 1 - Math.exp(-12 * dt));
                  hz = THREE.MathUtils.lerp(hz, Math.max(-2.6, Math.min(2.6, rs.z)), 1 - Math.exp(-12 * dt));
                  hunterPts = Math.max(hunterPts, Math.min(2000, rs.score));
                  if (rs.flag === 2 && rs.seq !== lastHunterFlashSeq) {
                    lastHunterFlashSeq = rs.seq;
                    flashReqRef.current = true;
                  }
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

              let localRunnerCaughtNow = false;
              if (flashReqRef.current && flashCd <= 0) {
                flashReqRef.current = false;
                flashedNow = true;
                flashCd = 0.7;
                rings.emit(new THREE.Vector3(hx, 0.12, hz), 0xfacc15, 3.8, 0);
                bursts.emit(new THREE.Vector3(hx, 0.6, hz), 0xfef08a, 18, 5.0);
                shake.add(0.45);
                let caught = 0;
                runners.forEach((r) => {
                  if (r.cooldown <= 0 && Math.hypot(r.pawn.position.x - hx, r.pawn.position.z - hz) < 1.6) {
                    caught += 1;
                    r.cooldown = 1.1;
                    if (!isRemoteHunter) {
                      hunterPts += 35;
                    }
                    if (r.id === humanPlayerId && !isHumanHunter) {
                      localRunnerCaughtNow = true;
                    }
                    bursts.emit(r.pawn.position, 0xef4444, 16, 4.5);
                  }
                });
                if (caught > 0) sfx.playSuccess();
                else sfx.playClick();
              }

              runners.forEach((r) => {
                if (r.cooldown > 0) r.cooldown = Math.max(0, r.cooldown - dt);
                const isRemoteRunner = isRemoteHumanSeat(liveSync, r.id);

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
                } else if (isRemoteRunner) {
                  // Mirror remote friend ninja position — NEVER run CPU AI!
                  const uid = getSeatUid(liveSync, r.id);
                  const rs = liveSync.remoteStatesRef.current[uid];
                  if (rs) {
                    const prevX = r.pawn.position.x;
                    const prevZ = r.pawn.position.z;
                    const nx = Math.max(-4.5, Math.min(4.5, rs.x));
                    const nz = Math.max(-2.9, Math.min(2.9, rs.z));
                    r.pawn.position.x = THREE.MathUtils.lerp(prevX, nx, 1 - Math.exp(-12 * dt));
                    r.pawn.position.z = THREE.MathUtils.lerp(prevZ, nz, 1 - Math.exp(-12 * dt));
                    const mvx = r.pawn.position.x - prevX;
                    const mvz = r.pawn.position.z - prevZ;
                    if (Math.hypot(mvx, mvz) > 0.005) {
                      r.pawn.rotation.y = Math.atan2(mvx, mvz);
                    }
                    if (rs.flag === 2 && rs.seq !== (lastRunnerSeq[uid] ?? 0)) {
                      lastRunnerSeq[uid] = rs.seq;
                      r.cooldown = 1.1;
                      bursts.emit(r.pawn.position, 0xef4444, 16, 4.5);
                    }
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

              // Publish local human state (immediate on flash or caught!)
              if (liveSync.isOnlineLive && humanPlayerId !== null) {
                if (isHumanHunter && (flashedNow || elapsed - lastPublish >= 0.26)) {
                  lastPublish = elapsed;
                  liveSync.publishState({
                    score: Math.min(2000, hunterPts),
                    x: hx,
                    z: hz,
                    flag: flashedNow ? 2 : 1,
                    action: flashedNow ? 'flash' : 'move',
                    immediate: flashedNow,
                  });
                } else if (!isHumanHunter && (localRunnerCaughtNow || elapsed - lastPublish >= 0.26)) {
                  lastPublish = elapsed;
                  const me = runners.find((r) => r.id === humanPlayerId);
                  liveSync.publishState({
                    score: Math.min(2000, survivorPts),
                    x: me?.pawn.position.x ?? 0,
                    z: me?.pawn.position.z ?? 0,
                    flag: localRunnerCaughtNow ? 2 : 1,
                    action: localRunnerCaughtNow ? 'caught' : 'move',
                    immediate: localRunnerCaughtNow,
                  });
                }
              }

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
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  liveSync.publishState({
                    score: Math.min(2000, isHumanHunter ? hunterPts : survivorPts),
                    x: isHumanHunter ? hx : runners.find((r) => r.id === humanPlayerId)?.pawn.position.x ?? 0,
                    z: isHumanHunter ? hz : runners.find((r) => r.id === humanPlayerId)?.pawn.position.z ?? 0,
                    flag: 3,
                    action: 'goal',
                    immediate: true,
                  });
                }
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
 *    - 3-Phase Signal: 青(go) -> 予告(chant 0.55s) -> 赤(look max 1.8s + 0.28s grace)
 *    - No infinite camping: min 1.1s green cooldown, max 1.8s red cap
 *    - Balanced scoring: Runners 0..130 individual, Oni 55 + caught*25 - goals*15 (0..200)
 *    - Full real-time Firestore live sync for online matches
 * ========================================================= */
type DarumaPhase = 'go' | 'chant' | 'look';

const FREEZE_TIME = 18.0;
const DARUMA_MIN_GO_COOLDOWN = 0.95;
const DARUMA_CHANT_DURATION = 0.38;
const DARUMA_FAST_CHANT_DURATION = 0.18;
const DARUMA_FAST_COOLDOWN = 2.6;
const DARUMA_MIN_LOOK_DURATION = 0.5;
const DARUMA_MAX_LOOK_DURATION = 1.7;
const DARUMA_GRACE_DURATION = 0.14;
const DARUMA_STUN_DURATION = 0.85;
const DARUMA_ONIBASE_SCORE = 55;
const DARUMA_CATCH_BONUS = 25;
const DARUMA_GOAL_PENALTY = 15;
const DARUMA_GOAL_BONUS = 30;

function calcOniScore(caught: number, goals: number): number {
  return Math.max(0, Math.min(200, DARUMA_ONIBASE_SCORE + caught * DARUMA_CATCH_BONUS - goals * DARUMA_GOAL_PENALTY));
}

function calcRunnerScore(progress: number, reachedGoal: boolean): number {
  return Math.min(130, Math.round(progress) + (reachedGoal ? DARUMA_GOAL_BONUS : 0));
}

function phaseToFlag(phase: DarumaPhase, isFastChant = false): number {
  if (phase === 'chant') return isFastChant ? 4 : 1;
  if (phase === 'look') return 2;
  return 0;
}

function flagToPhase(flag: number): { phase: DarumaPhase; isFast: boolean } {
  if (flag === 4) return { phase: 'chant', isFast: true };
  if (flag === 1) return { phase: 'chant', isFast: false };
  if (flag === 2) return { phase: 'look', isFast: false };
  return { phase: 'go', isFast: false };
}

// Deterministic CPU Oni phase schedule when online so every client sees the exact same red/amber/green lights
function getDeterministicCpuPhase(elapsed: number, seed: number): {
  phase: DarumaPhase;
  phaseElapsed: number;
} {
  let cursor = 0;
  let cycle = 0;
  while (cycle < 30) {
    const h1 = Math.sin((seed + cycle * 17) * 12.9898) * 43758.5453;
    const r1 = h1 - Math.floor(h1);
    const h2 = Math.sin((seed + cycle * 31) * 78.233) * 43758.5453;
    const r2 = h2 - Math.floor(h2);
    const goDur = 1.35 + r1 * 0.95; // 1.35..2.30s
    const lookDur = 1.05 + r2 * 0.65; // 1.05..1.70s

    if (elapsed < cursor + goDur) return { phase: 'go', phaseElapsed: elapsed - cursor };
    cursor += goDur;
    if (elapsed < cursor + DARUMA_CHANT_DURATION) return { phase: 'chant', phaseElapsed: elapsed - cursor };
    cursor += DARUMA_CHANT_DURATION;
    if (elapsed < cursor + lookDur) return { phase: 'look', phaseElapsed: elapsed - cursor };
    cursor += lookDur;
    cycle += 1;
  }
  return { phase: 'go', phaseElapsed: 0 };
}

interface RunnerHudRow {
  id: number;
  name: string;
  color: string;
  progress: number;
  status: 'idle' | 'move' | 'stun' | 'goal';
  isMe: boolean;
  isOnlineFriend: boolean;
}

export const BossDrumFreezeGame: React.FC<SharedMiniGameProps> = ({
  participants,
  humanPlayerId,
  cpuDifficulty,
  onFinishAll,
}) => {
  const sfx = useMiniGameSfx();
  const { isMobileMode } = useControlMode();
  const liveSync = useLiveSync();

  const bossSeed = useMemo(
    () =>
      liveSync.isOnlineLive
        ? liveSync.roundSeed % Math.max(1, participants.length)
        : Math.floor(Math.random() * Math.max(1, participants.length)),
    [liveSync.isOnlineLive, liveSync.roundSeed, participants.length],
  );
  const teams = useMemo(
    () => makeBalancedTeams(participants, '1v3', humanPlayerId, bossSeed),
    [participants, humanPlayerId, bossSeed],
  );

  const bossPlayer = teams.teamA[0];
  const bossUid = bossPlayer && liveSync.isOnlineLive ? liveSync.uidBySeat[bossPlayer.id] ?? '' : '';
  const isHumanBoss = teams.humanTeam === 'A';
  const isRemoteHumanBoss = Boolean(!isHumanBoss && liveSync.isOnlineLive && bossUid);

  const [timeLeft, setTimeLeft] = useState(FREEZE_TIME);
  const [phase, setPhase] = useState<DarumaPhase>('go');
  const [isFastChantUi, setIsFastChantUi] = useState(false);
  const [phaseProgress, setPhaseProgress] = useState(0); // chant fill 0..1 or look cap 0..1
  const [canTriggerChant, setCanTriggerChant] = useState(false);
  const [cooldownPct, setCooldownPct] = useState(0);
  const [fastReadyPct, setFastReadyPct] = useState(1);
  const [canReleaseLook, setCanReleaseLook] = useState(false);
  const [caughtCount, setCaughtCount] = useState(0);
  const [goalCount, setGoalCount] = useState(0);
  const [catchFlash, setCatchFlash] = useState('');
  const [scoreA, setScoreA] = useState(DARUMA_ONIBASE_SCORE);
  const [scoreB, setScoreB] = useState(0);
  const [runnerHud, setRunnerHud] = useState<RunnerHudRow[]>([]);
  const [myStunned, setMyStunned] = useState(false);
  const [myGoal, setMyGoal] = useState(false);
  const [isHoldingMove, setIsHoldingMove] = useState(false);

  const phaseRef = useRef<DarumaPhase>('go');
  const activeChantDurRef = useRef(DARUMA_CHANT_DURATION);
  const phaseElapsedRef = useRef(0);
  const runnerPressRef = useRef(false);
  const bossActionReqRef = useRef<'chant' | 'fast' | 'go' | null>(null);
  const finishedRef = useRef(false);
  const finishRef = useRef(onFinishAll);
  finishRef.current = onFinishAll;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (isHumanBoss) {
          if (!e.repeat) {
            if (phaseRef.current === 'go') bossActionReqRef.current = 'chant';
            else if (phaseRef.current === 'look') bossActionReqRef.current = 'go';
          }
        } else {
          runnerPressRef.current = true;
          setIsHoldingMove(true);
        }
      } else if (e.code === 'KeyF' && isHumanBoss && !e.repeat && phaseRef.current === 'go') {
        bossActionReqRef.current = 'fast';
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        runnerPressRef.current = false;
        setIsHoldingMove(false);
      }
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

      {/* Big readable 3-phase signal banner */}
      <div
        data-testid="daruma-phase-banner"
        data-phase={phase}
        className={`w-full rounded-xl border-2 px-3 py-1.5 flex items-center justify-between gap-2 transition-colors ${
          catchFlash
            ? 'border-[#B91C1C] bg-[#DC2626] text-white'
            : phase === 'look'
              ? 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]'
              : phase === 'chant'
                ? isFastChantUi
                  ? 'border-[#7C3AED] bg-[#F3E8FF] text-[#5B21B6]'
                  : 'border-[#CA8A04] bg-[#FEF9C3] text-[#854D0E]'
                : 'border-[#16A34A] bg-[#DCFCE7] text-[#166534]'
        }`}
      >
        <span className="font-num text-xs sm:text-sm font-black shrink-0">
          {timeLeft.toFixed(1)}s
        </span>
        <span className="font-display text-xs sm:text-sm font-black text-center flex-1 truncate">
          {catchFlash
            ? catchFlash
            : phase === 'look'
              ? '🔴 赤信号！ピタッと止まれ！'
              : phase === 'chant'
                ? isFastChantUi
                  ? '⚡ フェイント急旋回！ころんだっ！'
                  : '🟡 だるまさんが… ころんだ！'
                : '🟢 青信号！今のうちに進め！'}
        </span>
        <span className="text-[10px] sm:text-xs font-black shrink-0">
          捕{caughtCount} / 着{goalCount}
        </span>
      </div>

      {/* Phase timing gauge (chant warning or look cap countdown) */}
      <div className="w-full h-2 rounded-full bg-[#E2E8F0] overflow-hidden border border-[#CBD5E1]">
        {phase === 'chant' && (
          <div
            className="h-full bg-[#EAB308] transition-[width] duration-75"
            style={{ width: `${Math.min(100, Math.round(phaseProgress * 100))}%` }}
          />
        )}
        {phase === 'look' && (
          <div
            className="h-full bg-[#DC2626] transition-[width] duration-75"
            style={{ width: `${Math.max(0, 100 - Math.round(phaseProgress * 100))}%` }}
          />
        )}
        {phase === 'go' && (
          <div
            className="h-full bg-[#22C55E] transition-[width] duration-75"
            style={{ width: `${Math.min(100, Math.round(cooldownPct * 100))}%` }}
          />
        )}
      </div>

      <MiniGame3DStage
        ariaLabel="1対3 鬼だるまさんがころんだ"
        skyHex={0xdcfce7}
        className="h-48 sm:h-60 w-full"
        onSetup={({ scene, camera, maxAniso, track }) => {
          const baseCamPos = new THREE.Vector3(0, 4.3, 8.9);
          camera.position.copy(baseCamPos);
          camera.lookAt(0, 0.9, -0.8);

          const bgColor = new THREE.Color(0xdcfce7);
          const bgGo = new THREE.Color(0xdcfce7);
          const bgChant = new THREE.Color(0xfef08a);
          const bgLook = new THREE.Color(0xfecaca);
          scene.background = bgColor;

          addFestivalLighting(scene, { skyHex: 0xfffbeb, groundHex: 0x7c2d12, keyIntensity: 1.45, warm: true });
          const bursts = createBurstPool(scene, track, 80);
          const rings = createRingPool(scene, track, 16);
          const shake = createCameraShake();
          const woodTex = track(createWoodBoardTexture(maxAniso));
          const darumaTex = track(createDarumaFaceTexture(maxAniso));
          const shadowTex = track(createContactShadowTexture());

          const trackFloor = new THREE.Mesh(
            track(new THREE.BoxGeometry(9.6, 0.35, 9.4)),
            track(new THREE.MeshStandardMaterial({ map: woodTex, color: 0xe7e5e4, roughness: 0.78 })),
          );
          trackFloor.position.y = -0.18;
          scene.add(trackFloor);

          // Start line & goal line decals
          const startLine = new THREE.Mesh(
            track(new THREE.BoxGeometry(8.2, 0.04, 0.16)),
            track(new THREE.MeshBasicMaterial({ color: 0x64748b })),
          );
          startLine.position.set(0, 0.02, 2.95);
          const goalLine = new THREE.Mesh(
            track(new THREE.BoxGeometry(8.2, 0.05, 0.28)),
            track(new THREE.MeshBasicMaterial({ color: 0xfacc15 })),
          );
          goalLine.position.set(0, 0.025, -2.35);
          scene.add(startLine, goalLine);

          // Red torii goal gate
          const toriiMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
          [-2.9, 2.9].forEach((tx) => {
            const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 10)), toriiMat);
            p.position.set(tx, 1.8, -3.2);
            scene.add(p);
          });
          const bar = new THREE.Mesh(track(new THREE.BoxGeometry(6.9, 0.34, 0.36)), toriiMat);
          bar.position.set(0, 3.45, -3.2);
          scene.add(bar);

          // Signal lantern bulbs on the Torii so players can read Green / Amber / Red in 3D space!
          const signalBulbMat = track(
            new THREE.MeshStandardMaterial({
              color: 0x22c55e,
              emissive: 0x22c55e,
              emissiveIntensity: 0.9,
              roughness: 0.25,
            }),
          );
          const signalBulbs: THREE.Mesh[] = [];
          [-1.8, 0, 1.8].forEach((sx) => {
            const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 16, 12)), signalBulbMat);
            bulb.position.set(sx, 3.45, -2.9);
            scene.add(bulb);
            signalBulbs.push(bulb);
          });

          const lanterns = addLanternString(scene, track, { width: 9.2, y: 2.9, z: -2.9, count: 6 });

          // Giant Oni Daruma + real Oni player's character pawn beside it
          const oni = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.92, 20, 16)),
            track(new THREE.MeshStandardMaterial({ map: darumaTex, roughness: 0.38 })),
          );
          oni.position.set(0, 1.0, -3.25);
          oni.rotation.y = Math.PI;
          scene.add(oni);

          if (bossPlayer) {
            const oniOwnerPawn = createCharacterPawnGroup(
              bossPlayer.characterId,
              CHARACTERS[bossPlayer.characterId].color,
              shadowTex,
            );
            oniOwnerPawn.scale.setScalar(0.58);
            oniOwnerPawn.position.set(1.35, 0, -3.25);
            scene.add(oniOwnerPawn);
          }

          // Danger glow strip along floor when red
          const dangerStripMat = track(
            new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0 }),
          );
          const dangerStrip = new THREE.Mesh(track(new THREE.PlaneGeometry(8.8, 6.2)), dangerStripMat);
          dangerStrip.rotation.x = -Math.PI / 2;
          dangerStrip.position.set(0, 0.015, 0.2);
          scene.add(dangerStrip);

          const runners = teams.teamB.map((p, idx) => {
            const pawn = createCharacterPawnGroup(p.characterId, CHARACTERS[p.characterId].color, shadowTex);
            pawn.scale.setScalar(0.68);
            const x = teams.teamB.length === 1 ? 0 : -2.2 + (idx * 4.4) / Math.max(1, teams.teamB.length - 1);
            pawn.position.set(x, 0, 2.95);
            scene.add(pawn);
            const uid = liveSync.isOnlineLive ? liveSync.uidBySeat[p.id] ?? '' : '';
            const isRemoteFriend = Boolean(uid && uid !== liveSync.myUid);
            return {
              id: p.id,
              name: p.id === humanPlayerId ? 'あなた' : p.name,
              color: CHARACTERS[p.characterId].color,
              uid,
              isRemoteFriend,
              pawn,
              progress: 0,
              displayProgress: 0,
              stunned: 0,
              reachedGoal: false,
              isMoving: false,
              lastRemoteSeq: 0,
              lastRemoteFlag: 0,
              speedVar: 0.86 + idx * 0.12,
              riskProb: 0.02 + idx * 0.012,
              stopDelay: 0.35,
            };
          });

          const skill = getCpuSkillFactor(cpuDifficulty);
          let elapsed = 0;
          let localTurnTimer = 1.45;
          let fastCooldown = 0;
          let catchFlashTimer = 0;
          let totalCaught = 0;
          let lastUi = 0;
          let lastLivePublish = 0;
          let lastMyAction = 'stop';

          const setPhaseInternal = (next: DarumaPhase, broadcast: boolean, fastChant = false) => {
            if (phaseRef.current === next && next !== 'chant') return;
            phaseRef.current = next;
            phaseElapsedRef.current = 0;
            activeChantDurRef.current = next === 'chant' && fastChant ? DARUMA_FAST_CHANT_DURATION : DARUMA_CHANT_DURATION;
            setPhase(next);
            setIsFastChantUi(next === 'chant' && fastChant);

            if (next === 'chant') {
              // Assign realistic greedy per-runner reaction stop delays on EVERY chant!
              runners.forEach((r) => {
                const greed = r.progress > 55 ? 0.12 : 0;
                // Spread ~0.24s..0.70s so normal chants catch ~30% and fast feints catch ~70%!
                r.stopDelay = 0.24 + greed + Math.random() * (fastChant ? 0.44 : 0.36);
              });
              signalBulbMat.color.setHex(fastChant ? 0xa855f7 : 0xfacc15);
              signalBulbMat.emissive.setHex(fastChant ? 0xa855f7 : 0xfacc15);
              signalBulbMat.emissiveIntensity = fastChant ? 1.45 : 1.15;
              sfx.playClick();
            } else if (next === 'look') {
              signalBulbMat.color.setHex(0xef4444);
              signalBulbMat.emissive.setHex(0xef4444);
              signalBulbMat.emissiveIntensity = 1.35;
              rings.emit(new THREE.Vector3(0, 0.25, -3.1), 0xef4444, 3.8, 0);
              shake.add(0.32);
              sfx.playMinus();
            } else {
              signalBulbMat.color.setHex(0x22c55e);
              signalBulbMat.emissive.setHex(0x22c55e);
              signalBulbMat.emissiveIntensity = 0.9;
              rings.emit(new THREE.Vector3(0, 0.25, -3.1), 0x22c55e, 3.0, 0);
            }

            if (broadcast && liveSync.isOnlineLive && isHumanBoss) {
              const gCount = runners.filter((r) => r.reachedGoal).length;
              liveSync.publishState({
                score: calcOniScore(totalCaught, gCount),
                x: totalCaught,
                z: Math.min(199, elapsed),
                flag: phaseToFlag(next, fastChant),
                action: next === 'chant' && fastChant ? 'look' : next,
                immediate: true,
              });
            }
          };

          // Publish initial state in online mode
          if (liveSync.isOnlineLive) {
            liveSync.publishState({
              score: isHumanBoss ? DARUMA_ONIBASE_SCORE : 0,
              x: 0,
              z: 0,
              flag: 0,
              action: isHumanBoss ? 'go' : 'stop',
              immediate: true,
            });
          }

          return {
            onFrame: (dt) => {
              if (finishedRef.current) return;
              elapsed += dt;
              phaseElapsedRef.current += dt;
              if (fastCooldown > 0) fastCooldown = Math.max(0, fastCooldown - dt);
              if (catchFlashTimer > 0) {
                catchFlashTimer = Math.max(0, catchFlashTimer - dt);
                if (catchFlashTimer === 0) setCatchFlash('');
              }
              const rem = Math.max(0, FREEZE_TIME - elapsed);

              // -------- 1. Phase control (Human Oni / Remote Human Oni / Deterministic CPU Oni / Local CPU Oni) --------
              if (isHumanBoss) {
                if (phaseRef.current === 'go') {
                  if (bossActionReqRef.current === 'fast' && phaseElapsedRef.current >= DARUMA_MIN_GO_COOLDOWN && fastCooldown <= 0) {
                    bossActionReqRef.current = null;
                    fastCooldown = DARUMA_FAST_COOLDOWN;
                    setPhaseInternal('chant', true, true);
                  } else if (bossActionReqRef.current === 'chant' && phaseElapsedRef.current >= DARUMA_MIN_GO_COOLDOWN) {
                    bossActionReqRef.current = null;
                    setPhaseInternal('chant', true, false);
                  } else if (bossActionReqRef.current === 'chant' || bossActionReqRef.current === 'fast') {
                    bossActionReqRef.current = null;
                  }
                } else if (phaseRef.current === 'chant') {
                  if (phaseElapsedRef.current >= activeChantDurRef.current) {
                    setPhaseInternal('look', true);
                  }
                } else if (phaseRef.current === 'look') {
                  const wantRelease = bossActionReqRef.current === 'go' && phaseElapsedRef.current >= DARUMA_MIN_LOOK_DURATION;
                  const forcedTimeout = phaseElapsedRef.current >= DARUMA_MAX_LOOK_DURATION;
                  if (wantRelease || forcedTimeout) {
                    bossActionReqRef.current = null;
                    setPhaseInternal('go', true);
                  }
                }
              } else if (isRemoteHumanBoss) {
                const remoteBoss = liveSync.remoteStatesRef.current[bossUid];
                if (remoteBoss) {
                  const decoded = flagToPhase(remoteBoss.flag);
                  if (decoded.phase !== phaseRef.current) {
                    setPhaseInternal(decoded.phase, false, decoded.isFast);
                  }
                }
                // Safety fallback: never let a disconnected Oni freeze the round forever
                if (phaseRef.current === 'chant' && phaseElapsedRef.current >= activeChantDurRef.current + 0.35) {
                  setPhaseInternal('look', false);
                } else if (phaseRef.current === 'look' && phaseElapsedRef.current >= DARUMA_MAX_LOOK_DURATION + 0.4) {
                  setPhaseInternal('go', false);
                }
              } else if (liveSync.isOnlineLive) {
                const det = getDeterministicCpuPhase(elapsed, liveSync.roundSeed);
                if (det.phase !== phaseRef.current) {
                  setPhaseInternal(det.phase, false);
                }
              } else {
                // Local offline CPU Oni with occasional quick-snap feints!
                if (phaseRef.current === 'go') {
                  localTurnTimer -= dt;
                  if (localTurnTimer <= 0) {
                    setPhaseInternal('chant', false, Math.random() < 0.3);
                  }
                } else if (phaseRef.current === 'chant') {
                  if (phaseElapsedRef.current >= activeChantDurRef.current) {
                    setPhaseInternal('look', false);
                    localTurnTimer = 1.05 + Math.random() * 0.55;
                  }
                } else if (phaseRef.current === 'look') {
                  localTurnTimer -= dt;
                  if (localTurnTimer <= 0 || phaseElapsedRef.current >= DARUMA_MAX_LOOK_DURATION) {
                    setPhaseInternal('go', false);
                    localTurnTimer = 1.3 + Math.random() * 0.85;
                  }
                }
              }

              const curPhase = phaseRef.current;
              const isDangerActive = curPhase === 'look' && phaseElapsedRef.current >= DARUMA_GRACE_DURATION;

              // Smoothly tint 3D sky background per signal phase without recreating WebGL context
              const targetBg = curPhase === 'look' ? bgLook : curPhase === 'chant' ? bgChant : bgGo;
              bgColor.lerp(targetBg, 1 - Math.exp(-10 * dt));
              scene.background = bgColor;

              // Animate Giant Oni + signal bulbs + floor glow
              const targetRotY = curPhase === 'look' ? 0 : Math.PI;
              oni.rotation.y = THREE.MathUtils.lerp(oni.rotation.y, targetRotY, 1 - Math.exp(-15 * dt));
              oni.rotation.z = curPhase === 'chant' ? Math.sin(elapsed * 32) * 0.14 : 0;
              signalBulbs.forEach((b, i) => {
                const s = curPhase === 'chant' ? 1 + Math.sin(elapsed * 22 + i) * 0.2 : 1;
                b.scale.setScalar(s);
              });
              dangerStripMat.opacity = isDangerActive ? 0.14 + Math.sin(elapsed * 12) * 0.04 : curPhase === 'chant' ? 0.06 : 0;

              // -------- 2. Runner simulation & real-time remote mirroring --------
              let newlyCaught = 0;
              runners.forEach((r) => {
                if (r.isRemoteFriend) {
                  // Mirror real online friend directly from Firestore live state!
                  const rs = liveSync.remoteStatesRef.current[r.uid];
                  if (rs) {
                    r.progress = Math.max(0, Math.min(100, rs.z));
                    r.reachedGoal = rs.flag === 3 || r.progress >= 100;
                    r.isMoving = rs.flag === 1;
                    if (rs.flag === 2 && rs.seq !== r.lastRemoteSeq && r.lastRemoteFlag !== 2) {
                      r.stunned = DARUMA_STUN_DURATION;
                      newlyCaught += 1;
                      bursts.emit(r.pawn.position, 0xef4444, 14, 4.2);
                      rings.emit(r.pawn.position, 0xef4444, 2.0, 0.05);
                      shake.add(0.32);
                    }
                    r.lastRemoteSeq = rs.seq;
                    r.lastRemoteFlag = rs.flag;
                  }
                  if (r.stunned > 0) r.stunned = Math.max(0, r.stunned - dt);
                } else {
                  if (r.stunned > 0) r.stunned = Math.max(0, r.stunned - dt);
                  if (r.reachedGoal) {
                    r.isMoving = false;
                  } else {
                    const isMe = r.id === humanPlayerId && !isHumanBoss;
                    let wantMove = false;
                    if (r.stunned <= 0) {
                      if (isMe) {
                        wantMove = runnerPressRef.current;
                      } else {
                        // Greedy realistic CPU: keeps pushing through chant until personal stopDelay (so fast feints catch them!)
                        if (curPhase === 'go') {
                          wantMove = true;
                        } else if (curPhase === 'chant') {
                          wantMove = phaseElapsedRef.current < r.stopDelay;
                        } else {
                          const totalSinceChant = activeChantDurRef.current + phaseElapsedRef.current;
                          const skiddingPast = totalSinceChant < r.stopDelay;
                          const impatientSneak = isDangerActive && phaseElapsedRef.current > 0.65 && Math.random() < r.riskProb / skill;
                          wantMove = skiddingPast || impatientSneak;
                        }
                      }
                    }

                    r.isMoving = wantMove;
                    if (wantMove) {
                      if (isDangerActive) {
                        // Caught moving AFTER reaction grace period!
                        r.stunned = DARUMA_STUN_DURATION;
                        r.progress = Math.max(0, r.progress - 18);
                        r.isMoving = false;
                        newlyCaught += 1;
                        catchFlashTimer = 0.75;
                        setCatchFlash(`💥 ${r.name} 捕獲！ +${DARUMA_CATCH_BONUS}点`);
                        bursts.emit(r.pawn.position, 0xef4444, 18, 4.9);
                        rings.emit(r.pawn.position, 0xef4444, 2.5, 0.05);
                        shake.add(0.48);
                        sfx.playMinus();
                        if (isMe && liveSync.isOnlineLive) {
                          lastMyAction = 'caught';
                          liveSync.publishState({
                            score: calcRunnerScore(r.progress, false),
                            z: r.progress,
                            flag: 2,
                            action: 'caught',
                            immediate: true,
                          });
                        }
                      } else {
                        const speed = isMe ? 16.5 : 12.5 * skill * r.speedVar;
                        r.progress = Math.min(100, r.progress + speed * dt);
                        if (r.progress >= 100 && !r.reachedGoal) {
                          r.reachedGoal = true;
                          r.isMoving = false;
                          bursts.emit(r.pawn.position, 0xfacc15, 22, 5.2);
                          rings.emit(r.pawn.position, 0x22c55e, 2.6, 0.05);
                          sfx.playSuccess();
                          if (isMe && liveSync.isOnlineLive) {
                            lastMyAction = 'goal';
                            liveSync.publishState({
                              score: calcRunnerScore(100, true),
                              z: 100,
                              flag: 3,
                              action: 'goal',
                              immediate: true,
                            });
                          }
                        }
                      }
                    }

                    // Publish local human runner's throttled state so online friends see us move in real time!
                    if (isMe && liveSync.isOnlineLive && !r.reachedGoal && r.stunned <= 0) {
                      const nextAction = wantMove ? 'move' : 'stop';
                      if (nextAction !== lastMyAction || elapsed - lastLivePublish >= 0.28) {
                        lastMyAction = nextAction;
                        lastLivePublish = elapsed;
                        liveSync.publishState({
                          score: calcRunnerScore(r.progress, false),
                          z: r.progress,
                          flag: wantMove ? 1 : 0,
                          action: nextAction,
                          immediate: nextAction === 'stop',
                        });
                      }
                    }
                  }
                }

                r.displayProgress = THREE.MathUtils.lerp(r.displayProgress, r.progress, 1 - Math.exp(-12 * dt));
                r.pawn.position.z = 2.95 - (r.displayProgress / 100) * 5.3;
                r.pawn.position.y = r.isMoving && !r.reachedGoal && r.stunned <= 0
                  ? Math.abs(Math.sin(elapsed * 12 + r.id)) * 0.22
                  : r.reachedGoal
                    ? Math.abs(Math.sin(elapsed * 6 + r.id)) * 0.14
                    : 0;
                r.pawn.rotation.z = r.stunned > 0 ? Math.sin(elapsed * 38) * 0.28 : 0;
              });

              if (newlyCaught > 0) {
                totalCaught += newlyCaught;
              }

              const goalRunners = runners.filter((r) => r.reachedGoal).length;
              const bestRunnerScore = Math.max(
                0,
                ...runners.map((r) => calcRunnerScore(r.progress, r.reachedGoal)),
              );
              const oniPts = calcOniScore(totalCaught, goalRunners);

              lanterns.forEach((l, i) => {
                l.rotation.z = Math.sin(elapsed * 2.2 + i) * 0.08;
              });

              if (Math.abs(elapsed - lastUi) >= 0.08 || rem <= 0) {
                lastUi = elapsed;
                setTimeLeft(rem);
                setCaughtCount(totalCaught);
                setGoalCount(goalRunners);
                setScoreA(oniPts);
                setScoreB(bestRunnerScore);
                if (curPhase === 'chant') {
                  setPhaseProgress(Math.min(1, phaseElapsedRef.current / activeChantDurRef.current));
                } else if (curPhase === 'look') {
                  setPhaseProgress(Math.min(1, phaseElapsedRef.current / DARUMA_MAX_LOOK_DURATION));
                } else {
                  setPhaseProgress(0);
                }
                setCooldownPct(
                  curPhase === 'go' ? Math.min(1, phaseElapsedRef.current / DARUMA_MIN_GO_COOLDOWN) : 1,
                );
                setFastReadyPct(Math.max(0, Math.min(1, 1 - fastCooldown / DARUMA_FAST_COOLDOWN)));
                setCanTriggerChant(curPhase === 'go' && phaseElapsedRef.current >= DARUMA_MIN_GO_COOLDOWN);
                setCanReleaseLook(curPhase === 'look' && phaseElapsedRef.current >= DARUMA_MIN_LOOK_DURATION);

                const myRunner = runners.find((r) => r.id === humanPlayerId);
                setMyStunned(Boolean(myRunner && myRunner.stunned > 0));
                setMyGoal(Boolean(myRunner && myRunner.reachedGoal));

                setRunnerHud(
                  runners.map((r) => ({
                    id: r.id,
                    name: r.name,
                    color: r.color,
                    progress: Math.round(r.progress),
                    status: r.reachedGoal ? 'goal' : r.stunned > 0 ? 'stun' : r.isMoving ? 'move' : 'idle',
                    isMe: r.id === humanPlayerId,
                    isOnlineFriend: r.isRemoteFriend,
                  })),
                );
              }

              bursts.update(dt);
              rings.update(dt);
              shake.update(camera, baseCamPos, dt);

              const allRunnersGoaled = runners.length > 0 && goalRunners >= runners.length;
              if (rem <= 0 || allRunnersGoaled) {
                finishedRef.current = true;
                const finalOut: Record<number, number> = {};
                participants.forEach((p) => {
                  if (teams.teamAIds.has(p.id)) {
                    finalOut[p.id] = oniPts;
                  } else {
                    const rr = runners.find((r) => r.id === p.id);
                    finalOut[p.id] = rr ? calcRunnerScore(rr.progress, rr.reachedGoal) : 0;
                  }
                });
                if (liveSync.isOnlineLive && humanPlayerId !== null) {
                  liveSync.publishState({
                    score: finalOut[humanPlayerId] ?? 0,
                    z: isHumanBoss ? Math.min(199, elapsed) : Math.round(runners.find((r) => r.id === humanPlayerId)?.progress ?? 0),
                    flag: isHumanBoss ? phaseToFlag(curPhase) : 3,
                    action: 'goal',
                    immediate: true,
                  });
                }
                sfx.playSuccess();
                finishRef.current(finalOut);
              }
            },
          };
        }}
      />

      {/* Compact live progress strip for all 3 runners */}
      {runnerHud.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5 w-full">
          {runnerHud.map((r) => (
            <div
              key={r.id}
              className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                r.status === 'goal'
                  ? 'border-[#16A34A] bg-[#DCFCE7] text-[#166534]'
                  : r.status === 'stun'
                    ? 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]'
                    : r.isMe
                      ? 'border-[#0EA5E9] bg-[#F0F9FF] text-[#0369A1]'
                      : 'border-[#CBD5E1] bg-white text-[#334155]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 min-w-0">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
                  <span className="truncate">{r.name}</span>
                </span>
                <span className="font-num font-black shrink-0">
                  {r.status === 'goal' ? '着!' : r.status === 'stun' ? '!' : `${r.progress}%`}
                </span>
              </div>
              <div className="mt-0.5 h-1.5 w-full rounded-full bg-black/10 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    r.status === 'goal'
                      ? 'bg-[#16A34A]'
                      : r.status === 'stun'
                        ? 'bg-[#DC2626]'
                        : 'bg-[#0284C7]'
                  }`}
                  style={{ width: `${r.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Action Control Button (Oni / Runner) */}
      {humanPlayerId !== null && (
        isHumanBoss ? (
          <div className="grid grid-cols-2 gap-2 w-full max-w-md touch-none select-none">
            <button
              type="button"
              data-testid="daruma-action-btn"
              disabled={
                phase === 'chant' ||
                (phase === 'go' && !canTriggerChant) ||
                (phase === 'look' && !canReleaseLook)
              }
              onPointerDown={(e) => {
                e.preventDefault();
                if (phase === 'go' && canTriggerChant) bossActionReqRef.current = 'chant';
                else if (phase === 'look' && canReleaseLook) bossActionReqRef.current = 'go';
              }}
              className={`relative overflow-hidden rounded-xl border-2 border-[#1F2421] font-display font-black text-white shadow touch-control-surface transition-transform active:scale-95 disabled:opacity-65 ${
                isMobileMode ? 'py-3.5 text-sm' : 'py-3 text-sm'
              } ${
                phase === 'chant'
                  ? 'bg-[#CA8A04]'
                  : phase === 'look'
                    ? 'bg-[#15803D]'
                    : canTriggerChant
                      ? 'bg-[#DC2626]'
                      : 'bg-[#64748B]'
              }`}
            >
              {phase === 'go' && !canTriggerChant && (
                <span
                  className="absolute inset-y-0 left-0 bg-white/25 pointer-events-none"
                  style={{ width: `${Math.round(cooldownPct * 100)}%` }}
                />
              )}
              <span className="relative z-10">
                {phase === 'chant'
                  ? 'ころんだ！'
                  : phase === 'look'
                    ? canReleaseLook
                      ? '青に戻す'
                      : '見張り中…'
                    : canTriggerChant
                      ? '通常「ころんだ！」'
                      : 'チャージ中…'}
              </span>
            </button>
            <button
              type="button"
              data-testid="daruma-feint-btn"
              disabled={phase !== 'go' || !canTriggerChant || fastReadyPct < 1}
              onPointerDown={(e) => {
                e.preventDefault();
                if (phase === 'go' && canTriggerChant && fastReadyPct >= 1) {
                  bossActionReqRef.current = 'fast';
                }
              }}
              className="relative overflow-hidden rounded-xl border-2 border-[#1F2421] bg-[#7C3AED] font-display font-black text-white shadow touch-control-surface transition-transform active:scale-95 disabled:opacity-55 py-3.5 text-sm"
            >
              {fastReadyPct < 1 && (
                <span
                  className="absolute inset-y-0 left-0 bg-white/25 pointer-events-none"
                  style={{ width: `${Math.round(fastReadyPct * 100)}%` }}
                />
              )}
              <span className="relative z-10">
                {fastReadyPct >= 1 ? '⚡ 急旋回フェイント' : 'フェイント準備中'}
              </span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="daruma-action-btn"
            disabled={myGoal}
            onPointerDown={(e) => {
              e.preventDefault();
              runnerPressRef.current = true;
              setIsHoldingMove(true);
            }}
            onPointerUp={() => {
              runnerPressRef.current = false;
              setIsHoldingMove(false);
            }}
            onPointerCancel={() => {
              runnerPressRef.current = false;
              setIsHoldingMove(false);
            }}
            onPointerLeave={() => {
              runnerPressRef.current = false;
              setIsHoldingMove(false);
            }}
            className={`w-full max-w-md rounded-xl border-2 border-[#1F2421] font-display font-black text-white shadow touch-control-surface transition-all ${
              isHoldingMove ? 'scale-[0.98]' : ''
            } ${
              isMobileMode ? 'py-4 text-lg' : 'py-3.5 text-base'
            } ${
              myGoal
                ? 'bg-[#16A34A]'
                : myStunned
                  ? 'bg-[#DC2626]'
                  : phase === 'look'
                    ? 'bg-[#475569]'
                    : phase === 'chant'
                      ? 'bg-[#CA8A04]'
                      : 'bg-[#15803D]'
            }`}
          >
            {myGoal
              ? '鳥居にゴール！仲間を応援しよう！'
              : myStunned
                ? '動いちゃった！硬直中…'
                : phase === 'look'
                  ? '赤信号！手を離して止まれ！'
                  : phase === 'chant'
                    ? 'もうすぐ赤！離す準備！'
                    : isMobileMode
                      ? '長押しで前進！（黄で準備・赤で離す）'
                      : '長押しで前進！(Space / 赤で離せ！)'}
          </button>
        )
      )}
    </div>
  );
};
