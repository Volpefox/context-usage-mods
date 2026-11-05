#!/usr/bin/env node
// Prova la statusline nel terminale senza Claude Code: scorre 0→100% con le transizioni.
//   node scripts/demo.js [--size large] [--step 4] [--delay 450] [--senzu]
//   --senzu  arrivato a 100% simula un /clear: Goku mangia il senzu e torna in Ultra Instinct
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const os = require('os');
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const size = arg('--size', 'small'), step = Number(arg('--step', 4)), delay = Number(arg('--delay', 450));
const dataDir = path.join(os.tmpdir(), 'goku-demo-' + process.pid);
const script = path.join(__dirname, '..', 'src', 'statusline.js');
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

let lines = 0;
const draw = (r) => { if (lines) process.stdout.write(`\x1b[${lines}A\x1b[J`); process.stdout.write(r.stdout); lines = r.stdout.split('\n').length - 1; };
for (let p = 0; p <= 100; p += step) {
  const input = JSON.stringify({ session_id: 'demo', model: { display_name: 'Demo' },
    context_window: { used_percentage: p, total_input_tokens: p * 2000, context_window_size: 200000 } });
  // più frame per ogni livello, così si vede la transizione (che dura 3 s) e l'animazione degli sprite
  for (let f = 0; f < Math.max(1, Math.round(3000 / delay)); f++) {
    const r = spawnSync(process.execPath, [script, '--size', size], { input, encoding: 'utf8',
      env: { ...process.env, GOKU_DATA_DIR: dataDir, COLUMNS: String(process.stdout.columns || 100) } });
    draw(r);
    sleep(delay);
    if (f === 0 && !r.stdout.includes('⚡')) break; // nessuna transizione in corso: un solo frame
  }
}

if (argv.includes('--senzu')) {
  const env = { ...process.env, GOKU_DATA_DIR: dataDir, COLUMNS: String(process.stdout.columns || 100) };
  spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'senzu-hook.js')], { encoding: 'utf8', env,
    input: JSON.stringify({ session_id: 'demo-dopo-clear', hook_event_name: 'SessionStart', source: 'clear' }) });
  const input = JSON.stringify({ session_id: 'demo-dopo-clear', model: { display_name: 'Demo' },
    context_window: { used_percentage: 0, total_input_tokens: 0, context_window_size: 200000 } });
  for (let f = 0; f < Math.round(5000 / delay); f++) {
    draw(spawnSync(process.execPath, [script, '--size', size], { input, encoding: 'utf8', env }));
    sleep(delay);
  }
}
