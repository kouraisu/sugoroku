import React, { useEffect, useRef, useState } from 'react';
import { sound } from '../../game/sound';

export interface MiniGamePlayProps {
  onFinish: (score: number) => void;
}

/* 1. 連打で餅つき！ */
export const MochiMashGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [timeLeft, setTimeLeft] = useState(8.0);
  const [count, setCount] = useState(0);
  const [bombActive, setBombActive] = useState(false);
  const [hammerDown, setHammerDown] = useState(false);
  const [feedback, setFeedback] = useState('連打で美味しいお餅をつこう！');
  const countRef = useRef(0);
  const finishedRef = useRef(false);
  const bombRef = useRef(false);

  useEffect(() => {
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const rem = Math.max(0, 8.0 - elapsed);
      setTimeLeft(rem);

      // Brief bomb hazard between 2.8s-4.0s and 5.6s-6.7s
      const inBomb = (elapsed > 2.8 && elapsed < 3.9) || (elapsed > 5.6 && elapsed < 6.6);
      if (inBomb !== bombRef.current) {
        bombRef.current = inBomb;
        setBombActive(inBomb);
        if (inBomb) {
          setFeedback('爆弾出現！今は叩くな！');
        } else {
          setFeedback('今だ！連打連打！');
        }
      }

      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        onFinish(Math.max(0, countRef.current));
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onFinish]);

  const strike = () => {
    if (finishedRef.current) return;
    setHammerDown(true);
    setTimeout(() => setHammerDown(false), 90);

    if (bombRef.current) {
      sound.playFail();
      countRef.current = Math.max(0, countRef.current - 3);
      setCount(countRef.current);
      setFeedback('ドカン！ -3回！');
    } else {
      sound.playDrum('don');
      countRef.current += 1;
      setCount(countRef.current);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) strike();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex flex-col items-center gap-4 py-2 select-none">
      <div className="flex items-center justify-between w-full max-w-md px-2">
        <div className="text-sm font-bold text-[#57605A]">
          残り時間: <span className="font-num text-xl text-[#D9381E]">{timeLeft.toFixed(1)}s</span>
        </div>
        <div className="text-sm font-bold text-[#57605A]">
          ついた数: <span className="font-num text-2xl font-black text-[#1F2421]">{count}</span> 回
        </div>
      </div>

      <p className={`text-sm font-black ${bombActive ? 'text-[#C93B2B]' : 'text-[#2E7D5B]'}`}>
        {feedback}
      </p>

      <button
        type="button"
        data-testid="mochi-hit-btn"
        onClick={strike}
        className={`relative flex h-48 w-64 flex-col items-center justify-center rounded-2xl border-4 transition-transform active:scale-95 ${
          bombActive
            ? 'border-[#C93B2B] bg-[#FCECEC]'
            : 'border-[#1F2421] bg-[#FFF7E6] hover:bg-[#FEF0D1]'
        }`}
      >
        <svg viewBox="0 0 180 120" className="h-32 w-44">
          {/* Wooden Usu Mortar */}
          <path d="M40 65 L140 65 L128 112 L52 112 Z" fill="#C48B4B" stroke="#1F2421" strokeWidth="3" />
          <ellipse cx="90" cy="65" rx="50" ry="12" fill="#E8C38E" stroke="#1F2421" strokeWidth="3" />
          {bombActive ? (
            <g>
              <circle cx="90" cy="55" r="18" fill="#1F2421" />
              <path d="M90 37 Q98 25 106 27" stroke="#D9381E" strokeWidth="3" fill="none" />
              <circle cx="107" cy="27" r="4" fill="#FFD166" />
              <text x="90" y="60" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="bold">
                危険
              </text>
            </g>
          ) : (
            <ellipse
              cx="90"
              cy="59"
              rx={hammerDown ? 34 : 28}
              ry={hammerDown ? 10 : 14}
              fill="#FFFFFF"
              stroke="#D1C7B7"
              strokeWidth="2"
            />
          )}
          {/* Mallet */}
          <g transform={hammerDown ? 'translate(10, 12) rotate(-18 90 40)' : 'translate(24, -8) rotate(22 90 40)'}>
            <rect x="75" y="10" width="34" height="20" rx="4" fill="#8C5A2B" stroke="#1F2421" strokeWidth="2.5" />
            <rect x="108" y="16" width="38" height="8" rx="3" fill="#D4A373" stroke="#1F2421" strokeWidth="2" />
          </g>
        </svg>
        <span className="mt-1 font-display text-base font-black text-[#1F2421]">
          {bombActive ? 'ストップ！' : '叩く！(連打 / Space)'}
        </span>
      </button>
    </div>
  );
};

/* 2. ピッタリ！タイムストップ */
export const TimeStopGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [targetSec] = useState(() => [4.5, 5.0, 5.5, 6.0][Math.floor(Math.random() * 4)]);
  const [elapsed, setElapsed] = useState(0);
  const [stoppedTime, setStoppedTime] = useState<number | null>(null);
  const startRef = useRef(performance.now());
  const stoppedRef = useRef(false);

  useEffect(() => {
    startRef.current = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (stoppedRef.current) return;
      const sec = (now - startRef.current) / 1000;
      setElapsed(sec);
      if (sec >= targetSec + 4.0) {
        stoppedRef.current = true;
        setStoppedTime(sec);
        setTimeout(() => onFinish(0), 1000);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onFinish, targetSec]);

  const handleStop = () => {
    if (stoppedRef.current) return;
    stoppedRef.current = true;
    const finalSec = (performance.now() - startRef.current) / 1000;
    setStoppedTime(finalSec);
    const diff = Math.abs(finalSec - targetSec);
    const score = Math.max(0, Math.round(100 - diff * 45));
    if (score >= 80) sound.playSuccess();
    else sound.playStep();
    setTimeout(() => onFinish(score), 1300);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) handleStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isHidden = stoppedTime === null && elapsed > 1.6;

  return (
    <div className="flex flex-col items-center gap-5 py-3">
      <div className="text-center">
        <div className="text-xs font-bold text-[#57605A]">目標タイム</div>
        <div className="font-num text-4xl font-black text-[#D9381E]">
          {targetSec.toFixed(2)} 秒
        </div>
      </div>

      <div className="flex h-28 w-72 items-center justify-center rounded-2xl border-4 border-[#1F2421] bg-[#1F2421] text-white shadow-inner">
        {stoppedTime !== null ? (
          <div className="text-center">
            <div className="font-num text-4xl font-black text-[#FFD166]">
              {stoppedTime.toFixed(2)} 秒
            </div>
            <div className="mt-1 text-xs font-bold text-[#E5DEC9]">
              誤差 {Math.abs(stoppedTime - targetSec).toFixed(2)}秒
            </div>
          </div>
        ) : isHidden ? (
          <div className="text-center">
            <div className="font-num text-4xl font-black text-[#8B949E]">?.?? 秒</div>
            <div className="mt-1 text-xs text-[#D99B26]">心の中で数えよう！</div>
          </div>
        ) : (
          <div className="font-num text-4xl font-black text-white">
            {elapsed.toFixed(2)} 秒
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={stoppedTime !== null}
        onClick={handleStop}
        className="w-64 rounded-xl bg-[#D9381E] py-4 font-display text-lg font-black text-white shadow-sm hover:bg-[#C02E16] disabled:opacity-50"
      >
        ここでストップ！(Space)
      </button>
    </div>
  );
};

/* 3. バランス！だるま落とし */
export const DarumaDropGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [round, setRound] = useState(0); // 0..4 (5 blocks)
  const [pos, setPos] = useState(50);
  const [score, setScore] = useState(0);
  const [message, setMessage] = useState('緑のゾーンで小槌を振ろう！');
  const posRef = useRef(50);
  const scoreRef = useRef(0);
  const roundRef = useRef(0);
  const lockedRef = useRef(false);

  const zoneHalfWidth = Math.max(8, 17 - round * 2); // Shrinks from 17% to 9%

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const speed = 2.4 + roundRef.current * 0.55;
      const t = ((now - start) / 1000) * speed;
      const p = 50 + Math.sin(t) * 46;
      posRef.current = p;
      setPos(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const hitBlock = () => {
    if (lockedRef.current) return;
    const dist = Math.abs(posRef.current - 50);
    const half = Math.max(8, 17 - roundRef.current * 2);
    let gained = 0;
    if (dist <= 4.5) {
      gained = 30;
      sound.playSuccess();
      setMessage('ドンピシャ大成功！ +30点');
    } else if (dist <= half) {
      gained = 20;
      sound.playDrum('ka');
      setMessage('ナイス一撃！ +20点');
    } else {
      sound.playFail();
      setMessage('ズレた！だるまグラグラ…');
    }

    scoreRef.current += gained;
    setScore(scoreRef.current);

    if (roundRef.current >= 4) {
      lockedRef.current = true;
      setTimeout(() => onFinish(scoreRef.current), 700);
    } else {
      roundRef.current += 1;
      setRound(roundRef.current);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) hitBlock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const remainingBlocks = 5 - round;

  return (
    <div className="flex flex-col items-center gap-4 py-2">
      <div className="flex items-center justify-between w-full max-w-md text-sm font-bold">
        <span>残り段数: <span className="font-num text-lg">{remainingBlocks}</span>段</span>
        <span>スコア: <span className="font-num text-xl text-[#D9381E]">{score}</span>点</span>
      </div>

      {/* Daruma Stack Visual */}
      <div className="flex flex-col items-center justify-end h-36 gap-1">
        <div className="h-12 w-12 rounded-full border-2 border-[#1F2421] bg-[#D9381E] flex items-center justify-center text-white font-display text-xs font-black shadow">
          達磨
        </div>
        {Array.from({ length: remainingBlocks }).map((_, i) => (
          <div
            key={i}
            className={`h-4 w-16 rounded border-2 border-[#1F2421] ${
              i === remainingBlocks - 1 ? 'bg-[#FFD166]' : i % 2 === 0 ? 'bg-[#2E7D5B]' : 'bg-[#1D4E89]'
            }`}
          />
        ))}
      </div>

      {/* Timing Bar */}
      <div className="relative h-8 w-full max-w-md rounded-full border-2 border-[#1F2421] bg-[#F2ECE0] overflow-hidden">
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

      <p className="text-sm font-bold text-[#1F2421]">{message}</p>

      <button
        type="button"
        onClick={hitBlock}
        className="w-60 rounded-xl bg-[#1F2421] py-3.5 font-display text-base font-black text-white hover:bg-[#343B37]"
      >
        叩き落とす！(Space)
      </button>
    </div>
  );
};
