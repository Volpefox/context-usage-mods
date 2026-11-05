// File di stato condivisi tra la statusline e l'hook del senzu, in ~/.claude/goku-context/.
//   state-<sessione>.json   forma attuale, transizione in corso, senzu presi
//   senzu-<sessione>.json   segnale lasciato dall'hook dopo /compact o /clear, consumato dalla statusline
//   latest.json             ultima sessione disegnata (per il widget e per l'hook dopo /clear)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const DATA_DIR = process.env.GOKU_DATA_DIR || path.join(os.homedir(), '.claude', 'goku-context');

const safeId = (sessionId) => String(sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
const statePath = (sessionId) => path.join(DATA_DIR, `state-${safeId(sessionId)}.json`);
const senzuPath = (sessionId) => path.join(DATA_DIR, `senzu-${safeId(sessionId)}.json`);
const latestPath = () => path.join(DATA_DIR, 'latest.json');

function loadJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } }

function saveJson(file, obj) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj));
    fs.renameSync(tmp, file);
  } catch (_) { /* né la statusline né l'hook devono mai rompersi per un errore di scrittura */ }
}

function remove(file) { try { fs.unlinkSync(file); } catch (_) { /* già sparito */ } }

// Sessioni di cui la statusline ha scritto lo stato, dalla più recente: [{ id, ...stato }].
function listSessions(maxAgeMs) {
  let names = [];
  try { names = fs.readdirSync(DATA_DIR); } catch (_) { return []; }
  const now = Date.now(), out = [];
  for (const n of names) {
    const m = /^state-([a-zA-Z0-9_-]+)\.json$/.exec(n);
    if (!m) continue;
    const s = loadJson(path.join(DATA_DIR, n));
    if (!s || typeof s.updatedAt !== 'number' || (maxAgeMs && now - s.updatedAt > maxAgeMs)) continue;
    out.push({ ...s, id: m[1] });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

// Toglie i file di stato e i segnali del senzu più vecchi di maxAgeMs (non latest.json).
function prune(maxAgeMs) {
  let names = [];
  try { names = fs.readdirSync(DATA_DIR); } catch (_) { return; }
  const now = Date.now();
  for (const n of names) {
    if (!/^(state|senzu)-[a-zA-Z0-9_-]+\.json$/.test(n)) continue;
    const f = path.join(DATA_DIR, n);
    try { if (now - fs.statSync(f).mtimeMs > maxAgeMs) fs.unlinkSync(f); } catch (_) { /* pazienza */ }
  }
}

module.exports = { DATA_DIR, safeId, statePath, senzuPath, latestPath, loadJson, saveJson, remove, listSessions, prune };
