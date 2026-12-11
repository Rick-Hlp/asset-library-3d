// A function takes and returns at most 1 MB, so a pull asks for 3 chunks (~730 KB) at a time.
// The page's side of the storage bus to the local helper (helper/asset-helper.mjs).
// A request is a storage key q.<id>; the helper answers in r.<id>, inline or as numbered chunks
// in reused slots c.<id>.<slot> that the page acknowledges in a.<id>.
import { space, call, L } from './shared.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function b64ToBytes(b64) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let seq = 0;
const newId = () => Date.now().toString(36) + '-' + (++seq).toString(36) + Math.random().toString(36).slice(2, 6);

// Storage access inside functions has its own budget (20 a second, burst 60, shared with the
// helper, which takes 10); the page keeps to 9 a second (burst 24) so neither side is refused.
let fnTokens = 24, fnAt = performance.now();
async function fnBudget(ops) {
  for (;;) {
    const now = performance.now();
    fnTokens = Math.min(24, fnTokens + (now - fnAt) * 9 / 1000);
    fnAt = now;
    if (fnTokens >= ops) { fnTokens -= ops; return; }
    await sleep(Math.ceil((ops - fnTokens) * 1000 / 9));
  }
}

let pullOk = true;
async function pull(keys, ack) {
  if (pullOk) {
    try { await fnBudget(keys.length + (ack ? 1 : 0)); return await call(() => space.fn('pull', { keys, ack })); } catch (e) {
      if (e && e.code === 'rate_limited') throw e;
      pullOk = false;
    }
  }
  if (ack) await call(() => space.storage.set(ack.key, ack.value));
  const out = {};
  for (const k of keys) out[k] = await call(() => space.storage.get(k));
  return out;
}

export class BusError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// opts: { timeout (ms the helper may take to start answering), onProgress(done, total, text) }
export async function request(op, args, opts = {}) {
  // Outside the plugin frame (the full-speed page the helper serves): straight to the helper.
  const web = window.__ASSET_WEB__;
  if (web) {
    if (op === 'file') {
      const r = await fetch(web.base + 'file?p=' + encodeURIComponent(args.p));
      if (!r.ok) throw new BusError('error', (await r.text()) || L('读不了这个文件', 'Cannot read this file'));
      return { bytes: new Uint8Array(await r.arrayBuffer()), meta: {} };
    }
    try { return await web.post('api/op', { op, args: args || {} }); } catch (e) { throw new BusError(e.code || 'error', e.message); }
  }
  const id = newId();
  const timeout = opts.timeout || 12000;
  await call(() => space.storage.set('q.' + id, { op, args: args || {}, t: Date.now() }));
  const t0 = Date.now();
  let r = null;
  let wait = 120;
  let lastProgress = 0;
  for (;;) {
    const got = await pull(['r.' + id].concat(opts.onProgress && Date.now() - lastProgress > 900 ? ['p.' + id] : []));
    r = got['r.' + id];
    if (r) break;
    const p = got['p.' + id];
    if (p) { lastProgress = Date.now(); if (opts.onProgress) opts.onProgress(0, 0, p.text); }
    // A request the helper has not picked up in time: nobody is answering.
    if (Date.now() - t0 > timeout && !p) {
      const left = await call(() => space.storage.get('q.' + id));
      if (left) { await call(() => space.storage.remove('q.' + id)).catch(() => {}); throw new BusError('no_helper', L('本机助手没有应答', 'The local helper is not answering')); }
      if (Date.now() - t0 > timeout + (opts.work || 180000)) throw new BusError('timeout', L('本机助手处理超时', 'The local helper took too long'));
    }
    await sleep(wait);
    wait = Math.min(400, wait + 40);
  }
  if (!r.ok) {
    call(() => space.storage.remove('r.' + id)).catch(() => {});
    throw new BusError(r.code || 'error', r.err || L('本机助手出错', 'The local helper failed'));
  }
  let bytes;
  if (r.inline != null) {
    bytes = b64ToBytes(r.inline);
    call(() => space.storage.remove('r.' + id)).catch(() => {});
  } else {
    const n = r.n, w = r.w;
    const parts = new Array(n);
    let got = 0, idle = 0, acked = 0;
    while (got < n) {
      const want = [];
      for (let i = got; i < Math.min(n, got + 3); i++) want.push('c.' + id + '.' + (i % w));
      const ackNow = got - acked >= 6 || (got > acked && got >= n - 3);
      const res = await pull(want, ackNow ? { key: 'a.' + id, value: got } : undefined);
      if (ackNow) acked = got;
      let progressed = false;
      for (let i = got; i < Math.min(n, got + 3); i++) {
        const v = res['c.' + id + '.' + (i % w)];
        if (!v || v.i !== i) break;
        parts[i] = v.d;
        got = i + 1;
        progressed = true;
      }
      if (progressed) {
        idle = 0;
        if (opts.onProgress) opts.onProgress(Math.min(r.size, Math.round(r.size * got / n)), r.size);
      } else {
        if (++idle > 300) throw new BusError('timeout', L('传输中断', 'The transfer stopped'));
        await sleep(Math.min(400, 80 + idle * 20));
      }
    }
    await call(() => space.storage.set('a.' + id, n));
    bytes = b64ToBytes(parts.join(''));
  }
  if (r.bin) return { bytes, meta: r.meta || {} };
  return JSON.parse(dec.decode(bytes));
}

export const bytesOf = (s) => enc.encode(s).length;
