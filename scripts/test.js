#!/usr/bin/env node
// Test senza dipendenze:  node scripts/test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const { STAGES, stageIndexFor } = require(path.join(ROOT, 'src', 'stages.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-test-'));
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok  ', name); } catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1; } };

const run = (input, { env = {}, args = [] } = {}) => spawnSync(process.execPath, [path.join(ROOT, 'src', 'statusline.js'), ...args], {
  input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8',
  env: { ...process.env, GOKU_DATA_DIR: path.join(tmp, 'data'), COLUMNS: '100', ...env } });
const payload = (pct, sid = 's') => ({ session_id: sid, model: { display_name: 'Test' }, context_window: { used_percentage: pct, total_input_tokens: pct * 2000, context_window_size: 200000 } });
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

console.log('Soglie');
test('8 forme in ordine crescente di soglia', () => {
  assert.strictEqual(STAGES.length, 8);
  assert.strictEqual(STAGES[0].from, 0);
  for (let i = 1; i < 8; i++) assert.ok(STAGES[i].from > STAGES[i - 1].from);
});
test('ordine delle immagini richiesto', () => {
  assert.deepStrictEqual(STAGES.map((s) => s.file), ['goku-ultra-instinct.webp', 'goku-ssj-god-blue.gif', 'goku-ssj-god-base.jpg', 'goku-ssj3.jpg', 'goku-ssj2.gif', 'goku-ssj.gif', 'goku-normal.gif', 'goku-defeated.png']);
  STAGES.forEach((s) => assert.ok(fs.existsSync(path.join(ROOT, 'sources', s.file)), s.file));
});
test('stageIndexFor: estremi e confini', () => {
  assert.strictEqual(stageIndexFor(0), 0); assert.strictEqual(stageIndexFor(100), 7);
  assert.strictEqual(stageIndexFor(-5), 0); assert.strictEqual(stageIndexFor(150), 7); assert.strictEqual(stageIndexFor('x'), 0);
  STAGES.forEach((s, i) => { assert.strictEqual(stageIndexFor(s.from), i); if (i) assert.strictEqual(stageIndexFor(s.from - 0.01), i - 1); });
});

console.log('Statusline');
test('sprite e testo a ogni forma', () => {
  STAGES.forEach((s, i) => {
    const r = run(payload(s.from + 0.5, 'form' + i));
    assert.strictEqual(r.status, 0); assert.ok(r.stdout.includes('▀'), 'manca lo sprite');
    assert.ok(strip(r.stdout).includes(s.name), 'manca il nome ' + s.name);
  });
});
const SPR = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'sprites.json'), 'utf8')).sizes.default;
test('sprites.json: ogni forma ha w/h coerenti con i frame', () => {
  assert.strictEqual(SPR.stages.length, STAGES.length);
  SPR.stages.forEach((st, i) => {
    assert.strictEqual(st.id, STAGES[i].id);
    assert.strictEqual(st.h % 2, 0, st.id + ': altezza dispari');
    st.frames.forEach((f) => { assert.strictEqual(f.length, st.h, st.id); f.forEach((r) => assert.strictEqual(r.length, st.w, st.id)); });
  });
});
test('Ultra Instinct: busto dalla pixel art originale (34x30)', () => {
  const ui = SPR.stages[0]; assert.strictEqual(ui.w, 34); assert.strictEqual(ui.h, 30);
  assert.ok(ui.palette.includes('00b0ff'), 'aura azzurra originale');
});
test('God Blue: busto dal frame 15 della GIF (34x32), senza tinta Kaioken né sfondo', () => {
  const b = SPR.stages[1]; assert.strictEqual(b.w, 34); assert.strictEqual(b.h, 32);
  ['5a0042', '9c79fe', 'fe0031'].forEach((c) => assert.ok(!b.palette.includes(c), 'colore Kaioken rimasto: ' + c));
  assert.ok(!b.palette.some((c) => /^4[12]3[bc]7[23]$/.test(c)), 'sfondo viola rimasto');
  assert.ok(b.palette.includes('08284a'), 'contorno blu notte');
});
test('God: busto ricostruito dallo sticker jpg (34x34), sfondo e bordo bianco tolti, colori ripuliti', () => {
  const g = SPR.stages[2]; assert.strictEqual(g.w, 34); assert.strictEqual(g.h, 34);
  assert.ok(g.palette.length <= 24, `troppi colori (rumore JPEG non ripulito): ${g.palette.length}`);
  const light = (c) => c !== 'ffd6e0' && [0, 2, 4].every((i) => parseInt(c.slice(i, i + 2), 16) > 205); // ffd6e0 = scintille
  g.frames.forEach((f) => {
    // nessun quasi-bianco sul bordo della tela (resti dello sticker) e niente macchie bianche grandi
    const n = f.reduce((a, row) => a + Array.from(row).filter((ch) => ch !== '.' && light(g.palette[parseInt(ch, 32)])).length, 0);
    assert.ok(n < 12, `troppi pixel quasi bianchi: ${n}`);
  });
});
test('SSJ3: busto 47x44 staccato dall\'esplosione, senza sfondo verde', () => {
  const s = SPR.stages[3]; assert.strictEqual(s.w, 47); assert.strictEqual(s.h, 44);
  ['05645e', '09603d'].forEach((c) => assert.ok(!s.palette.includes(c), 'sfondo verde rimasto: ' + c));
  // gli angoli in alto sono fuori dalla sagoma: devono essere trasparenti (niente rettangolo di aura)
  s.frames.forEach((f) => { assert.strictEqual(f[0][0], '.'); assert.strictEqual(f[0][s.w - 1], '.'); });
});
test('SSJ2: busto 34x36 dai frame 13/14 della GIF, con i fulmini e senza sfondo', () => {
  const s = SPR.stages[4]; assert.strictEqual(s.w, 34); assert.strictEqual(s.h, 36);
  assert.notDeepStrictEqual(s.frames[0], s.frames[1], 'i due frame dell\'originale devono essere diversi');
  assert.ok(s.palette.includes('31ebfe'), 'fulmini azzurri');
  assert.ok(!s.palette.some((c) => /^17(33|34)4[9ab]$/.test(c)), 'sfondo blu rimasto');
  assert.ok(!s.palette.includes('fef700') && !s.palette.includes('fea608'), 'colori del frame 14 non agganciati');
});
test('SSJ: busto 45x34 dal frame 0 della GIF, sfondo bianco tolto ma riflessi dei capelli tenuti', () => {
  const s = SPR.stages[5]; assert.strictEqual(s.w, 45); assert.strictEqual(s.h, 34);
  const white = s.palette.indexOf('ffffff');
  assert.ok(white >= 0, 'i riflessi bianchi dei capelli devono restare');
  const ch = white.toString(32);   // carattere del bianco nei frame
  s.frames.forEach((f) => {
    assert.ok(f[0][0] === '.' && f[0][s.w - 1] === '.', 'angoli in alto trasparenti');
    const n = f.reduce((a, row) => a + Array.from(row).filter((c) => c === ch).length, 0);
    assert.ok(n > 0 && n < 60, `pixel bianchi dentro la figura: ${n}`);
  });
});
test('Goku base: busto 34x34 ricostruito dalla GIF ricampionata, senza sfondo rosso, fermo', () => {
  const s = SPR.stages[6]; assert.strictEqual(s.w, 34); assert.strictEqual(s.h, 34);
  const rgb = (c) => [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
  assert.ok(!s.palette.some((c) => { const [r, g, b] = rgb(c); return Math.abs(r - 147) < 12 && Math.abs(g - 45) < 12 && Math.abs(b - 23) < 12; }), 'sfondo rosso rimasto');
  assert.ok(s.palette.length <= 16, `colori non ripuliti: ${s.palette.length}`);
  assert.deepStrictEqual(s.frames[0], s.frames[1], 'forma senza aura: niente animazione');
});
test('Sconfitto: figura intera 62x40 dal fotogramma a mosaico, sabbia tolta, stelline che si muovono', () => {
  const s = SPR.stages[7]; assert.strictEqual(s.w, 62); assert.strictEqual(s.h, 40);
  assert.ok(s.palette.length <= 32);
  // la sabbia (ocra satura) non deve restare attorno alla figura: angoli trasparenti
  s.frames.forEach((f) => { assert.strictEqual(f[0][0], '.'); assert.strictEqual(f[0][s.w - 1], '.'); assert.strictEqual(f[s.h - 1][s.w / 2 | 0], '.'); });
  assert.ok(s.palette.includes('ffe94a'), 'stelline');
  assert.notDeepStrictEqual(s.frames[0], s.frames[1], 'le stelline devono cambiare posto');
});
test('tutte le forme vengono dalle immagini originali (nessuna più a 22x22)', () => {
  SPR.stages.forEach((st) => assert.ok(!(st.w === 22 && st.h === 22), st.id));
});
test('righe di output = altezza sprite della forma', () => {
  const lines = (o) => o.stdout.split('\n').length - 1; // l'output termina con \n
  STAGES.forEach((s, i) => assert.strictEqual(lines(run(payload(s.from + 0.5, 'h' + i))), SPR.stages[i].h / 2, s.id));
});
test('transizione tra forme di dimensioni diverse: tela comune e testo allineato', () => {
  const env = { GOKU_TRANSITION_MS: '5000' };
  run(payload(5, 'mix'), { env });
  const out = strip(run(payload(15, 'mix'), { env }).stdout).split('\n').filter((l) => l.length);
  assert.strictEqual(out.length, Math.max(SPR.stages[0].h, SPR.stages[1].h) / 2);
  const W = Math.max(SPR.stages[0].w, SPR.stages[1].w);
  out.forEach((l, n) => assert.ok(!Array.from(l).slice(0, W + 2).includes(' '), `riga ${n}: spazio nella zona sprite`));
  assert.ok(out.join('\n').includes('Ultra Instinct → Super Saiyan God Blue'));
});
test('allineamento: ogni riga ha lo sprite a larghezza fissa e nessuno spazio semplice a sinistra del testo', () => {
  // Claude Code comprime gli spazi: se una riga iniziasse con celle vuote come " ", il testo si sposterebbe.
  STAGES.forEach((s, i) => {
    const cols = SPR.stages[i].w;
    const lines = strip(run(payload(s.from + 0.5, 'al' + i)).stdout).split('\n').filter((l) => l.length);
    lines.forEach((l, n) => {
      const cells = Array.from(l);
      assert.ok(!cells.slice(0, cols + 2).includes(' '), `${s.id} riga ${n}: spazio nella zona sprite`);
    });
    // il testo parte alla stessa colonna in ogni riga che ne ha
    const starts = lines.map((l) => Array.from(l).findIndex((c, k) => k >= cols && c !== '⠀')).filter((k) => k >= 0);
    assert.ok(starts.every((k) => k === starts[0]) || starts.length <= 1, `${s.id}: colonne di testo diverse ${starts}`);
  });
});
test('GOKU_BLANK=space ripristina gli spazi (opzione di ripiego)', () => {
  assert.ok(strip(run(payload(10, 'sp'), { env: { GOKU_BLANK: 'space' } }).stdout).split('\n')[0].startsWith(' '));
});
test('input vuoto, JSON rotto e campi null non rompono nulla', () => {
  for (const inp of ['', 'non json', '{}', JSON.stringify({ context_window: { used_percentage: null, current_usage: null } })]) {
    const r = run(inp, { env: {} }); assert.strictEqual(r.status, 0); assert.ok(strip(r.stdout).includes('Ultra Instinct'), inp);
  }
});
test('terminale stretto: una riga sola, senza sprite', () => {
  const r = run(payload(50, 'n'), { env: { COLUMNS: '40' } });
  assert.strictEqual(r.stdout.split('\n').length - 1, 1); assert.ok(!r.stdout.includes('▀'));
});
test('transizione: parte al cambio forma e finisce dopo GOKU_TRANSITION_MS', () => {
  const env = { GOKU_TRANSITION_MS: '300' };
  assert.ok(!run(payload(5, 'tr'), { env }).stdout.includes('⚡'));
  assert.ok(strip(run(payload(30, 'tr'), { env }).stdout).includes('Ultra Instinct → Super Saiyan God'), 'avanti (5% → 30% salta due soglie)');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 450);
  assert.ok(!run(payload(30, 'tr'), { env }).stdout.includes('⚡'), 'deve finire');
  assert.ok(strip(run(payload(95, 'tr'), { env }).stdout).includes('Sconfitto'));
  assert.ok(strip(run(payload(2, 'tr'), { env }).stdout).includes('Sconfitto → Ultra Instinct'), '/clear: indietro');
});
test('sessioni diverse non si influenzano', () => {
  run(payload(5, 'x1'), {}); assert.ok(!run(payload(5, 'x2'), {}).stdout.includes('⚡'));
});
test('scrive latest.json per il widget', () => {
  run(payload(60, 'snap')); const j = JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'latest.json'), 'utf8'));
  assert.strictEqual(j.pct, 60); assert.strictEqual(j.stage, stageIndexFor(60)); assert.strictEqual(j.sessionId, 'snap');
});

console.log('Senzu');
const hook = (input) => spawnSync(process.execPath, [path.join(ROOT, 'src', 'senzu-hook.js')], {
  input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, GOKU_DATA_DIR: path.join(tmp, 'data') } });
const senzuFile = (sid) => path.join(tmp, 'data', `senzu-${sid}.json`);
const BEAN_SGR = '38;2;124;200;78m▄'; // primo carattere del fagiolino sotto la barra
test('hook: dopo /clear segna il senzu sulla sessione nuova, partendo dalla forma dell\'ultima disegnata', () => {
  run(payload(95, 'old'));
  const r = hook({ session_id: 'new', hook_event_name: 'SessionStart', source: 'clear' });
  assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout, '', 'un hook SessionStart non deve stampare nulla (finirebbe nel contesto)');
  const j = JSON.parse(fs.readFileSync(senzuFile('new'), 'utf8'));
  assert.strictEqual(j.from, 7); assert.strictEqual(j.count, 1); assert.strictEqual(j.source, 'clear');
});
test('statusline: animazione "Senzu!" poi Ultra Instinct con il fagiolino sotto la barra', () => {
  const env = { GOKU_SENZU_MS: '300' };
  const first = run(payload(0, 'new'), { env });
  assert.ok(strip(first.stdout).includes('Senzu!')); assert.ok(!first.stdout.includes('⚡'));
  assert.ok(!fs.existsSync(senzuFile('new')), 'il segnale va consumato');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
  const after = run(payload(0, 'new'), { env });
  assert.ok(!strip(after.stdout).includes('Senzu!')); assert.ok(strip(after.stdout).includes('Ultra Instinct'));
  const lines = after.stdout.split('\n');
  const barRow = lines.findIndex((l) => strip(l).includes('0%'));
  assert.ok(lines[barRow + 1].includes(BEAN_SGR), 'il fagiolino sta nella riga subito sotto la barra');
  assert.strictEqual(lines[barRow + 1].split(BEAN_SGR).length - 1, 1, 'un senzu = un fagiolino');
});
test('hook: /compact nella stessa sessione parte dalla forma attuale e aggiunge un senzu', () => {
  run(payload(45, 'new'), { env: { GOKU_TRANSITION_MS: '1' } });
  hook({ session_id: 'new', hook_event_name: 'SessionStart', source: 'compact' });
  const j = JSON.parse(fs.readFileSync(senzuFile('new'), 'utf8'));
  assert.strictEqual(j.from, stageIndexFor(45)); assert.strictEqual(j.count, 2);
  run(payload(2, 'new'), { env: { GOKU_SENZU_MS: '1' } });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  assert.strictEqual(run(payload(2, 'new'), { env: { GOKU_SENZU_MS: '1' } }).stdout.split(BEAN_SGR).length - 1, 2, 'due senzu = due fagiolini');
});
test('hook: ignora gli avvii normali e l\'input rotto', () => {
  for (const inp of [{ session_id: 'x', source: 'startup' }, { session_id: 'x', source: 'resume' }]) {
    assert.strictEqual(hook(inp).status, 0); assert.ok(!fs.existsSync(senzuFile('x')));
  }
  const r = spawnSync(process.execPath, [path.join(ROOT, 'src', 'senzu-hook.js')], { input: 'non json', encoding: 'utf8', env: { ...process.env, GOKU_DATA_DIR: path.join(tmp, 'data') } });
  assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout, '');
});
test('senza hook /clear resta la transizione normale e senza fagiolini', () => {
  const o = run(payload(3, 'plain'));
  assert.ok(!o.stdout.includes(BEAN_SGR)); assert.ok(!strip(o.stdout).includes('Senzu!'));
});

console.log('Widget (server)');
// Avvia il server su una porta libera, fa le richieste e restituisce le risposte (tutto in un processo figlio: i test sono sincroni).
const api = (paths, dataDir) => {
  const code = `
    const { spawn } = require('child_process');
    const port = 4900 + Math.floor(Math.random() * 900);
    const srv = spawn(process.execPath, [${JSON.stringify(path.join(ROOT, 'src', 'server.js'))}, String(port)], { env: { ...process.env, GOKU_DATA_DIR: ${JSON.stringify(dataDir)} } });
    setTimeout(async () => {
      const out = [];
      for (const p of ${JSON.stringify(paths)}) { const r = await fetch('http://127.0.0.1:' + port + p); out.push({ status: r.status, body: await r.json() }); }
      console.log(JSON.stringify(out)); srv.kill();
    }, 500);`;
  return JSON.parse(spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' }).stdout);
};
test('/api/sessions elenca le conversazioni dalla più recente, con cartella e percentuale', () => {
  const dd = path.join(tmp, 'w1'), env = { GOKU_DATA_DIR: dd };
  run({ ...payload(30, 'alpha'), cwd: '/p/alpha', workspace: { current_dir: '/p/alpha' } }, { env });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
  run({ ...payload(70, 'beta'), cwd: '/p/beta', workspace: { current_dir: '/p/beta' } }, { env });
  const [r] = api(['/api/sessions'], dd);
  assert.deepStrictEqual(r.body.map((s) => s.id), ['beta', 'alpha']);
  assert.strictEqual(r.body[1].project, 'alpha'); assert.strictEqual(r.body[1].pct, 30);
});
test('/api/state?session= segue quella sessione, e dopo /clear passa da sola alla nuova', () => {
  const dd = path.join(tmp, 'w1'), env = { GOKU_DATA_DIR: dd };
  let [a, auto] = api(['/api/state?session=alpha', '/api/state'], dd);
  assert.strictEqual(a.body.pct, 30, 'agganciato ad alpha'); assert.strictEqual(auto.body.sessionId, 'beta', 'automatica = l\'ultima');
  run({ ...payload(95, 'alpha'), cwd: '/p/alpha' }, { env });                      // alpha è l'ultima disegnata...
  spawnSync(process.execPath, [path.join(ROOT, 'src', 'senzu-hook.js')], { input: JSON.stringify({ session_id: 'alpha2', source: 'clear' }), env: { ...process.env, ...env } });
  run({ ...payload(0, 'alpha2'), cwd: '/p/alpha' }, { env });                        // ...e /clear apre alpha2
  [a] = api(['/api/state?session=alpha'], dd);
  assert.strictEqual(a.body.id, 'alpha2'); assert.strictEqual(a.body.followedFrom, 'alpha');
  assert.strictEqual(a.body.senzu, 1); assert.strictEqual(a.body.senzuTransition, true);
});
test('/api/state?session= rifiuta id non validi e risponde vuoto per sessioni sconosciute', () => {
  const [bad, none] = api(['/api/state?session=..%2Fx', '/api/state?session=nessuna'], path.join(tmp, 'w1'));
  assert.strictEqual(bad.status, 400); assert.strictEqual(none.body.empty, true);
});

test('hook di fine sessione: segna la conversazione chiusa, anche in latest.json, senza stampare nulla', () => {
  const dd = path.join(tmp, 'w2'), env = { GOKU_DATA_DIR: dd };
  run({ ...payload(40, 'gamma'), cwd: '/p/gamma' }, { env });
  const r = spawnSync(process.execPath, [path.join(ROOT, 'src', 'session-end-hook.js')], { input: JSON.stringify({ session_id: 'gamma', hook_event_name: 'SessionEnd', reason: 'prompt_input_exit' }), encoding: 'utf8', env: { ...process.env, ...env } });
  assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout, '');
  const [st, list, auto] = api(['/api/state?session=gamma', '/api/sessions', '/api/state'], dd);
  assert.strictEqual(st.body.ended.reason, 'prompt_input_exit');
  assert.strictEqual(list.body[0].ended.reason, 'prompt_input_exit');
  assert.strictEqual(auto.body.ended.reason, 'prompt_input_exit', 'anche in modalità automatica');
});
test('un ridisegno subito dopo la chiusura non toglie il segno; uno più tardi sì (sessione ripresa)', () => {
  const dd = path.join(tmp, 'w2'), env = { GOKU_DATA_DIR: dd };
  run({ ...payload(40, 'gamma'), cwd: '/p/gamma' }, { env });
  assert.ok(JSON.parse(fs.readFileSync(path.join(dd, 'state-gamma.json'), 'utf8')).ended, 'ridisegno a ridosso: resta chiusa');
  const f = path.join(dd, 'state-gamma.json'), s = JSON.parse(fs.readFileSync(f, 'utf8'));
  s.ended.at -= 10000; fs.writeFileSync(f, JSON.stringify(s));                                // la chiusura è di 10 s fa
  run({ ...payload(41, 'gamma'), cwd: '/p/gamma' }, { env });
  assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).ended, null, 'ripresa: non più chiusa');
});

console.log('Installer');
const inst = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'install.js'), ...a], { encoding: 'utf8' });
const sp = path.join(tmp, 'settings.json');
test('installa preservando le altre chiavi, poi disinstalla', () => {
  fs.writeFileSync(sp, JSON.stringify({ theme: 'dark', permissions: { allow: ['Bash(ls)'] } }));
  assert.strictEqual(inst('--settings', sp).status, 0);
  let s = JSON.parse(fs.readFileSync(sp, 'utf8'));
  assert.strictEqual(s.theme, 'dark'); assert.deepStrictEqual(s.permissions, { allow: ['Bash(ls)'] });
  assert.strictEqual(s.statusLine.type, 'command'); assert.ok(s.statusLine.command.includes('statusline.js')); assert.ok(!s.statusLine.command.includes('\\'), 'niente backslash');
  assert.strictEqual(inst('--settings', sp, '--uninstall').status, 0);
  s = JSON.parse(fs.readFileSync(sp, 'utf8')); assert.strictEqual(s.statusLine, undefined); assert.strictEqual(s.theme, 'dark');
});
test('hook del senzu: aggiunto accanto agli hook esistenti, non duplicato, tolto solo il nostro', () => {
  const other = { matcher: 'startup', hooks: [{ type: 'command', command: 'echo ciao' }] };
  fs.writeFileSync(sp, JSON.stringify({ hooks: { SessionStart: [other], Stop: [{ hooks: [{ type: 'command', command: 'echo stop' }] }] } }));
  assert.strictEqual(inst('--settings', sp).status, 0);
  assert.strictEqual(inst('--settings', sp).status, 0); // reinstallare non duplica
  let s = JSON.parse(fs.readFileSync(sp, 'utf8'));
  const ours = s.hooks.SessionStart.filter((e) => e.hooks.some((h) => h.command.includes('senzu-hook.js')));
  assert.strictEqual(s.hooks.SessionEnd.filter((e) => e.hooks.some((h) => h.command.includes('session-end-hook.js'))).length, 1);
  assert.strictEqual(ours.length, 1); assert.strictEqual(ours[0].matcher, 'compact|clear');
  assert.deepStrictEqual(s.hooks.SessionStart[0], other); assert.ok(s.hooks.Stop, 'gli altri eventi restano');
  assert.strictEqual(inst('--settings', sp, '--uninstall').status, 0);
  s = JSON.parse(fs.readFileSync(sp, 'utf8'));
  assert.deepStrictEqual(s.hooks.SessionStart, [other]); assert.ok(s.hooks.Stop); assert.strictEqual(s.statusLine, undefined);
  assert.strictEqual(s.hooks.SessionEnd, undefined, 'anche l\'hook di fine sessione va tolto');
});
test('--no-senzu: niente hook del senzu, ma resta quello di fine sessione', () => {
  fs.writeFileSync(sp, '{}');
  assert.strictEqual(inst('--settings', sp, '--no-senzu').status, 0);
  const s = JSON.parse(fs.readFileSync(sp, 'utf8')); assert.ok(s.statusLine);
  assert.strictEqual(s.hooks.SessionStart, undefined); assert.strictEqual(s.hooks.SessionEnd.length, 1);
  inst('--settings', sp, '--uninstall');
  assert.strictEqual(JSON.parse(fs.readFileSync(sp, 'utf8')).hooks, undefined, 'disinstallando non resta nulla');
});
test('non sovrascrive una statusLine altrui senza --force, e la ripristina', () => {
  const other = { type: 'command', command: 'echo ciao' };
  fs.writeFileSync(sp, JSON.stringify({ statusLine: other }));
  assert.notStrictEqual(inst('--settings', sp).status, 0);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(sp, 'utf8')).statusLine, other);
  assert.strictEqual(inst('--settings', sp, '--force').status, 0);
  assert.strictEqual(inst('--settings', sp, '--uninstall').status, 0);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(sp, 'utf8')).statusLine, other);
});
test('settings non valido: non viene toccato', () => {
  fs.writeFileSync(sp, '{ "a": 1, // commento\n}'); const before = fs.readFileSync(sp, 'utf8');
  assert.notStrictEqual(inst('--settings', sp).status, 0); assert.strictEqual(fs.readFileSync(sp, 'utf8'), before);
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${passed} test passati${process.exitCode ? ', ALCUNI FALLITI' : ''}`);
