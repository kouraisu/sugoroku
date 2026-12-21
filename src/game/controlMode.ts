import React, { createContext, useContext } from 'react';

export type ControlMode = 'pc' | 'mobile';

const STORAGE_KEY = 'sugoroku_control_mode';

export function detectInitialControlMode(): ControlMode {
  if (typeof window === 'undefined') return 'pc';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'pc' || saved === 'mobile') return saved;
  } catch {
    // ignore storage access errors
  }
  try {
    if (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) {
      if (window.innerWidth <= 900) return 'mobile';
    }
  } catch {
    // ignore media query errors
  }
  return 'pc';
}

export function saveControlMode(mode: ControlMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage access errors
  }
}

export interface ControlModeContextValue {
  controlMode: ControlMode;
  isMobileMode: boolean;
  setControlMode: (mode: ControlMode) => void;
  toggleControlMode: () => void;
}

export const ControlModeContext = createContext<ControlModeContextValue>({
  controlMode: 'pc',
  isMobileMode: false,
  setControlMode: () => {},
  toggleControlMode: () => {},
});

export function useControlMode(): ControlModeContextValue {
  return useContext(ControlModeContext);
}

const MOBILE_CONTROLS_HINT_MAP: Record<string, string> = {
  'クリック / Space / Enter 連打': '大きなボタンをタップ連打',
  'クリック または Space でストップ': '画面 or ボタンをタップでストップ',
  '← → / A D / マウス移動': '左右ボタン or 指でスライド',
  '合図の瞬間に クリック / Space': '合図の瞬間にタップ',
  'お寿司ボタンをクリック': 'お寿司ボタンをタップ',
  '緑ゾーンで クリック / Space': '緑ゾーンでタップ',
  'ボタン選択 (3ラウンド)': 'ボタンをタップ選択 (3ラウンド)',
  '違う漢字をクリック (3ステージ)': '違う漢字をタップ (3ステージ)',
  '赤: F / 左ボタン · 青: J / 右ボタン': '大きなドン(赤)・カッ(青)をタップ',
  '1〜3回入れる / 降りて確定 (全員参加)': '1〜3回入れる / 降りて確定 (全員参加)',
  '走行中に左・中央・右レールを選択': '走行中に左・中央・右をタップ選択',
  'WASD / ↑↓←→ / マウス移動': '十字ボタン or 指でスライド',
  '照準移動＋クリック (または矢印+Space)': '照準パッド / スライド ＋ 発射！をタップ',
  'クリック / Space でジャンプ': '画面 or ジャンプ！をタップ',
  'マウス移動 / WASD ＋ クリック / Space': '移動パッド / スライド ＋ すくう！をタップ',
  '木箱をクリック / 1〜9キー': '木箱 or 1〜9ボタンをタップ',
  'WASD / ↑↓←→ / 十字ボタン': '十字ボタンをタップして移動',
  '左右移動 / 殿様はレーン発射': '左・中・右の大きなボタンをタップ',
  'WASD / ↑↓←→ ＋ Space(フラッシュ)': '十字ボタン ＋ フラッシュ！をタップ',
  '長押しで前進 / 鬼は切替で振り向き': '大きなボタンを長押し / 鬼は切替タップ',
};

export function getMobileControlsHint(pcHint: string): string {
  const mapped = MOBILE_CONTROLS_HINT_MAP[pcHint];
  if (mapped) return mapped;
  return pcHint
    .replaceAll('クリック / Space / Enter 連打', '大きなボタンをタップ連打')
    .replaceAll('クリック / Space / Enter', '画面 or ボタンをタップ')
    .replaceAll('クリック / Space', '画面 or ボタンをタップ')
    .replaceAll('クリック または Space', '画面 or ボタンをタップ')
    .replaceAll('マウス', 'タッチ操作')
    .replaceAll('クリック', 'タップ')
    .replaceAll(' (または矢印+Space)', '');
}

export const ControlModeProvider = ControlModeContext.Provider;
export type ControlModeProviderProps = React.ComponentProps<typeof ControlModeContext.Provider>;
