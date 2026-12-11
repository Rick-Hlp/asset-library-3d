// The helper's local web server: the full-speed 3D preview that opens in Mira's own browser tab.
// Loopback only, every path behind a random token, Host header checked (no DNS rebinding), no CORS:
// another site in a browser can neither read from it nor drive it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream' };
const PORTS = [47231, 47232, 47233, 47234, 47235, 47236, 47237, 47238];

// handlers: { asset(id), readable(p) -> {abs,size}, list(d), missing(), look(h, look), thumb(body), talk(body) }
export async function startWeb({ dataDir, webDir, handlers, log }) {
  const cfgFile = path.join(dataDir, 'web.json');
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch (_) { /* first run */ }
  if (!cfg.token) cfg.token = crypto.randomBytes(18).toString('base64url');
  // The token is the only key to the service: keep its file readable by this user alone.
  fs.writeFileSync(cfgFile, JSON.stringify(cfg), { mode: 0o600 });
  try { fs.chmodSync(cfgFile, 0o600); } catch (_) { /* Windows */ }
  const prefix = '/v/' + cfg.token + '/';

  const send = (res, code, body, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(body); };
  const json = (res, v) => send(res, 200, JSON.stringify(v), 'application/json; charset=utf-8');
  const body = (req) => new Promise((ok, bad) => {
    const parts = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > 24 * 1048576) { bad(new Error('too large')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { bad(e); } });
  });

  let port = 0;
  const server = http.createServer(async (req, res) => {
    try {
      const host = String(req.headers.host || '');
      if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return send(res, 403, 'forbidden');
      const u = new URL(req.url, 'http://x');
      if (!u.pathname.startsWith(prefix)) return send(res, 404, 'not found');
      const p = u.pathname.slice(prefix.length);
      const q = (k) => u.searchParams.get(k) || '';
      if (req.method === 'GET' && (p === '' || p === 'viewer.html' || p === 'viewer.js' || p === 'library.html' || p === 'library.js')) {
        const f = path.join(webDir, p || 'viewer.html');
        return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)]);
      }
      if (req.method === 'GET' && p === 'file') {
        const { abs, size } = await handlers.readable(q('p'));
        res.writeHead(200, { 'content-type': TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream', 'content-length': size, 'cache-control': 'no-store' });
        fs.createReadStream(abs).pipe(res);
        return;
      }
      if (req.method === 'GET' && p === 'list') return json(res, await handlers.list(q('d')));
      if (req.method === 'GET' && p === 'api/asset') {
        const a = handlers.asset(q('id'));
        return a ? json(res, a) : send(res, 404, handlers.say ? handlers.say('素材库里没有这个模型（先在右栏素材库里刷新一下）', 'This model is not in the library (refresh the library on the right bar first)') : 'not in the library');
      }
      if (req.method === 'GET' && p === 'api/missing') return json(res, handlers.missing());
      if (req.method === 'POST' && p === 'api/look') return json(res, await handlers.look(await body(req)));
      if (req.method === 'POST' && p === 'api/thumb') return json(res, await handlers.thumb(await body(req)));
      if (req.method === 'POST' && p === 'api/talk') return json(res, await handlers.talk(await body(req)));
      if (req.method === 'POST' && p === 'api/op') return json(res, await handlers.op(await body(req)));
      if (req.method === 'POST' && p === 'api/storage') return json(res, await handlers.storage(await body(req)));
      send(res, 404, 'not found');
    } catch (e) {
      send(res, e.code === 'denied' ? 403 : e.code === 'missing' || e.code === 'ENOENT' ? 404 : 500, String(e.message || e));
    }
  });

  for (const p of cfg.port ? [cfg.port, ...PORTS] : PORTS) {
    const ok = await new Promise((r) => { server.once('error', () => r(false)); server.listen(p, '127.0.0.1', () => r(true)); });
    if (ok) { port = p; break; }
  }
  if (!port) { await new Promise((r) => server.listen(0, '127.0.0.1', r)); port = server.address().port; }
  if (cfg.port !== port) { cfg.port = port; fs.writeFileSync(cfgFile, JSON.stringify(cfg), { mode: 0o600 }); }
  log('本机预览服务：http://localhost:' + port + '/v/…/');
  return { port, url: (id) => 'http://localhost:' + port + prefix + 'viewer.html?id=' + encodeURIComponent(id), library: () => 'http://localhost:' + port + prefix + 'library.html' };
}
