'use strict';

const path = require('node:path');
const root = path.resolve(__dirname, '..');
const fwd = (value) => process.platform === 'win32' ? value.replace(/\\/g, '/') : value;

function scriptCommand(filename) {
  const script = fwd(path.join(__dirname, filename));
  // Preserve the command strings from existing installs for ordinary paths.
  if (/^[A-Za-z0-9_./:@+-]+$/.test(script)) return 'node ' + script;
  if (/^[A-Za-z0-9_./:@+ -]+$/.test(script)) return 'node "' + script + '"';
  return "node '" + script.replaceAll("'", process.platform === 'win32' ? "''" : "'\\''") + "'";
}

const statusLine = {
  type: 'command',
  command: scriptCommand('statusline.js'),
  padding: 0,
  refreshInterval: 1,
};
const gokuHooks = {
  SessionStart: {
    matcher: 'compact|clear',
    hooks: [{ type: 'command', command: scriptCommand('senzu-hook.js') }],
  },
  SessionEnd: {
    hooks: [{ type: 'command', command: scriptCommand('session-end-hook.js') }],
  },
};

function gokuSettings({ withSenzu = true } = {}) {
  const hooks = { SessionEnd: [gokuHooks.SessionEnd] };
  if (withSenzu) hooks.SessionStart = [gokuHooks.SessionStart];
  return { statusLine, hooks };
}

module.exports = { fwd, root, statusLine, gokuHooks, gokuSettings };
