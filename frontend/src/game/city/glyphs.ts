import * as THREE from 'three';
import { GLYPH } from './format';
import { firstJunctionSlot, junctionLetter, junctionSlots } from './nishiJctLetters';

/**
 * The signs painted on Japanese roads, drawn as they are laid: stretched along the road, because a driver sees them at
 * a flat angle. 8 × 4 cells, white on black; a cell is the sign's whole rectangle (`paving.ts` `GLYPH_SIZE`), its top
 * the far end.
 */
let texture: THREE.CanvasTexture | null = null;
const W = 128, H = 256;

export function roadGlyphs(): THREE.Texture {
  if (texture) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = W * 8, canvas.height = H * 4;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000', g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineJoin = 'miter';
  const cell = (id: number, draw: () => void) => {
    g.save();
    g.beginPath();
    // (the texture's v runs along the traffic: cell 0 at the bottom left once the picture is turned over)
    const x = (id % 8) * W, y = canvas.height - (Math.floor(id / 8) + 1) * H;
    g.rect(x, y, W, H);
    g.clip();
    g.translate(x, y);
    draw();
    g.restore();
  };
  const letters = (id: number, text: string, weight = 700) => cell(id, () => {
    const n = [...text].length, h = H / n;
    g.textAlign = 'center', g.textBaseline = 'middle';
    [...text].forEach((c, i) => {
      g.save();
      g.translate(W / 2, h * (i + 0.5));
      g.scale(1, h / W);
      g.font = `${weight} ${W * 0.96}px "Zen Kaku Gothic New", "Noto Sans JP", sans-serif`;
      g.fillText(c, 0, W * 0.05);
      g.restore();
    });
  });
  const digits = (id: number, text: string) => cell(id, () => {
    g.textAlign = 'center', g.textBaseline = 'middle';
    g.translate(W / 2, H / 2);
    g.scale(0.92, 3.1);
    g.font = `600 ${W * 0.62}px "Saira Variable", "Saira", Arial, sans-serif`;
    g.fillText(text, 0, 4);
  });
  /** an arrow: its shaft from the bottom, heads by direction */
  const arrow = (id: number, dirs: ('up' | 'left' | 'right')[]) => cell(id, () => {
    const cx = W / 2, t = 15;
    const up = dirs.includes('up');
    g.fillRect(cx - t / 2, up ? 84 : 112, t, H - (up ? 84 : 112) - 4);
    if (up) g.beginPath(), g.moveTo(cx, 4), g.lineTo(cx + 24, 92), g.lineTo(cx - 24, 92), g.closePath(), g.fill();
    for (const s of dirs.includes('left') && dirs.includes('right') ? [-1, 1] : dirs.includes('left') ? [-1] : dirs.includes('right') ? [1] : []) {
      const y = up ? 150 : 112;
      // the branch bends off and ends in a head to the side
      g.beginPath();
      g.moveTo(cx, y + 58), g.lineTo(cx, y + 18), g.lineTo(cx + s * 30, y - 26), g.lineTo(cx + s * 30, y + 12), g.closePath(), g.fill();
      g.beginPath();
      g.moveTo(cx + s * 60, y - 12), g.lineTo(cx + s * 28, y - 62), g.lineTo(cx + s * 28, y + 38), g.closePath(), g.fill();
    }
  });
  junctionSlots.forEach((letter,i) => cell(firstJunctionSlot+i, () => {
    g.scale(W/100,H/100);
    g.lineWidth = 8;
    g.lineJoin = 'round';
    g.lineCap = 'square';
    for (const path of junctionLetter[letter]) {
      g.beginPath();
      g.moveTo(path[0],path[1]);
      for (let k = 2; k < path.length; k += 2) g.lineTo(path[k],path[k+1]);
      g.stroke();
    }
  }));
  letters(GLYPH.stop, '止まれ', 900);
  digits(GLYPH.limit20, '20'), digits(GLYPH.limit30, '30'), digits(GLYPH.limit40, '40'), digits(GLYPH.limit50, '50'), digits(GLYPH.limit60, '60');
  arrow(GLYPH.ahead, ['up']), arrow(GLYPH.left, ['left']), arrow(GLYPH.right, ['right']), arrow(GLYPH.aheadLeft, ['up', 'left']), arrow(GLYPH.aheadRight, ['up', 'right']), arrow(GLYPH.leftRight, ['left', 'right']);
  cell(GLYPH.diamond, () => {
    g.lineWidth = 13;
    g.beginPath(), g.moveTo(W / 2, 12), g.lineTo(W - 14, H / 2), g.lineTo(W / 2, H - 12), g.lineTo(14, H / 2), g.closePath(), g.stroke();
  });
  cell(GLYPH.cross, () => (g.fillRect(W / 2 - 9, 10, 18, H - 20), g.fillRect(8, H / 2 - 18, W - 16, 36)));
  cell(GLYPH.tee, () => (g.fillRect(W / 2 - 9, H / 2, 18, H / 2 - 10), g.fillRect(8, H / 2 - 18, W - 16, 36)));
  letters(GLYPH.bus, 'バス', 900), letters(GLYPH.school, '文', 900), letters(GLYPH.taxi, 'タクシー', 800), letters(GLYPH.slow, '徐行', 900);
  cell(GLYPH.all, () => {
    g.lineWidth = 12;
    g.strokeRect(14, 14, W - 28, H - 28);
  });
  cell(GLYPH.bicycle, () => {
    g.lineWidth = 8;
    g.save(), g.scale(1, 1.6);
    g.beginPath(), g.arc(32, 104, 24, 0, 7), g.stroke(), g.beginPath(), g.arc(96, 104, 24, 0, 7), g.stroke();
    g.beginPath(), g.moveTo(32, 104), g.lineTo(52, 62), g.lineTo(86, 62), g.lineTo(96, 104), g.moveTo(52, 62), g.lineTo(66, 104), g.lineTo(86, 62), g.moveTo(66, 104), g.lineTo(32, 104), g.moveTo(80, 48), g.lineTo(96, 48), g.stroke();
    g.restore();
    g.beginPath(), g.moveTo(W / 2, 4), g.lineTo(W / 2 + 24, 50), g.lineTo(W / 2 - 24, 50), g.closePath(), g.fill();
  });
  texture = new THREE.CanvasTexture(canvas);
  texture.name = 'road-glyphs';
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  return texture;
}
