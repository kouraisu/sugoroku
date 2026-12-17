import React, { useEffect, useRef, useState } from 'react';
import { sound } from '../../game/sound';
import { MiniGamePlayProps } from './MochiAndTimingGames';

/* 4. 落ちてくる小判キャッチ */
interface FallingItem {
  id: number;
  x: number; // 8..92
  y: number; // 0..100
  speed: number;
  kind: 'koban' | 'daruma' | 'iron';
}

export const KobanCatchGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [basketX, setBasketX] = useState(50);
  const [items, setItems] = useState<FallingItem[]>([]);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12.0);
  const basketRef = useRef(50);
  const scoreRef = useRef(0);
  const keysRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);
  const arenaRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    let nextId = 1;
    let spawnTimer = 0;
    let lastTime = performance.now();
    const startTime = lastTime;
    let list: FallingItem[] = [];
    let raf = 0;

    const loop = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;
      const rem = Math.max(0, 12.0 - elapsed);
      setTimeLeft(rem);

      // Keyboard movement
      let moveDir = 0;
      if (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA')) moveDir -= 1;
      if (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD')) moveDir += 1;
      if (moveDir !== 0) {
        basketRef.current = Math.max(10, Math.min(90, basketRef.current + moveDir * 72 * dt));
        setBasketX(basketRef.current);
      }

      // Spawn
      spawnTimer += dt;
      if (spawnTimer >= 0.42) {
        spawnTimer = 0;
        const r = Math.random();
        const kind: FallingItem['kind'] = r < 0.62 ? 'koban' : r < 0.8 ? 'daruma' : 'iron';
        list.push({
          id: nextId++,
          x: 10 + Math.random() * 80,
          y: -4,
          speed: 38 + Math.random() * 24,
          kind,
        });
      }

      // Update items & collisions
      const kept: FallingItem[] = [];
      for (const item of list) {
        item.y += item.speed * dt;
        const caught =
          item.y >= 78 && item.y <= 92 && Math.abs(item.x - basketRef.current) <= 12;
        if (caught) {
          if (item.kind === 'koban') {
            scoreRef.current += 10;
            sound.playCoin();
          } else if (item.kind === 'daruma') {
            scoreRef.current += 25;
            sound.playSuccess();
          } else {
            scoreRef.current = Math.max(0, scoreRef.current - 15);
            sound.playMinus();
          }
          setScore(scoreRef.current);
          continue;
        }
        if (item.y < 104) kept.push(item);
      }
      list = kept;
      setItems([...list]);

      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        onFinish(scoreRef.current);
        return;
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [onFinish]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!arenaRef.current) return;
    const rect = arenaRef.current.getBoundingClientRect();
    const rel = ((e.clientX - rect.left) / rect.width) * 100;
    const clamped = Math.max(10, Math.min(90, rel));
    basketRef.current = clamped;
    setBasketX(clamped);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-center justify-between w-full max-w-lg text-sm font-bold">
        <span>残り: <span className="font-num text-lg text-[#D9381E]">{timeLeft.toFixed(1)}s</span></span>
        <span className="text-xs text-[#57605A]">小判+10 · 達磨+25 · 鉄球-15</span>
        <span>得点: <span className="font-num text-xl text-[#1F2421]">{score}</span></span>
      </div>

      <div
        ref={arenaRef}
        onPointerMove={handlePointerMove}
        className="relative h-64 w-full max-w-lg rounded-2xl border-2 border-[#1F2421] bg-[#FFF7E6] overflow-hidden touch-none select-none cursor-ew-resize"
      >
        {items.map((item) => (
          <div
            key={item.id}
            style={{ left: `${item.x}%`, top: `${item.y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center font-bold shadow-sm ${
              item.kind === 'koban'
                ? 'h-8 w-6 rounded-full border-2 border-[#8F620A] bg-[#FFD166] text-[10px] text-[#5C3D04]'
                : item.kind === 'daruma'
                  ? 'h-8 w-8 rounded-full border-2 border-[#1F2421] bg-[#D9381E] text-[10px] text-white'
                  : 'h-8 w-8 rounded-full border-2 border-[#1F2421] bg-[#4A5568] text-[10px] text-white'
            }`}
          >
            {item.kind === 'koban' ? '両' : item.kind === 'daruma' ? '福' : '鉄'}
          </div>
        ))}

        {/* Player Basket */}
        <div
          style={{ left: `${basketX}%`, top: '86%' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 h-8 w-20 rounded-b-xl rounded-t-sm border-2 border-[#1F2421] bg-[#C48B4B] flex items-center justify-center text-xs font-black text-white shadow"
        >
          カゴ
        </div>
      </div>
    </div>
  );
};

/* 5. 瞬間！早撃ち侍 */
export const QuickDrawGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [stage, setStage] = useState<'wait' | 'ready' | 'done'>('wait');
  const [totalScore, setTotalScore] = useState(0);
  const [feedback, setFeedback] = useState('合図が出るまで待機…');
  const signalTimeRef = useRef(0);
  const scoreRef = useRef(0);
  const stageRef = useRef<'wait' | 'ready' | 'done'>('wait');
  const timerRef = useRef<number | null>(null);

  const startRound = (nextRound: number) => {
    setRound(nextRound);
    stageRef.current = 'wait';
    setStage('wait');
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
    <div className="flex flex-col items-center gap-4 py-3">
      <div className="flex items-center justify-between w-full max-w-md text-sm font-bold">
        <span>第 <span className="font-num">{round}</span> / 3 勝負</span>
        <span>合計: <span className="font-num text-xl text-[#D9381E]">{totalScore}</span>点</span>
      </div>

      <button
        type="button"
        onClick={handleDraw}
        className={`flex h-44 w-72 flex-col items-center justify-center rounded-2xl border-4 transition-colors ${
          stage === 'ready'
            ? 'border-[#D9381E] bg-[#D9381E] text-white'
            : stage === 'wait'
              ? 'border-[#1F2421] bg-[#2D332F] text-[#FBF7EE]'
              : 'border-[#1F2421] bg-[#FFF7E6] text-[#1F2421]'
        }`}
      >
        <span className="font-display text-3xl font-black">
          {stage === 'ready' ? '抜け！！' : stage === 'wait' ? '静寂…' : '結果'}
        </span>
        <span className="mt-2 text-sm font-bold">{feedback}</span>
      </button>

      <p className="text-xs text-[#57605A]">クリック または Space で反応！</p>
    </div>
  );
};

/* 6. 記憶力！お寿司オーダー */
const SUSHI_MENU = [
  { id: 'maguro', label: 'マグロ', color: '#D9381E' },
  { id: 'tamago', label: '玉子', color: '#D99B26' },
  { id: 'ebi', label: 'エビ', color: '#E86F52' },
  { id: 'ika', label: 'イカ', color: '#4A5568' },
  { id: 'matcha', label: '抹茶', color: '#2E7D5B' },
  { id: 'ikura', label: 'イクラ', color: '#C46218' },
];

export const SushiMemoryGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [targetOrder, setTargetOrder] = useState<string[]>([]);
  const [userInput, setUserInput] = useState<string[]>([]);
  const [phase, setPhase] = useState<'memorize' | 'input' | 'feedback'>('memorize');
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);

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
    <div className="flex flex-col items-center gap-4 py-2">
      <div className="flex items-center justify-between w-full max-w-md text-sm font-bold">
        <span>注文 <span className="font-num">{round}</span> / 2</span>
        <span>得点: <span className="font-num text-xl text-[#D9381E]">{score}</span>点</span>
      </div>

      {/* Order Display */}
      <div className="w-full max-w-md rounded-xl border-2 border-[#1F2421] bg-[#FFF7E6] p-4 text-center">
        <div className="text-xs font-bold text-[#57605A] mb-2">
          {phase === 'memorize'
            ? 'この順番を覚えて！(2.4秒)'
            : phase === 'input'
              ? `順番通りに選ぼう (${userInput.length}/${targetOrder.length})`
              : '答え合わせ！'}
        </div>
        <div className="flex items-center justify-center gap-2 flex-wrap min-h-[42px]">
          {phase === 'memorize' || phase === 'feedback'
            ? targetOrder.map((id, idx) => {
                const item = SUSHI_MENU.find((s) => s.id === id)!;
                return (
                  <span
                    key={idx}
                    style={{ backgroundColor: item.color }}
                    className="rounded-lg px-3 py-1.5 text-xs font-black text-white shadow-sm"
                  >
                    {idx + 1}. {item.label}
                  </span>
                );
              })
            : userInput.map((id, idx) => {
                const item = SUSHI_MENU.find((s) => s.id === id)!;
                return (
                  <span
                    key={idx}
                    style={{ backgroundColor: item.color }}
                    className="rounded-lg px-3 py-1.5 text-xs font-black text-white shadow-sm"
                  >
                    {item.label}
                  </span>
                );
              })}
        </div>
      </div>

      {/* Choices */}
      <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
        {SUSHI_MENU.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={phase !== 'input'}
            onClick={() => pickSushi(item.id)}
            style={{ borderColor: item.color }}
            className="rounded-xl border-2 bg-white py-3 text-sm font-black text-[#1F2421] shadow-sm transition-transform active:scale-95 hover:bg-[#FBF7EE] disabled:opacity-50"
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};

/* 7. 一瞬を見抜け！仲間はずれ探し */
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
  const scoreRef = useRef(0);
  const stageRef = useRef(1);
  const finishedRef = useRef(false);

  const buildStage = (st: number) => {
    const [common, odd] = KANJI_PAIRS[Math.floor(Math.random() * KANJI_PAIRS.length)];
    const size = 16;
    const oddIdx = Math.floor(Math.random() * size);
    const chars = Array.from({ length: size }, (_, i) => (i === oddIdx ? odd : common));
    setGrid({ chars, oddIdx });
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
    if (idx === grid.oddIdx) {
      sound.playSuccess();
      scoreRef.current += 35;
      setScore(scoreRef.current);
      if (stageRef.current >= 3) {
        finishedRef.current = true;
        const timeBonus = Math.round(timeLeft * 3);
        onFinish(scoreRef.current + timeBonus);
      } else {
        buildStage(stageRef.current + 1);
      }
    } else {
      sound.playMinus();
      scoreRef.current = Math.max(0, scoreRef.current - 5);
      setScore(scoreRef.current);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 py-1">
      <div className="flex items-center justify-between w-full max-w-sm text-sm font-bold">
        <span>ステージ <span className="font-num">{stage}</span> / 3</span>
        <span>残り: <span className="font-num text-[#D9381E]">{timeLeft.toFixed(1)}s</span></span>
        <span>得点: <span className="font-num">{score}</span></span>
      </div>

      <div className="grid grid-cols-4 gap-2 w-full max-w-xs">
        {grid.chars.map((ch, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handlePick(idx)}
            className="h-14 rounded-xl border-2 border-[#1F2421]/20 bg-white font-display text-2xl font-black text-[#1F2421] shadow-sm transition-colors hover:border-[#D9381E] hover:bg-[#FEF2EE]"
          >
            {ch}
          </button>
        ))}
      </div>
    </div>
  );
};
