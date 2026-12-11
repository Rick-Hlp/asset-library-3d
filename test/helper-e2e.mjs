// End-to-end check of the helper against the running Mira: plays the page's side of the storage bus
// (same protocol as src/bus.js) over the host's local WebSocket.
//   ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira test/helper-e2e.mjs <pluginId> <folder>...
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Host } from '../helper/host.mjs';

const [pid, ...folders] = process.argv.slice(2);
const page = new Host(() => {});
assert.ok(await page.connect(), 'Mira is running');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let seq = 0;

async function request(op, args, timeout = 15000) {
  const id = Date.now().toString(36) + '-t' + (++seq);
  await page.set(pid, 'q.' + id, { op, args, t: Date.now() });
  const t0 = Date.now();
  let r;
  for (;;) {
    const got = await page.plugin(pid, 'fn.call', { name: 'pull', args: { keys: ['r.' + id] } });
    r = got['r.' + id];
    if (r) break;
    if (Date.now() - t0 > timeout * 10) throw new Error('no answer to ' + op);
    await sleep(150);
  }
  if (!r.ok) { await page.remove(pid, 'r.' + id); throw Object.assign(new Error(r.err), { code: r.code }); }
  let b64;
  if (r.inline != null) { b64 = r.inline; await page.remove(pid, 'r.' + id); }
  else {
    const parts = [];
    let acked = 0;
    while (parts.length < r.n) {
      const keys = [];
      for (let i = parts.length; i < Math.min(r.n, parts.length + 3); i++) keys.push('c.' + id + '.' + (i % r.w));
      const args = { keys };
      if (parts.length - acked >= 6 || (parts.length > acked && parts.length >= r.n - 3)) { args.ack = { key: 'a.' + id, value: parts.length }; acked = parts.length; }
      const got = await page.plugin(pid, 'fn.call', { name: 'pull', args });
      let moved = false;
      for (let i = parts.length; i < Math.min(r.n, parts.length + 3); i++) {
        const v = got['c.' + id + '.' + (i % r.w)];
        if (!v || v.i !== i) break;
        parts.push(v.d); moved = true;
      }
      if (!moved) await sleep(50);
    }
    await page.set(pid, 'a.' + id, parts.length);
    b64 = parts.join('');
  }
  const buf = Buffer.from(b64, 'base64');
  return r.bin ? { bytes: buf, meta: r.meta } : JSON.parse(buf.toString('utf8'));
}

let n = 0;
const ok = (name) => { n++; console.log('ok', name); };

const ping = await request('ping', {});
assert.match(ping.v, /^\d+\.\d+\.\d+$/); ok('ping ' + JSON.stringify({ platform: ping.platform }));

let t0 = Date.now();
const idx = await request('index', { cfg: { folders: folders.map((p) => ({ path: p })) } }, 60000);
assert.ok(idx.assets.length > 0);
const shown = idx.assets.filter((a) => a.st === 'ok');
const hidden = idx.assets.filter((a) => a.st !== 'ok');
ok('index ' + idx.assets.length + ' files, shown ' + shown.length + ', hidden ' + hidden.length + ', changed ' + idx.changed + ', ' + (Date.now() - t0) + ' ms round trip');
const counts = {};
for (const a of hidden) counts[a.x || a.st] = (counts[a.x || a.st] || 0) + 1;
console.log('   hidden by reason', JSON.stringify(counts));

t0 = Date.now();
const idx2 = await request('index', { cfg: { folders: folders.map((p) => ({ path: p })) } }, 60000);
assert.equal(idx2.changed, 0); ok('second index is incremental: changed 0, ' + idx2.ms + ' ms scan, ' + (Date.now() - t0) + ' ms round trip');

const big = shown.filter((a) => a.e === 'glb').sort((a, b) => b.s - a.s)[0];
t0 = Date.now();
const f = await request('file', { p: big.p });
const ms = Date.now() - t0;
const want = crypto.createHash('sha1').update(fs.readFileSync(big.p)).digest('hex').slice(0, 16);
assert.equal(crypto.createHash('sha1').update(f.bytes).digest('hex').slice(0, 16), want);
ok('file ' + big.n + ' ' + (big.s / 1048576).toFixed(1) + ' MB in ' + ms + ' ms (' + (big.s / 1048576 / (ms / 1000)).toFixed(2) + ' MB/s), bytes match');

await assert.rejects(request('file', { p: '/etc/hosts' }), (e) => e.code === 'denied'); ok('file outside the folders is refused');

const withThumb = idx2.assets.filter((a) => a.th).map((a) => a.h).slice(0, 20);
const th = await request('thumbs', { hs: withThumb });
ok('thumbs ' + Object.keys(th).length + ' of ' + withThumb.length);

const left = (await page.keys(pid)).filter((k) => /^[qrca]\./.test(k));
await sleep(1500);
const left2 = (await page.keys(pid)).filter((k) => /^[qrca]\./.test(k));
assert.equal(left2.length, 0, 'bus keys cleaned: ' + left2.join(','));
ok('bus keys cleaned up (' + left.length + ' right after, 0 later)');

// Leftovers of a transfer cut short by a helper restart are swept (within about a minute).
const dead = (Date.now() - 3600e3).toString(36) + '-dead';
for (const k of ['c.' + dead + '.0', 'c.' + dead + '.1', 'a.' + dead]) await page.set(pid, k, k.startsWith('a.') ? 1 : { i: 0, d: 'x'.repeat(1000) });
let leftover = [];
for (let k = 0; k < 30; k++) {
  await sleep(3000);
  leftover = (await page.keys(pid)).filter((x) => x.includes(dead));
  if (!leftover.length) break;
}
assert.equal(leftover.length, 0, 'stale chunk keys left: ' + leftover.join(','));
ok('stale chunk and ack keys of a dead transfer are swept');

console.log(n + ' checks passed');
page.close();
process.exit(0);
