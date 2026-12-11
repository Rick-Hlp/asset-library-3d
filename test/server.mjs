// Test host: serves the plugin pages and a sample folder the way Mira's folder handle exposes it.
// Usage: node test/server.mjs <folder> [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(process.argv[2] || 'test/out/lib');
const port = Number(process.argv[3] || 8766);
const here = path.dirname(new URL(import.meta.url).pathname);
const proj = path.resolve(here, '..');

function safe(rel) {
  const p = path.resolve(root, rel === '.' ? '' : rel);
  if (p !== root && !p.startsWith(root + path.sep)) throw new Error('outside');
  return p;
}
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/') return send(res, 200, fs.readFileSync(path.join(here, 'harness.html')), 'text/html');
    if (u.pathname.startsWith('/ui/')) return send(res, 200, fs.readFileSync(path.join(proj, 'pro.mira', u.pathname)), u.pathname.endsWith('.html') ? 'text/html' : 'text/javascript');
    const rel = u.searchParams.get('rel') || '.';
    if (u.pathname === '/api/list') {
      const d = safe(rel);
      const entries = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
        .filter((e) => e.isFile() || e.isDirectory())
        .map((e) => ({ name: e.name, kind: e.isDirectory() ? 'dir' : 'file', size: e.isFile() ? fs.statSync(path.join(d, e.name)).size : 0 }));
      return send(res, 200, { ok: true, data: { entries, truncated: false } });
    }
    if (u.pathname === '/api/info') {
      const p = safe(rel); const b = fs.readFileSync(p);
      return send(res, 200, { ok: true, data: { handle: 'fh_x', name: path.basename(p), size: b.length, hash: crypto.createHash('sha256').update(b).digest('hex'), version: 0, mode: 'view' } });
    }
    if (u.pathname === '/api/text') {
      const p = safe(rel); return send(res, 200, { ok: true, data: { text: fs.readFileSync(p, 'utf8') } });
    }
    if (u.pathname === '/api/read') {
      const p = safe(rel); const off = Number(u.searchParams.get('off')); const len = Math.min(512 * 1024, Number(u.searchParams.get('len')));
      const fd = fs.openSync(p, 'r'); const size = fs.fstatSync(fd).size; const buf = Buffer.alloc(Math.max(0, Math.min(len, size - off)));
      if (buf.length) fs.readSync(fd, buf, 0, buf.length, off); fs.closeSync(fd);
      return send(res, 200, { ok: true, data: { base64: buf.toString('base64'), size } });
    }
    send(res, 404, 'not found', 'text/plain');
  } catch (e) {
    send(res, 200, { ok: false, error: { code: 'not_found', message: String(e.message) } });
  }
}).listen(port, '127.0.0.1', () => console.log('test host on http://127.0.0.1:' + port + ' serving ' + root));
