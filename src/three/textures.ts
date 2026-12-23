import * as THREE from 'three';
import { BoardTile } from '../game/types';

export interface TileVisualPalette {
  fill: string;
  rim: string;
  accent: string;
  text: string;
  badge: string;
}

export const WII_TILE_PALETTE: Record<BoardTile['type'], TileVisualPalette> = {
  start: {
    fill: '#1E293B',
    rim: '#FFFFFF',
    accent: '#334155',
    text: '#FFFFFF',
    badge: 'START',
  },
  plus: {
    fill: '#0284C7',
    rim: '#FFFFFF',
    accent: '#38BDF8',
    text: '#FFFFFF',
    badge: '+コイン',
  },
  minus: {
    fill: '#E11D48',
    rim: '#FFFFFF',
    accent: '#FB7185',
    text: '#FFFFFF',
    badge: '-コイン',
  },
  minigame: {
    fill: '#1D4ED8',
    rim: '#FACC15',
    accent: '#60A5FA',
    text: '#FFFFFF',
    badge: 'ミニゲーム',
  },
  item: {
    fill: '#D97706',
    rim: '#FFFFFF',
    accent: '#FBBF24',
    text: '#FFFFFF',
    badge: '宝箱',
  },
  event: {
    fill: '#059669',
    rim: '#FFFFFF',
    accent: '#34D399',
    text: '#FFFFFF',
    badge: 'お祭り',
  },
  shop: {
    fill: '#C2410C',
    rim: '#FFFFFF',
    accent: '#FB923C',
    text: '#FFFFFF',
    badge: '道具屋',
  },
  warp: {
    fill: '#0891B2',
    rim: '#FFFFFF',
    accent: '#22D3EE',
    text: '#FFFFFF',
    badge: 'ワープ',
  },
  duel: {
    fill: '#7E22CE',
    rim: '#FACC15',
    accent: '#C084FC',
    text: '#FFFFFF',
    badge: 'タイマン',
  },
  onsen: {
    fill: '#0891B2',
    rim: '#ECFEFF',
    accent: '#22D3EE',
    text: '#FFFFFF',
    badge: '温泉',
  },
  shrine: {
    fill: '#B91C1C',
    rim: '#FEF2F2',
    accent: '#F87171',
    text: '#FFFFFF',
    badge: '神社',
  },
  castle: {
    fill: '#6D28D9',
    rim: '#F5F3FF',
    accent: '#A78BFA',
    text: '#FFFFFF',
    badge: 'お城',
  },
  goal: {
    fill: '#EAB308',
    rim: '#FFFFFF',
    accent: '#FEF08A',
    text: '#1E293B',
    badge: 'GOAL!',
  },
};

function configureColorTexture(tex: THREE.CanvasTexture, maxAnisotropy: number, repeat = false) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createTileCapTexture(tile: BoardTile, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const pal = WII_TILE_PALETTE[tile.type];

  ctx.clearRect(0, 0, size, size);

  const isMandatoryShop = tile.type === 'shop' && Boolean(tile.mandatoryStop);

  // Outer crisp white (or gleaming gold for mandatory passing shop) rim circle
  ctx.fillStyle = isMandatoryShop ? '#FACC15' : pal.rim;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Inner saturated glossy pad
  const grad = ctx.createRadialGradient(size * 0.36, size * 0.3, 12, size / 2, size / 2, size * 0.44);
  if (isMandatoryShop) {
    grad.addColorStop(0, '#FDE047');
    grad.addColorStop(0.45, '#F97316');
    grad.addColorStop(1, '#C2410C');
  } else {
    grad.addColorStop(0, pal.accent);
    grad.addColorStop(0.35, pal.fill);
    grad.addColorStop(1, pal.fill);
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.43, 0, Math.PI * 2);
  ctx.fill();

  // Inner thin ring
  ctx.strokeStyle = isMandatoryShop ? 'rgba(254,249,195,0.92)' : 'rgba(255,255,255,0.55)';
  ctx.lineWidth = isMandatoryShop ? 7 : 5;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.37, 0, Math.PI * 2);
  ctx.stroke();

  // Main label text with crisp outline for 100% 3D legibility
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const mainLabel =
    tile.type === 'goal'
      ? 'GOAL'
      : tile.type === 'start'
        ? 'START'
        : tile.label;

  const fontSize = mainLabel.length <= 3 ? 64 : mainLabel.length <= 4 ? 50 : 38;
  ctx.font = `900 ${fontSize}px 'Zen Maru Gothic', 'Noto Sans JP', sans-serif`;
  ctx.lineWidth = 7;
  ctx.strokeStyle = tile.type === 'goal' ? '#FFFFFF' : 'rgba(15, 23, 42, 0.55)';
  ctx.strokeText(mainLabel, size / 2, size * 0.45);
  ctx.fillStyle = pal.text;
  ctx.fillText(mainLabel, size / 2, size * 0.45);

  // Sub-label badge
  const badgeText = isMandatoryShop ? '必ず停車' : pal.badge;
  ctx.font = `900 25px 'Noto Sans JP', sans-serif`;
  ctx.lineWidth = 4;
  ctx.strokeStyle = tile.type === 'goal' ? '#FFFFFF' : 'rgba(15, 23, 42, 0.65)';
  ctx.strokeText(badgeText, size / 2, size * 0.72);
  ctx.fillStyle = tile.type === 'goal' ? '#78350F' : isMandatoryShop ? '#FEF08A' : '#FFFFFF';
  ctx.fillText(badgeText, size / 2, size * 0.72);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

function createDiceFaceTexture(pipValue: number, isGold: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Glossy ivory or sunny gold background
  ctx.fillStyle = isGold ? '#FEF08A' : '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  // Soft recessed inner face
  const grad = ctx.createLinearGradient(0, 0, size, size);
  if (isGold) {
    grad.addColorStop(0, '#FEF9C3');
    grad.addColorStop(1, '#FACC15');
  } else {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(1, '#E2E8F0');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(14, 14, size - 28, size - 28, 34);
  ctx.fill();

  ctx.strokeStyle = isGold ? '#D97706' : '#CBD5E1';
  ctx.lineWidth = 6;
  ctx.stroke();

  const coords: Record<number, [number, number][]> = {
    1: [[128, 128]],
    2: [
      [76, 76],
      [180, 180],
    ],
    3: [
      [72, 72],
      [128, 128],
      [184, 184],
    ],
    4: [
      [76, 76],
      [180, 76],
      [76, 180],
      [180, 180],
    ],
    5: [
      [72, 72],
      [184, 72],
      [128, 128],
      [72, 184],
      [184, 184],
    ],
    6: [
      [78, 66],
      [178, 66],
      [78, 128],
      [178, 128],
      [78, 190],
      [178, 190],
    ],
  };

  const pips = coords[pipValue] ?? coords[1];
  for (const [px, py] of pips) {
    const r = pipValue === 1 ? 34 : 21;
    ctx.fillStyle =
      pipValue === 1 ? '#EF4444' : pipValue === 6 ? '#0284C7' : '#0F172A';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();

    // Subtle specular dot inside pip
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(px - r * 0.25, py - r * 0.25, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

/**
 * Creates 6 BoxGeometry materials ordered to match Three.js BoxGeometry face indices:
 * 0:+X(3), 1:-X(4), 2:+Y(1), 3:-Y(6), 4:+Z(2), 5:-Z(5)
 */
export function createDiceMaterials(isGold: boolean, maxAnisotropy: number): {
  materials: THREE.MeshPhysicalMaterial[];
  textures: THREE.CanvasTexture[];
} {
  const faceOrder = [3, 4, 1, 6, 2, 5];
  const textures: THREE.CanvasTexture[] = [];
  const materials = faceOrder.map((val) => {
    const tex = createDiceFaceTexture(val, isGold, maxAnisotropy);
    textures.push(tex);
    return new THREE.MeshPhysicalMaterial({
      map: tex,
      color: 0xffffff,
      roughness: 0.16,
      metalness: isGold ? 0.25 : 0.05,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });
  });
  return { materials, textures };
}

export function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4ADE80';
  ctx.fillRect(0, 0, size, size);

  // Playful Wii Party U checkered meadow lawn
  ctx.fillStyle = '#22C55E';
  const tile = 64;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      if (((x / tile) + (y / tile)) % 2 === 0) {
        ctx.fillRect(x, y, tile, tile);
      }
    }
  }

  // Subtle grass blade strokes
  ctx.strokeStyle = 'rgba(21, 128, 61, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    const gx = (i * 53 + 12) % size;
    const gy = (i * 97 + 18) % size;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 3, gy - 8);
    ctx.moveTo(gx + 3, gy);
    ctx.lineTo(gx + 6, gy - 7);
    ctx.stroke();
  }

  // Cheerful tiny white/yellow/pink wildflowers
  for (let i = 0; i < 30; i++) {
    const cx = (i * 73 + 20) % size;
    const cy = (i * 137 + 15) % size;
    ctx.fillStyle =
      i % 4 === 0 ? '#FEF08A' : i % 4 === 1 ? '#FBCFE8' : 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(14, 10);
  return tex;
}

export function createCobblePathTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E7D3AD';
  ctx.fillRect(0, 0, size, size);

  // Warm sun-baked flagstones
  const colors = ['#FDE68A', '#F5DEB3', '#FCD34D', '#F3E5AB'];
  const rows = 4;
  const cols = 4;
  const cw = size / cols;
  const ch = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const offsetX = r % 2 === 0 ? 0 : cw * 0.5;
      const sx = (c * cw + offsetX) % size;
      ctx.fillStyle = colors[(r * 3 + c) % colors.length];
      ctx.beginPath();
      ctx.roundRect(sx + 4, r * ch + 4, cw - 8, ch - 8, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(146, 64, 14, 0.25)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(2, 1);
  return tex;
}

export function createWaterRippleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0284C7';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
  ctx.lineWidth = 4;
  for (let y = 16; y < size; y += 36) {
    ctx.beginPath();
    for (let x = 0; x <= size; x += 32) {
      const wy = y + Math.sin((x / size) * Math.PI * 2) * 8;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(16, 16);
  return tex;
}

export function createWoodBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E6B87D';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(163, 98, 36, 0.28)';
  ctx.lineWidth = 4;
  for (let y = 8; y < size; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + 6, 170, y - 6, size, y);
    ctx.stroke();
  }

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(5, 2);
  return tex;
}

export function createCheckeredTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cell = 32;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      ctx.fillStyle = ((x / cell + y / cell) % 2 === 0) ? '#FFFFFF' : '#EF4444';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(3, 1);
  return tex;
}

export function createDarumaFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#DC2626';
  ctx.fillRect(0, 0, size, size);

  // Cream face oval
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.ellipse(128, 128, 72, 64, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Bold eyebrows & whiskers
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(78, 98);
  ctx.quadraticCurveTo(100, 84, 118, 100);
  ctx.moveTo(178, 98);
  ctx.quadraticCurveTo(156, 84, 138, 100);
  ctx.stroke();

  // Eyes
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(98, 122, 13, 0, Math.PI * 2);
  ctx.arc(158, 122, 13, 0, Math.PI * 2);
  ctx.fill();

  // Mustache
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(90, 152);
  ctx.quadraticCurveTo(128, 140, 166, 152);
  ctx.stroke();

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

export function createEmaKanjiTexture(
  kanji: string,
  highlighted: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = highlighted ? '#FEF08A' : '#FDE68A';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = highlighted ? '#D9381E' : '#92400E';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  // Red ribbon hole top
  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.arc(size / 2, 32, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1F2421';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 132px 'Zen Maru Gothic', 'Noto Sans JP', sans-serif`;
  ctx.fillText(kanji, size / 2, size * 0.56);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

export function createBumpNoiseTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 115 + ((i * 37) % 30);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  // Linear NoColorSpace for bump map
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.45)');
  grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.18)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lush sunlit Edo garden moss & subtle grass texture for 大江戸リゾート島.
 */
export function createEdoGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5D9B46';
  ctx.fillRect(0, 0, size, size);

  // Soft mossy patches & warm sunlit lawn bands
  const patches = [
    { x: 40, y: 50, r: 58, c: '#6AA84F' },
    { x: 180, y: 40, r: 64, c: '#4E8B3A' },
    { x: 120, y: 160, r: 72, c: '#72B052' },
    { x: 220, y: 210, r: 52, c: '#4E8B3A' },
    { x: 30, y: 210, r: 46, c: '#6BA750' },
  ];
  for (const p of patches) {
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scattered fallen pink sakura petals
  for (let i = 0; i < 36; i++) {
    const px = (i * 67 + 19) % size;
    const py = (i * 113 + 31) % size;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(251, 207, 232, 0.85)' : 'rgba(249, 168, 212, 0.7)';
    ctx.beginPath();
    ctx.ellipse(px, py, 3.6, 2.2, (i % 6) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle grass tufts
  ctx.strokeStyle = 'rgba(30, 70, 25, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 32; i++) {
    const gx = (i * 89 + 14) % size;
    const gy = (i * 53 + 22) % size;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 3, gy - 7);
    ctx.moveTo(gx + 3, gy);
    ctx.lineTo(gx + 5, gy - 6);
    ctx.stroke();
  }

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(12, 9);
  return tex;
}

/**
 * Traditional Japanese stacked castle stone wall (石垣 / Ishigaki).
 */
export function createStoneWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, size, size);

  const stoneColors = ['#94A3B8', '#CBD5E1', '#788496', '#A8B3C2', '#8B95A5'];
  const rows = 5;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -28;
    let c = 0;
    while (x < size + 40) {
      const w = 44 + ((r * 17 + c * 29) % 34);
      ctx.fillStyle = stoneColors[(r * 3 + c) % stoneColors.length];
      ctx.beginPath();
      ctx.roundRect(x + 3, r * rowH + 3, w - 6, rowH - 6, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();
      x += w;
      c++;
    }
  }

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * Traditional dark slate Japanese Kawara roof tiles.
 */
export function createKawaraRoofTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.5, '#334155');
    grad.addColorStop(1, '#0F172A');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 16, size);
  }
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(3, 2);
  return tex;
}

/**
 * Festive Japanese red-and-white vertical stripe bunting (紅白幕).
 */
export function createBuntingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const stripeW = 32;
  for (let x = 0; x < size; x += stripeW) {
    ctx.fillStyle = (x / stripeW) % 2 === 0 ? '#DC2626' : '#FFFBEB';
    ctx.fillRect(x, 0, stripeW, size);
  }
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, size, 10);

  const tex = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
  tex.repeat.set(2, 1);
  return tex;
}

