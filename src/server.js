#!/usr/bin/env node
// Server locale per il widget: nessuna dipendenza, solo moduli standard di Node.
//   GET /            -> widget/index.html
//   GET /api/state              -> ultima sessione che ha disegnato la statusline (+ età in ms)
//   GET /api/state?session=ID   -> quella sessione; se nel frattempo c'è stato un /clear, la sessione nata da lì
//   GET /api/sessions           -> sessioni con dati delle ultime 24 ore, dalla più recente
//   GET /stages.js   -> src/stages.js (stesse soglie della statusline)
//   GET /img/<file>  -> immagini originali in sources/
// Ascolta solo su 127.0.0.1.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { DATA_DIR, safeId, latestPath, loadJson, listSessions } = require('./state.js');

const ROOT = path.resolve(__dirname, '..');
const DAY_MS = 24 * 60 * 60 * 1000;
const label = (s) => (s.cwd ? s.cwd.split(/[\\/]/).filter(Boolean).pop() : null);
const brief = (s, now) => ({ id: s.id, project: label(s), cwd: s.cwd || null, model: s.model || null, pct: s.pct, stage: s.stage,
  senzu: s.senzu || 0, updatedAt: s.updatedAt, ageMs: now - s.updatedAt, ended: s.ended || null, endedAgoMs: endedAgo(s, now) });
const endedAgo = (s, now) => (s.ended && typeof s.ended.at === 'number' ? now - s.ended.at : null);

// Dopo /clear Claude Code apre una sessione nuova: chi era agganciato alla vecchia passa alla più recente nata da lì.
function resolveSession(id, sessions) {
  let cur = sessions.find((s) => s.id === id) || null;
  const seen = new Set([id]);
  for (;;) {
    const from = cur ? cur.id : id;
    const next = sessions.find((s) => s.prevSession && safeId(s.prevSession) === from && !seen.has(s.id));
    if (!next) return cur;
    seen.add(next.id); cur = next;
  }
}
const PORT = Number(process.env.PORT || process.argv[2]) || 4873;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function sendFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found');
    send(res, 200, buf, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '/index.html') return sendFile(res, path.join(ROOT, 'widget', 'index.html'));
  if (p === '/stages.js') return sendFile(res, path.join(ROOT, 'src', 'stages.js'));
  if (p === '/api/sessions') {
    const now = Date.now();
    return send(res, 200, JSON.stringify(listSessions(DAY_MS).map((s) => brief(s, now))), MIME['.json']);
  }
  if (p === '/api/state') {
    const now = Date.now();
    const want = url.searchParams.get('session');
    if (want) {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(want)) return send(res, 400, JSON.stringify({ error: 'session non valida' }), MIME['.json']);
      const s = resolveSession(want, listSessions(DAY_MS));
      if (!s) return send(res, 200, JSON.stringify({ empty: true, session: want }), MIME['.json']);
      return send(res, 200, JSON.stringify({ ...s, project: label(s), ageMs: now - s.updatedAt, endedAgoMs: endedAgo(s, now), followedFrom: s.id !== want ? want : null }), MIME['.json']);
    }
    const s = loadJson(latestPath());
    if (!s || typeof s.updatedAt !== 'number') return send(res, 200, JSON.stringify({ empty: true }), MIME['.json']);
    return send(res, 200, JSON.stringify({ ...s, id: safeId(s.sessionId), project: label(s), ageMs: now - s.updatedAt, endedAgoMs: endedAgo(s, now) }), MIME['.json']);
  }
  if (p.startsWith('/img/')) {
    const name = path.basename(p); // basename: niente path traversal
    if (!/^goku-[a-z0-9-]+\.(png|jpg|gif|webp)$/.test(name)) return send(res, 404, 'Not found');
    return sendFile(res, path.join(ROOT, 'sources', name));
  }
  send(res, 404, 'Not found');
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Porta ${PORT} già in uso (forse il widget è già avviato). Prova: PORT=4874 npm run widget` : e.message);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Widget Goku-context su http://127.0.0.1:${PORT}`);
  console.log(`Leggo lo stato da ${DATA_DIR}`);
});
