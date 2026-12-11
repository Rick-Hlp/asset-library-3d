// Shared by the pages: the call limiter, formatting, copying a path, toasts and the base styles.

import { L } from './i18n.js';
export { L };
export const space = window.space;

// ---------- one limiter for every host call (the host allows a burst of 30, then 10 per second) ----------

// The helper polls through the same budget (4 a second), so the page keeps to 5 a second (burst 12).
let tokens = 12;
let last = performance.now();
const waiters = [];
function refill() {
  const now = performance.now();
  tokens = Math.min(12, tokens + (now - last) / 200);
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

// ---------- formatting ----------

export function fmtNum(n) {
  if (n == null) return '—';
  if (L(true, false)) {
    if (n >= 1e8) return +(n / 1e8).toFixed(1) + ' 亿';
    if (n >= 1e4) return +(n / 1e4).toFixed(1) + ' 万';
    return String(n);
  }
  if (n >= 1e9) return +(n / 1e9).toFixed(1) + 'B';
  if (n >= 1e6) return +(n / 1e6).toFixed(1) + 'M';
  if (n >= 1e4) return +(n / 1e3).toFixed(1) + 'k';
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
  if (!ts) return L('从未', 'never');
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return d.getMonth() + 1 + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
export const ST_LABEL = {
  ok: '',
  get dup() { return L('重复', 'Duplicate'); },
  get old() { return L('旧版本', 'Old version'); },
  get excl() { return L('中间件', 'Intermediate'); },
  get err() { return L('读不了', 'Unreadable'); },
};

export function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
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

export function showPathBox(p) {
  let box = document.getElementById('pathbox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pathbox';
    box.innerHTML = '<div class="pb-inner"><div class="pb-tip">' + L('浏览器不让复制，请手动选中复制：', 'Copying is blocked here; select and copy it yourself:') + '</div><textarea readonly></textarea><button type="button">' + L('关闭', 'Close') + '</button></div>';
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

