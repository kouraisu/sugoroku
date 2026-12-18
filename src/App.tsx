import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, Pause, Volume2, VolumeX } from 'lucide-react';
import {
  BOARD_COURSES,
  CHARACTER_ORDER,
  ITEMS,
  MINIGAME_CATALOG,
} from './game/boardData';
import {
  calculateFinalRankings,
  createInitialPlayers,
  generateFestivalEvent,
  getTileById,
  pickRandomItem,
  pickRandomMiniGame,
  planBoardSteps,
  rollDiceForPlayer,
  simulateCpuMiniGameScore,
} from './game/rules';
import { sound } from './game/sound';
import {
  BoardCourseId,
  EventOutcome,
  FinalRankingEntry,
  GameScreenState,
  ItemId,
  MiniGameId,
  MiniGameParticipantResult,
  PersistedStats,
  PlayerConfig,
  PlayerState,
  TurnPhase,
} from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { SugorokuBoard } from './components/SugorokuBoard';
import { CameraViewMode, Sugoroku3DViewport } from './components/Sugoroku3DViewport';
import {
  BranchChoiceModal,
  MiniGameCatalogModal,
  PauseModal,
  ShopModal,
  TileEventModal,
  VictoryModal,
} from './components/GameModals';
import { MiniGameModal } from './components/MiniGameModal';

const STATS_STORAGE_KEY = 'wakuwaku_sugoroku_stats_v1';

const DEFAULT_CONFIGS: PlayerConfig[] = [
  { name: 'あなた', characterId: CHARACTER_ORDER[0], isCpu: false },
  { name: 'ポン吉', characterId: CHARACTER_ORDER[1], isCpu: true },
  { name: 'カッパ丸', characterId: CHARACTER_ORDER[2], isCpu: true },
  { name: 'ミケ姫', characterId: CHARACTER_ORDER[3], isCpu: true },
];

function loadStats(): PersistedStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedStats> | null;
      if (parsed && typeof parsed === 'object') {
        return {
          gamesPlayed: typeof parsed.gamesPlayed === 'number' ? parsed.gamesPlayed : 0,
          minigamesPlayed: typeof parsed.minigamesPlayed === 'number' ? parsed.minigamesPlayed : 0,
          bestCoins: typeof parsed.bestCoins === 'number' ? parsed.bestCoins : 0,
          lastWinnerName: typeof parsed.lastWinnerName === 'string' ? parsed.lastWinnerName : null,
        };
      }
    }
  } catch {
    // Ignore storage issues
  }
  return {
    gamesPlayed: 0,
    minigamesPlayed: 0,
    bestCoins: 0,
    lastWinnerName: null,
  };
}

function saveStats(stats: PersistedStats) {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage issues
  }
}

export default function App() {
  const [screenState, setScreenState] = useState<GameScreenState>('title');
  const [courseId, setCourseId] = useState<BoardCourseId>('standard');
  const [playerCount, setPlayerCount] = useState<number>(4);
  const [playerConfigs, setPlayerConfigs] = useState<PlayerConfig[]>(DEFAULT_CONFIGS);
  const [muted, setMuted] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('follow');
  const [stats, setStats] = useState<PersistedStats>(loadStats);

  // Active Match State
  const [players, setPlayers] = useState<PlayerState[]>(() =>
    createInitialPlayers(DEFAULT_CONFIGS),
  );
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState<number>(0);
  const [turnNumber, setTurnNumber] = useState<number>(1);
  const [phase, setPhase] = useState<TurnPhase>('ready');
  const [diceValues, setDiceValues] = useState<number[]>([1]);
  const [diceBonus, setDiceBonus] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('サイコロを振って冒険を始めよう！');

  // Pending Interactive Modals inside Match
  const [branchInfo, setBranchInfo] = useState<{ forkTileId: number; remainingSteps: number } | null>(
    null,
  );
  const [pendingEvent, setPendingEvent] = useState<EventOutcome | null>(null);
  const [activeMiniGame, setActiveMiniGame] = useState<{
    id: MiniGameId;
    isPractice: boolean;
  } | null>(null);
  const [showCatalog, setShowCatalog] = useState<boolean>(false);
  const [finalRankings, setFinalRankings] = useState<FinalRankingEntry[]>([]);

  const lastMiniGameRef = useRef<MiniGameId | null>(null);
  const minigamePlayedThisRoundRef = useRef<boolean>(false);
  const timersRef = useRef<number[]>([]);

  const course = BOARD_COURSES[courseId];

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  // Sync document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = screenState;
  }, [screenState]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sound.muted = next;
      return next;
    });
  }, []);

  const toggleCameraMode = useCallback(() => {
    setCameraMode((prev) => (prev === 'follow' ? 'overview' : 'follow'));
  }, []);

  const startNewGame = useCallback(() => {
    clearScheduledTimers();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const activeConfigs = playerConfigs.slice(0, playerCount);
    const freshPlayers = createInitialPlayers(activeConfigs);
    setPlayers(freshPlayers);
    setCurrentPlayerIndex(0);
    setTurnNumber(1);
    setPhase('ready');
    setDiceValues([1]);
    setDiceBonus(0);
    setCameraMode('follow');
    setBranchInfo(null);
    setPendingEvent(null);
    setActiveMiniGame(null);
    setShowCatalog(false);
    setFinalRankings([]);
    minigamePlayedThisRoundRef.current = false;
    setStatusMessage(`${freshPlayers[0].name} のターン！サイコロを振ってください`);
    setScreenState('playing');
    sound.playSuccess();
  }, [clearScheduledTimers, playerConfigs, playerCount]);

  // Support ?autostart=1 for deterministic verification & quick play
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startNewGame();
    }
    return () => clearScheduledTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finishMatchWithGoal = useCallback(
    (winnerId: number, currentPlayers: PlayerState[]) => {
      const updated = currentPlayers.map((p) =>
        p.id === winnerId ? { ...p, finishedOrder: 1 } : p,
      );
      const rankings = calculateFinalRankings(updated);
      setPlayers(updated);
      setFinalRankings(rankings);
      setScreenState('gameover');
      sound.playFanfare();

      setStats((prev) => {
        const next: PersistedStats = {
          gamesPlayed: prev.gamesPlayed + 1,
          minigamesPlayed: prev.minigamesPlayed,
          bestCoins: Math.max(prev.bestCoins, rankings[0]?.player.coins ?? 0),
          lastWinnerName: rankings[0]?.player.name ?? null,
        };
        saveStats(next);
        return next;
      });
    },
    [],
  );

  const advanceTurn = useCallback(
    (latestPlayers: PlayerState[], fromIndex: number) => {
      const nextIndex = (fromIndex + 1) % latestPlayers.length;
      const wrappedRound = nextIndex === 0;

      if (wrappedRound && !minigamePlayedThisRoundRef.current) {
        // Trigger an exciting end-of-round all-player mini-game!
        const nextMg = pickRandomMiniGame(lastMiniGameRef.current);
        lastMiniGameRef.current = nextMg;
        minigamePlayedThisRoundRef.current = false;
        const mgTitle = MINIGAME_CATALOG.find((m) => m.id === nextMg)?.title ?? 'ミニゲーム';
        setStatusMessage(`ラウンド終了！全員参加ミニゲーム「${mgTitle}」`);
        setCurrentPlayerIndex(0);
        setTurnNumber((t) => t + 1);
        setPhase('minigame_play');
        setActiveMiniGame({ id: nextMg, isPractice: false });
        return;
      }

      if (wrappedRound) {
        minigamePlayedThisRoundRef.current = false;
        setTurnNumber((t) => t + 1);
      }

      setCurrentPlayerIndex(nextIndex);
      setPhase('ready');
      setDiceBonus(0);
      setStatusMessage(`${latestPlayers[nextIndex].name} のターン！`);
    },
    [],
  );

  const launchBoardMiniGame = useCallback(() => {
    const nextMg = pickRandomMiniGame(lastMiniGameRef.current);
    lastMiniGameRef.current = nextMg;
    minigamePlayedThisRoundRef.current = true;
    setPhase('minigame_play');
    setActiveMiniGame({ id: nextMg, isPractice: false });
  }, []);

  const resolveLandedTile = useCallback(
    (tileId: number, currentPlayers: PlayerState[], actorIdx: number) => {
      const actor = currentPlayers[actorIdx];
      const tile = getTileById(course, tileId);

      if (tile.type === 'goal') {
        finishMatchWithGoal(actor.id, currentPlayers);
        return;
      }

      if (tile.type === 'plus') {
        const gain = tile.value ?? 10;
        sound.playCoin();
        const updated = currentPlayers.map((p, idx) =>
          idx === actorIdx ? { ...p, coins: p.coins + gain } : p,
        );
        setPlayers(updated);
        setStatusMessage(`${actor.name} はごほうびマスで +${gain} コイン獲得！`);
        scheduleTimer(() => advanceTurn(updated, actorIdx), 950);
        return;
      }

      if (tile.type === 'minus') {
        const loss = tile.value ?? 10;
        if (actor.shielded) {
          sound.playSuccess();
          const updated = currentPlayers.map((p, idx) =>
            idx === actorIdx ? { ...p, shielded: false } : p,
          );
          setPlayers(updated);
          setStatusMessage(`${actor.name} は厄除けお守りでマイナスを防いだ！`);
          scheduleTimer(() => advanceTurn(updated, actorIdx), 950);
          return;
        }
        sound.playMinus();
        const updated = currentPlayers.map((p, idx) =>
          idx === actorIdx ? { ...p, coins: Math.max(0, p.coins - loss) } : p,
        );
        setPlayers(updated);
        setStatusMessage(`${actor.name} はハプニングで -${loss} コイン失った…`);
        scheduleTimer(() => advanceTurn(updated, actorIdx), 950);
        return;
      }

      if (tile.type === 'item') {
        sound.playCoin();
        if (actor.items.length < 3) {
          const itemId = pickRandomItem();
          const updated = currentPlayers.map((p, idx) =>
            idx === actorIdx ? { ...p, items: [...p.items, itemId] } : p,
          );
          setPlayers(updated);
          setStatusMessage(`${actor.name} は宝箱から「${ITEMS[itemId].name}」を手に入れた！`);
          scheduleTimer(() => advanceTurn(updated, actorIdx), 1000);
        } else {
          const updated = currentPlayers.map((p, idx) =>
            idx === actorIdx ? { ...p, coins: p.coins + 15 } : p,
          );
          setPlayers(updated);
          setStatusMessage(`${actor.name} の持ち物がいっぱいなので +15 コイン獲得！`);
          scheduleTimer(() => advanceTurn(updated, actorIdx), 1000);
        }
        return;
      }

      if (tile.type === 'warp' && tile.warpToId !== undefined) {
        sound.playSuccess();
        const destId = tile.warpToId;
        const updated = currentPlayers.map((p, idx) =>
          idx === actorIdx ? { ...p, tileId: destId } : p,
        );
        setPlayers(updated);
        setStatusMessage(`${actor.name} は不思議な鳥居で一気にワープ！`);
        scheduleTimer(() => advanceTurn(updated, actorIdx), 1050);
        return;
      }

      if (tile.type === 'shop') {
        if (actor.isCpu) {
          if (actor.coins >= 15 && actor.items.length < 3) {
            sound.playCoin();
            const updated = currentPlayers.map((p, idx) =>
              idx === actorIdx
                ? { ...p, coins: p.coins - 15, items: [...p.items, 'power_plus3' as ItemId] }
                : p,
            );
            setPlayers(updated);
            setStatusMessage(`${actor.name} は道具屋で「韋駄天わらじ」を購入した！`);
            scheduleTimer(() => advanceTurn(updated, actorIdx), 900);
          } else {
            setStatusMessage(`${actor.name} は道具屋をのぞいて通り過ぎた。`);
            scheduleTimer(() => advanceTurn(currentPlayers, actorIdx), 900);
          }
        } else {
          setPhase('shop');
          setStatusMessage(`${actor.name} はお祭り道具屋に立ち寄った！`);
        }
        return;
      }

      if (tile.type === 'event') {
        const outcome = generateFestivalEvent();
        if (actor.isCpu) {
          const updated = currentPlayers.map((p, idx) => {
            if (idx !== actorIdx) return p;
            const nextItems =
              outcome.grantItem && p.items.length < 3
                ? [...p.items, outcome.grantItem]
                : p.items;
            return {
              ...p,
              coins: Math.max(0, p.coins + outcome.coinDelta),
              stars: p.stars + outcome.starDelta,
              items: nextItems,
            };
          });
          setPlayers(updated);
          setStatusMessage(`${actor.name}: ${outcome.title}`);
          scheduleTimer(() => advanceTurn(updated, actorIdx), 1050);
        } else {
          setPendingEvent(outcome);
          setPhase('tile_event');
          setStatusMessage(`${actor.name}: ${outcome.title}`);
        }
        return;
      }

      if (tile.type === 'minigame' || tile.type === 'duel') {
        setStatusMessage(
          tile.type === 'duel'
            ? `${actor.name} が大勝負マスに停止！ミニゲーム開戦！`
            : `${actor.name} がミニゲームマスに停止！全員で勝負！`,
        );
        scheduleTimer(() => launchBoardMiniGame(), 650);
        return;
      }

      scheduleTimer(() => advanceTurn(currentPlayers, actorIdx), 700);
    },
    [advanceTurn, course, finishMatchWithGoal, launchBoardMiniGame, scheduleTimer],
  );

  const animateStepSequence = useCallback(
    (
      startTileId: number,
      steps: number,
      workingPlayers: PlayerState[],
      actorIdx: number,
    ) => {
      const plan = planBoardSteps(course, startTileId, steps);
      const path = plan.visitedTileIds;

      if (path.length === 0) {
        if (plan.awaitingBranch) {
          const actor = workingPlayers[actorIdx];
          if (actor.isCpu) {
            const forkTile = getTileById(course, plan.landedTileId);
            const chosen = forkTile.nextIds[Math.random() < 0.45 ? 1 : 0] ?? forkTile.nextIds[0];
            const afterBranch = workingPlayers.map((p, idx) =>
              idx === actorIdx ? { ...p, tileId: chosen } : p,
            );
            setPlayers(afterBranch);
            sound.playStep();
            scheduleTimer(
              () => animateStepSequence(chosen, plan.remainingSteps - 1, afterBranch, actorIdx),
              260,
            );
          } else {
            setBranchInfo({
              forkTileId: plan.landedTileId,
              remainingSteps: plan.remainingSteps,
            });
            setPhase('branch_choice');
          }
          return;
        }
        resolveLandedTile(plan.landedTileId, workingPlayers, actorIdx);
        return;
      }

      setPhase('moving');
      let latest = workingPlayers;
      path.forEach((tileId, stepIdx) => {
        scheduleTimer(() => {
          sound.playStep();
          latest = latest.map((p, idx) => (idx === actorIdx ? { ...p, tileId } : p));
          setPlayers(latest);

          if (stepIdx === path.length - 1) {
            if (plan.awaitingBranch) {
              const actor = latest[actorIdx];
              if (actor.isCpu) {
                const forkTile = getTileById(course, plan.landedTileId);
                const chosen =
                  forkTile.nextIds[Math.random() < 0.45 ? 1 : 0] ?? forkTile.nextIds[0];
                scheduleTimer(() => {
                  sound.playStep();
                  const branched = latest.map((p, idx) =>
                    idx === actorIdx ? { ...p, tileId: chosen } : p,
                  );
                  setPlayers(branched);
                  scheduleTimer(
                    () =>
                      animateStepSequence(chosen, plan.remainingSteps - 1, branched, actorIdx),
                    260,
                  );
                }, 320);
              } else {
                setBranchInfo({
                  forkTileId: plan.landedTileId,
                  remainingSteps: plan.remainingSteps,
                });
                setPhase('branch_choice');
              }
            } else {
              scheduleTimer(() => resolveLandedTile(plan.landedTileId, latest, actorIdx), 260);
            }
          }
        }, (stepIdx + 1) * 260);
      });
    },
    [course, resolveLandedTile, scheduleTimer],
  );

  const handleRollDice = useCallback(() => {
    if (phase !== 'ready' || screenState !== 'playing') return;
    const actor = players[currentPlayerIndex];
    setPhase('rolling');
    setStatusMessage(`${actor.name} がサイコロを振っています…`);

    for (let i = 0; i < 5; i++) {
      scheduleTimer(() => {
        sound.playDiceTick();
        setDiceValues(
          actor.activeDoubleDice
            ? [Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1]
            : [Math.floor(Math.random() * 6) + 1],
        );
      }, i * 85);
    }

    scheduleTimer(() => {
      const rolled = rollDiceForPlayer(actor);
      setDiceValues(rolled.dice);
      setDiceBonus(rolled.bonus);
      const clearedPlayers = players.map((p, idx) =>
        idx === currentPlayerIndex
          ? { ...p, activeDoubleDice: false, activePowerBonus: 0 }
          : p,
      );
      setPlayers(clearedPlayers);
      setStatusMessage(`${actor.name} の出目は ${rolled.total}！`);
      animateStepSequence(actor.tileId, rolled.total, clearedPlayers, currentPlayerIndex);
    }, 520);
  }, [animateStepSequence, currentPlayerIndex, phase, players, scheduleTimer, screenState]);

  // CPU Turn Auto-Trigger
  useEffect(() => {
    if (screenState !== 'playing' || phase !== 'ready') return;
    const actor = players[currentPlayerIndex];
    if (!actor || !actor.isCpu) return;

    const id = scheduleTimer(() => {
      handleRollDice();
    }, 650);
    return () => clearTimeout(id);
  }, [currentPlayerIndex, handleRollDice, phase, players, scheduleTimer, screenState]);

  const handleUseItem = (itemId: ItemId) => {
    if (phase !== 'ready') return;
    const actor = players[currentPlayerIndex];
    const itemIdx = actor.items.indexOf(itemId);
    if (itemIdx === -1) return;

    sound.playSuccess();
    const remainingItems = actor.items.filter((_, idx) => idx !== itemIdx);

    if (itemId === 'warp_swap') {
      const others = players.filter((p) => p.id !== actor.id);
      const target = others.sort((a, b) => b.tileId - a.tileId)[0];
      if (target) {
        const myTile = actor.tileId;
        const theirTile = target.tileId;
        const updated = players.map((p) => {
          if (p.id === actor.id) return { ...p, tileId: theirTile, items: remainingItems };
          if (p.id === target.id) return { ...p, tileId: myTile };
          return p;
        });
        setPlayers(updated);
        setStatusMessage(`${actor.name} は入れ替えの術で ${target.name} と場所を交代！`);
        return;
      }
    }

    const updated = players.map((p, idx) => {
      if (idx !== currentPlayerIndex) return p;
      switch (itemId) {
        case 'double_dice':
          return { ...p, items: remainingItems, activeDoubleDice: true };
        case 'power_plus3':
          return { ...p, items: remainingItems, activePowerBonus: p.activePowerBonus + 3 };
        case 'golden_coin':
          return { ...p, items: remainingItems, coins: p.coins + 20 };
        case 'omamori':
          return { ...p, items: remainingItems, shielded: true };
        default:
          return { ...p, items: remainingItems };
      }
    });
    setPlayers(updated);
    setStatusMessage(`${actor.name} は「${ITEMS[itemId].name}」を使った！`);
  };

  const handleBranchChoose = (nextTileId: number) => {
    if (!branchInfo) return;
    const rem = branchInfo.remainingSteps - 1;
    setBranchInfo(null);
    sound.playStep();
    const updated = players.map((p, idx) =>
      idx === currentPlayerIndex ? { ...p, tileId: nextTileId } : p,
    );
    setPlayers(updated);
    scheduleTimer(() => {
      animateStepSequence(nextTileId, rem, updated, currentPlayerIndex);
    }, 260);
  };

  const handleEventConfirm = () => {
    if (!pendingEvent) return;
    const ev = pendingEvent;
    setPendingEvent(null);
    const updated = players.map((p, idx) => {
      if (idx !== currentPlayerIndex) return p;
      const nextItems =
        ev.grantItem && p.items.length < 3 ? [...p.items, ev.grantItem] : p.items;
      return {
        ...p,
        coins: Math.max(0, p.coins + ev.coinDelta),
        stars: p.stars + ev.starDelta,
        items: nextItems,
      };
    });
    setPlayers(updated);

    if (ev.moveDelta > 0) {
      animateStepSequence(updated[currentPlayerIndex].tileId, ev.moveDelta, updated, currentPlayerIndex);
    } else {
      advanceTurn(updated, currentPlayerIndex);
    }
  };

  const handleShopBuy = (itemId: ItemId) => {
    const item = ITEMS[itemId];
    const actor = players[currentPlayerIndex];
    if (actor.coins < item.price || actor.items.length >= 3) return;
    sound.playCoin();
    const updated = players.map((p, idx) =>
      idx === currentPlayerIndex
        ? { ...p, coins: p.coins - item.price, items: [...p.items, itemId] }
        : p,
    );
    setPlayers(updated);
    setStatusMessage(`${actor.name} は「${item.name}」を購入した！`);
  };

  const handleShopClose = () => {
    advanceTurn(players, currentPlayerIndex);
  };

  const handleCompleteBoardMiniGame = (results: MiniGameParticipantResult[]) => {
    setActiveMiniGame(null);
    const updated = players.map((p) => {
      const res = results.find((r) => r.playerId === p.id);
      if (!res) return p;
      return {
        ...p,
        coins: p.coins + res.coinsEarned,
        stars: p.stars + res.starEarned,
        minigameWins: p.minigameWins + (res.rank === 1 ? 1 : 0),
      };
    });

    setPlayers(updated);
    setStats((prev) => {
      const next = { ...prev, minigamesPlayed: prev.minigamesPlayed + 1 };
      saveStats(next);
      return next;
    });

    const winner = results.find((r) => r.rank === 1);
    const winnerName = updated.find((p) => p.id === winner?.playerId)?.name ?? '';
    setStatusMessage(`ミニゲーム決着！1位は ${winnerName} (+30コイン・★1)！`);
    advanceTurn(updated, currentPlayerIndex);
  };

  // Keyboard shortcuts across screens
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (isInput) return;

      if (e.code === 'KeyM') {
        toggleMute();
        return;
      }

      if (e.code === 'KeyC' && screenState === 'playing' && !activeMiniGame && !showCatalog) {
        toggleCameraMode();
        return;
      }

      if (screenState === 'title' && !showCatalog && !activeMiniGame) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          startNewGame();
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (activeMiniGame || showCatalog) return;
        if (screenState === 'playing') {
          setScreenState('paused');
        } else if (screenState === 'paused') {
          setScreenState('playing');
        }
        return;
      }

      if (
        screenState === 'playing' &&
        phase === 'ready' &&
        !activeMiniGame &&
        !branchInfo &&
        !pendingEvent &&
        !showCatalog &&
        !players[currentPlayerIndex]?.isCpu &&
        e.code === 'Space'
      ) {
        e.preventDefault();
        handleRollDice();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeMiniGame,
    branchInfo,
    currentPlayerIndex,
    handleRollDice,
    pendingEvent,
    phase,
    players,
    screenState,
    showCatalog,
    startNewGame,
    toggleCameraMode,
    toggleMute,
  ]);

  const previewPlayers =
    screenState === 'title'
      ? createInitialPlayers(playerConfigs.slice(0, playerCount))
      : players;

  const isModalBlocking = Boolean(
    activeMiniGame || showCatalog || branchInfo || pendingEvent || phase === 'shop' || screenState === 'paused',
  );

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#87CEEB] text-[#0F172A] flex flex-col">
      {/* Persistent 3D Tabletop Resort World (never unmounted between Title -> Playing) */}
      <Sugoroku3DViewport
        course={course}
        players={previewPlayers}
        currentPlayerIndex={screenState === 'title' ? 0 : currentPlayerIndex}
        phase={phase}
        screenState={screenState}
        diceValues={diceValues}
        cameraMode={cameraMode}
        isModalBlocking={isModalBlocking}
        onDiceClick={handleRollDice}
      />

      {screenState === 'title' ? (
        <TitleScreen
          courseId={courseId}
          onSelectCourse={setCourseId}
          playerCount={playerCount}
          onChangePlayerCount={setPlayerCount}
          playerConfigs={playerConfigs}
          onUpdatePlayerConfig={(idx, patch) =>
            setPlayerConfigs((prev) =>
              prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
            )
          }
          onStartGame={startNewGame}
          onOpenArcade={() => setShowCatalog(true)}
          muted={muted}
          onToggleMute={toggleMute}
          stats={stats}
        />
      ) : (
        <div className="relative z-10 flex-1 flex flex-col w-full h-full pointer-events-none">
          {/* Compact Top Utility Controls Strip */}
          <div className="flex items-center justify-between px-4 pt-3 md:px-6 shrink-0 pointer-events-auto">
            <div className="flex items-center gap-2 rounded-xl border border-[#0EA5E9]/25 bg-white/90 px-3 py-1.5 shadow-sm">
              <span className="font-display text-sm md:text-base font-black text-[#0F172A]">
                わくわくすごろくパーティー
              </span>
              <span className="hidden sm:inline text-xs font-bold text-[#0284C7]">
                · 3Dテーブルトップ
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowCatalog(true);
                }}
                aria-label="ミニゲーム図鑑"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0EA5E9]/25 bg-white/95 px-3 py-2 text-xs font-black text-[#0F172A] shadow-sm hover:bg-white"
              >
                <Gamepad2 className="h-4 w-4 text-[#0284C7]" />
                <span className="hidden sm:inline whitespace-nowrap">図鑑</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleMute();
                }}
                aria-label={muted ? 'ミュート解除 (M)' : 'ミュート (M)'}
                className="rounded-xl border border-[#0EA5E9]/25 bg-white/95 p-2 text-[#0F172A] shadow-sm hover:bg-white"
              >
                {muted ? <VolumeX className="h-4 w-4 text-[#EF4444]" /> : <Volume2 className="h-4 w-4 text-[#10B981]" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setScreenState('paused');
                }}
                aria-label="一時停止 (Esc)"
                className="rounded-xl border border-[#0EA5E9]/25 bg-white/95 p-2 text-[#0F172A] shadow-sm hover:bg-white"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          <SugorokuBoard
            course={course}
            players={players}
            currentPlayerIndex={currentPlayerIndex}
            turnNumber={turnNumber}
            phase={phase}
            diceValues={diceValues}
            diceBonus={diceBonus}
            statusMessage={statusMessage}
            cameraMode={cameraMode}
            onToggleCameraMode={toggleCameraMode}
            onRollDice={handleRollDice}
            onUseItem={handleUseItem}
          />
        </div>
      )}

      {/* Branch Fork Modal */}
      {screenState === 'playing' && phase === 'branch_choice' && branchInfo && (
        <BranchChoiceModal
          player={players[currentPlayerIndex]}
          remainingSteps={branchInfo.remainingSteps}
          forkTile={getTileById(course, branchInfo.forkTileId)}
          onChoose={handleBranchChoose}
        />
      )}

      {/* Shop Modal */}
      {screenState === 'playing' && phase === 'shop' && (
        <ShopModal
          player={players[currentPlayerIndex]}
          onBuy={handleShopBuy}
          onClose={handleShopClose}
        />
      )}

      {/* Festival Event Modal */}
      {screenState === 'playing' && phase === 'tile_event' && pendingEvent && (
        <TileEventModal
          player={players[currentPlayerIndex]}
          outcome={pendingEvent}
          onConfirm={handleEventConfirm}
        />
      )}

      {/* Active Mini-Game Modal */}
      {activeMiniGame && (
        <MiniGameModal
          miniGameId={activeMiniGame.id}
          players={players}
          isPracticeMode={activeMiniGame.isPractice}
          onCompleteBoardMiniGame={handleCompleteBoardMiniGame}
          onClosePractice={() => setActiveMiniGame(null)}
        />
      )}

      {/* Mini-Game Catalog / Practice Modal */}
      {showCatalog && !activeMiniGame && (
        <MiniGameCatalogModal
          onSelectMiniGame={(id) => {
            setShowCatalog(false);
            setActiveMiniGame({ id, isPractice: true });
          }}
          onClose={() => setShowCatalog(false)}
        />
      )}

      {/* Pause Modal */}
      {screenState === 'paused' && (
        <PauseModal
          onResume={() => setScreenState('playing')}
          onRestart={startNewGame}
          onOpenArcade={() => {
            setScreenState('playing');
            setShowCatalog(true);
          }}
          onBackToTitle={() => {
            clearScheduledTimers();
            setScreenState('title');
          }}
        />
      )}

      {/* Victory Modal */}
      {screenState === 'gameover' && finalRankings.length > 0 && (
        <VictoryModal
          rankings={finalRankings}
          onPlayAgain={startNewGame}
          onBackToTitle={() => {
            clearScheduledTimers();
            setScreenState('title');
          }}
        />
      )}
    </div>
  );
}
