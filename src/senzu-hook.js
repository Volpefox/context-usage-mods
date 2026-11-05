#!/usr/bin/env node
// Hook SessionStart di Claude Code, registrato con matcher "compact|clear": Goku ha mangiato un senzu.
//
// Claude Code lo esegue subito dopo /compact (o la compattazione automatica) e dopo /clear, e gli passa su stdin
// un JSON con session_id e source ("compact" | "clear"). L'hook lascia un segnale in senzu-<sessione>.json con la
// forma di partenza e il numero di senzu presi; la statusline lo consuma al primo disegno e fa l'animazione.
//
// Non stampa NULLA: per SessionStart lo stdout di un hook finisce nel contesto di Claude.
'use strict';
const fs = require('fs');
const { STAGES } = require('./stages.js');
const { statePath, senzuPath, latestPath, loadJson, saveJson, prune } = require('./state.js');

const RECENT_MS = 60 * 60 * 1000; // latest.json più vecchio di così non descrive la sessione appena chiusa

function main() {
  let data = {};
  try { const raw = fs.readFileSync(0, 'utf8'); data = raw.trim() ? JSON.parse(raw) : {}; } catch (_) { return; }
  const source = data.source;
  if (source !== 'compact' && source !== 'clear') return;
  const sid = data.session_id || 'default';
  const now = Date.now();

  // Da dove si parte. Dopo /compact la sessione è la stessa e ha il suo file di stato. Dopo /clear la sessione è
  // nuova: si guarda l'ultima disegnata dalla statusline, cioè quasi certamente quella appena chiusa.
  const own = loadJson(statePath(sid));
  const latest = loadJson(latestPath());
  const latestOk = latest && now - (latest.updatedAt || 0) < RECENT_MS;
  let from, prevCount, prevSession = null;
  if (source === 'compact' && own) { from = own.stage; prevCount = own.senzu || 0; }
  else if (latestOk) {
    from = latest.stage; prevCount = latest.senzu || 0;
    // dopo /clear: la sessione da cui si arriva, così il widget agganciato a quella passa a questa
    if (source === 'clear' && latest.sessionId && latest.sessionId !== sid) prevSession = latest.sessionId;
  }
  else { from = STAGES.length - 1; prevCount = 0; }   // nessuna traccia: si parte da sconfitto
  const pending = loadJson(senzuPath(sid));            // due senzu prima che la statusline ridisegni
  if (pending) { from = pending.from; prevCount = pending.count; prevSession = pending.prevSession || prevSession; }

  saveJson(senzuPath(sid), { at: now, source, from: Number.isInteger(from) ? from : STAGES.length - 1, count: prevCount + 1, prevSession });
  prune(7 * 24 * 60 * 60 * 1000);   // l'hook gira di rado: buon momento per togliere i file delle sessioni vecchie
}

try { main(); } catch (_) { /* un hook rotto non deve disturbare la sessione */ }
