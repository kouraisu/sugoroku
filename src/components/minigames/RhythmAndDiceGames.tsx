import React, { useEffect, useRef, useState } from 'react';
import { sound } from '../../game/sound';
import { MiniGamePlayProps } from './MochiAndTimingGames';

/* 8. ハイ＆ロー！丁半ダイス */
export const ChohanDiceGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [round, setRound] = useState(1);
  const [score, setScore] = useState(0);
  const [dice, setDice] = useState<[number, number] | null>(null);
  const [resultMsg, setResultMsg] = useState('2個のサイコロの合計を予想しよう！');
  const scoreRef = useRef(0);
  const lockedRef = useRef(false);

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
    }, 1050);
  };

  return (
    <div className="flex flex-col items-center gap-4 py-2">
      <div className="flex items-center justify-between w-full max-w-md text-sm font-bold">
        <span>第 <span className="font-num">{round}</span> / 3 回</span>
        <span>獲得: <span className="font-num text-xl text-[#D9381E]">{score}</span>点</span>
      </div>

      <div className="flex h-28 w-72 items-center justify-center gap-4 rounded-2xl border-2 border-[#1F2421] bg-[#0F5132] text-white shadow-inner">
        {dice ? (
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-white font-num text-3xl font-black text-[#1F2421]">
              {dice[0]}
            </span>
            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-white font-num text-3xl font-black text-[#1F2421]">
              {dice[1]}
            </span>
            <span className="font-num text-2xl font-black text-[#FFD166]">
              = {dice[0] + dice[1]}
            </span>
          </div>
        ) : (
          <span className="font-display text-xl font-black text-[#FFD166]">いざ勝負！</span>
        )}
      </div>

      <p className="text-sm font-bold text-[#1F2421]">{resultMsg}</p>

      <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
        <button
          type="button"
          onClick={() => bet('low')}
          className="rounded-xl border-2 border-[#1D4E89] bg-[#EBF2FA] py-3 text-center font-bold text-[#163B68] hover:bg-[#DCE9F7]"
        >
          <div className="text-base font-black">ロー (2〜6)</div>
          <div className="text-xs">+25点</div>
        </button>
        <button
          type="button"
          onClick={() => bet('seven')}
          className="rounded-xl border-2 border-[#D99B26] bg-[#FEF6E4] py-3 text-center font-bold text-[#8A5B06] hover:bg-[#FDEBC2]"
        >
          <div className="text-base font-black">ピタリ 7</div>
          <div className="text-xs">+55点</div>
        </button>
        <button
          type="button"
          onClick={() => bet('high')}
          className="rounded-xl border-2 border-[#D9381E] bg-[#FEF2EE] py-3 text-center font-bold text-[#A5230F] hover:bg-[#FCE0D6]"
        >
          <div className="text-base font-black">ハイ (8〜12)</div>
          <div className="text-xs">+25点</div>
        </button>
      </div>
    </div>
  );
};

/* 9. リズムで祭り太鼓！ */
interface TaikoNote {
  id: number;
  kind: 'don' | 'ka';
  x: number; // 100 -> 0 (hit zone at 15)
  hit: boolean;
}

export const TaikoRhythmGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [notes, setNotes] = useState<TaikoNote[]>([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12.0);
  const [judge, setJudge] = useState('流れてくる音符に合わせて叩こう！');
  const notesRef = useRef<TaikoNote[]>([]);
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const finishedRef = useRef(false);

  useEffect(() => {
    let nextId = 1;
    let spawnAccum = 0.4;
    let last = performance.now();
    const start = last;
    let raf = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const elapsed = (now - start) / 1000;
      const rem = Math.max(0, 12.0 - elapsed);
      setTimeLeft(rem);

      spawnAccum += dt;
      if (spawnAccum >= 0.72 && rem > 1.2) {
        spawnAccum = 0;
        notesRef.current.push({
          id: nextId++,
          kind: Math.random() < 0.55 ? 'don' : 'ka',
          x: 98,
          hit: false,
        });
      }

      const nextList: TaikoNote[] = [];
      for (const n of notesRef.current) {
        n.x -= 48 * dt;
        if (!n.hit && n.x < 4) {
          comboRef.current = 0;
          setCombo(0);
          setJudge('ミス！');
          continue;
        }
        if (!n.hit && n.x >= 4) nextList.push(n);
      }
      notesRef.current = nextList;
      setNotes([...nextList]);

      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        onFinish(scoreRef.current);
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onFinish]);

  const hitDrum = (kind: 'don' | 'ka') => {
    if (finishedRef.current) return;
    sound.playDrum(kind);
    const target = notesRef.current.find(
      (n) => !n.hit && n.kind === kind && Math.abs(n.x - 16) <= 12,
    );
    if (target) {
      target.hit = true;
      const diff = Math.abs(target.x - 16);
      comboRef.current += 1;
      setCombo(comboRef.current);
      const pts = diff <= 5 ? 18 : 10;
      scoreRef.current += pts;
      setScore(scoreRef.current);
      setJudge(diff <= 5 ? `良！ +${pts} (${comboRef.current}連)` : `可 +${pts}`);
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
    <div className="flex flex-col items-center gap-4 py-2 select-none">
      <div className="flex items-center justify-between w-full max-w-lg text-sm font-bold">
        <span>残り: <span className="font-num text-[#D9381E]">{timeLeft.toFixed(1)}s</span></span>
        <span>{combo > 1 ? `${combo} コンボ` : judge}</span>
        <span>得点: <span className="font-num text-xl">{score}</span></span>
      </div>

      {/* Taiko Lane */}
      <div className="relative h-24 w-full max-w-lg rounded-2xl border-2 border-[#1F2421] bg-[#242926] overflow-hidden">
        {/* Hit Circle */}
        <div
          style={{ left: '16%' }}
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-14 w-14 rounded-full border-4 border-[#FFD166]/80 bg-white/10"
        />
        {notes.map((n) => (
          <div
            key={n.id}
            style={{ left: `${n.x}%` }}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-11 w-11 rounded-full border-3 border-white flex items-center justify-center text-xs font-black text-white shadow ${
              n.kind === 'don' ? 'bg-[#D9381E]' : 'bg-[#1D4E89]'
            }`}
          >
            {n.kind === 'don' ? 'ドン' : 'カッ'}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 w-full max-w-md">
        <button
          type="button"
          onClick={() => hitDrum('don')}
          className="rounded-xl bg-[#D9381E] py-4 font-display text-lg font-black text-white shadow hover:bg-[#C02E16] active:scale-95"
        >
          ドン (赤 · Fキー)
        </button>
        <button
          type="button"
          onClick={() => hitDrum('ka')}
          className="rounded-xl bg-[#1D4E89] py-4 font-display text-lg font-black text-white shadow hover:bg-[#163B68] active:scale-95"
        >
          カッ (青 · Jキー)
        </button>
      </div>
    </div>
  );
};

/* 10. 風船割り！ギリギリポンプ */
export const BalloonPumpGame: React.FC<MiniGamePlayProps> = ({ onFinish }) => {
  const [limit] = useState(() => 14 + Math.floor(Math.random() * 11)); // 14..24
  const [air, setAir] = useState(0);
  const [score, setScore] = useState(0);
  const [status, setStatus] = useState('空気を入れるか、安全に降りるか選ぼう！');
  const [ended, setEnded] = useState(false);

  const pump = (amount: number) => {
    if (ended) return;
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

    // Simulated CPU rival pressure
    const cpuPump = Math.random() < 0.5 ? 1 : 2;
    const afterCpu = nextAir + cpuPump;
    if (afterCpu >= limit) {
      sound.playSuccess();
      setEnded(true);
      setStatus(`ライバルのターンで破裂！大勝利ボーナス +40点！`);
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

  const scale = 1 + (air / limit) * 0.85;

  return (
    <div className="flex flex-col items-center gap-4 py-2">
      <div className="flex items-center justify-between w-full max-w-md text-sm font-bold">
        <span>現在の膨らみ: <span className="font-num">{air}</span> ポンプ</span>
        <span>確保中: <span className="font-num text-xl text-[#2E7D5B]">{score}</span>点</span>
      </div>

      <div className="flex h-36 items-center justify-center">
        <div
          style={{ transform: `scale(${ended && air >= limit ? 0.2 : scale})` }}
          className={`h-20 w-20 rounded-full border-3 border-[#1F2421] flex items-center justify-center font-display text-sm font-black text-white shadow transition-transform ${
            air / limit > 0.72 ? 'bg-[#C93B2B]' : 'bg-[#D9381E]'
          }`}
        >
          {ended && air >= limit ? '破裂!' : '風船'}
        </div>
      </div>

      <p className="text-sm font-bold text-center text-[#1F2421]">{status}</p>

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            disabled={ended}
            onClick={() => pump(n)}
            className="rounded-xl bg-[#D9381E] px-4 py-3 font-display text-sm font-black text-white hover:bg-[#C02E16] disabled:opacity-50"
          >
            +{n}回 入れる
          </button>
        ))}
        <button
          type="button"
          disabled={ended || score === 0}
          onClick={cashOut}
          className="rounded-xl border-2 border-[#2E7D5B] bg-[#E8F3EE] px-4 py-3 font-display text-sm font-black text-[#1B5E42] hover:bg-[#D5EBE1] disabled:opacity-50"
        >
          降りて確定 ({score}点)
        </button>
      </div>
    </div>
  );
};
