import { GLRenderer, drawCanvas2D } from './gl-renderer.js';

// ─── PALETTES ──────────────────────────────────────────────────
const PALETTES = {
  mono:      (v) => [255, 255, 255, v],
  green:     (v) => [50 + v * 0.3, 255, 100 + v * 0.2, v],
  amber:     (v) => [255, 170 + v * 0.33, 50, v],
  blue:      (v) => [130 + v * 0.5, 180 + v * 0.3, 255, v],
  synthwave: (v) => {
    const t = v / 255;
    return [200 + 55 * t, 50 + 100 * (1 - t), 200 + 55 * (1 - t), v];
  },
  fire:      (v) => {
    const t = v / 255;
    return [255, Math.floor(60 + 180 * t), Math.floor(20 * t), v];
  },
  ocean:     (v) => {
    const t = v / 255;
    return [Math.floor(30 * t), Math.floor(100 + 155 * t), Math.floor(150 + 105 * t), v];
  },
};

const MODE_PALETTES = {
  waves: 'blue', static: 'mono', topology: 'green', fractal: 'amber',
  spectrum: 'fire', waveform: 'green', matrix: 'green', voronoi: 'synthwave',
  lissajous: 'synthwave', perlin: 'ocean', life: 'green', mandelbrot: 'fire',
};

const MODE_BGS = {
  waves: [8,8,15], static: [10,10,10], topology: [5,12,8], fractal: [12,8,4],
  spectrum: [8,5,5], waveform: [5,10,5], matrix: [0,5,0], voronoi: [8,5,12],
  lissajous: [8,5,12], perlin: [4,8,12], life: [5,8,5], mandelbrot: [8,4,4],
};

// ─── CHARACTER SETS ────────────────────────────────────────────
const CHARS_DENSE = ' .\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$';
const CHARS_BLOCK = ' ░▒▓█';
const CHARS_TOPO  = ' ·-=~≈┄░▒▓';
const CHARS_MATRIX = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789';

const ALL_CHARS = (() => {
  const s = new Set();
  for (const str of [CHARS_DENSE, CHARS_BLOCK, CHARS_TOPO, CHARS_MATRIX, '→↗↑↖←↙↓↘·'])
    for (const c of str) s.add(c);
  return [...s];
})();
const CHAR_MAP = new Map(ALL_CHARS.map((c, i) => [c, i]));

function charByIntensity(v, set) {
  const i = Math.floor((v / 255) * (set.length - 1));
  return set[Math.min(set.length - 1, Math.max(0, i))];
}

// ─── DETERMINISTIC HASH ────────────────────────────────────────
function hash2d(x, y) {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function smoothNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy), b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1), d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x, y, octaves) {
  let val = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x * freq, y * freq);
    amp *= 0.5;
    freq *= 2;
  }
  return val;
}

// ─── CELL BUFFER ───────────────────────────────────────────────
class CellBuffer {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.charData = new Uint8Array(cols * rows);
    this.colorData = new Uint8ClampedArray(cols * rows * 4);
  }
  resize(cols, rows) {
    if (this.cols === cols && this.rows === rows) return;
    this.cols = cols; this.rows = rows;
    this.charData = new Uint8Array(cols * rows);
    this.colorData = new Uint8ClampedArray(cols * rows * 4);
  }
  clear() {
    this.charData.fill(0);
    this.colorData.fill(0);
  }
  set(x, y, char, r, g, b, a) {
    const i = y * this.cols + x;
    this.charData[i] = CHAR_MAP.get(char) || 0;
    const ci = i * 4;
    this.colorData[ci] = r;
    this.colorData[ci + 1] = g;
    this.colorData[ci + 2] = b;
    this.colorData[ci + 3] = a * 255;
  }
}

// ─── VISUAL MODES ──────────────────────────────────────────────

function renderWaves(cells, cols, rows, t, a, pal) {
  const { level, bass, mid } = a;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const nx = x / cols, ny = y / rows;
      let v = 0;
      v += Math.sin(nx * 8 + t * 0.8 + ny * 2) * 0.3;
      v += Math.sin(ny * 6 - t * 0.5 + nx * 3) * 0.2;
      v += Math.sin((nx + ny) * 12 + t * 1.2) * 0.15 * (bass + 0.3);
      v += Math.sin(nx * 20 - t * 2 + Math.sin(ny * 4 + t) * 2) * 0.1 * mid;
      const ti = Math.floor(((x + y * cols) / (rows * cols)) * (a.timeData?.length || 1));
      v += ((a.timeData?.[ti] || 128) / 255 - 0.5) * 0.3 * level;
      const intensity = Math.max(0, Math.min(255, Math.floor((v + 0.8) / 1.6 * 255)));
      const c = charByIntensity(intensity, CHARS_DENSE);
      const [r, g, b, al] = pal(Math.floor(intensity * (0.3 + level * 0.7)));
      cells.set(x, y, c, r, g, b, al / 255);
    }
  }
}

function renderStatic(cells, cols, rows, t, a, pal) {
  const { level, freqData } = a;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const fi = (x * 7 + y * 13) % (freqData?.length || 1);
      const freq = freqData?.[fi] || 0;
      let v = hash2d(x + 0.5, y + Math.floor(t * 3) * 7.7) * 180 + freq * 0.3;
      v *= (0.4 + level * 0.6);
      v = Math.min(255, v);
      const c = charByIntensity(v, CHARS_BLOCK);
      const [r, g, b] = pal(Math.floor(v));
      cells.set(x, y, c, r, g, b, 0.2 + (v / 255) * 0.6);
    }
  }
}

function renderTopology(cells, cols, rows, t, a, pal) {
  const { level, bass, high } = a;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const nx = x / cols * 6, ny = y / rows * 6;
      let h = 0;
      h += Math.sin(nx * 1.5 + t * 0.3) * Math.cos(ny * 1.2 - t * 0.2) * 2;
      h += Math.sin(nx * 3.1 - t * 0.15 + ny * 0.8) * 1.2 * (bass + 0.5);
      h += Math.cos(ny * 4.3 + t * 0.4 + nx * 1.7) * 0.8;
      h += Math.sin((nx + ny) * 2.5 + t * 0.6) * 0.5 * (high + 0.3);
      const contour = Math.abs(h % 1);
      const isLine = contour < 0.08 + level * 0.12;
      let c, alpha;
      if (isLine) {
        c = CHARS_TOPO[Math.floor(Math.abs(h) * 2) % CHARS_TOPO.length];
        alpha = 0.7 + level * 0.3;
      } else {
        c = hash2d(x * 7.3 + Math.floor(t * 2), y * 13.1) < 0.02 + level * 0.03 ? '·' : ' ';
        alpha = 0.15;
      }
      const [r, g, b] = pal(isLine ? 200 : 40);
      cells.set(x, y, c, r, g, b, alpha);
    }
  }
}

function renderFractal(cells, cols, rows, t, a, pal) {
  const { level, bass, mid } = a;
  const cr = -0.7 + Math.sin(t * 0.1) * 0.15 * (bass + 0.5);
  const ci = 0.27015 + Math.cos(t * 0.13) * 0.1 * (mid + 0.3);
  const zoom = 2.5 + Math.sin(t * 0.08) * 0.5 * level;
  const maxIter = 20 + Math.floor(level * 15);
  const cx = Math.sin(t * 0.05) * 0.3, cy = Math.cos(t * 0.07) * 0.3;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let zr = (x / cols - 0.5) * zoom * (cols / rows) * 0.6 + cx;
      let zi = (y / rows - 0.5) * zoom + cy;
      let iter = 0;
      while (zr * zr + zi * zi < 4 && iter < maxIter) {
        const tmp = zr * zr - zi * zi + cr;
        zi = 2 * zr * zi + ci;
        zr = tmp;
        iter++;
      }
      const v = Math.floor((iter / maxIter) * 255);
      const c = charByIntensity(v, CHARS_DENSE);
      const [r, g, b] = pal(v);
      cells.set(x, y, c, r, g, b, 0.15 + (v / 255) * 0.75);
    }
  }
}

function renderSpectrum(cells, cols, rows, t, a, pal) {
  const { freqData } = a;
  const bins = freqData?.length || 1;
  for (let x = 0; x < cols; x++) {
    const binIdx = Math.floor((x / cols) * bins);
    const val = (freqData?.[binIdx] || 0) / 255;
    const barHeight = Math.floor(val * rows);
    for (let y = 0; y < rows; y++) {
      const ry = rows - 1 - y;
      if (ry < barHeight) {
        const intensity = Math.floor((1 - ry / rows) * 255);
        const c = CHARS_BLOCK[Math.min(4, Math.floor(val * 5))];
        const [r, g, b] = pal(intensity);
        cells.set(x, y, c, r, g, b, 0.5 + val * 0.5);
      }
    }
  }
}

function renderWaveform(cells, cols, rows, t, a, pal) {
  const { timeData } = a;
  const len = timeData?.length || 1;
  const midRow = Math.floor(rows / 2);

  // Center line (drawn first — waveform overwrites)
  const [gr, gg, gb] = pal(30);
  for (let x = 0; x < cols; x++) {
    cells.set(x, midRow, '·', gr, gg, gb, 0.15);
  }

  for (let x = 0; x < cols; x++) {
    const si = Math.floor((x / cols) * len);
    const val = (timeData?.[si] || 128) / 128 - 1;
    const yPos = Math.floor(midRow - val * midRow * 0.9);
    const clampedY = Math.max(0, Math.min(rows - 1, yPos));
    for (let dy = -1; dy <= 1; dy++) {
      const drawY = clampedY + dy;
      if (drawY >= 0 && drawY < rows) {
        const dist = Math.abs(dy);
        const ch = dist === 0 ? '█' : '░';
        const intensity = dist === 0 ? 255 : 100;
        const [r, g, b] = pal(intensity);
        cells.set(x, drawY, ch, r, g, b, dist === 0 ? 0.9 : 0.3);
      }
    }
  }
}

let matrixDrops = null;
function renderMatrix(cells, cols, rows, t, a, pal) {
  const { level, bass } = a;
  if (!matrixDrops || matrixDrops.length !== cols) {
    matrixDrops = Array.from({ length: cols }, () => ({
      y: Math.random() * rows,
      speed: 2 + Math.random() * 6,
      length: 5 + Math.floor(Math.random() * 15),
    }));
  }

  const speedMult = level > 0.003 ? (0.5 + level * 2 + bass * 2) : 0;
  for (let i = 0; i < matrixDrops.length; i++) {
    const d = matrixDrops[i];
    d.y += d.speed * speedMult * 0.06;
    if (d.y - d.length > rows) {
      d.y = -d.length;
      d.speed = 2 + Math.random() * 6;
      d.length = 5 + Math.floor(Math.random() * 15);
    }
  }

  for (let x = 0; x < cols; x++) {
    const d = matrixDrops[x];
    for (let y = 0; y < rows; y++) {
      const dist = d.y - y;
      if (dist >= 0 && dist < d.length) {
        const fade = 1 - dist / d.length;
        const intensity = Math.floor(fade * 255);
        const c = CHARS_MATRIX[Math.floor(hash2d(x, y + Math.floor(d.y)) * CHARS_MATRIX.length)];
        const [r, g, b] = pal(intensity);
        cells.set(x, y, c, r, g, b, fade * (0.4 + level * 0.6));
      }
    }
  }
}

function renderVoronoi(cells, cols, rows, t, a, pal) {
  const { level } = a;
  const numPoints = 8 + Math.floor(level * 8);
  const points = [];
  for (let i = 0; i < numPoints; i++) {
    points.push({
      x: (Math.sin(t * 0.3 * (i * 0.7 + 1) + i * 1.3) * 0.5 + 0.5) * cols,
      y: (Math.cos(t * 0.25 * (i * 0.5 + 1) + i * 2.1) * 0.5 + 0.5) * rows,
    });
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let minDist = Infinity, secondDist = Infinity;
      for (let i = 0; i < points.length; i++) {
        const dx = x - points[i].x, dy = (y - points[i].y) * 2;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < minDist) { secondDist = minDist; minDist = d; }
        else if (d < secondDist) secondDist = d;
      }
      const edge = secondDist - minDist;
      const isEdge = edge < 2 + level * 3;
      const v = isEdge ? 255 : Math.max(0, 255 - minDist * 8);
      const c = charByIntensity(v, CHARS_DENSE);
      const [r, g, b] = pal(v);
      cells.set(x, y, c, r, g, b, isEdge ? 0.9 : Math.max(0.05, v / 255 * 0.4));
    }
  }
}

function renderLissajous(cells, cols, rows, t, a, pal) {
  const { bass, mid } = a;
  const grid = Array.from({ length: rows }, () => new Float32Array(cols));
  const freqX = 3 + bass * 2;
  const freqY = 2 + mid * 2;
  const phaseShift = t * 0.5;
  const numPoints = 2000;
  const cx = cols / 2, cy = rows / 2;
  const rx = cols * 0.4, ry = rows * 0.4;

  for (let i = 0; i < numPoints; i++) {
    const p = (i / numPoints) * Math.PI * 2;
    const px = cx + Math.sin(freqX * p + phaseShift) * rx;
    const py = cy + Math.sin(freqY * p) * ry;
    const ix = Math.floor(px), iy = Math.floor(py);
    if (ix >= 0 && ix < cols && iy >= 0 && iy < rows) {
      grid[iy][ix] = Math.min(1, grid[iy][ix] + 0.3);
    }
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const v = grid[y][x];
      if (v > 0.01) {
        const intensity = Math.floor(v * 255);
        const c = charByIntensity(intensity, CHARS_DENSE);
        const [r, g, b] = pal(intensity);
        cells.set(x, y, c, r, g, b, v);
      }
    }
  }
}

function renderPerlin(cells, cols, rows, t, a, pal) {
  const { level, bass } = a;
  const scale = 0.05 + level * 0.02;
  const oct = 3 + Math.floor(bass * 3);
  const angleChars = '→↗↑↖←↙↓↘';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const angle = fbm(x * scale + t * 0.3, y * scale * 2 + t * 0.15, oct) * Math.PI * 4;
      const mag = fbm(x * scale * 1.5 + 100, y * scale * 3 + t * 0.2, oct);
      const v = Math.floor(mag * 255);
      const ai = Math.floor(((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * angleChars.length);
      const c = mag > 0.35 + level * 0.1 ? angleChars[ai % angleChars.length] : charByIntensity(v * 0.5, CHARS_DENSE);
      const [r, g, b] = pal(v);
      cells.set(x, y, c, r, g, b, 0.1 + mag * 0.7);
    }
  }
}

let lifeGrid = null, lifeGenTimer = 0;
function renderLife(cells, cols, rows, t, a, pal) {
  const { level, bass } = a;
  if (!lifeGrid || lifeGrid.length !== rows || lifeGrid[0]?.length !== cols) {
    lifeGrid = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => Math.random() < 0.3 ? 1 : 0)
    );
  }

  lifeGenTimer += level > 0.003 ? (0.02 + level * 0.15 + bass * 0.1) : 0;
  if (lifeGenTimer >= 1) {
    lifeGenTimer = 0;
    const next = Array.from({ length: rows }, () => new Array(cols).fill(0));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let neighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const ny = (y + dy + rows) % rows;
            const nx = (x + dx + cols) % cols;
            neighbors += lifeGrid[ny][nx] ? 1 : 0;
          }
        }
        const alive = lifeGrid[y][x];
        const birthMin = bass > 0.5 ? 2 : 3;
        next[y][x] = alive
          ? (neighbors === 2 || neighbors === 3 ? 1 : 0)
          : (neighbors >= birthMin && neighbors <= 3 ? 1 : 0);
      }
    }
    if (level > 0.3) {
      const inject = Math.floor(level * 20);
      const seed = Math.floor(t * 10);
      for (let i = 0; i < inject; i++) {
        const rx = Math.floor(hash2d(i + seed, 0.5) * cols);
        const ry = Math.floor(hash2d(0.5, i + seed) * rows);
        next[ry][rx] = 1;
      }
    }
    lifeGrid = next;
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (lifeGrid[y][x]) {
        const v = 150 + Math.floor(hash2d(x, y + Math.floor(t)) * 105);
        const c = charByIntensity(v, CHARS_DENSE);
        const [r, g, b] = pal(v);
        cells.set(x, y, c, r, g, b, 0.8);
      }
    }
  }
}

function renderMandelbrot(cells, cols, rows, t, a, pal) {
  const { level } = a;
  const zoomLevel = 2 + t * 0.05 * (1 + level);
  const zoom = Math.pow(0.97, zoomLevel);
  const targetX = -0.7435669 + Math.sin(t * 0.02) * 0.01 * zoom;
  const targetY = 0.1314023 + Math.cos(t * 0.025) * 0.01 * zoom;
  const maxIter = 30 + Math.floor(level * 40);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cr = targetX + (x / cols - 0.5) * zoom * (cols / rows) * 0.6;
      const ci = targetY + (y / rows - 0.5) * zoom;
      let zr = 0, zi = 0, iter = 0;
      while (zr * zr + zi * zi < 4 && iter < maxIter) {
        const tmp = zr * zr - zi * zi + cr;
        zi = 2 * zr * zi + ci;
        zr = tmp;
        iter++;
      }
      const v = Math.floor((iter / maxIter) * 255);
      const c = charByIntensity(v, CHARS_DENSE);
      const [r, g, b] = pal(v);
      cells.set(x, y, c, r, g, b, 0.1 + (v / 255) * 0.8);
    }
  }
}

// ─── AUDIO-REACTIVE PALETTE WRAPPER ────────────────────────────

function makeReactivePal(basePal, audio, react) {
  if (react < 0.01) return basePal;
  const { bass, mid, high, level } = audio;
  return (v) => {
    const [r, g, b, a] = basePal(v);
    // bass → warmth (push red), high → coolness (push blue), mid → green tint
    const shift = react * 80;
    const nr = Math.min(255, Math.max(0, r + bass * shift - high * shift * 0.4));
    const ng = Math.min(255, Math.max(0, g + mid * shift * 0.5 - bass * shift * 0.2));
    const nb = Math.min(255, Math.max(0, b + high * shift - bass * shift * 0.3));
    // level boosts saturation by pulling channels apart
    const avg = (nr + ng + nb) / 3;
    const sat = 1 + level * react * 0.6;
    const sr = Math.min(255, Math.max(0, avg + (nr - avg) * sat));
    const sg = Math.min(255, Math.max(0, avg + (ng - avg) * sat));
    const sb = Math.min(255, Math.max(0, avg + (nb - avg) * sat));
    return [sr, sg, sb, a];
  };
}

// ─── MODE REGISTRY ─────────────────────────────────────────────
const MODES = {
  waves: renderWaves,
  static: renderStatic,
  topology: renderTopology,
  fractal: renderFractal,
  spectrum: renderSpectrum,
  waveform: renderWaveform,
  matrix: renderMatrix,
  voronoi: renderVoronoi,
  lissajous: renderLissajous,
  perlin: renderPerlin,
  life: renderLife,
  mandelbrot: renderMandelbrot,
};

export const MODE_NAMES = Object.keys(MODES);

// ─── VISUAL ENGINE CLASS ───────────────────────────────────────
export class VisualEngine {
  constructor(canvas, audioEngine) {
    this.canvas = canvas;
    this.audio = audioEngine;
    this.cols = 0;
    this.rows = 0;
    this.fontSize = 14;
    this.charW = 8;
    this.charH = 14;
    this._running = false;
    this._rafId = null;
    this._vt = 0;      // visual time (only advances with audio)
    this._lastTs = 0;

    // Try WebGL first (can't get WebGL after requesting 2D on same canvas)
    this._glr = new GLRenderer(canvas);
    if (!this._glr.ok) {
      this._glr = null;
      this._ctx2d = canvas.getContext('2d');
    }

    this._cells = new CellBuffer(0, 0);
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this._measure();
    if (this._glr) {
      this._glr.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this._glr.atlas(this.fontSize, ALL_CHARS, this.charW, this.charH);
    }
    this._cells.resize(this.cols, this.rows);
  }

  _measure() {
    this.charH = this.fontSize;
    this.charW = Math.floor(this.fontSize * 0.57);
    this.cols = Math.floor(this.canvas.width / this.charW);
    this.rows = Math.floor(this.canvas.height / this.charH);
  }

  setFontSize(size) {
    this.fontSize = size;
    this._measure();
    if (this._glr) {
      this._glr.atlas(size, ALL_CHARS, this.charW, this.charH);
    }
    this._cells.resize(this.cols, this.rows);
  }

  start() {
    this._running = true;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._loop(performance.now());
  }

  stop() {
    this._running = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
  }

  _clearScreen(bg) {
    if (this._glr) {
      const gl = this._glr.gl;
      gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else if (this._ctx2d) {
      this._ctx2d.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
      this._ctx2d.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  _loop(timestamp) {
    if (!this._running) return;
    this._rafId = requestAnimationFrame((ts) => this._loop(ts));

    const state = window.__noisebox_getState?.() || { visual: { mode: 'waves' } };

    if (!state.playing) {
      this._clearScreen([10, 10, 10]);
      this._lastTs = 0;
      return;
    }

    // Delta time
    if (!this._lastTs) this._lastTs = timestamp;
    const dt = Math.min((timestamp - this._lastTs) / 1000, 0.1);
    this._lastTs = timestamp;

    // Update audio analysis
    this.audio.update(dt);

    // Sensitivity & level
    const sens = state.visual.sensitivity ?? 1;
    const rawLevel = this.audio.getLevel();

    // Freeze visual time when silent
    if (rawLevel > 0.003) this._vt += dt;
    const t = this._vt;

    // Audio data with sensitivity applied
    const audioData = {
      freqData: this.audio.getFreqData(),
      timeData: this.audio.getTimeData(),
      level: Math.min(1, rawLevel * sens),
      bass: Math.min(1, this.audio.getBand(0, 0.15) * sens),
      mid: Math.min(1, this.audio.getBand(0.15, 0.5) * sens),
      high: Math.min(1, this.audio.getBand(0.5, 1) * sens),
      centroid: this.audio.getSpectralCentroid(),
    };

    const mode = state.visual.mode || 'waves';
    const basePal = PALETTES[MODE_PALETTES[mode] || 'mono'] || PALETTES.mono;
    const pal = makeReactivePal(basePal, audioData, state.visual.colorReact ?? 0);
    const bg = MODE_BGS[mode] || [10, 10, 10];

    // Fill cell buffer
    this._cells.clear();
    const renderFn = MODES[mode];
    if (renderFn) renderFn(this._cells, this.cols, this.rows, t, audioData, pal);

    // Render
    if (this._glr) {
      this._glr.draw(this._cells.charData, this._cells.colorData, this.cols, this.rows, bg, this.canvas.width, this.canvas.height);
    } else {
      drawCanvas2D(this._ctx2d, this._cells.charData, this._cells.colorData, this.cols, this.rows, bg, this.fontSize, this.charW, this.charH, ALL_CHARS);
    }
  }
}
