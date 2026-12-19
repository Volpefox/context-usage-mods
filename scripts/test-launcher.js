'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const root = path.resolve(__dirname, '..');

test('launcher CCMOD con un eseguibile Claude simulato', { skip: process.platform === 'win32' }, (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ccmod test '));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const bin = path.join(temp, 'bin');
  const home = path.join(temp, 'home');
  const project = path.join(temp, 'my project');
  const settings = { statusLine: { type: 'command', command: 'my-statusline' }, env: { EXAMPLE: 'ok' } };
  const existing = JSON.stringify(settings);
  const existingPaths = [path.join(home, '.claude', 'settings.json'), path.join(project, '.claude', 'settings.json')];
  for (const file of existingPaths) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, existing);
  }
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), `#!/usr/bin/env node
process.stdout.write(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));
process.exitCode = 7;
`, { mode: 0o755 });
  const env = { ...process.env, HOME: home, PATH: [bin, process.env.PATH].join(path.delimiter) };
  const run = (file, args = [], overrides = {}) => spawnSync(process.execPath, [path.join(root, file), ...args], {
    cwd: project,
    env,
    encoding: 'utf8',
    ...overrides,
  });
  const launch = (...args) => run('bin/ccmod.js', args);

  const menu = launch();
  assert.equal(menu.status, 0, menu.stderr);
  assert.match(menu.stdout, /Goku \(goku\)/);
  assert.match(menu.stdout, /Claude abituale \(default\)/);

  const goku = launch('goku', '--continue', 'prompt con spazi');
  assert.equal(goku.status, 7, goku.stderr);
  const received = JSON.parse(goku.stdout);
  assert.equal(received.cwd, project);
  assert.equal(received.args[0], '--settings');
  assert.deepEqual(received.args.slice(2), ['--continue', 'prompt con spazi']);
  const effective = JSON.parse(received.args[1]);
  const printed = run('scripts/install.js', ['--print']);
  assert.equal(printed.status, 0, printed.stderr);
  assert.deepEqual(effective, JSON.parse(printed.stdout));
  assert.equal(effective.statusLine.refreshInterval, 1);
  assert.equal(effective.hooks.SessionStart[0].matcher, 'compact|clear');

  const plain = launch('default', '--settings', 'custom.json');
  assert.equal(plain.status, 7, plain.stderr);
  assert.deepEqual(JSON.parse(plain.stdout).args, ['--settings', 'custom.json']);
  for (const file of existingPaths) assert.equal(fs.readFileSync(file, 'utf8'), existing);

  assert.equal(launch('wrong-theme').status, 2);
  assert.equal(launch('goku', '--settings=custom.json').status, 2);
  assert.equal(run('bin/ccmod.js', ['default'], { env: { ...env, PATH: path.join(temp, 'missing') } }).status, 127);
});
