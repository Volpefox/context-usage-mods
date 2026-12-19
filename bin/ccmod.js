#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const { constants } = require('node:os');
const { createInterface } = require('node:readline/promises');
const { gokuSettings } = require('../src/goku-settings.js');

const themes = new Map([
  ['goku', { label: 'Goku', settings: gokuSettings }],
  ['default', { label: 'Claude abituale' }],
]);

function showMenu() {
  console.log('CCMOD');
  for (const [index, [id, theme]] of [...themes].entries()) {
    console.log(`  ${index + 1}  ${theme.label} (${id})`);
  }
  console.log('  0  Esci');
}

async function selectTheme() {
  showMenu();
  if (!process.stdin.isTTY) return null;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await prompt.question('Tema [1] > ')).trim();
    if (answer === '0') return null;
    if (!answer) return themes.keys().next().value;
    return /^\d+$/.test(answer) ? [...themes.keys()][Number(answer) - 1] ?? answer : answer;
  } finally {
    prompt.close();
  }
}

async function main([choice, ...args]) {
  if (choice === '--help' || choice === '-h') {
    showMenu();
    console.log('\nUso: ccmod [tema] [argomenti di Claude Code]');
    return 0;
  }
  const id = choice ?? await selectTheme();
  if (id == null) return 0;
  const theme = themes.get(id);
  if (!theme) {
    console.error(`Tema sconosciuto: ${id}. Usa ccmod --help per l’elenco.`);
    return 2;
  }
  const optionEnd = args.indexOf('--');
  const options = optionEnd < 0 ? args : args.slice(0, optionEnd);
  if (theme.settings && options.some(arg => arg === '--settings' || arg.startsWith('--settings='))) {
    console.error('Il tema usa già --settings. Usa ccmod default per passare le tue impostazioni.');
    return 2;
  }
  const settingsArgs = theme.settings ? ['--settings', JSON.stringify(theme.settings())] : [];
  const result = spawnSync('claude', [...settingsArgs, ...args], { stdio: 'inherit' });
  if (result.error) {
    console.error(result.error.code === 'ENOENT'
      ? 'Comando claude non trovato nel PATH.'
      : `Impossibile avviare Claude Code: ${result.error.message}`);
    return result.error.code === 'ENOENT' ? 127 : 1;
  }
  return result.status ?? 128 + (constants.signals[result.signal] ?? 0);
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
