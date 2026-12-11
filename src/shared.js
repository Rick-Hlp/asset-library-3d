// Shared by both pages: the call limiter, the plugin storage layout, formatting,
// copying a path, and the searchable asset browser.
import { fullPath } from './rules.js';

export const space = window.space;

// ---------- one limiter for every host call (the host allows a burst of 30, then 10 per second) ----------

let tokens = 24;
let last = performance.now();
const waiters = [];
function refill() {
  const now = performance.now();
  tokens = Math.min(24, tokens + (now - last) / 115);
  last = now;
}
function pump() {
  refill();
  while (waiters.length && tokens >= 1) { tokens -= 1; waiters.shift()(); }
  if (waiters.length) setTimeout(pump, 120);
}
function slot() {
  return new Promise((res) => { waiters.push(res); if (waiters.length === 1) pump(); });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function call(fn) {
  for (let attempt = 0; ; attempt++) {
    await slot();
    try {
      return await fn();
    } catch (e) {
      const code = e && e.code;
      if (code !== 'rate_limited' && code !== 'busy' && code !== 'unavailable') throw e;
      if (attempt >= 6) throw e;
      tokens = 0;
      await sleep(600 * (attempt + 1));
    }
  }
}

// ---------- storage layout (scope "user", shared by both pages of this plugin) ----------
// libs                 { [id]: { id, name, root, entry, docId, scannedAt, count, shown, a: chunks, t: chunks, note } }
// a.<id>.<n>           [asset]           — at most CHUNK bytes each
// t.<id>.<n>           { hash: dataURL } — thumbnails

const CHUNK = 200 * 1024;
const enc = new TextEncoder();
const bytes = (v) => enc.encode(JSON.stringify(v)).length;

export async function loadLibs() {
  return (await call(() => space.storage.get('libs'))) || {};
}

async function loadChunks(prefix, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await call(() => space.storage.get(prefix + i)));
  return out;
}

export async function loadAssets(lib) {
  const parts = await loadChunks('a.' + lib.id + '.', lib.a || 0);
  return parts.flatMap((p) => (Array.isArray(p) ? p : []));
}

export async function loadThumbs(lib) {
  const parts = await loadChunks('t.' + lib.id + '.', lib.t || 0);
  const map = new Map();
  for (const p of parts) if (p && typeof p === 'object') for (const [k, v] of Object.entries(p)) map.set(k, v);
  return map;
}

function split(items, measure) {
  const chunks = [];
  let cur = [];
  let size = 2;
  for (const it of items) {
    const s = measure(it) + 1;
    if (cur.length && size + s > CHUNK) { chunks.push(cur); cur = []; size = 2; }
    cur.push(it);
    size += s;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

async function writeChunks(prefix, chunks, oldCount) {
  for (let i = 0; i < chunks.length; i++) await call(() => space.storage.set(prefix + i, chunks[i]));
  for (let i = chunks.length; i < oldCount; i++) await call(() => space.storage.remove(prefix + i));
  return chunks.length;
}

export async function saveAssets(lib, assets) {
  const old = lib.a || 0;
  lib.a = await writeChunks('a.' + lib.id + '.', split(assets, bytes), old);
}

// Thumbnails share the plugin's 5 MB with everything else; stop adding when a write is refused.
export async function saveThumbs(lib, map) {
  const entries = [...map.entries()];
  const chunks = split(entries, (e) => e[0].length + e[1].length + 6).map((c) => Object.fromEntries(c));
  lib.t = await writeChunks('t.' + lib.id + '.', chunks, lib.t || 0);
}

export async function saveLib(lib) {
  const libs = await loadLibs();
  libs[lib.id] = lib;
  await call(() => space.storage.set('libs', libs));
}

// ---------- formatting ----------

export function fmtNum(n) {
  if (n == null) return '—';
  if (n >= 1e8) return +(n / 1e8).toFixed(1) + ' 亿';
  if (n >= 1e4) return +(n / 1e4).toFixed(1) + ' 万';
  return String(n);
}
export function fmtBytes(b) {
  if (b == null) return '—';
  return b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
}
export function fmtLen(m) {
  if (m == null || !isFinite(m)) return '—';
  const a = Math.abs(m);
  return a >= 1 || a === 0 ? +m.toFixed(2) + ' m' : a >= 0.01 ? +(m * 100).toFixed(1) + ' cm' : +(m * 1000).toFixed(1) + ' mm';
}
export function fmtDims(d) {
  return d ? d.map(fmtLen).join(' × ') : '—';
}
export function fmtTime(ts) {
  if (!ts) return '从未';
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return d.getMonth() + 1 + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
export const ST_LABEL = { ok: '', dup: '重复', old: '旧版本', excl: '已排除', err: '读不了' };

export function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export function pathOf(lib, a) {
  return fullPath(lib && lib.root, a.r);
}

// ---------- copy a path (the "去沟通" button) ----------

export async function copyText(text) {
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; }
  } catch (_) { ok = false; }
  if (!ok) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
  }
  return ok;
}

export function toast(text) {
  try { space.ui.toast(text); return; } catch (_) { /* fall through */ }
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = text;
  el.className = 'show';
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = ''; }, 2200);
}

export async function goTalk(lib, a) {
  const p = pathOf(lib, a);
  if (await copyText(p)) {
    toast(lib && lib.root ? '已复制路径，到会话或频道的输入框粘贴即可' : '已复制相对路径（入口文件里没写 root）');
  } else {
    showPathBox(p);
  }
}

function showPathBox(p) {
  let box = document.getElementById('pathbox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pathbox';
    box.innerHTML = '<div class="pb-inner"><div class="pb-tip">浏览器不让复制，请手动选中复制：</div><textarea readonly></textarea><button type="button">关闭</button></div>';
    box.querySelector('button').onclick = () => { box.hidden = true; };
    document.body.appendChild(box);
  }
  box.hidden = false;
  const ta = box.querySelector('textarea');
  ta.value = p;
  ta.focus();
  ta.select();
}

// ---------- the browser: search, filters, cards ----------

export const CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: var(--background, #fff); color: var(--foreground, #1a1c1f); font: 13px/1.45 var(--font-sans, system-ui, sans-serif); }
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; }
.btn { font-size: 12px; padding: 3px 9px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--card, var(--background, #fff)); }
.btn:hover { border-color: var(--primary, #2a58c0); }
.btn.primary { background: var(--primary, #2a58c0); color: var(--primary-foreground, #fff); border-color: var(--primary, #2a58c0); }
.btn[aria-pressed="true"] { background: var(--primary, #2a58c0); color: var(--primary-foreground, #fff); border-color: var(--primary, #2a58c0); }
.muted { color: var(--muted-foreground, #6b6b6b); }
.app { display: flex; flex-direction: column; height: 100%; }
.head { padding: 10px 12px 6px; display: flex; flex-direction: column; gap: 6px; border-bottom: 1px solid var(--border, #e3e3e3); }
.head .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.head h1 { font-size: 14px; margin: 0; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.head input[type=search] { flex: 1; min-width: 120px; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--background, #fff); }
.head select { padding: 3px 4px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--background, #fff); max-width: 140px; }
.status { font-size: 12px; }
.bar { height: 3px; border-radius: 2px; background: var(--border, #e3e3e3); overflow: hidden; }
.bar > i { display: block; height: 100%; width: 0; background: var(--primary, #2a58c0); transition: width .2s; }
.grid { flex: 1; overflow: auto; padding: 10px 12px 24px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; align-content: start; grid-auto-rows: max-content; }
.card { border: 1px solid var(--border, #e3e3e3); border-radius: 8px; overflow: hidden; background: var(--card, var(--background, #fff)); display: flex; flex-direction: column; min-width: 0; }
.card.dim { opacity: .55; }
.card:hover { border-color: var(--primary, #2a58c0); }
.thumb { flex: none; aspect-ratio: 1 / 1; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--foreground, #000) 5%, transparent); cursor: pointer; position: relative; }
.thumb img { width: 100%; height: 100%; object-fit: contain; }
.thumb .ext { font-size: 18px; font-weight: 600; letter-spacing: 1px; color: var(--muted-foreground, #888); }
.thumb .tag { position: absolute; left: 6px; top: 6px; font-size: 11px; padding: 0 5px; border-radius: 4px; background: var(--background, #fff); border: 1px solid var(--border, #ddd); }
.info { padding: 6px 8px 8px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta { font-size: 11.5px; color: var(--muted-foreground, #6b6b6b); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acts { display: flex; gap: 4px; margin-top: 4px; }
.acts .btn { flex: 1; padding: 2px 4px; }
.empty { grid-column: 1 / -1; padding: 30px 10px; text-align: center; color: var(--muted-foreground, #6b6b6b); }
.more { grid-column: 1 / -1; height: 1px; }
#toast { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); background: var(--foreground, #222); color: var(--background, #fff); padding: 6px 12px; border-radius: 6px; opacity: 0; transition: opacity .2s; pointer-events: none; z-index: 50; }
#toast.show { opacity: .92; }
#pathbox { position: fixed; inset: 0; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; z-index: 60; }
#pathbox[hidden] { display: none; }
#pathbox .pb-inner { background: var(--background, #fff); border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 12px; width: min(520px, 92%); display: flex; flex-direction: column; gap: 8px; }
#pathbox textarea { width: 100%; height: 70px; font: 12px ui-monospace, monospace; }
.detail { position: fixed; inset: 0; z-index: 40; background: var(--background, #fff); display: flex; flex-direction: column; }
.detail[hidden] { display: none; }
`;

const SORTS = {
  name: (p, q) => (p.n < q.n ? -1 : p.n > q.n ? 1 : 0),
  tris: (p, q) => (q.tr || 0) - (p.tr || 0),
  size: (p, q) => (q.s || 0) - (p.s || 0),
};

// opts: { mount, libs: () => libs map, onOpen?(asset) (preview), headExtra?: Element }
export function createBrowser(opts) {
  const head = document.createElement('div');
  head.className = 'head';
  head.innerHTML = `
    <div class="row"><h1 id="title">3D 素材库</h1><span id="headx"></span></div>
    <div class="status muted" id="status"></div>
    <div class="bar" id="bar" hidden><i></i></div>
    <div class="row">
      <input type="search" id="q" placeholder="搜索名称或路径">
      <select id="lib" title="素材库"></select>
      <select id="fmt" title="格式"><option value="">全部格式</option><option value="glb">GLB</option><option value="fbx">FBX</option><option value="obj">OBJ</option></select>
      <select id="sort" title="排序"><option value="name">按名称</option><option value="tris">按面数</option><option value="size">按大小</option></select>
      <button type="button" class="btn" id="hid" aria-pressed="false" title="显示被去重、旧版本和排除的文件">隐藏项</button>
    </div>`;
  const grid = document.createElement('div');
  grid.className = 'grid';
  opts.mount.appendChild(head);
  opts.mount.appendChild(grid);
  if (opts.headExtra) head.querySelector('#headx').appendChild(opts.headExtra);

  let all = [];           // [{ a, lib }]
  let thumbs = new Map(); // hash -> dataURL
  let view = [];
  let shown = 0;
  const PAGE = 80;
  const $ = (id) => head.querySelector('#' + id);
  const libSel = $('lib');

  const more = document.createElement('div');
  more.className = 'more';
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) renderMore(); }, { root: grid, rootMargin: '400px' });

  function card({ a, lib }) {
    const el = document.createElement('div');
    el.className = 'card' + (a.st && a.st !== 'ok' ? ' dim' : '');
    el.draggable = true;
    if (a.h) el.dataset.h = a.h;
    const th = a.h && thumbs.get(a.h);
    const tag = ST_LABEL[a.st] || '';
    const stats = [a.e.toUpperCase()];
    if (a.tr != null) stats.push(fmtNum(a.tr) + ' 面');
    if (a.d) stats.push(fmtLen(Math.max(...a.d)));
    stats.push(fmtBytes(a.s));
    el.innerHTML = `
      <div class="thumb" title="${esc(opts.onOpen ? '点开 3D 预览' : '在素材库文件夹页里可以 3D 预览')}">${th ? `<img alt="" loading="lazy" src="${th}">` : `<span class="ext">${esc(a.e.toUpperCase())}</span>`}${tag ? `<span class="tag">${tag}</span>` : ''}</div>
      <div class="info">
        <div class="name" title="${esc(a.n)}">${esc(a.n)}</div>
        <div class="meta" title="${esc(a.r)}">${esc(stats.join(' · '))}</div>
        <div class="meta" title="${esc(a.r)}">${esc(a.r)}</div>
        <div class="acts"><button type="button" class="btn primary" data-act="talk" title="复制完整路径，粘到当前会话或频道的输入框">去沟通</button>${opts.onOpen ? '<button type="button" class="btn" data-act="open">预览</button>' : ''}</div>
      </div>`;
    el.addEventListener('dragstart', (e) => {
      const p = pathOf(lib, a);
      e.dataTransfer.setData('text/plain', p);
      e.dataTransfer.effectAllowed = 'copy';
    });
    el.querySelector('[data-act="talk"]').onclick = () => goTalk(lib, a);
    if (opts.onOpen) {
      el.querySelector('[data-act="open"]').onclick = () => opts.onOpen(a, lib);
      el.querySelector('.thumb').onclick = () => opts.onOpen(a, lib);
    }
    return el;
  }

  function renderMore() {
    const end = Math.min(view.length, shown + PAGE);
    const frag = document.createDocumentFragment();
    for (let i = shown; i < end; i++) frag.appendChild(card(view[i]));
    grid.insertBefore(frag, more);
    shown = end;
    if (shown >= view.length) io.unobserve(more);
  }

  function apply() {
    const q = $('q').value.trim().toLowerCase();
    const fmt = $('fmt').value;
    const lib = libSel.value;
    const hid = $('hid').getAttribute('aria-pressed') === 'true';
    const sort = SORTS[$('sort').value] || SORTS.name;
    view = all.filter(({ a, lib: l }) =>
      (hid || !a.st || a.st === 'ok') &&
      (!fmt || a.e === fmt) &&
      (!lib || l.id === lib) &&
      (!q || a.r.toLowerCase().includes(q)));
    view.sort((x, y) => sort(x.a, y.a));
    grid.innerHTML = '';
    grid.appendChild(more);
    shown = 0;
    if (!view.length) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = all.length ? '没有符合条件的素材' : opts.emptyText || '还没有素材';
      grid.insertBefore(e, more);
      return;
    }
    renderMore();
    io.observe(more);
  }

  for (const id of ['q', 'fmt', 'sort', 'lib']) $(id).addEventListener('input', apply);
  $('hid').onclick = (e) => { const b = e.currentTarget; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); apply(); };

  return {
    head,
    setTitle(t) { $('title').textContent = t; },
    setStatus(text, frac) {
      $('status').textContent = text || '';
      const bar = $('bar');
      bar.hidden = frac == null;
      if (frac != null) bar.firstElementChild.style.width = Math.round(frac * 100) + '%';
    },
    // items: [{ a, lib }], libs: [{id,name}] for the select (hidden when one)
    setData(items, th, libs) {
      all = items;
      thumbs = th;
      const keep = libSel.value;
      libSel.innerHTML = '<option value="">全部素材库</option>' + (libs || []).map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
      libSel.value = keep;
      libSel.hidden = !libs || libs.length < 2;
      apply();
    },
    refreshThumb(hash, url) {
      thumbs.set(hash, url);
      for (const el of grid.querySelectorAll('.card[data-h="' + hash + '"] .thumb')) {
        const ext = el.querySelector('.ext');
        if (ext) { const img = document.createElement('img'); img.alt = ''; img.src = url; ext.replaceWith(img); }
      }
    },
    rerender: apply,
  };
}
