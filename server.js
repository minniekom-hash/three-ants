/* ทรีแอนด์ THREE ANTs — zero-dependency realtime server (Render Free) */
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public'), DATA = path.join(__dirname, 'data');
let state = { rev: 0, data: null, updatedAt: 0 };
try {
  fs.mkdirSync(DATA, { recursive: true });
  const f = path.join(DATA, 'state.json');
  if (fs.existsSync(f)) state = JSON.parse(fs.readFileSync(f, 'utf8'));
} catch (e) {}
let saveT = null;
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { fs.writeFile(path.join(DATA, 'state.json'), JSON.stringify(state), () => {}); } catch (e) {} }, 250);
}
const clients = new Set();
function broadcast() {
  const msg = `data: ${JSON.stringify({ rev: state.rev, data: state.data })}\n\n`;
  for (const res of clients) { try { res.write(msg); } catch (e) {} }
}
setInterval(() => { for (const res of clients) { try { res.write(': hb\n\n'); } catch (e) {} } }, 25000);
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((ok, no) => {
    let b = '', n = 0;
    req.on('data', c => { n += c.length; if (n > 2e6) { no(new Error('too big')); req.destroy(); } b += c; });
    req.on('end', () => ok(b)); req.on('error', no);
  });
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/ping') return send(res, 200, { ok: true, rev: state.rev, ts: Date.now() });
  if (u.pathname === '/api/state' && req.method === 'GET') return send(res, 200, { rev: state.rev, data: state.data });
  if (u.pathname === '/api/state' && req.method === 'POST') {
    try {
      const body = JSON.parse(await readBody(req));
      const d = state.data;
      if (d) {
        const ap = d.auth && (d.auth.pass || d.auth.adminPass);
        const allowed = [ap || '1234', d.tokens && d.tokens.waiter, d.tokens && d.tokens.kitchen].filter(Boolean);
        if (!allowed.includes(req.headers['x-mk-auth'])) return send(res, 401, { error: 'auth' });
      }
      if (!body || !body.data || body.data.v !== 1) return send(res, 400, { error: 'bad payload' });
      if (state.rev && body.rev !== state.rev) return send(res, 409, { rev: state.rev, data: state.data });
      state = { rev: state.rev + 1, data: body.data, updatedAt: Date.now() };
      persist(); broadcast();
      return send(res, 200, { rev: state.rev });
    } catch (e) { return send(res, 400, { error: 'parse' }); }
  }
  if (u.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    if (res.flushHeaders) res.flushHeaders();
    res.write(`data: ${JSON.stringify({ rev: state.rev, data: state.data })}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  let p = u.pathname === '/' ? '/index.html' : u.pathname;
  p = path.normalize(p).replace(/^(\.\.[\/\\])+/, '');
  const file = path.join(PUB, p);
  if (!file.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) {
      fs.readFile(path.join(PUB, 'index.html'), (e2, b2) => {
        if (e2) { res.writeHead(404); res.end('not found'); }
        else { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(b2); }
      });
      return;
    }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}).listen(PORT, () => console.log('🐜 THREE ANTs running on :' + PORT));
