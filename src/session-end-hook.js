#!/usr/bin/env node
// Hook SessionEnd di Claude Code: la conversazione è finita, il widget la deve mostrare come chiusa.
//
// Claude Code lo esegue quando una sessione termina e gli passa su stdin un JSON con session_id e reason
// ("prompt_input_exit" uscita, "clear" dopo /clear, "logout", "resume" passaggio a un'altra sessione, "other" il
// resto, per esempio la finestra chiusa). L'hook scrive `ended` nel file di stato della sessione (e in latest.json
// se è l'ultima disegnata). Se il terminale viene ucciso di colpo l'hook può non partire: lì il widget si accorge
// solo che i dati non arrivano più.
//
// Deve essere veloce (Claude Code dà agli hook SessionEnd circa 1,5 secondi in tutto) e non stampa nulla.
'use strict';
const fs = require('fs');
const { statePath, latestPath, loadJson, saveJson } = require('./state.js');

function main() {
  let data = {};
  try { const raw = fs.readFileSync(0, 'utf8'); data = raw.trim() ? JSON.parse(raw) : {}; } catch (_) { return; }
  const sid = data.session_id;
  if (!sid) return;
  const ended = { at: Date.now(), reason: typeof data.reason === 'string' ? data.reason : 'other' };
  const file = statePath(sid);
  const state = loadJson(file);
  if (state) saveJson(file, { ...state, ended });
  const latest = loadJson(latestPath());
  if (latest && latest.sessionId === sid) saveJson(latestPath(), { ...latest, ended });
}

try { main(); } catch (_) { /* un hook rotto non deve disturbare l'uscita */ }
