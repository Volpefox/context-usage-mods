#!/usr/bin/env node
// Installa / rimuove la statusline di Goku-context in ~/.claude/settings.json.
//
//   node scripts/install.js                 installa
//   node scripts/install.js --force         sovrascrive una statusLine già presente
//   node scripts/install.js --uninstall     rimuove la statusline (e ripristina il backup se esiste)
//   node scripts/install.js --print         non scrive nulla: mostra solo il JSON che verrebbe aggiunto
//   node scripts/install.js --settings P    usa un altro file settings (es. .claude/settings.json di un progetto)
//   node scripts/install.js --no-senzu      non registra l'hook del senzu (animazione dopo /compact e /clear)
//
// Oltre alla statusLine registra due hook: SessionStart con matcher "compact|clear" (src/senzu-hook.js, l'animazione
// del senzu) e SessionEnd (src/session-end-hook.js, per mostrare nel widget le conversazioni chiuse). Gli altri hook
// presenti nel file restano come sono, e --uninstall toglie solo i nostri.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const arg = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const root = path.resolve(__dirname, '..');
const settingsPath = path.resolve(arg('--settings', path.join(os.homedir(), '.claude', 'settings.json')));
const backupPath = settingsPath + '.goku-backup.json';

// Claude Code su Windows esegue il comando con Git Bash (o PowerShell): i backslash vanno evitati.
const fwd = (p) => p.replace(/\\/g, '/');
const quote = (p) => (/\s/.test(p) ? `"${p}"` : p);
const statusLine = {
  type: 'command',
  command: `node ${quote(fwd(path.join(root, 'src', 'statusline.js')))}`,
  padding: 0,
  refreshInterval: 1, // 1 s: serve per far scorrere le animazioni anche quando la sessione è ferma
};

const senzuHook = {
  matcher: 'compact|clear',
  hooks: [{ type: 'command', command: `node ${quote(fwd(path.join(root, 'src', 'senzu-hook.js')))}` }],
};
const endHook = {
  hooks: [{ type: 'command', command: `node ${quote(fwd(path.join(root, 'src', 'session-end-hook.js')))}` }],
};
const withSenzu = !flag('--no-senzu');
const OUR_HOOKS = { SessionStart: ['senzu-hook.js', senzuHook], SessionEnd: ['session-end-hook.js', endHook] };
const wanted = () => Object.keys(OUR_HOOKS).filter((ev) => ev !== 'SessionStart' || withSenzu);

if (flag('--print')) {
  const hooks = {}; wanted().forEach((ev) => { hooks[ev] = [OUR_HOOKS[ev][1]]; });
  console.log(JSON.stringify({ statusLine, hooks }, null, 2));
  process.exit(0);
}

function readSettings() {
  if (!fs.existsSync(settingsPath)) return {};
  const raw = fs.readFileSync(settingsPath, 'utf8');
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch (e) {
    console.error(`Non riesco a leggere ${settingsPath} come JSON puro (${e.message}).\nNon lo tocco. Aggiungi a mano:\n`);
    console.error(JSON.stringify({ statusLine }, null, 2));
    process.exit(1);
  }
}
function write(obj) {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(obj, null, 2) + '\n');
}
const isOursHookEntry = (e, script) => e && Array.isArray(e.hooks) && e.hooks.some((h) => typeof h.command === 'string' && h.command.includes(script) && fwd(h.command).includes(fwd(root)));
function removeOurHook(settings, ev) {
  const list = settings.hooks && settings.hooks[ev];
  if (!Array.isArray(list)) return false;
  const kept = list.filter((e) => !isOursHookEntry(e, OUR_HOOKS[ev][0]));
  if (kept.length === list.length) return false;
  if (kept.length) settings.hooks[ev] = kept; else delete settings.hooks[ev];
  if (!Object.keys(settings.hooks).length) delete settings.hooks;
  return true;
}
function addOurHook(settings, ev) {
  removeOurHook(settings, ev);   // niente doppioni se si reinstalla
  settings.hooks = settings.hooks || {};
  settings.hooks[ev] = [...(settings.hooks[ev] || []), OUR_HOOKS[ev][1]];
}
const removeAllOurHooks = (settings) => Object.keys(OUR_HOOKS).map((ev) => removeOurHook(settings, ev)).some(Boolean);
const isOurs = (sl) => sl && typeof sl.command === 'string' && sl.command.includes('statusline.js') && fwd(sl.command).includes(fwd(root));

const settings = readSettings();

if (flag('--uninstall')) {
  const hookRemoved = removeAllOurHooks(settings);
  if (hookRemoved) console.log('Hook di Goku-context rimossi.');
  if (!isOurs(settings.statusLine)) {
    if (hookRemoved) write(settings);
    console.log('Nessuna statusline Goku-context da rimuovere in', settingsPath); process.exit(0);
  }
  if (fs.existsSync(backupPath)) {
    const prev = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    if (prev && prev.statusLine) settings.statusLine = prev.statusLine; else delete settings.statusLine;
    fs.unlinkSync(backupPath);
    console.log('Ripristinata la statusline precedente.');
  } else { delete settings.statusLine; console.log('Statusline rimossa.'); }
  write(settings); process.exit(0);
}

if (settings.statusLine && !isOurs(settings.statusLine) && !flag('--force')) {
  console.error(`In ${settingsPath} c'è già una statusLine:\n  ${JSON.stringify(settings.statusLine)}\nNon la sovrascrivo. Rilancia con --force per sostituirla (ne salvo una copia per --uninstall).`);
  process.exit(1);
}
if (settings.statusLine && !isOurs(settings.statusLine) && !fs.existsSync(backupPath)) {
  fs.writeFileSync(backupPath, JSON.stringify({ statusLine: settings.statusLine }, null, 2));
  console.log('Copia della statusline precedente in', backupPath);
}
settings.statusLine = statusLine;
removeAllOurHooks(settings);
wanted().forEach((ev) => addOurHook(settings, ev));
write(settings);
console.log(`Installata in ${settingsPath}\n  ${statusLine.command}`);
if (withSenzu) console.log(`Hook del senzu (dopo /compact e /clear):\n  ${senzuHook.hooks[0].command}`);
console.log(`Hook di fine sessione (conversazioni chiuse nel widget):\n  ${endHook.hooks[0].command}`);
console.log('Riavvia Claude Code (o apri una nuova sessione): la statusline compare in basso.');
console.log('Widget nel browser:  npm run widget   →  http://127.0.0.1:4873');
