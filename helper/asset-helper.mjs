#!/usr/bin/env node
// 3D 素材库 · 本机助手 (asset helper).
//
// The plugin's page runs in Mira's sandbox: it can reach only the plugin's own storage, never the
// disk or the composer. This small program runs beside Mira on the same computer, as the same user,
// and answers the page's requests through that storage:
//
//   page  ── storage.set q.<id> {op, args} ──▶  helper (polls)
//   page  ◀── r.<id> {ok, data | n chunks} ──  helper; big answers stream through c.<id>.<slot>,
//                                             the page acknowledges progress in a.<id>
//
// It only reads: model files (and the textures beside them) inside the folders the person listed.
// It writes only its own data folder (index cache, thumbnails) and, for 「去沟通」, the composer text.
//
// Run with any Node 22+ or with Mira's own runtime:
//   macOS:   ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira helper/asset-helper.mjs
//   Windows: set ELECTRON_RUN_AS_NODE=1 && "%LOCALAPPDATA%\Programs\Mira\Mira.exe" helper\asset-helper.mjs
// `node helper/install.mjs` sets it to start at login.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Host } from './host.mjs';
import { scan, slash, nativePath } from './scan.mjs';
import { createTalker } from './talk.mjs';
import { startWeb } from './web.mjs';
import { staleKeys } from './sweep.mjs';

export const VERSION = '0.3.1';
const APP_ID = 'assetshelf';
const SLOT_CHARS = 248000;      // one storage value holds at most 256 KB
const WINDOW = 12;              // chunks in flight per answer (~2.2 MB of a model, 3 MB stored)
const MAX_FILE = 400 * 1048576; // refuse to stream anything bigger
const READ_EXTS = new Set(['glb', 'gltf', 'fbx', 'obj', 'mtl', 'bin', 'png', 'jpg', 'jpeg', 'webp', 'tga', 'bmp', 'gif', 'ktx2', 'dds']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function dataDir() {
  if (process.env.ASSET_HELPER_DATA) return process.env.ASSET_HELPER_DATA;
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'asset-library-3d');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'asset-library-3d');
  return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'asset-library-3d');
}

const DATA = dataDir();
const THUMBS = path.join(DATA, 'thumbs');
fs.mkdirSync(THUMBS, { recursive: true });
try { fs.chmodSync(DATA, 0o700); } catch (_) { /* Windows: per-user folder already */ }
const LOG = path.join(DATA, 'helper.log');
function log(...a) {
  const line = new Date().toISOString() + ' ' + a.join(' ');
  console.log(line);
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 2 * 1048576) fs.renameSync(LOG, LOG + '.1');
    fs.appendFileSync(LOG, line + '\n');
  } catch (_) { /* logging is best effort */ }
}

function readJson(f, dflt) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return dflt; } }
function writeJson(f, v) { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v), { mode: 0o600 }); fs.renameSync(t, f); }

// config.json (optional, made by install.mjs): { defaults: { folders: [{ path, name }] }, seeds: [{ meta, thumbs }] }
const CONFIG = readJson(path.join(DATA, 'config.json'), {});

// ---------- language: the person's pick, else Mira's interface language ----------
const langFile = path.join(DATA, 'lang.json');
let langPref = (readJson(langFile, {}).pref) || 'auto';
let miraLocale = null, localeAt = 0;
async function refreshLocale() {
  if (Date.now() - localeAt < 15000 || !host.connected) return;
  localeAt = Date.now();
  const r = await host.interact({ action: 'ui', command: 'ui.state' }).catch(() => null);
  if (r && r.ok && r.data && r.data.locale) miraLocale = r.data.locale;
}
const lang = () => (langPref === 'zh' || langPref === 'en' ? langPref : String(miraLocale || 'zh').toLowerCase().startsWith('zh') ? 'zh' : 'en');
export const T = (zh, en) => (lang() === 'en' ? en : zh);
const fail = (code, zh, en) => Object.assign(new Error(T(zh, en)), { code });
const cacheFile = path.join(DATA, 'index-cache.json');
const cache = new Map(Object.entries(readJson(cacheFile, {})));
const indexFile = path.join(DATA, 'index.json');
let lastIndex = readJson(indexFile, { assets: [], libs: [] });
const looksFile = path.join(DATA, 'looks.json');
const looks = readJson(looksFile, {}); // content hash -> the look saved with 「保存灯光并去沟通」
const SHOTS = path.join(DATA, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const failedThumbs = new Set();
const lookCountFile = path.join(DATA, 'look-count.json');
const lookCount = readJson(lookCountFile, {});
// The folders of the last scan, so a restarted helper serves files before the page scans again.
const rootsFile = path.join(DATA, 'roots.json');
let roots = readJson(rootsFile, []);
let thumbMaxMB = 10; // the settings' limit for automatic thumbnails

// ---------- thumbnails (by content hash, so identical copies share one) ----------

const thumbPath = (h) => path.join(THUMBS, h.replace(/[^0-9a-f]/gi, '').slice(0, 16) + '.img');
const hasThumb = (h) => !!h && fs.existsSync(thumbPath(h));
const statsFile = path.join(DATA, 'render-stats.json');
const renderStats = readJson(statsFile, {}); // hash -> stats measured by the page's renderer

// Thumbnails rendered earlier by the 3d-assets-catalog work: { id: { ok, file, tris, size } } + <id>.jpg
function seedThumbs(assets) {
  let n = 0;
  for (const seed of CONFIG.seeds || []) {
    const meta = readJson(seed.meta, null);
    if (!meta) continue;
    const byFile = new Map();
    for (const [id, m] of Object.entries(meta)) if (m && m.ok && m.file) byFile.set(slash(m.file), { id, m });
    for (const a of assets) {
      if (!a.h || hasThumb(a.h)) continue;
      const hit = byFile.get(a.p);
      if (!hit) continue;
      const jpg = path.join(seed.thumbs, hit.id + '.jpg');
      try {
        const b64 = fs.readFileSync(jpg).toString('base64');
        fs.writeFileSync(thumbPath(a.h), 'data:image/jpeg;base64,' + b64);
        n++;
      } catch (_) { /* no picture for it */ }
    }
  }
  if (n) log('导入了 ' + n + ' 张已有缩略图');
}

// ---------- requests ----------

let realRoots = [];
function refreshRealRoots() {
  realRoots = roots.map((r) => { try { return fs.realpathSync(r); } catch (_) { return r; } });
}
refreshRealRoots();
function within(p) {
  const abs = path.resolve(p);
  const inside = (r) => { const x = path.relative(r, abs); return x && !x.startsWith('..') && !path.isAbsolute(x); };
  return roots.some(inside) || realRoots.some(inside);
}

async function readable(p) {
  const abs = path.resolve(String(p || ''));
  const ext = path.extname(abs).slice(1).toLowerCase();
  if (!READ_EXTS.has(ext)) throw fail('denied', '只读模型和贴图文件', 'Only model and texture files are read');
  if (!within(abs)) throw fail('denied', '不在设置的素材文件夹里', 'Not inside the asset folders from the settings');
  const real = await fsp.realpath(abs);
  if (real !== abs && !within(real)) throw fail('denied', '链接指到了素材文件夹外面', 'The link points outside the asset folders');
  const st = await fsp.stat(real);
  if (!st.isFile()) throw fail('missing', '不是文件', 'Not a file');
  if (st.size > MAX_FILE) throw fail('too_large', '文件太大（' + Math.round(st.size / 1048576) + ' MB）', 'File too large (' + Math.round(st.size / 1048576) + ' MB)');
  return { abs: real, size: st.size };
}

const ops = {
  async ping() {
    await refreshLocale();
    return { v: VERSION, platform: process.platform, sep: path.sep, defaults: CONFIG.defaults || null, data: nativePath(DATA), langPref, locale: miraLocale, lang: lang() };
  },

  async setLang(args) {
    langPref = ['zh', 'en'].includes(args.pref) ? args.pref : 'auto';
    writeJson(langFile, { pref: langPref });
    return { ok: true, lang: lang() };
  },

  async index(args, progress) {
    const cfg = args && args.cfg ? args.cfg : CONFIG.defaults || {};
    const folders = (cfg.folders || []).filter((f) => f && String(f.path || '').trim());
    roots = folders.filter((f) => f.on !== false).map((f) => path.resolve(String(f.path).trim()));
    writeJson(rootsFile, roots);
    refreshRealRoots();
    thumbMaxMB = Math.max(1, Math.min(400, Number(cfg.thumbMaxMB) || 10));
    const res = await scan(folders, cache, { T, exclude: cfg.exclude || [], skipWords: cfg.skipWords || [], skipDirs: cfg.skipDirs || [], nameRules: cfg.nameRules === true }, progress);
    writeJson(cacheFile, Object.fromEntries(cache));
    seedThumbs(res.assets);
    for (const a of res.assets) {
      if (hasThumb(a.h)) a.th = 1;
      const rs = a.h && renderStats[a.h];
      if (rs) for (const [k, v] of Object.entries(rs)) if (a[k] == null) a[k] = v;
    }
    lastIndex = res;
    writeJson(indexFile, res);
    log('扫描完成：' + res.assets.length + ' 个模型，变化 ' + res.changed + '，用时 ' + res.ms + ' ms');
    return res;
  },

  async file(args) {
    const { abs, size } = await readable(args.p);
    return { bytes: await fsp.readFile(abs), meta: { size } };
  },

  async list(args) {
    const dir = path.resolve(String(args.d || ''));
    if (!within(path.join(dir, 'x')) && !roots.includes(dir)) throw fail('denied', '不在设置的素材文件夹里', 'Not inside the asset folders from the settings');
    const out = [];
    for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) out.push({ name: e.name, kind: 'dir' });
      else if (e.isFile()) {
        const ext = path.extname(e.name).slice(1).toLowerCase();
        if (!READ_EXTS.has(ext)) continue;
        let size = 0;
        try { size = (await fsp.stat(path.join(dir, e.name))).size; } catch (_) { /* gone */ }
        out.push({ name: e.name, kind: 'file', size });
      }
      if (out.length >= 2000) break;
    }
    return { entries: out };
  },

  async thumbs(args) {
    const out = {};
    let size = 0;
    for (const h of (args.hs || []).slice(0, 200)) {
      if (!hasThumb(h)) continue;
      const v = fs.readFileSync(thumbPath(h), 'utf8');
      if (size + v.length > 3 * 1048576) break;
      out[h] = v;
      size += v.length;
    }
    return out;
  },

  async putThumb(args) {
    const h = String(args.h || '');
    const url = String(args.url || '');
    if (!/^[0-9a-f]{8,}$/i.test(h) || !/^data:image\/(webp|jpeg|png);base64,/.test(url) || url.length > 400000) throw fail('invalid', '缩略图格式不对', 'Bad thumbnail');
    fs.writeFileSync(thumbPath(h), url);
    if (args.stats && typeof args.stats === 'object') { renderStats[h] = args.stats; writeJson(statsFile, renderStats); }
    return { ok: true };
  },

  // { id, look?: text, shot?: dataURL } -> the model tag (and a screenshot tag and the look's numbers)
  async talk(args) {
    const a = assetById(args.id) || lastIndex.assets.find((x) => x.p === args.p);
    if (!a) throw fail('missing', '素材库里没有这个模型', 'This model is not in the library');
    // 「质检去沟通」: the model tag plus the preview's one-line QA request, left in the composer unsent.
    if (typeof args.qa === 'string' && args.qa.trim()) return talker.insert({ files: [a.p], text: args.qa.replace(/\s+/g, ' ').trim().slice(0, 1200) });
    if (!args.rows) return talker.insert({ files: [a.p], text: '' });
    // A saved look: numbered per model, so tags read 「A3D-04f.glb · 灯光 #2」.
    const n = (lookCount[a.h] = (lookCount[a.h] || 0) + 1);
    writeJson(lookCountFile, lookCount);
    const base = a.n.replace(/\.[^.]+$/, '');
    let shot = null;
    if (args.shot && /^data:image\/(png|jpeg);base64,/.test(args.shot)) {
      shot = path.join(SHOTS, base + T('-灯光', '-lighting') + n + '-' + Date.now().toString(36) + (args.shot.startsWith('data:image/png') ? '.png' : '.jpg'));
      fs.writeFileSync(shot, Buffer.from(args.shot.split(',')[1], 'base64'));
    }
    const rows = (Array.isArray(args.rows) ? args.rows : []).slice(0, 20).map((r) => [String(r[0]).slice(0, 20), String(r[1]).slice(0, 60)]);
    return talker.insertLook({ file: a.p, shot, rows, raw: args.raw || null, title: a.n + T(' · 灯光 #', ' · lighting #') + n });
  },

  // Opens the full-speed preview in Mira's own browser tab, beside the conversation.
  async open(args) {
    const a = assetById(args.id);
    if (!a) throw fail('missing', '素材库里没有这个模型', 'This model is not in the library');
    if (!web) throw fail('no_web', '本机预览服务没起来', 'The local preview service is not running');
    const r = await host.interact({ action: 'ui', command: 'preview.open', value: web.url(a.id) });
    if (!r.ok) throw Object.assign(new Error(r.error || T('内置浏览器打不开', 'The built-in browser did not open')), { code: 'no_browser' });
    return { ok: true };
  },
};

// ---------- the storage bus ----------

const host = new Host(log);
const talker = createTalker(host, log, DATA, T);
const assetById = (id) => lastIndex.assets.find((x) => x.id === id);
let web = null;

const webHandlers = {
  say: (zh, en) => T(zh, en),
  asset(id) {
    const a = assetById(id);
    if (!a) return null;
    const lib = (lastIndex.libs || [])[a.L];
    const variants = a.g ? lastIndex.assets.filter((x) => x.g === a.g && x.st === 'ok').sort((x, y) => (y.tr || 0) - (x.tr || 0)).map((x) => ({ id: x.id, n: x.n, tr: x.tr, an: x.an, s: x.s, r: x.r })) : [];
    return { ...a, lib: lib ? lib.name : '', look: (a.h && looks[a.h]) || (a.g && looks['g:' + a.g]) || null, th: hasThumb(a.h) ? 1 : 0, variants };
  },
  readable: (p) => readable(p),
  list: (d) => ops.list({ d }),
  missing() {
    return lastIndex.assets.filter((a) => a.st === 'ok' && a.h && !hasThumb(a.h) && !failedThumbs.has(a.h) && a.s <= thumbMaxMB * 1048576)
      .sort((x, y) => x.s - y.s).map((a) => ({ p: a.p, h: a.h }));
  },
  // Saved per file and for its variant group, so the high and the low poly of one model share it
  // until one of them saves its own.
  async look({ h, g, look }) {
    if (!/^[0-9a-f]{8,}$/i.test(String(h)) || !look || typeof look !== 'object') throw fail('invalid', '灯光数据不对', 'Bad lighting data');
    looks[h] = { ...look, savedAt: Date.now() };
    if (g && /^[0-9a-z]{1,16}$/.test(String(g))) looks['g:' + g] = looks[h];
    writeJson(looksFile, looks);
    return { ok: true };
  },
  async thumb(b) {
    if (b.fail) { failedThumbs.add(String(b.h)); return { ok: true }; }
    return ops.putThumb(b);
  },
  talk: (b) => ops.talk(b),
  // The full-speed library page calls the same operations the plugin page sends over the bus.
  async op({ op, args }) {
    if (!['ping', 'setLang', 'index', 'thumbs', 'putThumb', 'talk', 'open', 'list'].includes(op)) throw Object.assign(new Error('unknown op'), { code: 'invalid' });
    return ops[op](args || {}, () => {});
  },
  // ... and shares the plugin's own settings (its storage key `cfg`).
  async storage({ op, key, value }) {
    const pid = livePids[0];
    if (!pid) throw fail('no_plugin', '插件没装或没开', 'The plugin is not installed or is off');
    if (key !== undefined && key !== 'cfg') throw fail('denied', '只能读写设置', 'Only the settings can be read or written');
    if (op === 'get') return { value: await host.get(pid, 'cfg') };
    if (op === 'set') { await host.set(pid, 'cfg', value); return { ok: true }; }
    if (op === 'remove') { await host.remove(pid, 'cfg'); return { ok: true }; }
    return { keys: (await host.keys(pid)).filter((k) => k === 'cfg') };
  },
};
let livePids = [];

// Mira opens a pinned plugin page with the opener of the view that registered last. Once the
// 「会话」 page has been shown it stays mounted (hidden, inert) and keeps that opener, so the right-bar
// button then opens the library inside the hidden page and nothing appears. Watch for that: a library
// tab that appears inside a hidden view is closed and the full-speed library opens beside the
// conversation instead. A library tab left hidden by switching views is closed quietly, so the next
// click is seen again.
const TITLES = ['3D 素材库', '3D Asset Library', '3D assets'];
const HIDDEN_TAB = TITLES.map((t) => '[inert] [role=tab][title*="' + t + '"]').join(', ');
const HIDDEN_CLOSE = TITLES.map((t) => '[inert] [role=tab][title*="' + t + '"] button').join(', ');
const SHOWN_TAB = TITLES.map((t) => '[role=tab][title*="' + t + '"]:not([inert] *):not([hidden] *)').join(', ');
let tabSeen = null; // unknown until the first look (a tab left from before a restart is not a click)
async function watchHiddenOpen() {
  if (!web || !host.connected) return;
  const hidden = (await host.interact({ action: 'read', selector: HIDDEN_TAB })).ok;
  const shown = (await host.interact({ action: 'read', selector: SHOWN_TAB })).ok;
  const fresh = !!tabSeen && hidden && !tabSeen.hidden && !tabSeen.shown;
  tabSeen = { hidden, shown };
  if (!hidden) return;
  const close = await host.interact({ action: 'click', selector: HIDDEN_CLOSE });
  if (!close.ok) log('关不掉隐藏页里的素材库标签：' + (close.error || ''));
  tabSeen.hidden = false;
  if (!fresh) return;
  const r = await host.interact({ action: 'ui', command: 'preview.open', value: web.library() });
  log(r.ok ? '素材库开在了看不见的「会话」页，已改在当前页旁边打开' : '旁边打开素材库失败：' + (r.error || ''));
}
const streams = new Map(); // `${pid}\n${id}` -> stream
const seenReq = new Set();

async function answer(pid, id, op, args) {
  const fn = ops[op];
  let result;
  let pchain = Promise.resolve();
  let plast = 0;
  const progress = (text) => {
    if (Date.now() - plast < 700) return;
    plast = Date.now();
    pchain = pchain.then(() => host.set(pid, 'p.' + id, { text, t: Date.now() })).catch(() => {});
  };
  try {
    if (!fn) throw Object.assign(new Error('unknown op ' + op), { code: 'invalid' });
    result = await fn(args || {}, progress);
  } catch (e) {
    await host.set(pid, 'r.' + id, { ok: false, code: e.code || 'error', err: String(e.message || e) }).catch(() => {});
    return;
  }
  await pchain;
  if (plast) await host.remove(pid, 'p.' + id).catch(() => {});
  let buf, meta = {}, bin = false;
  if (result && Buffer.isBuffer(result.bytes)) { buf = result.bytes; meta = result.meta || {}; bin = true; }
  else buf = Buffer.from(JSON.stringify(result === undefined ? null : result), 'utf8');
  const b64 = buf.toString('base64');
  if (b64.length <= SLOT_CHARS) { await host.set(pid, 'r.' + id, { ok: true, bin, meta, inline: b64 }); return; }
  const n = Math.ceil(b64.length / SLOT_CHARS);
  const s = { pid, id, b64, n, sent: 0, acked: 0, at: Date.now(), done: false, t0: Date.now(), calls: 0 };
  streams.set(pid + '\n' + id, s);
  try {
    await pushChunks(s);
    await host.set(pid, 'r.' + id, { ok: true, bin, meta, n, w: WINDOW, size: buf.length });
    wakeStreams();
  } catch (e) {
    await finish(s);
    await host.set(pid, 'r.' + id, { ok: false, code: e.code || 'error', err: T('传输失败：', 'Transfer failed: ') + (e.message || e) }).catch(() => {});
  }
}

const noFn = new Set();
// Writes kv (null removes) and reads `read` back, in one bridge call when the plugin's function works.
async function putMany(pid, kv, read = []) {
  if (!noFn.has(pid)) {
    try {
      await host.fnBudget(Object.keys(kv).length + read.length);
      const r = await host.plugin(pid, 'fn.call', { name: 'put', args: { kv, read } });
      return (r && r.read) || {};
    } catch (e) {
      if (e.code === 'rate_limited' || e.code === 'too_large') throw e;
      noFn.add(pid); log(pid + ' 没有批量写入，改逐条写：' + e.message);
    }
  }
  for (const [k, v] of Object.entries(kv)) await (v === null ? host.remove(pid, k) : host.set(pid, k, v));
  const out = {};
  for (const k of read) out[k] = await host.get(pid, k);
  return out;
}

// One step of a stream: send what the window allows (at most 3 chunks: a function takes 1 MB) and
// learn the page's acknowledgement in the same call.
async function pushChunks(s) {
  const kv = {};
  let k = 0;
  while (s.sent + k < s.n && s.sent + k < s.acked + WINDOW && k < 3) {
    const i = s.sent + k;
    kv['c.' + s.id + '.' + (i % WINDOW)] = { i, d: s.b64.slice(i * SLOT_CHARS, (i + 1) * SLOT_CHARS) };
    k++;
  }
  // The acknowledgement is read only when the window is full (each storage access counts against
  // the plugin's function budget of 20 a second).
  const full = s.sent + k >= Math.min(s.n, s.acked + WINDOW);
  if (!k && !full) return 0;
  s.calls++;
  const got = await putMany(s.pid, kv, full ? ['a.' + s.id] : []);
  const ack = got['a.' + s.id];
  if (typeof ack === 'number' && ack > s.acked) s.acked = ack;
  s.sent += k;
  if (k || ack > 0) s.at = Date.now();
  return k;
}

async function finish(s) {
  streams.delete(s.pid + '\n' + s.id);
  const keys = ['r.' + s.id, 'a.' + s.id];
  for (let k = 0; k < Math.min(WINDOW, s.n); k++) keys.push('c.' + s.id + '.' + k);
  for (let i = 0; i < keys.length; i += 12) await putMany(s.pid, Object.fromEntries(keys.slice(i, i + 12).map((k) => [k, null]))).catch(() => {});
  if (process.env.ASSET_HELPER_DEBUG) log('传完 ' + s.id + '：' + s.n + ' 块，' + (Date.now() - s.t0) + ' ms，写块调用 ' + s.calls + ' 次');
}

async function tickStreams() {
  let moved = false;
  for (const s of [...streams.values()]) {
    const before = s.acked;
    const k = await pushChunks(s).catch(() => 0);
    if (k || s.acked > before) moved = true;
    if (s.acked >= s.n) { await finish(s); continue; }
    if (Date.now() - s.at > 90000) { log('传输超时放弃 ' + s.id); await finish(s); }
  }
  return moved;
}

// Old answers a closed page never collected (and requests nobody served) do not pile up.
async function sweep(pid, keys) {
  const active = new Set([...streams.values()].map((s) => s.id));
  for (const k of staleKeys(keys, active)) await host.remove(pid, k).catch(() => {});
}

let lastBusy = 0;
let wake = null;
function wakeStreams() { if (wake) { const w = wake; wake = null; w(); } }

// While answers are streaming, keep them moving and look for new requests every ~300 ms.
async function streamLoop() {
  const until = Date.now() + 700;
  while (streams.size && Date.now() < until) {
    const moved = await tickStreams();
    if (!moved) await new Promise((r) => { wake = r; setTimeout(r, 40); });
  }
  lastBusy = Date.now();
}
const noTake = new Set(); // plugin copies without the take function (older versions)
async function tick(pid) {
  const takeOk = !noTake.has(pid);
  let q = {}, keys = [];
  if (takeOk) {
    try {
      await host.fnBudget(4);
      const r = await host.plugin(pid, 'fn.call', { name: 'take', args: {} });
      q = r.q || {}; keys = r.keys || [];
    } catch (e) {
      if (e.code === 'rate_limited') return [];
      noTake.add(pid); log(pid + ' 没有批量取请求，改逐条取：' + e.message);
    }
  }
  if (noTake.has(pid)) {
    keys = await host.keys(pid);
    for (const k of keys) if (k.startsWith('q.')) { q[k] = await host.get(pid, k); await host.remove(pid, k).catch(() => {}); }
  }
  for (const [k, v] of Object.entries(q)) {
    const id = k.slice(2);
    const tag = pid + '\n' + id;
    if (seenReq.has(tag)) continue;
    seenReq.add(tag);
    lastBusy = Date.now();
    if (!v || typeof v !== 'object') continue;
    answer(pid, id, v.op, v.args).catch((e) => log('应答失败', v.op, e.message));
  }
  return keys;
}

async function main() {
  log('3D 素材库本机助手 ' + VERSION + ' 启动，数据目录 ' + DATA);
  try { web = await startWeb({ dataDir: DATA, webDir: path.join(path.dirname(fileURLToPath(import.meta.url)), 'web'), handlers: webHandlers, log }); } catch (e) { log('本机预览服务起不来：' + e.message); }
  let pids = [];
  let pidsAt = 0;
  let sweepAt = 0;
  let watchAt = 0;
  for (;;) {
    try {
      if (!host.connected) {
        if (!(await host.connect())) { await sleep(5000); continue; }
        pidsAt = 0;
      }
      if (Date.now() - pidsAt > 30000) {
        const next = await host.pluginIds(APP_ID);
        if (next.join() !== pids.join()) log('服务的插件：' + (next.join('、') || '（没找到，插件装好并打开后会自动连上）'));
        pids = next;
        livePids = next;
        pidsAt = Date.now();
        noTake.clear(); noFn.clear(); // an updated copy may have the batch functions now
      }
      for (const pid of pids) {
        const keys = await tick(pid);
        if (Date.now() - sweepAt > 60000) { await sweep(pid, keys); }
      }
      if (Date.now() - sweepAt > 60000) sweepAt = Date.now();
      if (Date.now() - watchAt > 600) { watchAt = Date.now(); await watchHiddenOpen().catch(() => {}); }
      if (streams.size) { await streamLoop(); continue; }
      if (seenReq.size > 5000) seenReq.clear();
      const idle = Date.now() - lastBusy;
      // A page that is open pings every two minutes, so clicks get answered within ~0.4 s.
      await sleep(idle < 600000 ? 500 : 700);
    } catch (e) {
      if (/is not loaded/.test(String(e.message))) { pidsAt = 0; continue; }
      log('出错：' + (e.message || e));
      await sleep(2000);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
export { main, ops };
