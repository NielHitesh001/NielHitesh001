import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const dataPath = path.join(__dirname, 'data', 'github.json');
const avatarPath = path.join(__dirname, 'avatar.jpg');
const cardsDir = path.join(__dirname, 'cards');
const readmePath = path.join(rootDir, 'README.md');
const previewPath = path.join(__dirname, 'preview.html');

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));

// Load real GitHub data if available; otherwise fall back to clearly marked sample data
let ghData;
try {
  ghData = JSON.parse(await fs.readFile(dataPath, 'utf8'));
} catch {
  ghData = buildSampleData();
}

const isSample = Boolean(ghData.isSample);

// Load local JetBrains Mono WOFF2 fonts (zero external network fetches)
const fontDir = path.join(rootDir, 'node_modules', '@fontsource', 'jetbrains-mono', 'files');
const font400Buf = await fs.readFile(path.join(fontDir, 'jetbrains-mono-latin-400-normal.woff2'));
const font700Buf = await fs.readFile(path.join(fontDir, 'jetbrains-mono-latin-700-normal.woff2'));

const fontCache = new Map();
async function getFontFaceCss(text) {
  const uniqueChars = [...new Set((text + ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.-_/:()[]->+@#%&*,!?\u2022').split(''))]
    .sort()
    .join('');
  if (fontCache.has(uniqueChars)) return fontCache.get(uniqueChars);

  const [sub400, sub700] = await Promise.all([
    subsetFont(font400Buf, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(font700Buf, uniqueChars, { targetFormat: 'woff2' }),
  ]);

  const css = `
    @font-face {
      font-family: 'JBMono';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,${Buffer.from(sub400).toString('base64')}) format('woff2');
    }
    @font-face {
      font-family: 'JBMono';
      font-style: normal;
      font-weight: 700;
      src: url(data:font/woff2;base64,${Buffer.from(sub700).toString('base64')}) format('woff2');
    }
  `;
  fontCache.set(uniqueChars, css);
  return css;
}

// Pure Black / Monochrome theme palettes
const PALETTES = {
  light: {
    bg: '#FFFFFF',
    surface: '#F6F6F7',
    border: '#E4E4E7',
    borderStrong: '#D0D0D5',
    text: '#09090B',
    muted: '#52525B',
    subtle: '#8A8A93',
    // empty -> full
    squares: ['#F1F1F3', '#D4D4D8', '#A1A1AA', '#52525B', '#09090B'],
    // 7 shades for 40x40 avatar (light background -> empty square, dark silhouette -> black square)
    avatarShades: ['#F3F3F5', '#E2E2E6', '#C6C6CC', '#94949C', '#5E5E66', '#2A2A2F', '#09090B'],
    langShades: ['#09090B', '#36363B', '#606067', '#8E8E96', '#B9B9C0', '#D9D9DE'],
    streakActive: '#09090B',
    streakRing: '#52525B',
    accent: '#09090B',
    accentText: '#FFFFFF',
    chipBg: '#F1F1F3',
    chipBorder: '#DCDCE0',
    glowColor: '#09090B',
    sweepOpacity: '0.20',
  },
  dark: {
    bg: '#080808',
    surface: '#111113',
    border: '#242428',
    borderStrong: '#38383E',
    text: '#FAFAFA',
    muted: '#9A9AA2',
    subtle: '#5E5E66',
    // empty -> full
    squares: ['#161618', '#2D2D32', '#5A5A62', '#A1A1AA', '#FAFAFA'],
    // 7 shades for 40x40 avatar (inverted: background -> empty dark, silhouette -> crisp bright white!)
    avatarShades: ['#121214', '#242428', '#3F3F45', '#686870', '#96969E', '#CDCDD3', '#FAFAFA'],
    langShades: ['#FAFAFA', '#C8C8CE', '#94949C', '#64646C', '#3F3F45', '#27272B'],
    streakActive: '#FFFFFF',
    streakRing: '#A1A1AA',
    accent: '#FAFAFA',
    accentText: '#080808',
    chipBg: '#161618',
    chipBorder: '#2C2C31',
    glowColor: '#FFFFFF',
    sweepOpacity: '0.32',
  },
};

// 5x7 crisp pixel font for header name
const PIXEL_FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
};

function escXml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 7);
}

function seededRand(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function wrapText(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if (!line) {
      line = w;
    } else if ((line + ' ' + w).length <= maxChars) {
      line += ' ' + w;
    } else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function formatDateShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatRange(start, end) {
  if (!start || !end) return 'No active streak';
  if (start === end) return formatDateShort(start);
  return `${formatDateShort(start)} – ${formatDateShort(end)}`;
}

// Lookup simple-icons SVG path or clean inline fallback
const FALLBACK_ICONS = {
  linkedin: 'M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3V9zm7 0h3.8v1.7h.05c.53-.95 1.83-1.95 3.77-1.95 4.03 0 4.78 2.65 4.78 6.1V21h-4v-5.4c0-1.29-.02-2.95-1.8-2.95-1.8 0-2.08 1.4-2.08 2.85V21h-4V9z',
  mail: 'M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v.4l9 5.6 9-5.6V7H3zm18 10V9.7l-8.4 5.23a1.1 1.1 0 0 1-1.2 0L3 9.7V17h18z',
  code: 'M8.7 16.7 3.9 12l4.8-4.7 1.4 1.4L6.8 12l3.3 3.3-1.4 1.4zm6.6 0-1.4-1.4L17.2 12l-3.3-3.3 1.4-1.4 4.8 4.7-4.8 4.7z',
};

function getIconPath(slug) {
  if (!slug) return FALLBACK_ICONS.code;
  const prop = 'si' + slug[0].toUpperCase() + slug.slice(1);
  if (simpleIcons[prop]?.path) return simpleIcons[prop].path;
  if (FALLBACK_ICONS[slug]) return FALLBACK_ICONS[slug];
  return FALLBACK_ICONS.code;
}

// Compute 40x40 avatar matrix using sharp (0 = plain background, 1..6 = silhouette density)
const AVATAR_SIZE = 40;
async function loadAvatarGrid() {
  const { data, info } = await sharp(avatarPath)
    .grayscale()
    // Slightly tight crop so the horse head/portrait fills the 40x40 frame cleanly
    .extract({ left: 0, top: 20, width: 440, height: 440 })
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const grid = [];
  for (let y = 0; y < AVATAR_SIZE; y++) {
    const row = [];
    for (let x = 0; x < AVATAR_SIZE; x++) {
      const idx = (y * AVATAR_SIZE + x) * info.channels;
      const lum = data[idx]; // 0 (black) .. 255 (white)
      // Treat bright plain background (>= 224) as empty square (0)
      let level = 0;
      if (lum < 224) {
        const darkness = (224 - lum) / 224; // 0 .. 1
        level = Math.min(6, Math.max(1, Math.round(darkness * 6)));
      }
      row.push(level);
    }
    grid.push(row);
  }
  return grid;
}

const avatarGrid = await loadAvatarGrid();

function sampleBadge(p, x, y) {
  if (!isSample) return '';
  return `
    <g transform="translate(${x}, ${y})">
      <rect x="0" y="0" width="96" height="22" rx="4" fill="${p.chipBg}" stroke="${p.chipBorder}" stroke-width="1"/>
      <text x="48" y="14.5" text-anchor="middle" font-family="JBMono, monospace" font-size="10" font-weight="700" fill="${p.muted}">SAMPLE DATA</text>
    </g>
  `;
}

function wrapSvg({ width, height, label, textForFont, styles, defs = '', body }) {
  return getFontFaceCss(textForFont).then((fontCss) => {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(label)}">
  <title>${escXml(label)}</title>
  <defs>
    ${defs}
  </defs>
  <style>
    ${fontCss}
    * { box-sizing: border-box; }
    text { font-family: 'JBMono', ui-monospace, SFMono-Regular, Menlo, monospace; }
    ${styles}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  ${body}
</svg>
`;
  });
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280 x 420)
// ---------------------------------------------------------------------------
async function renderHeader(mode) {
  const p = PALETTES[mode];
  const W = 1280;
  const H = 420;
  const nameText = (config.displayName || config.username).toUpperCase().slice(0, 8);
  const roleLines = wrapText(config.role, 56).slice(0, 2);
  const metaLine = `${config.location}${config.company ? '  ·  ' + config.company : ''}  ·  @${config.username}`;

  // Left: 40x40 avatar square matrix
  const avCell = 7;
  const avGap = 1.6;
  const avStep = avCell + avGap;
  const avTotal = AVATAR_SIZE * avStep - avGap;
  const avX0 = 38;
  const avY0 = Math.round((H - avTotal) / 2);

  let avatarRects = '';
  for (let y = 0; y < AVATAR_SIZE; y++) {
    for (let x = 0; x < AVATAR_SIZE; x++) {
      const lvl = avatarGrid[y][x];
      const rx = +(avX0 + x * avStep).toFixed(1);
      const ry = +(avY0 + y * avStep).toFixed(1);
      const fill = p.avatarShades[lvl];
      if (lvl === 0) {
        avatarRects += `<rect x="${rx}" y="${ry}" width="${avCell}" height="${avCell}" rx="1.6" fill="${fill}" opacity="0.55"/>`;
      } else {
        const delay = +(((x + y) / (AVATAR_SIZE * 2)) * 1.4).toFixed(2);
        avatarRects += `<rect class="av-sq" x="${rx}" y="${ry}" width="${avCell}" height="${avCell}" rx="1.6" fill="${fill}" style="animation-delay:${delay}s"/>`;
      }
    }
  }

  // Right: 5x7 pixel font matrix with subtle random contribution backdrop
  const chars = nameText.split('');
  const cols = chars.length * 6 - 1;
  const rows = 7;
  const gridCols = Math.max(cols + 4, 29);
  const gridRows = 9;
  const colOff = Math.floor((gridCols - cols) / 2);
  const rowOff = 1;

  const activeSet = new Set();
  chars.forEach((ch, ci) => {
    const glyph = PIXEL_FONT[ch] || PIXEL_FONT[' '];
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] === '1') {
          activeSet.add(`${colOff + ci * 6 + gx},${rowOff + gy}`);
        }
      }
    }
  });

  const availW = W - (avX0 + avTotal + 58) - 48;
  const pxStep = Math.min(24, Math.floor(availW / gridCols));
  const pxCell = Math.round(pxStep * 0.8);
  const matW = gridCols * pxStep;
  const matH = gridRows * pxStep;
  const matX0 = avX0 + avTotal + 56;
  const matY0 = 36;

  const rand = seededRand(42);
  let nameRects = '';
  for (let y = 0; y < gridRows; y++) {
    for (let x = 0; x < gridCols; x++) {
      const rx = matX0 + x * pxStep;
      const ry = matY0 + y * pxStep;
      const isName = activeSet.has(`${x},${y}`);
      const rLevel = rand() < 0.45 ? 0 : rand() < 0.78 ? 1 : 2;
      const bgFill = p.squares[rLevel];
      if (isName) {
        const delay = +((x / gridCols) * 1.15).toFixed(2);
        nameRects += `<rect class="nm-on" x="${rx}" y="${ry}" width="${pxCell}" height="${pxCell}" rx="4" fill="${p.squares[4]}" style="--bgc:${bgFill};animation-delay:${delay}s"/>`;
      } else {
        nameRects += `<rect class="nm-bg" x="${rx}" y="${ry}" width="${pxCell}" height="${pxCell}" rx="4" fill="${bgFill}"/>`;
      }
    }
  }

  const infoY = matY0 + matH + 34;
  const roleSvg = roleLines
    .map((line, i) => `<text x="${matX0}" y="${infoY + i * 26}" font-size="19" font-weight="400" fill="${p.text}">${escXml(line)}</text>`)
    .join('');

  const footerY = infoY + roleLines.length * 26 + 14;
  const defs = `
    <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${p.glowColor}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${p.glowColor}" stop-opacity="${p.sweepOpacity}"/>
      <stop offset="100%" stop-color="${p.glowColor}" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="matClip">
      <rect x="${matX0}" y="${matY0}" width="${matW}" height="${matH}" rx="6"/>
    </clipPath>
  `;

  const styles = `
    .av-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: avPop 12s cubic-bezier(.2,.8,.2,1) infinite both;
    }
    @keyframes avPop {
      0%, 2% { opacity: 0.08; transform: scale(0.45); }
      14%, 82% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0.08; transform: scale(0.45); }
    }
    .nm-on {
      transform-box: fill-box;
      transform-origin: center;
      animation: nameLight 12s cubic-bezier(.2,.8,.2,1) infinite both;
    }
    @keyframes nameLight {
      0%, 4% { fill: var(--bgc); transform: scale(0.88); opacity: 0.45; }
      16%, 82% { fill: ${p.squares[4]}; transform: scale(1); opacity: 1; }
      94%, 100% { fill: var(--bgc); transform: scale(0.88); opacity: 0.45; }
    }
    .sweep-bar {
      animation: sweepMove 12s ease-in-out infinite;
    }
    @keyframes sweepMove {
      0%, 22% { transform: translateX(-${matW}px); opacity: 0; }
      28% { opacity: 1; }
      52% { transform: translateX(${matW}px); opacity: 1; }
      58%, 100% { transform: translateX(${matW}px); opacity: 0; }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="${avX0 - 12}" y="${avY0 - 12}" width="${avTotal + 24}" height="${avTotal + 24}" rx="12" fill="${p.surface}" stroke="${p.border}" stroke-width="1"/>
    ${avatarRects}
    ${nameRects}
    <g clip-path="url(#matClip)">
      <rect class="sweep-bar" x="${matX0}" y="${matY0}" width="160" height="${matH}" fill="url(#sweep)"/>
    </g>
    <rect x="${matX0}" y="${matY0 + matH + 8}" width="72" height="3" rx="1.5" fill="${p.accent}"/>
    ${roleSvg}
    <text x="${matX0}" y="${footerY}" font-size="14" font-weight="400" fill="${p.muted}">${escXml(metaLine)}</text>
    <g transform="translate(${matX0}, ${footerY + 18})">
      <rect x="0" y="0" width="212" height="28" rx="6" fill="${p.chipBg}" stroke="${p.chipBorder}" stroke-width="1"/>
      <rect x="10" y="9" width="10" height="10" rx="2" fill="${p.accent}"/>
      <text x="28" y="18.5" font-size="12" font-weight="700" fill="${p.text}">${escXml(ghData.totalContributions)} contributions</text>
      <rect x="224" y="0" width="128" height="28" rx="6" fill="${p.chipBg}" stroke="${p.chipBorder}" stroke-width="1"/>
      <text x="288" y="18.5" text-anchor="middle" font-size="12" font-weight="700" fill="${p.muted}">${escXml(ghData.stats.repos)} public repos</text>
      <rect x="364" y="0" width="108" height="28" rx="6" fill="${p.chipBg}" stroke="${p.chipBorder}" stroke-width="1"/>
      <text x="418" y="18.5" text-anchor="middle" font-size="12" font-weight="700" fill="${p.muted}">${escXml(ghData.stats.stars)} stars</text>
    </g>
    ${sampleBadge(p, W - 122, 22)}
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: `${config.fullName} — GitHub Profile Header`,
    textForFont: nameText + roleLines.join(' ') + metaLine + 'contributions public repos stars SAMPLE DATA',
    styles,
    defs,
    body,
  });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (1280 x 272) — git log --graph
// ---------------------------------------------------------------------------
async function renderAbout(mode) {
  const p = PALETTES[mode];
  const W = 1280;
  const H = 272;
  const entries = config.about || [];
  const xStart = 44;
  const rowStart = 88;
  const rowStep = 44;
  const lineLen = Math.max(0, (entries.length - 1) * rowStep);

  let rowsSvg = '';
  let textForFont = 'git log --graph --oneline (HEAD -> main) ';

  entries.forEach((item, i) => {
    const y = rowStart + i * rowStep;
    const hash = shortHash(`${config.username}:${item.message}:${item.date}`);
    const isHead = i === 0;
    const delay = +(0.25 + i * 0.45).toFixed(2);
    textForFont += `${hash} ${item.message} ${item.date} `;

    rowsSvg += `
      <g class="log-row" style="animation-delay:${delay}s">
        <rect x="${xStart - 7}" y="${y - 11}" width="14" height="14" rx="3" fill="${isHead ? p.accent : p.squares[2]}" stroke="${p.bg}" stroke-width="2"/>
        <text x="${xStart + 28}" y="${y}" font-size="15" font-weight="700" fill="${isHead ? p.text : p.muted}">${hash}</text>
        ${isHead ? `<text x="${xStart + 112}" y="${y}" font-size="14" font-weight="700" fill="${p.text}">(HEAD -&gt; main)</text>` : ''}
        <text x="${xStart + (isHead ? 268 : 112)}" y="${y}" font-size="15" font-weight="400" fill="${p.text}">${escXml(item.message)}</text>
        <text x="${W - 44}" y="${y}" text-anchor="end" font-size="13" font-weight="400" fill="${p.subtle}">${escXml(item.date)}</text>
      </g>
    `;
  });

  const styles = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawLine 12s cubic-bezier(.25,.8,.25,1) infinite both;
    }
    @keyframes drawLine {
      0%, 82% { stroke-dashoffset: 0; opacity: 1; }
      88% { stroke-dashoffset: ${lineLen}; opacity: 0.2; }
      94%, 100% { stroke-dashoffset: 0; opacity: 1; }
    }
    .log-row {
      animation: rowFade 12s ease-out infinite both;
    }
    @keyframes rowFade {
      0%, 2% { opacity: 0; transform: translateX(-8px); }
      14%, 84% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="28" y="24" width="10" height="10" rx="2" fill="${p.accent}"/>
    <text x="48" y="34" font-size="13" font-weight="700" fill="${p.text}">ABOUT</text>
    <text x="110" y="34" font-size="13" font-weight="400" fill="${p.subtle}">$ git log --graph --oneline</text>
    <line x1="28" y1="52" x2="${W - 28}" y2="52" stroke="${p.border}" stroke-width="1"/>
    <line class="branch-line" x1="${xStart}" y1="${rowStart - 4}" x2="${xStart}" y2="${rowStart + lineLen - 4}" stroke="${p.borderStrong}" stroke-width="2.5"/>
    ${rowsSvg}
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: 'About — git log timeline',
    textForFont,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (1280 x 284) — 8 square tiles per row x 2 rows
// ---------------------------------------------------------------------------
async function renderStack(mode) {
  const p = PALETTES[mode];
  const W = 1280;
  const H = 284;
  const tools = (config.stack || []).slice(0, 16);
  const cols = 8;
  const gap = 14;
  const padX = 28;
  const tileW = Math.floor((W - padX * 2 - gap * (cols - 1)) / cols);
  const tileH = 92;
  const startY = 72;

  let tilesSvg = '';
  let textForFont = 'STACK ';

  tools.forEach((tool, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (tileW + gap);
    const y = startY + row * (tileH + gap);
    const iconPath = getIconPath(tool.icon);
    const delay = +(idx * 0.08).toFixed(2);
    textForFont += tool.name + ' ';

    tilesSvg += `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${p.surface}" stroke="${p.border}" stroke-width="1"/>
        <g transform="translate(${x + Math.round(tileW / 2) - 13}, ${y + 18}) scale(1.0833)">
          <path d="${iconPath}" fill="${p.text}"/>
        </g>
        <text x="${x + tileW / 2}" y="${y + 72}" text-anchor="middle" font-size="12" font-weight="700" fill="${p.muted}">${escXml(tool.name)}</text>
      </g>
    `;
  });

  const styles = `
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: tileFlip 12s cubic-bezier(.2,.8,.2,1) infinite both;
    }
    @keyframes tileFlip {
      0%, 2% { opacity: 0; transform: scaleY(0.15); }
      14%, 84% { opacity: 1; transform: scaleY(1); }
      95%, 100% { opacity: 0; transform: scaleY(0.15); }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="28" y="24" width="10" height="10" rx="2" fill="${p.accent}"/>
    <text x="48" y="34" font-size="13" font-weight="700" fill="${p.text}">STACK</text>
    <text x="108" y="34" font-size="13" font-weight="400" fill="${p.subtle}">16 core tools &amp; systems</text>
    <line x1="28" y1="52" x2="${W - 28}" y2="52" stroke="${p.border}" stroke-width="1"/>
    ${tilesSvg}
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: 'Technology stack',
    textForFont,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (630 x 310) — Half-width log-scale block towers
// ---------------------------------------------------------------------------
async function renderStats(mode) {
  const p = PALETTES[mode];
  const W = 630;
  const H = 310;
  const s = ghData.stats;
  const items = [
    { label: 'Commits', value: s.commits },
    { label: 'PRs', value: s.prs },
    { label: 'Issues', value: s.issues },
    { label: 'Stars', value: s.stars },
    { label: 'Repos', value: s.repos },
  ];

  const maxLog = Math.max(1, ...items.map((it) => Math.log10(it.value + 1)));
  const maxBlocks = 10;
  const blockW = 46;
  const blockH = 12;
  const blockGap = 4;
  const baseY = 248;
  const slotW = (W - 64) / items.length;

  let towersSvg = '';
  let textForFont = 'STATS SAMPLE DATA ';

  items.forEach((it, col) => {
    textForFont += `${it.label} ${it.value} `;
    const cx = 32 + slotW * col + slotW / 2;
    const x = Math.round(cx - blockW / 2);
    const nBlocks = it.value > 0
      ? Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(it.value + 1) / maxLog) * maxBlocks)))
      : 0;

    for (let b = 0; b < maxBlocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      if (b < nBlocks) {
        const shadeIdx = Math.min(4, Math.max(1, Math.ceil(((b + 1) / maxBlocks) * 4)));
        const delay = +(col * 0.14 + b * 0.08).toFixed(2);
        towersSvg += `<rect class="blk" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="2.5" fill="${p.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`;
      } else {
        towersSvg += `<rect x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="2.5" fill="${p.squares[0]}" opacity="0.55"/>`;
      }
    }

    const numY = baseY - nBlocks * (blockH + blockGap) - 10;
    const numDelay = +(col * 0.14 + nBlocks * 0.08 + 0.1).toFixed(2);
    towersSvg += `
      <text class="lbl-num" x="${cx}" y="${numY}" text-anchor="middle" font-size="16" font-weight="700" fill="${p.text}" style="animation-delay:${numDelay}s">${it.value}</text>
      <text x="${cx}" y="${baseY + 24}" text-anchor="middle" font-size="12" font-weight="700" fill="${p.muted}">${it.label}</text>
    `;
  });

  const styles = `
    .blk {
      animation: dropIn 12s cubic-bezier(.2,.8,.2,1) infinite both;
    }
    @keyframes dropIn {
      0%, 2% { opacity: 0; transform: translateY(-22px); }
      14%, 84% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(-22px); }
    }
    .lbl-num {
      animation: fadeNum 12s ease-out infinite both;
    }
    @keyframes fadeNum {
      0%, 6% { opacity: 0; }
      18%, 84% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="24" y="22" width="10" height="10" rx="2" fill="${p.accent}"/>
    <text x="44" y="32" font-size="13" font-weight="700" fill="${p.text}">STATS</text>
    <text x="102" y="32" font-size="12" font-weight="400" fill="${p.subtle}">log-scale towers</text>
    ${sampleBadge(p, W - 120, 16)}
    <line x1="24" y1="48" x2="${W - 24}" y2="48" stroke="${p.border}" stroke-width="1"/>
    ${towersSvg}
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: 'GitHub stats towers',
    textForFont,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD (630 x 310) — Half-width 10x10 waffle grid
// ---------------------------------------------------------------------------
function computeLangPercentages(langs) {
  const top = langs.slice(0, 5);
  const restSize = langs.slice(5).reduce((sum, l) => sum + l.size, 0);
  const buckets = restSize > 0 ? [...top, { name: 'Other', size: restSize }] : top;
  const total = buckets.reduce((sum, b) => sum + b.size, 0) || 1;

  // Largest-remainder method so percentages ALWAYS sum to 100
  const raw = buckets.map((b, i) => {
    const exact = (b.size / total) * 100;
    const floor = Math.floor(exact);
    return { name: b.name, pct: floor, rem: exact - floor, idx: i };
  });
  let remaining = 100 - raw.reduce((sum, r) => sum + r.pct, 0);
  const byRem = [...raw].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remaining; i++) {
    byRem[i % byRem.length].pct += 1;
  }
  return raw.filter((r) => r.pct > 0);
}

async function renderLanguages(mode) {
  const p = PALETTES[mode];
  const W = 630;
  const H = 310;
  const items = computeLangPercentages(ghData.languages || []);

  // Flatten 100 squares
  const cells = [];
  items.forEach((it, idx) => {
    const color = p.langShades[idx % p.langShades.length];
    for (let k = 0; k < it.pct; k++) cells.push({ color, idx });
  });
  while (cells.length < 100) cells.push({ color: p.squares[0], idx: 99 });

  const sq = 18;
  const gap = 4;
  const gx0 = 32;
  const gy0 = 68;
  let gridSvg = '';
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gx0 + c * (sq + gap);
    const y = gy0 + r * (sq + gap);
    const delay = +(i * 0.014).toFixed(3);
    gridSvg += `<rect class="wf-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${cells[i].color}" style="animation-delay:${delay}s"/>`;
  }

  let legendSvg = '';
  let textForFont = 'LANGUAGES 1 square = 1% SAMPLE DATA ';
  items.forEach((it, idx) => {
    const color = p.langShades[idx % p.langShades.length];
    const y = 84 + idx * 34;
    textForFont += `${it.name} ${it.pct}% `;
    legendSvg += `
      <g transform="translate(284, ${y})">
        <rect x="0" y="-11" width="13" height="13" rx="3" fill="${color}" stroke="${p.borderStrong}" stroke-width="0.6"/>
        <text x="24" y="0" font-size="14" font-weight="700" fill="${p.text}">${escXml(it.name)}</text>
        <text x="312" y="0" text-anchor="end" font-size="14" font-weight="700" fill="${p.muted}">${it.pct}%</text>
      </g>
    `;
  });

  const styles = `
    .wf-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: wfPop 12s cubic-bezier(.2,.8,.2,1) infinite both;
    }
    @keyframes wfPop {
      0%, 2% { opacity: 0.1; transform: scale(0.35); }
      14%, 84% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.1; transform: scale(0.35); }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="24" y="22" width="10" height="10" rx="2" fill="${p.accent}"/>
    <text x="44" y="32" font-size="13" font-weight="700" fill="${p.text}">LANGUAGES</text>
    <text x="134" y="32" font-size="12" font-weight="400" fill="${p.subtle}">1 square = 1%</text>
    ${sampleBadge(p, W - 120, 16)}
    <line x1="24" y1="48" x2="${W - 24}" y2="48" stroke="${p.border}" stroke-width="1"/>
    ${gridSvg}
    ${legendSvg}
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: 'Language breakdown waffle chart',
    textForFont,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (1280 x 268) — Full year graph + longest streak highlight
// ---------------------------------------------------------------------------
async function renderStreak(mode) {
  const p = PALETTES[mode];
  const W = 1280;
  const H = 268;
  const weeks = ghData.weeks || [];
  const longest = ghData.streaks?.longest || { count: 0, start: null, end: null };
  const current = ghData.streaks?.current || { count: 0, start: null, end: null };

  const sq = 13.5;
  const gap = 3;
  const step = sq + gap;
  const gx0 = 32;
  const gy0 = 84;

  // Map date -> day index inside longest streak
  const longestDates = [];
  if (longest.start && longest.end) {
    for (const w of weeks) {
      for (const d of w) {
        if (d.date >= longest.start && d.date <= longest.end && d.count > 0) {
          longestDates.push(d.date);
        }
      }
    }
  }
  const streakIdx = new Map(longestDates.map((dt, i) => [dt, i]));

  let calSvg = '';
  weeks.forEach((w, wi) => {
    w.forEach((d, di) => {
      const x = +(gx0 + wi * step).toFixed(1);
      const y = +(gy0 + di * step).toFixed(1);
      const sPos = streakIdx.get(d.date);
      const fill = p.squares[d.level ?? 0];
      if (sPos !== undefined) {
        const delay = +(1.6 + sPos * 0.14).toFixed(2);
        calSvg += `<rect class="st-hit" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${fill}" style="--basec:${fill};animation-delay:${delay}s"/>`;
      } else {
        calSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${fill}"/>`;
      }
    });
  });

  const panelX = 958;
  const totalRange = formatRange(weeks[0]?.[0]?.date, weeks.at(-1)?.at(-1)?.date);
  const currentRange = formatRange(current.start, current.end);
  const longestRange = formatRange(longest.start, longest.end);
  const textForFont = `STREAK CONTRIBUTIONS TOTAL CURRENT LONGEST days ${ghData.totalContributions} ${current.count} ${longest.count} ${totalRange} ${currentRange} ${longestRange} SAMPLE DATA `;

  const styles = `
    .st-hit {
      animation: streakLight 12s ease-out infinite both;
    }
    @keyframes streakLight {
      0%, 10% { fill: var(--basec); stroke: none; }
      24%, 82% { fill: ${p.streakActive}; stroke: ${p.streakRing}; stroke-width: 1.2; }
      94%, 100% { fill: var(--basec); stroke: none; }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="28" y="24" width="10" height="10" rx="2" fill="${p.accent}"/>
    <text x="48" y="34" font-size="13" font-weight="700" fill="${p.text}">STREAK</text>
    <text x="114" y="34" font-size="12" font-weight="400" fill="${p.subtle}">52-week contribution calendar · longest run highlighted</text>
    ${sampleBadge(p, W - 122, 18)}
    <line x1="28" y1="52" x2="${W - 28}" y2="52" stroke="${p.border}" stroke-width="1"/>
    ${calSvg}
    <text x="${gx0}" y="${gy0 + 7 * step + 22}" font-size="11" font-weight="400" fill="${p.subtle}">${escXml(totalRange)}</text>
    <g transform="translate(${panelX}, 68)">
      <rect x="0" y="0" width="290" height="54" rx="10" fill="${p.surface}" stroke="${p.border}" stroke-width="1"/>
      <text x="16" y="22" font-size="11" font-weight="700" fill="${p.muted}">TOTAL</text>
      <text x="16" y="42" font-size="18" font-weight="700" fill="${p.text}">${ghData.totalContributions}</text>
      <text x="274" y="34" text-anchor="end" font-size="11" font-weight="400" fill="${p.subtle}">past year</text>

      <rect x="0" y="64" width="290" height="54" rx="10" fill="${p.surface}" stroke="${p.border}" stroke-width="1"/>
      <text x="16" y="86" font-size="11" font-weight="700" fill="${p.muted}">CURRENT STREAK</text>
      <text x="16" y="106" font-size="18" font-weight="700" fill="${p.text}">${current.count} ${current.count === 1 ? 'day' : 'days'}</text>
      <text x="274" y="98" text-anchor="end" font-size="11" font-weight="400" fill="${p.subtle}">${escXml(currentRange)}</text>

      <rect x="0" y="128" width="290" height="54" rx="10" fill="${p.surface}" stroke="${p.borderStrong}" stroke-width="1.2"/>
      <text x="16" y="150" font-size="11" font-weight="700" fill="${p.text}">LONGEST STREAK</text>
      <text x="16" y="170" font-size="18" font-weight="700" fill="${p.text}">${longest.count} ${longest.count === 1 ? 'day' : 'days'}</text>
      <text x="274" y="162" text-anchor="end" font-size="11" font-weight="400" fill="${p.muted}">${escXml(longestRange)}</text>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: 'Contribution calendar and streak stats',
    textForFont,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 7. PROJECTS HEADING (1280 x 58) & PROJECT CARDS (630 x 182)
// ---------------------------------------------------------------------------
async function renderProjectsHeading(mode) {
  const p = PALETTES[mode];
  const W = 1280;
  const H = 58;
  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="28" y="24" width="10" height="10" rx="2" fill="${p.accent}"/>
    <text x="48" y="34" font-size="13" font-weight="700" fill="${p.text}">PROJECTS</text>
    <text x="132" y="34" font-size="12" font-weight="400" fill="${p.subtle}">selected builds · click any card to open repository</text>
    <text x="${W - 28}" y="34" text-anchor="end" font-size="12" font-weight="700" fill="${p.muted}">04</text>
  `;
  return wrapSvg({
    width: W,
    height: H,
    label: 'Selected Projects',
    textForFont: 'PROJECTS selected builds click any card to open repository 04',
    styles: '',
    body,
  });
}

async function renderProjectCard(proj, idx, mode) {
  const p = PALETTES[mode];
  const W = 630;
  const H = 182;
  const descLines = wrapText(proj.description, 54).slice(0, 2);

  let tagsSvg = '';
  let tx = 28;
  for (const tag of (proj.tags || []).slice(0, 3)) {
    const tw = Math.max(52, tag.length * 8.2 + 22);
    tagsSvg += `
      <rect x="${tx}" y="132" width="${tw}" height="26" rx="5" fill="${p.chipBg}" stroke="${p.chipBorder}" stroke-width="1"/>
      <text x="${tx + tw / 2}" y="149" text-anchor="middle" font-size="11.5" font-weight="700" fill="${p.muted}">${escXml(tag)}</text>
    `;
    tx += tw + 8;
  }

  const delay = +(idx * 0.16).toFixed(2);
  const styles = `
    .proj-dot {
      animation: dotPulse 12s ease-in-out infinite;
    }
    @keyframes dotPulse {
      0%, 6% { opacity: 0.25; }
      20%, 84% { opacity: 1; }
      95%, 100% { opacity: 0.25; }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect class="proj-dot" x="28" y="28" width="10" height="10" rx="2" fill="${p.accent}" style="animation-delay:${delay}s"/>
    <text x="48" y="39" font-size="20" font-weight="700" fill="${p.text}">${escXml(proj.name)}</text>
    <text x="${W - 28}" y="38" text-anchor="end" font-size="12" font-weight="700" fill="${p.subtle}">↗</text>
    ${descLines.map((l, i) => `<text x="28" y="${74 + i * 23}" font-size="14" font-weight="400" fill="${p.muted}">${escXml(l)}</text>`).join('')}
    ${tagsSvg}
    <g transform="translate(${W - 28}, 149)">
      <text x="0" y="0" text-anchor="end" font-size="12" font-weight="700" fill="${p.text}">${escXml(proj.language)}</text>
      <rect x="${-(proj.language.length * 8 + 18)}" y="-10" width="10" height="10" rx="2" fill="${p.accent}"/>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: `Project: ${proj.name}`,
    textForFont: `${proj.name} ${proj.description} ${proj.language} ${(proj.tags || []).join(' ')} ↗`,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 8. LINK CARDS (300 x 88) — 4 buttons at 23% width in README
// ---------------------------------------------------------------------------
async function renderLinkCard(link, mode) {
  const p = PALETTES[mode];
  const W = 300;
  const H = 88;
  const iconPath = getIconPath(link.icon);
  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="18" y="21" width="46" height="46" rx="10" fill="${p.surface}" stroke="${p.border}" stroke-width="1"/>
    <g transform="translate(29, 32) scale(1)">
      <path d="${iconPath}" fill="${p.text}"/>
    </g>
    <text x="80" y="40" font-size="16" font-weight="700" fill="${p.text}">${escXml(link.label)}</text>
    <text x="80" y="60" font-size="12" font-weight="400" fill="${p.muted}">${escXml(link.handle)}</text>
  `;
  return wrapSvg({
    width: W,
    height: H,
    label: `Link: ${link.label}`,
    textForFont: `${link.label} ${link.handle}`,
    styles: '',
    body,
  });
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD (1280 x 96) — git push origin main progress bar
// ---------------------------------------------------------------------------
async function renderFooter(mode) {
  const p = PALETTES[mode];
  const W = 1280;
  const H = 96;
  const nSq = 28;
  const sq = 16;
  const gap = 5;
  const bx0 = 330;
  const by0 = 40;

  let barSvg = '';
  for (let i = 0; i < nSq; i++) {
    const x = bx0 + i * (sq + gap);
    const delay = +(i * 0.08).toFixed(2);
    const shade = i < nSq - 1 ? p.squares[4] : p.accent;
    barSvg += `<rect x="${x}" y="${by0}" width="${sq}" height="${sq}" rx="3" fill="${p.squares[0]}"/>`;
    barSvg += `<rect class="pb-on" x="${x}" y="${by0}" width="${sq}" height="${sq}" rx="3" fill="${shade}" style="animation-delay:${delay}s"/>`;
  }

  const styles = `
    .pb-on {
      animation: fillBar 12s cubic-bezier(.2,.8,.2,1) infinite both;
    }
    @keyframes fillBar {
      0%, 2% { opacity: 0; transform: scale(0.4); }
      10%, 84% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.4); }
    }
    .done-msg {
      animation: doneShow 12s ease-out infinite both;
    }
    @keyframes doneShow {
      0%, 16% { opacity: 0; }
      24%, 84% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="${p.bg}" stroke="${p.border}" stroke-width="1"/>
    <rect x="28" y="42" width="12" height="12" rx="2.5" fill="${p.accent}"/>
    <text x="52" y="53" font-size="16" font-weight="700" fill="${p.text}">$ git push origin main</text>
    ${barSvg}
    <g class="done-msg">
      <rect x="${W - 262}" y="31" width="234" height="34" rx="8" fill="${p.surface}" stroke="${p.borderStrong}" stroke-width="1"/>
      <text x="${W - 145}" y="53" text-anchor="middle" font-size="14" font-weight="700" fill="${p.text}">Everything up-to-date</text>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    label: 'Footer — git push origin main',
    textForFont: '$ git push origin main Everything up-to-date',
    styles,
    body,
  });
}

function buildSampleData() {
  const weeks = [];
  const rand = seededRand(1337);
  const today = new Date();
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 364);
  for (let w = 0; w < 52; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start);
      dt.setUTCDate(start.getUTCDate() + w * 7 + d);
      const iso = dt.toISOString().slice(0, 10);
      const lvl = rand() < 0.55 ? 0 : rand() < 0.78 ? 1 : rand() < 0.9 ? 2 : rand() < 0.97 ? 3 : 4;
      days.push({ date: iso, count: lvl * 2, level: lvl });
    }
    weeks.push(days);
  }
  return {
    isSample: true,
    username: config.username,
    stats: { commits: 120, prs: 8, issues: 4, stars: 12, repos: 15, followers: 5 },
    totalContributions: 120,
    streaks: {
      current: { count: 3, start: weeks[51][3].date, end: weeks[51][5].date },
      longest: { count: 9, start: weeks[30][0].date, end: weeks[31][1].date },
    },
    languages: [
      { name: 'C++', size: 40 },
      { name: 'Python', size: 30 },
      { name: 'TypeScript', size: 15 },
      { name: 'Rust', size: 10 },
      { name: 'JavaScript', size: 5 },
    ],
    weeks,
  };
}

// ---------------------------------------------------------------------------
// Generate all light & dark SVGs
// ---------------------------------------------------------------------------
await fs.mkdir(cardsDir, { recursive: true });

const cardJobs = [];
for (const mode of ['light', 'dark']) {
  cardJobs.push([`header-${mode}.svg`, () => renderHeader(mode)]);
  cardJobs.push([`about-${mode}.svg`, () => renderAbout(mode)]);
  cardJobs.push([`stack-${mode}.svg`, () => renderStack(mode)]);
  cardJobs.push([`stats-${mode}.svg`, () => renderStats(mode)]);
  cardJobs.push([`languages-${mode}.svg`, () => renderLanguages(mode)]);
  cardJobs.push([`streak-${mode}.svg`, () => renderStreak(mode)]);
  cardJobs.push([`projects-heading-${mode}.svg`, () => renderProjectsHeading(mode)]);
  (config.projects || []).slice(0, 4).forEach((proj, i) => {
    cardJobs.push([`project-${i}-${mode}.svg`, () => renderProjectCard(proj, i, mode)]);
  });
  (config.links || []).slice(0, 4).forEach((link, i) => {
    cardJobs.push([`link-${i}-${mode}.svg`, () => renderLinkCard(link, mode)]);
  });
  cardJobs.push([`footer-${mode}.svg`, () => renderFooter(mode)]);
}

for (const [filename, fn] of cardJobs) {
  const svg = await fn();
  await fs.writeFile(path.join(cardsDir, filename), svg, 'utf8');
}

// ---------------------------------------------------------------------------
// Generate README.md with <picture> dark/light switching
// ---------------------------------------------------------------------------
function pictureTag(name, alt, width = '100%') {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg"><img alt="${escXml(alt)}" src="./profile/cards/${name}-dark.svg" width="${width}"></picture>`;
}

const projectPairs = [
  [0, 1],
  [2, 3],
]
  .map(([a, b]) => {
    const pa = config.projects[a];
    const pb = config.projects[b];
    if (!pa || !pb) return '';
    return `<p align="center">\n  <a href="${pa.url}">${pictureTag(`project-${a}`, pa.name, '49%')}</a>\n  <a href="${pb.url}">${pictureTag(`project-${b}`, pb.name, '49%')}</a>\n</p>`;
  })
  .join('\n\n');

const linksRow = `<p align="center">\n${(config.links || [])
  .slice(0, 4)
  .map((l, i) => `  <a href="${l.url}">${pictureTag(`link-${i}`, `${l.label} — ${l.handle}`, '23%')}</a>`)
  .join('\n')}\n</p>`;

const readme = `<div align="center">

${pictureTag('header', `${config.fullName} — ${config.role}`, '100%')}

${pictureTag('about', 'About — git log timeline', '100%')}

${pictureTag('stack', 'Tech stack', '100%')}

<p align="center">
  ${pictureTag('stats', 'GitHub stats towers', '49%')}
  ${pictureTag('languages', 'Language breakdown', '49%')}
</p>

${pictureTag('streak', 'Contribution streak calendar', '100%')}

${pictureTag('projects-heading', 'Selected projects', '100%')}

${projectPairs}

${linksRow}

${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}

</div>
`;

await fs.writeFile(readmePath, readme, 'utf8');

// ---------------------------------------------------------------------------
// Generate local preview page (light & dark side-by-side)
// ---------------------------------------------------------------------------
function previewColumn(mode) {
  const bg = mode === 'dark' ? '#0d1117' : '#ffffff';
  const fg = mode === 'dark' ? '#e6edf3' : '#1f2328';
  return `
  <section style="background:${bg};color:${fg};padding:24px;border-radius:14px;border:1px solid ${mode === 'dark' ? '#30363d' : '#d0d7de'};max-width:860px;flex:1 1 820px">
    <h2 style="margin:0 0 16px;font:700 14px/1 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.08em;opacity:.7">${mode} mode</h2>
    <div style="display:flex;flex-direction:column;gap:12px">
      <img src="./cards/header-${mode}.svg" style="width:100%" alt="header"/>
      <img src="./cards/about-${mode}.svg" style="width:100%" alt="about"/>
      <img src="./cards/stack-${mode}.svg" style="width:100%" alt="stack"/>
      <div style="display:flex;justify-content:space-between;gap:12px">
        <img src="./cards/stats-${mode}.svg" style="width:49%" alt="stats"/>
        <img src="./cards/languages-${mode}.svg" style="width:49%" alt="languages"/>
      </div>
      <img src="./cards/streak-${mode}.svg" style="width:100%" alt="streak"/>
      <img src="./cards/projects-heading-${mode}.svg" style="width:100%" alt="projects"/>
      <div style="display:flex;justify-content:space-between;gap:12px">
        <img src="./cards/project-0-${mode}.svg" style="width:49%" alt="project-0"/>
        <img src="./cards/project-1-${mode}.svg" style="width:49%" alt="project-1"/>
      </div>
      <div style="display:flex;justify-content:space-between;gap:12px">
        <img src="./cards/project-2-${mode}.svg" style="width:49%" alt="project-2"/>
        <img src="./cards/project-3-${mode}.svg" style="width:49%" alt="project-3"/>
      </div>
      <div style="display:flex;justify-content:space-between;gap:10px">
        <img src="./cards/link-0-${mode}.svg" style="width:23.5%" alt="link-0"/>
        <img src="./cards/link-1-${mode}.svg" style="width:23.5%" alt="link-1"/>
        <img src="./cards/link-2-${mode}.svg" style="width:23.5%" alt="link-2"/>
        <img src="./cards/link-3-${mode}.svg" style="width:23.5%" alt="link-3"/>
      </div>
      <img src="./cards/footer-${mode}.svg" style="width:100%" alt="footer"/>
    </div>
  </section>`;
}

const previewHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escXml(config.username)} — Profile Cards Preview</title>
</head>
<body style="margin:0;padding:24px;background:#1a1a1d;font-family:system-ui,sans-serif">
  <div style="display:flex;flex-wrap:wrap;gap:24px;justify-content:center">
    ${previewColumn('dark')}
    ${previewColumn('light')}
  </div>
</body>
</html>
`;

await fs.writeFile(previewPath, previewHtml, 'utf8');
console.log(`[render] Rendered ${cardJobs.length} SVG cards into profile/cards/, updated README.md, and wrote profile/preview.html (isSample=${isSample}).`);
