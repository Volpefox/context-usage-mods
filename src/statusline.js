#!/usr/bin/env node
// Statusline di Claude Code: mostra Goku in pixel-art che cambia forma man mano che il contesto si riempie.
//
// Claude Code passa un JSON su stdin (context_window.used_percentage ecc.) e stampa su schermo
// quello che questo script scrive su stdout. Lo script è rieseguito a eventi e ogni `refreshInterval`
// secondi: per questo le animazioni sono guidate da un orologio (Date.now) + un piccolo file di stato.
//
// Opzioni:  --size NOME            taglia dello sprite, se assets/sprites.json ne ha più di una (default: la prima)
//           --pct N                forza una percentuale (utile per provare senza Claude Code)
//           --no-sprite            solo testo
'use strict';
const fs = require('fs');
const path = require('path');
const { STAGES, stageIndexFor, stageEnd, clamp } = require('./stages.js');
const { statePath, senzuPath, latestPath, loadJson, saveJson, remove } = require('./state.js');

const ROOT = path.resolve(__dirname, '..');
const TRANSITION_MS = Number(process.env.GOKU_TRANSITION_MS) || 3200;
// Il senzu dura di più: la statusline ridisegna circa una volta al secondo, e servono 4 fotogrammi per vedere
// il fagiolo, il bagliore e il ritorno in forma.
const SENZU_MS = Number(process.env.GOKU_SENZU_MS) || 4000;
const ESC = '\x1b[';
const RESET = ESC + '0m';

// ---------- argomenti ----------
const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def; };
const flag = (name) => argv.includes(name);

// ---------- input ----------
function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch (_) { return ''; }
}
function parseInput(raw) {
  try { return raw.trim() ? JSON.parse(raw) : {}; } catch (_) { return {}; }
}

function usedPercent(data) {
  const forced = arg('--pct');
  if (forced !== undefined) return clamp(forced);
  const cw = data.context_window || {};
  if (typeof cw.used_percentage === 'number') return clamp(cw.used_percentage);
  if (cw.context_window_size && cw.total_input_tokens != null) {
    return clamp((cw.total_input_tokens / cw.context_window_size) * 100);
  }
  return 0; // inizio sessione: i campi sono null prima della prima risposta
}

// ---------- sprite ----------
let SPRITES = null;
function loadSprites() {
  if (SPRITES) return SPRITES;
  SPRITES = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'sprites.json'), 'utf8'));
  return SPRITES;
}
const hexToRgb = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

// Restituisce una griglia [riga_pixel][colonna] di [r,g,b] oppure null (trasparente).
function spriteGrid(sizeObj, stageIdx, tick) {
  const st = sizeObj.stages[stageIdx];
  const pal = st.palette.map(hexToRgb);
  const frame = st.frames[tick % st.frames.length];
  return frame.map((row) => Array.from(row, (ch) => (ch === '.' ? null : pal[parseInt(ch, 32)])));
}

// Rumore deterministico per cella: serve a far "sciogliere" una forma nell'altra.
function noise(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

// Le forme possono avere dimensioni diverse (es. Ultra Instinct è un busto 34x30 preso dall'originale).
// Per la transizione le due griglie si portano su una tela comune: centrate in orizzontale, appoggiate in basso.
function padTo(grid, w, h) {
  const gw = grid[0].length, gh = grid.length;
  const ox = Math.floor((w - gw) / 2), oy = h - gh;
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
    const sy = y - oy, sx = x - ox;
    return sy >= 0 && sy < gh && sx >= 0 && sx < gw ? grid[sy][sx] : null;
  }));
}

// Dissolvenza a pixel con fronte luminoso. t in [0,1].
function blend(gridFrom, gridTo, t, accent) {
  const W = Math.max(gridFrom[0].length, gridTo[0].length), H = Math.max(gridFrom.length, gridTo.length);
  gridFrom = padTo(gridFrom, W, H);
  gridTo = padTo(gridTo, W, H);
  const h = gridTo.length, w = gridTo[0].length;
  const out = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) {
      // il fronte parte dal basso e sale, con un po' di disordine
      const n = 0.65 * (1 - y / (h - 1 || 1)) + 0.35 * noise(x, y);
      const edge = n - t * 1.25 + 0.12; // <0 : già nuova forma
      if (edge < -0.1) row.push(gridTo[y][x]);
      else if (edge < 0.1) {
        const k = 1 - Math.abs(edge) / 0.1; // 1 al centro del fronte
        const base = gridTo[y][x] || gridFrom[y][x] || accent;
        row.push(mix(base, k > 0.6 ? [255, 255, 255] : accent, Math.min(1, 0.45 + k * 0.5)));
      } else row.push(gridFrom[y][x]);
    }
    out.push(row);
  }
  return out;
}
const mix = (a, b, k) => [0, 1, 2].map((i) => Math.round(a[i] * (1 - k) + b[i] * k));

// ---------- senzu ----------
const SENZU_GREEN = [124, 200, 78];
const BEAN_COLORS = { k: [36, 69, 26], L: [214, 245, 160], G: SENZU_GREEN, d: [79, 143, 48] };
// Il fagiolo grande dell'animazione, 14x9 pixel: contorno scuro, riflesso chiaro in alto a sinistra, ombra in basso.
const BEAN = [
  '....kkkkkk....',
  '..kkLLLGGGkk..',
  '.kLLLGGGGGGGk.',
  'kGLLGGGGGGGGGk',
  'kGGGGGGGGGGGdk',
  'kGGGGGGGGGGddk',
  '.kdGGGGGGGddk.',
  '..kkddddddkk..',
  '....kkkkkk....',
];

// Animazione del senzu, t in [0,1]. Prima metà: la forma vecchia si spegne, il fagiolo compare al centro e attorno
// cresce un bagliore verde. Seconda metà: dal basso si "scioglie" nella forma nuova, con un fronte verde.
function senzuFrame(gridFrom, gridTo, t, tick) {
  const W = Math.max(gridFrom[0].length, gridTo[0].length), H = Math.max(gridFrom.length, gridTo.length);
  const from = padTo(gridFrom, W, H).map((row) => row.map((c) => (c ? mix(c, [12, 12, 16], 0.55) : null)));
  const bx = Math.floor((W - BEAN[0].length) / 2), by = Math.max(0, Math.floor(H * 0.42 - BEAN.length / 2));
  const cx = bx + BEAN[0].length / 2, cy = by + BEAN.length / 2;
  const glow = t < 0.12 ? 0 : Math.min(1, (t - 0.12) / 0.38);       // 0 → 1 tra t=0.12 e t=0.5
  const withBean = from.map((row, y) => row.map((c, x) => {
    const d = Math.hypot(x - cx, (y - cy) * 1.4);
    const r = 3 + glow * Math.max(W, H) * 0.45;                       // raggio del bagliore
    if (glow && d < r) {
      const k = (1 - d / r) * 0.85 * glow;
      return mix(c || [12, 12, 16], d < r * 0.35 ? [235, 255, 210] : SENZU_GREEN, k);
    }
    return c;
  }));
  BEAN.forEach((row, y) => Array.from(row).forEach((ch, x) => {
    if (ch !== '.' && withBean[by + y]) withBean[by + y][bx + x] = BEAN_COLORS[ch];
  }));
  // due scintille che girano attorno al fagiolo
  for (let k = 0; k < 2; k++) {
    const a = tick * 1.7 + k * Math.PI;
    const sx = Math.round(cx + Math.cos(a) * 9), sy = Math.round(cy + Math.sin(a) * 6);
    if (withBean[sy] && sx >= 0 && sx < W) withBean[sy][sx] = [255, 255, 220];
  }
  if (t < 0.5) return withBean;
  return blend(withBean, padTo(gridTo, W, H), (t - 0.5) / 0.5, SENZU_GREEN);
}

// Icona del senzu sotto la barra: un fagiolino di 3x2 pixel in 3 celle (▄ ▀▀), uno per senzu preso.
function beanIcon() {
  const [L, G, d] = [BEAN_COLORS.L, SENZU_GREEN, BEAN_COLORS.d];
  return `${ESC}38;2;${G.join(';')}m▄${RESET}${ESC}38;2;${L.join(';')};48;2;${G.join(';')}m▀${RESET}${ESC}38;2;${d.join(';')}m▀${RESET}`;
}
function beans(count) {
  if (!count) return '';
  const n = Math.min(count, 5);
  return Array.from({ length: n }, beanIcon).join(BLANK) + (count > 5 ? `${BLANK}${ESC}2m×${count}${RESET}` : '');
}

// Cella vuota: NON uno spazio. Claude Code toglie/comprime gli spazi a inizio e fine riga, e le righe
// dello sprite che iniziano o finiscono con celle trasparenti si sposterebbero, trascinando il testo.
// Il default è il carattere Braille vuoto (U+2800): larghezza di una cella, invisibile, non è whitespace.
// Se nel tuo font ha una larghezza diversa: GOKU_BLANK=block (cella scura) | nbsp | space.
const BLANKS = { braille: '⠀', nbsp: ' ', space: ' ', block: `${ESC}38;2;12;12;16m█${RESET}` };
const BLANK = BLANKS[process.env.GOKU_BLANK] || BLANKS.braille;

// Due pixel verticali per cella: ▀ con fg=alto e bg=basso.
function renderRows(grid) {
  const lines = [];
  for (let y = 0; y < grid.length; y += 2) {
    let s = '';
    for (let x = 0; x < grid[y].length; x++) {
      const top = grid[y][x], bot = grid[y + 1] ? grid[y + 1][x] : null;
      if (!top && !bot) s += BLANK;
      else if (top && bot) s += `${ESC}38;2;${top.join(';')};48;2;${bot.join(';')}m▀${RESET}`;
      else if (top) s += `${ESC}38;2;${top.join(';')}m▀${RESET}`;
      else s += `${ESC}38;2;${bot.join(';')}m▄${RESET}`;
    }
    lines.push(s);
  }
  return lines;
}

// ---------- testo ----------
const fg = (rgb, s) => `${ESC}38;2;${rgb.join(';')}m${s}${RESET}`;
const bold = (s) => `${ESC}1m${s}${RESET}`;
const dim = (s) => `${ESC}2m${s}${RESET}`;

function fmtTokens(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n); }

// Barra a tacche: ogni cella ha il colore della forma a cui appartiene (si vedono le "soglie").
function bar(pct, width) {
  let s = '';
  for (let i = 0; i < width; i++) {
    const cellPct = ((i + 0.5) / width) * 100;
    const col = STAGES[stageIndexFor(cellPct)].rgb;
    s += cellPct <= pct ? fg(col, '█') : fg(col.map((c) => Math.round(c * 0.28)), '░');
  }
  return s;
}

// Accorcia il testo semplice a `max` caratteri (si tronca PRIMA di colorare, così non si spezzano le sequenze ANSI).
function fit(text, max) {
  const cells = Array.from(text);
  return cells.length <= max ? text : cells.slice(0, Math.max(1, max - 1)).join('') + '…';
}

// Righe di testo accanto allo sprite. `room` = colonne disponibili: ogni riga è corta e viene troncata,
// altrimenti in un terminale stretto il terminale manda a capo o taglia e la colonna si scompagina.
function infoLines(ctx) {
  const { pct, idx, data, transition, t, room } = ctx;
  const st = STAGES[idx];
  const cw = data.context_window || {};
  const lines = [];
  if (transition && transition.senzu) {
    const flash = Math.floor(t * 8) % 2 === 0 ? SENZU_GREEN : [255, 255, 255];
    lines.push(bold(fg(flash, fit('Senzu!', room))));
  } else if (transition) {
    const to = STAGES[idx], from = STAGES[transition.from];
    const flash = Math.floor(t * 12) % 2 === 0 ? [255, 255, 255] : to.rgb;
    lines.push(bold(fg(flash, fit(`⚡ ${from.name} → ${to.name}`, room))));
  } else {
    lines.push(bold(fg(st.rgb, fit(st.name, room))));
  }
  const barW = Math.max(8, Math.min(24, room - 6));
  lines.push(`${bar(pct, barW)} ${bold(fg(st.rgb, Math.round(pct) + '%'))}`);
  if (ctx.senzu && !(transition && transition.senzu)) lines.push(beans(ctx.senzu)); // senzu presi, sotto la barra
  const size = cw.context_window_size, used = cw.total_input_tokens;
  if (size && used != null) lines.push(dim(fit(`${fmtTokens(used)} / ${fmtTokens(size)} · restano ${fmtTokens(Math.max(0, size - used))}`, room)));
  lines.push(dim(fit(st.note, room)));
  if (idx + 1 < STAGES.length) lines.push(dim(fit(`${STAGES[idx + 1].name} tra ${Math.max(0, Math.ceil(stageEnd(idx) - pct))}%`, room)));
  if (data.model && data.model.display_name) lines.push(dim(fit(data.model.display_name, room)));
  return lines;
}

// ---------- main ----------
function main() {
  const data = parseInput(readStdin());
  const pct = usedPercent(data);
  const idx = stageIndexFor(pct);
  const now = Date.now();
  const sid = data.session_id || 'default';
  const file = statePath(sid);

  // Transizione: se la forma è cambiata dall'ultima volta, parte un'animazione di TRANSITION_MS.
  // Se l'hook ha lasciato il segnale del senzu (dopo /compact o /clear), parte invece l'animazione del senzu.
  let state = loadJson(file) || { stage: idx, transition: null, senzu: 0 };
  const senzu = loadJson(senzuPath(sid));
  if (senzu) {
    remove(senzuPath(sid));
    state = { ...state, stage: idx, senzu: senzu.count, transition: { from: senzu.from, at: now, senzu: true },
      prevSession: senzu.prevSession || state.prevSession || null };
  } else if (state.stage !== idx) {
    state = { ...state, stage: idx, transition: { from: state.stage, at: now } };
  }
  let transition = state.transition;
  const duration = transition && transition.senzu ? SENZU_MS : TRANSITION_MS;
  if (transition && now - transition.at > duration) transition = state.transition = null;

  // Fotografia per il widget web: va nel file di stato della sessione (il widget può seguirne una precisa) e in
  // latest.json (l'ultima sessione che ha disegnato la statusline, per la modalità automatica e per l'hook).
  const cw = data.context_window || {};
  const snap = {
    updatedAt: now, sessionId: sid, pct, stage: idx, senzu: state.senzu || 0, senzuTransition: !!(transition && transition.senzu),
    prevStage: transition ? transition.from : null, transitionAt: transition ? transition.at : null,
    tokensUsed: cw.total_input_tokens ?? null, contextSize: cw.context_window_size ?? null,
    model: data.model && data.model.display_name || null, cwd: data.workspace && data.workspace.current_dir || data.cwd || null,
    prevSession: state.prevSession || null,
    // segnata chiusa dall'hook SessionEnd: se la statusline ridisegna più tardi, la sessione è ripresa (--resume).
    // Un ridisegno a ridosso della chiusura invece è l'ultimo dell'uscita, e il segno resta.
    ended: state.ended && now - state.ended.at < 3000 ? state.ended : null,
  };
  saveJson(file, { ...state, ...snap });
  saveJson(latestPath(), snap);

  const cols = Number(process.env.COLUMNS) || 100;
  const sizeName = arg('--size', process.env.GOKU_SIZE || 'default');
  const sprites = flag('--no-sprite') ? null : loadSprites();
  const sizeObj = sprites && (sprites.sizes[sizeName] || Object.values(sprites.sizes)[0]);

  // Larghezza dello sprite da disegnare adesso: quella della forma (o la più larga delle due durante la transizione).
  const stageW = (i) => sizeObj.stages[i].w || sizeObj.cols;
  const spriteW = sizeObj ? Math.max(stageW(idx), transition ? stageW(transition.from) : 0) : 0;

  // Terminale troppo stretto: una riga sola.
  if (!sizeObj || cols < spriteW + 34) {
    const st = STAGES[idx];
    const head = transition && transition.senzu ? bold(fg(SENZU_GREEN, 'Senzu!')) : bold(fg(st.rgb, st.name));
    process.stdout.write(`${head} ${bar(pct, 12)} ${Math.round(pct)}%${state.senzu ? ' ' + beans(state.senzu) : ''}\n`);
    return;
  }

  const tick = Math.floor(now / 1000);
  const t = transition ? Math.min(1, (now - transition.at) / duration) : 1;
  let grid = spriteGrid(sizeObj, idx, tick);
  if (transition && transition.senzu) grid = senzuFrame(spriteGrid(sizeObj, transition.from, tick), grid, t, tick);
  else if (transition) grid = blend(spriteGrid(sizeObj, transition.from, tick), grid, t, STAGES[idx].rgb);

  const img = renderRows(grid);
  const info = infoLines({ pct, idx, data, transition, t, senzu: state.senzu || 0, room: cols - grid[0].length - 3 });
  const offset = Math.max(0, Math.floor((img.length - info.length) / 2)); // testo centrato rispetto allo sprite
  const gap = BLANK + BLANK;
  const out = img.map((row, i) => row + gap + (info[i - offset] || ''));
  process.stdout.write(out.join('\n') + '\n');
}

try { main(); } catch (e) {
  // Mai far sparire la statusline: in caso di errore stampa una riga neutra.
  process.stdout.write(`goku-context: ${e.message}\n`);
}
