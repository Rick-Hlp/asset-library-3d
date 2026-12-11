// The right-rail page: the whole 3D asset library beside the conversation. Lists what the local
// helper found in the folders from the settings, with search, filters, thumbnails and stats;
// previews any model in 3D; 「去沟通」 puts the model's path into the open conversation's composer.
import { space, call, CSS, fmtBytes, fmtNum, fmtDims, fmtLen, esc, copyText, toast, showPathBox, ST_LABEL, L } from './shared.js';
import { getLang } from './i18n.js';
import { request } from './bus.js';
import { setSource, loadModel, objectStats, renderThumb, disposeObject, createViewer, MODES } from './three-kit.js';
import { createSettings, loadCfg, FORM_CSS } from './settings-form.js';

const PAGE_CSS = `
.banner { margin: 8px 12px 0; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border, #ddd); background: color-mix(in srgb, var(--primary, #2a58c0) 7%, transparent); font-size: 12px; }
.banner code { font: 11.5px ui-monospace, monospace; word-break: break-all; }
.banner[hidden] { display: none; }
.thumb .ext { font-size: 16px; }
.card[draggable=true] { cursor: grab; }
.vsel { width: 100%; font-size: 11.5px; margin: 2px 0; padding: 1px 2px; border-radius: 5px; border: 1px solid var(--border, #d0d0d0); background: var(--background, #fff); }
.where { font-size: 11px; color: var(--muted-foreground, #6b6b6b); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drawer { position: fixed; inset: 0; z-index: 45; background: var(--background, #fff); overflow: auto; }
.drawer[hidden] { display: none; }
.drawer .dh { display: flex; align-items: center; gap: 6px; padding: 8px 12px; border-bottom: 1px solid var(--border, #e3e3e3); }
.drawer .dh b { flex: 1; }
.pv-top { display: flex; gap: 6px; align-items: center; padding: 8px 10px; border-bottom: 1px solid var(--border, #e3e3e3); flex-wrap: wrap; }
.pv-top .t { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pv-body { flex: 1; position: relative; min-height: 0; }
.pv-stage { position: absolute; inset: 0; }
.pv-stage canvas { display: block; width: 100%; height: 100%; touch-action: none; outline: none; }
.pv-tools { position: absolute; top: 8px; right: 8px; display: flex; flex-direction: column; gap: 6px; align-items: flex-end; max-width: calc(100% - 16px); }
.pv-tools .grp { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
.pv-light { background: var(--card, var(--background, #fff)); border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 6px 8px; font-size: 12px; display: grid; grid-template-columns: auto 110px; gap: 2px 8px; align-items: center; }
.pv-light[hidden] { display: none; }
.pv-info { position: absolute; left: 8px; bottom: 8px; max-width: min(360px, calc(100% - 16px)); max-height: 55%; overflow: auto; background: var(--card, var(--background, #fff)); border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 6px 10px; font-size: 12px; opacity: .96; }
.pv-info[hidden] { display: none; }
.pv-info td:first-child { color: var(--muted-foreground, #666); padding-right: 10px; white-space: nowrap; vertical-align: top; }
.pv-info td:last-child { word-break: break-all; }
.pv-load { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); color: var(--muted-foreground, #666); text-align: center; width: min(300px, 80%); }
.pv-load[hidden] { display: none; }
.err { color: var(--destructive, #b93636); }
`;
document.head.insertAdjacentHTML('beforeend', '<style>' + CSS + PAGE_CSS + FORM_CSS + '</style>');

// ---------- the helper as the source of model bytes ----------

setSource({
  async readAll(p, onProgress) {
    const r = await request('file', { p }, { onProgress, timeout: 8000 });
    const b = r.bytes;
    return b.byteOffset === 0 && b.byteLength === b.buffer.byteLength ? b.buffer : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  },
  list: (d) => request('list', { d }, { timeout: 8000 }),
});

// ---------- layout ----------

const app = document.createElement('div');
app.className = 'app';
app.innerHTML = `
  <div class="head">
    <div class="row"><h1 id="title">${L('3D 素材库', '3D Asset Library')}</h1>
      <button type="button" class="btn" id="langbtn" title="${L('切换界面语言（Switch to English）', 'Switch language (切换到中文)')}">${L('EN', '中文')}</button>
      <button type="button" class="btn" id="refresh" title="${L('重新扫描（每次打开都会自动增量扫描）', 'Scan again (every open already scans what changed)')}">${L('刷新', 'Refresh')}</button>
      <button type="button" class="btn" id="gear" title="${L('设置素材文件夹', 'Choose the asset folders')}">${L('设置', 'Settings')}</button></div>
    <div class="status muted" id="status">${L('正在连接本机助手…', 'Connecting to the local helper…')}</div>
    <div class="bar" id="bar" hidden><i></i></div>
    <div class="row">
      <input type="search" id="q" placeholder="${L('搜索名称或路径', 'Search names or paths')}">
      <select id="lib" title="${L('文件夹', 'Folder')}" hidden></select>
      <select id="fmt" title="${L('格式', 'Format')}"><option value="">${L('全部格式', 'All formats')}</option><option value="glb">GLB</option><option value="gltf">glTF</option><option value="fbx">FBX</option><option value="obj">OBJ</option></select>
      <select id="sort" title="${L('排序', 'Sort')}"><option value="name">${L('按名称', 'By name')}</option><option value="tris">${L('按面数', 'By triangles')}</option><option value="size">${L('按大小', 'By size')}</option><option value="time">${L('按修改时间', 'By date')}</option></select>
      <button type="button" class="btn" id="hid" aria-pressed="false" title="${L('显示被藏起来的文件', 'Show the hidden files')}">${L('已隐藏', 'Hidden')}</button>
    </div>
  </div>
  <div class="banner" id="banner" hidden></div>
  <div class="grid" id="grid"></div>`;
document.body.appendChild(app);
const $ = (id) => document.getElementById(id);
const grid = $('grid');

let cfg = null;
let defaults = null;
let index = { libs: [], assets: [] };
let byId = new Map();
let groupsOf = new Map(); // variant group id -> shown assets, most faces first
const picked = new Map(); // group id -> the variant id chosen on its card

function buildGroups() {
  groupsOf = new Map();
  for (const a of index.assets) {
    if (a.st && a.st !== 'ok') continue;
    const g = a.g || a.id;
    const list = groupsOf.get(g);
    if (list) list.push(a); else groupsOf.set(g, [a]);
  }
  for (const list of groupsOf.values()) list.sort((x, y) => (y.tr || 0) - (x.tr || 0) || (y.m || 0) - (x.m || 0) || (x.n < y.n ? -1 : 1));
}
const variantsOf = (a) => (a.st && a.st !== 'ok' ? [a] : groupsOf.get(a.g || a.id) || [a]);
function variantLabel(v, list) {
  const faces = v.tr === 0 && v.an ? L('只有动画', 'animation only') : v.tr != null ? fmtNum(v.tr) + L(' 面', ' tris') : v.e.toUpperCase();
  const i = list.indexOf(v);
  const mark = i === 0 && list.length > 1 && (list[1].tr || 0) < (v.tr || 0) ? L('（最高）', ' (highest)') : i === list.length - 1 && list.length > 1 && (list[i - 1].tr || 0) > (v.tr || 0) && v.tr ? L('（最低）', ' (lowest)') : '';
  return faces + mark + ' · ' + v.n;
}
const thumbs = new Map(); // content hash -> data URL
let helperOk = false;

function setStatus(text, frac) {
  $('status').textContent = text || '';
  $('bar').hidden = frac == null;
  if (frac != null) $('bar').firstElementChild.style.width = Math.round(frac * 100) + '%';
}

function banner(html) {
  $('banner').innerHTML = html || '';
  $('banner').hidden = !html;
}

// The one line that installs the helper from the plugin's installed copy (Mira keeps it under
// ~/.mirasim/plugins/cache/<market>/asset-library-3d/<version>/), with Mira's own runtime.
export const INSTALL_CMD = {
  mac: 'ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$(ls -td ~/.mirasim/plugins/cache/*/asset-library-3d/*/ | head -1)helper/install.mjs"',
  win: '$p=(Get-ChildItem "$env:USERPROFILE\\.mirasim\\plugins\\cache\\*\\asset-library-3d\\*" -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; $env:ELECTRON_RUN_AS_NODE=1; & "$env:LOCALAPPDATA\\Programs\\Mira\\Mira.exe" "$p\\helper\\install.mjs"',
};
const isWin = /win/i.test(navigator.platform || '') || /Windows/i.test(navigator.userAgent || '');
const HELPER_HOWTO = () => L(`<b>还差一步：装「本机助手」</b>（只需一次，之后开机自动运行）
  <div style="margin-top:4px">任选一种：</div>
  <div style="margin-top:4px">① 对 Mira 里的智能体说「<b>帮我装 3D 素材库的本机助手</b>」，它会照插件附带的说明代装。</div>
  <div style="margin-top:4px">② 自己装：打开${isWin ? ' PowerShell' : '「终端」'}，粘贴这一行回车：</div>`, `<b>One more step: install the local helper</b> (once; it then starts at login)
  <div style="margin-top:4px">Either:</div>
  <div style="margin-top:4px">① Ask an agent in Mira: “<b>install the 3D Asset Library local helper</b>” — the skill that ships with the plugin tells it how.</div>
  <div style="margin-top:4px">② Do it yourself: open ${isWin ? 'PowerShell' : 'Terminal'}, paste this line and press Enter:</div>`) + `
  <pre style="white-space:pre-wrap;word-break:break-all;margin:4px 0;padding:6px 8px;border-radius:6px;background:color-mix(in srgb,var(--foreground,#000) 7%,transparent);font:11.5px ui-monospace,Menlo,monospace">${esc(isWin ? INSTALL_CMD.win : INSTALL_CMD.mac)}</pre>
  <div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn primary" id="copycmd">${L('复制命令', 'Copy command')}</button><button type="button" class="btn" id="retry">${L('装好了，再试一次', 'Installed — try again')}</button></div>
  <div class="muted" style="margin-top:6px;font-size:11.5px;line-height:1.5">${L('为什么要它：Mira 插件运行在沙盒里，而素材在你电脑的磁盘上——插件既读不到本机文件，也不能往输入框里放标签，只能靠这个小服务来做。它只在本机运行、只读你在设置里列出的文件夹，不改任何文件；源码随插件公开（<code>helper/</code> 目录），可以自己查看。Mira 官方开放对应接口后会去掉它。', 'Why it is needed: Mira plugins run in a sandbox while your assets sit on your disk, so the plugin can neither read local files nor put tags into the composer. This small service does both. It runs on this computer only, reads only the folders listed in the settings and changes no file; its source ships with the plugin (the <code>helper/</code> folder) for you to read. It goes away once Mira opens matching interfaces to plugins.')}</div>`;

// ---------- the list ----------

const SORTS = {
  name: (p, q) => (p.n < q.n ? -1 : p.n > q.n ? 1 : 0),
  tris: (p, q) => (q.tr || 0) - (p.tr || 0),
  size: (p, q) => (q.s || 0) - (p.s || 0),
  time: (p, q) => (q.m || 0) - (p.m || 0),
};
let view = [];
let shown = 0;
const PAGE = 60;
const more = document.createElement('div');
more.className = 'more';
const moreIo = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) renderMore(); }, { root: grid, rootMargin: '400px' });
const cardIo = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) { cardIo.unobserve(e.target); wantThumb(byId.get(e.target.dataset.id)); }
}, { root: grid, rootMargin: '200px' });

function libName(a) {
  const l = index.libs[a.L];
  return l ? l.name : '';
}

function reason(a) {
  if (!a.st || a.st === 'ok') return '';
  if (a.st === 'dup') return L('重复：和「' + ((byId.get(a.of) || {}).n || '另一个文件') + '」内容一样', 'Duplicate: same bytes as “' + ((byId.get(a.of) || {}).n || 'another file') + '”');
  if (a.st === 'old') return L('旧版本：保留的是「' + ((byId.get(a.of) || {}).r || '新版本') + '」', 'Old version: kept “' + ((byId.get(a.of) || {}).r || 'the newer one') + '”');
  return a.x || ST_LABEL[a.st] || a.st;
}

function cardStats(a) {
  const s = [a.e.toUpperCase()];
  if (a.tr === 0 && a.an) s.push(L('只有动画', 'animation only'));
  else if (a.tr != null) s.push(fmtNum(a.tr) + L(' 面', ' tris'));
  if (a.d) s.push(fmtLen(Math.max(...a.d)));
  s.push(fmtBytes(a.s));
  return s.join(' · ');
}

function card(first) {
  const list = variantsOf(first);
  const g = first.g || first.id;
  const a = (picked.has(g) && byId.get(picked.get(g))) || first;
  const el = document.createElement('div');
  el.className = 'card' + (a.st && a.st !== 'ok' ? ' dim' : '');
  el.dataset.id = a.id;
  if (a.h) el.dataset.h = a.h;
  el.draggable = true;
  const th = thumbs.get(a.h);
  const tag = a.st && a.st !== 'ok' ? ST_LABEL[a.st] : list.length > 1 ? list.length + L(' 个版本', ' versions') : '';
  const dir = a.r.includes('/') ? a.r.slice(0, a.r.lastIndexOf('/')) : '';
  el.innerHTML = `
    <div class="thumb" title="${L('点开 3D 预览', 'Open the 3D preview')}">${th ? `<img alt="" src="${th}">` : `<span class="ext">${esc(a.e.toUpperCase())}</span>`}${tag ? `<span class="tag" title="${esc(a.st && a.st !== 'ok' ? reason(a) : L('名字相近的几份文件（比如高面和减面），都保留着，下面切换', 'Files with related names (such as high and low poly), all kept; switch below'))}">${esc(tag)}</span>` : ''}</div>
    <div class="info">
      <div class="name" title="${esc(a.n)}">${esc(a.n)}</div>
      ${list.length > 1 ? `<select class="vsel" title="${L('切换这一组里的版本：都保留着，按面数从高到低', 'Switch between the versions of this asset: all kept, most triangles first')}">${list.map((v) => `<option value="${esc(v.id)}"${v === a ? ' selected' : ''}>${esc(variantLabel(v, list))}</option>`).join('')}</select>` : ''}
      <div class="meta" data-stats>${esc(cardStats(a))}</div>
      <div class="where" title="${esc(a.dp)}">${esc(libName(a) + (dir ? ' / ' + dir : ''))}</div>
      <div class="acts"><button type="button" class="btn primary" data-act="talk" title="${L('把这个模型作为标签放进左边当前会话的输入框，不发送', 'Put this model as a tag into the composer of the conversation on the left, without sending')}">${L('去沟通', 'Talk')}</button><button type="button" class="btn" data-act="open">${L('预览', 'Preview')}</button></div>
    </div>`;
  el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', a.dp); e.dataTransfer.effectAllowed = 'copy'; });
  el.querySelector('[data-act="talk"]').onclick = (e) => goTalk(a, e.currentTarget);
  el.querySelector('[data-act="open"]').onclick = () => preview(a);
  el.querySelector('.thumb').onclick = () => preview(a);
  const sel = el.querySelector('.vsel');
  if (sel) {
    sel.onclick = (e) => e.stopPropagation();
    sel.onchange = () => { picked.set(g, sel.value); const next = card(first); cardIo.unobserve(el); el.replaceWith(next); };
  }
  cardIo.observe(el);
  return el;
}

function renderMore() {
  const end = Math.min(view.length, shown + PAGE);
  const frag = document.createDocumentFragment();
  for (let i = shown; i < end; i++) frag.appendChild(card(view[i]));
  grid.insertBefore(frag, more);
  shown = end;
  if (shown >= view.length) moreIo.unobserve(more);
}

function apply() {
  const q = $('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const fmt = $('fmt').value;
  const lib = $('lib').value;
  const hid = $('hid').getAttribute('aria-pressed') === 'true';
  const sort = SORTS[$('sort').value] || SORTS.name;
  const hiddenN = index.assets.filter((a) => a.st && a.st !== 'ok').length;
  $('hid').textContent = L('已隐藏 ', 'Hidden ') + hiddenN;
  // One card per variant group (its first, most-faces variant stands for it); hidden files, when
  // shown, are cards of their own.
  const match = (a) => (!fmt || a.e === fmt) && (lib === '' || String(a.L) === lib) &&
    (!q.length || q.every((w) => (a.n + ' ' + a.r + ' ' + libName(a)).toLowerCase().includes(w)));
  view = [];
  for (const list of groupsOf.values()) if (list.some(match)) view.push(list[0]);
  if (hid) for (const a of index.assets) if (a.st && a.st !== 'ok' && match(a)) view.push(a);
  view.sort(sort);
  grid.innerHTML = '';
  grid.appendChild(more);
  shown = 0;
  if (!view.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = index.assets.length ? L('没有符合条件的素材', 'No asset matches') : helperOk ? L('这些文件夹里还没有 GLB / glTF / FBX / OBJ 模型', 'These folders hold no GLB / glTF / FBX / OBJ model yet') : '';
    grid.insertBefore(e, more);
    return;
  }
  renderMore();
  moreIo.observe(more);
}
for (const id of ['q', 'fmt', 'sort', 'lib']) $(id).addEventListener('input', apply);
$('hid').onclick = (e) => { const b = e.currentTarget; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); apply(); };

function updateCard(a) {
  for (const el of grid.querySelectorAll('.card[data-h="' + a.h + '"]')) {
    const url = thumbs.get(a.h);
    const ext = el.querySelector('.thumb .ext');
    if (url && ext) { const img = document.createElement('img'); img.alt = ''; img.src = url; ext.replaceWith(img); }
    const st = el.querySelector('[data-stats]');
    const x = byId.get(el.dataset.id);
    if (st && x) st.textContent = cardStats(x);
  }
}

// ---------- thumbnails: ask the helper for stored ones, render missing ones in the page ----------

const thumbAsk = new Set();
let thumbTimer = 0;

function wantThumb(a) {
  if (!a || !a.h || thumbs.has(a.h)) return;
  thumbAsk.add(a.h);
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(fetchThumbs, 200);
}
// Thumbnails the helper did not have yet are rendered by the preview tab at disk speed; look again.
setInterval(() => {
  if (document.visibilityState === 'hidden' || !helperOk) return;
  for (const el of grid.querySelectorAll('.card .thumb .ext')) { const c = el.closest('.card'); if (c && c.dataset.h) thumbAsk.add(c.dataset.h); }
  if (thumbAsk.size) fetchThumbs();
}, 5000);

async function fetchThumbs() {
  const hs = [...thumbAsk].slice(0, 60);
  for (const h of hs) thumbAsk.delete(h);
  if (!hs.length) return;
  try {
    const got = await request('thumbs', { hs });
    for (const [h, url] of Object.entries(got)) {
      thumbs.set(h, url);
      for (const a of index.assets) if (a.h === h) { updateCard(a); break; }
    }
  } catch (_) { /* thumbnails are optional */ }
  if (thumbAsk.size) fetchThumbs();
}

let previewOpen = false;
// Stats measured from the loaded model fill what the quick scan could not read (FBX, Draco sizes).
function fill(a, st) {
  const out = {};
  for (const [k, v] of Object.entries(st)) if (a[k] == null || k === 'mt' || k === 'tx') out[k] = v;
  return out;
}

// ---------- 去沟通 ----------

async function goTalk(a, btn) {
  if (btn) btn.disabled = true;
  try {
    const r = await request('talk', { id: a.id }, { timeout: 5000, work: 30000 });
    if (r && r.ok) { toast(L('已把「' + a.n + '」作为标签放进左边的输入框，补充几句再发送', '“' + a.n + '” is in the composer on the left as a tag; add a few words and send')); return; }
    const copied = await copyText(a.dp);
    toast(copied ? L('没找到左边打开的会话输入框；路径已复制，到输入框里粘贴', 'No open conversation composer found; the path is copied, paste it there') : L('没找到左边打开的会话输入框', 'No open conversation composer found'));
    if (!copied) showPathBox(a.dp);
  } catch (e) {
    const copied = await copyText(a.dp);
    toast((e.message || L('本机助手没应答', 'The local helper is not answering')) + (copied ? L('；路径已复制，到输入框里粘贴', '; the path is copied, paste it into the composer') : ''));
    if (!copied) showPathBox(a.dp);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// 预览: the full-speed viewer in Mira's browser tab (the helper serves it from the disk); the slow
// in-panel viewer stays as the fallback when that cannot open.
async function preview(a) {
  try {
    await request('open', { id: a.id }, { timeout: 5000, work: 15000 });
    toast(L('在旁边的浏览器标签里打开了「' + a.n + '」', 'Opened “' + a.n + '” in the browser tab beside you'));
  } catch (e) {
    console.warn('open in browser tab failed', e);
    openPreview(a);
  }
}

// ---------- scanning ----------

let scanning = false;
async function scan() {
  if (scanning || !cfg) return;
  scanning = true;
  $('refresh').disabled = true;
  const t0 = Date.now();
  setStatus(L('正在扫描 ', 'Scanning ') + cfg.folders.filter((f) => f.on !== false).length + L(' 个文件夹…', ' folders…'), null);
  try {
    const res = await request('index', { cfg }, { timeout: 8000, work: 600000, onProgress: (d, t, text) => text && setStatus(L('正在扫描… ', 'Scanning… ') + text) });
    index = res;
    byId = new Map(res.assets.map((a) => [a.id, a]));
    buildGroups();
    const libSel = $('lib');
    const keep = libSel.value;
    libSel.innerHTML = '<option value="">' + L('全部文件夹', 'All folders') + '</option>' + res.libs.map((l) => `<option value="${l.i}">${esc(l.name)}</option>`).join('');
    libSel.value = keep;
    libSel.hidden = res.libs.length < 2;
    const ok = res.assets.filter((a) => a.st === 'ok').length;
    const bad = res.libs.filter((l) => l.err);
    const multi = [...groupsOf.values()].filter((l) => l.length > 1).length;
    const hiddenN = res.assets.length - ok;
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    setStatus(L('共 ' + groupsOf.size + ' 个素材、' + ok + ' 个文件' + (multi ? '（' + multi + ' 个素材有多个版本，卡片上切换）' : '') +
      (hiddenN ? '，另有 ' + hiddenN + ' 个' + (cfg && cfg.nameRules ? '重复或按名字规则' : '内容完全相同的副本') + '已隐藏' : '') +
      ' · 扫描 ' + secs + ' 秒，' + (res.changed ? '新增或改动 ' + res.changed + ' 个' : '没有变化') + (res.cut ? ' · 文件太多，只收了前 30000 个' : ''),
      groupsOf.size + ' assets, ' + ok + ' files' + (multi ? ' (' + multi + ' assets have several versions, switch on the card)' : '') +
      (hiddenN ? '; ' + hiddenN + (cfg && cfg.nameRules ? ' copies or name-rule matches' : ' byte-identical copies') + ' hidden' : '') +
      ' · scanned in ' + secs + ' s, ' + (res.changed ? res.changed + ' new or changed' : 'nothing changed') + (res.cut ? ' · too many files, only the first 30000 kept' : '')));
    banner(bad.length ? bad.map((l) => esc(l.name) + '：' + esc(l.err) + '（<code>' + esc(l.path) + '</code>）').join('<br>') : '');
    apply();
  } catch (e) {
    setStatus(L('扫描没完成：', 'The scan did not finish: ') + (e.message || e));
    if (e.code === 'no_helper') { helperOk = false; showHelperMissing(); }
  } finally {
    scanning = false;
    $('refresh').disabled = false;
  }
}

function showHelperMissing() {
  banner(HELPER_HOWTO());
  setStatus('');
  const b = document.getElementById('retry');
  if (b) b.onclick = () => boot();
  const c = document.getElementById('copycmd');
  if (c) c.onclick = async () => {
    const cmd = isWin ? INSTALL_CMD.win : INSTALL_CMD.mac;
    if (await copyText(cmd)) toast(L('已复制，粘到' + (isWin ? ' PowerShell' : '终端') + '里回车', 'Copied — paste it into ' + (isWin ? 'PowerShell' : 'Terminal') + ' and press Enter')); else showPathBox(cmd);
  };
}

// ---------- settings ----------

const drawer = document.createElement('div');
drawer.className = 'drawer';
drawer.hidden = true;
document.body.appendChild(drawer);
function openSettings() {
  drawer.hidden = false;
  drawer.innerHTML = '<div class="dh"><b>' + L('设置', 'Settings') + '</b><button type="button" class="btn" id="dclose">' + L('关闭', 'Close') + '</button></div><div id="dform"></div>';
  drawer.querySelector('#dclose').onclick = () => { drawer.hidden = true; };
  createSettings({
    mount: drawer.querySelector('#dform'),
    cfg: cfg || { folders: [] },
    libs: index.libs,
    onCancel: () => { drawer.hidden = true; },
    onSave: async (saved) => {
      cfg = saved;
      drawer.hidden = true;
      if ((saved.lang || 'auto') !== langPref) { await setLangPref(saved.lang || 'auto'); return; }
      scan();
    },
  });
}
$('gear').onclick = openSettings;
$('refresh').onclick = () => scan();

// ---------- preview ----------

const pv = document.createElement('div');
pv.className = 'detail';
pv.hidden = true;
pv.innerHTML = `
  <div class="pv-top">
    <button type="button" class="btn" id="pv-back">${L('← 返回', '← Back')}</button>
    <span class="t" id="pv-title"></span>
    <button type="button" class="btn primary" id="pv-talk" title="${L('把这个模型作为标签放进左边当前会话的输入框，不发送', 'Put this model as a tag into the composer on the left, without sending')}">${L('去沟通', 'Talk')}</button>
  </div>
  <div class="pv-body">
    <div class="pv-stage" id="pv-stage"></div>
    <div class="pv-tools">
      <div class="grp" id="pv-modes"></div>
      <div class="grp">
        <select id="pv-clip" class="btn" hidden></select>
        <button type="button" class="btn" id="pv-reset">${L('重置视角', 'Reset view')}</button>
        <button type="button" class="btn" id="pv-rot" aria-pressed="false">${L('自动旋转', 'Auto-rotate')}</button>
        <button type="button" class="btn" id="pv-grid" aria-pressed="true">${L('网格', 'Grid')}</button>
        <button type="button" class="btn" id="pv-lightbtn" aria-pressed="false">${L('灯光', 'Lights')}</button>
        <button type="button" class="btn" id="pv-infobtn" aria-pressed="true">${L('信息', 'Info')}</button>
      </div>
      <div class="pv-light" id="pv-light" hidden>
        <label for="pv-li">${L('亮度', 'Intensity')}</label><input id="pv-li" type="range" min="0" max="5" step="0.1" value="1.6">
        <label for="pv-la">${L('方向', 'Direction')}</label><input id="pv-la" type="range" min="0" max="360" step="5" value="35">
        <label for="pv-le">${L('高度', 'Height')}</label><input id="pv-le" type="range" min="5" max="90" step="5" value="50">
        <label for="pv-ev">${L('环境光', 'Ambient')}</label><input id="pv-ev" type="range" min="0" max="3" step="0.1" value="1">
      </div>
    </div>
    <div class="pv-info" id="pv-info"></div>
    <div class="pv-load" id="pv-load"></div>
  </div>`;
document.body.appendChild(pv);
const q = (id) => pv.querySelector('#' + id);
let viewer = null;
let current = null;
let loadToken = 0;

for (const m of MODES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn';
  b.dataset.mode = m.id;
  b.textContent = m.label;
  b.setAttribute('aria-pressed', String(m.id === 'tex'));
  b.onclick = () => {
    for (const x of q('pv-modes').children) x.setAttribute('aria-pressed', String(x === b));
    if (viewer) viewer.setMode(m.id);
  };
  q('pv-modes').appendChild(b);
}
const press = (b) => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); return on; };
q('pv-back').onclick = closePreview;
q('pv-talk').onclick = (e) => current && goTalk(current, e.currentTarget);
q('pv-reset').onclick = () => viewer && viewer.reset();
q('pv-rot').onclick = (e) => viewer && viewer.setAutoRotate(press(e.currentTarget));
q('pv-grid').onclick = (e) => viewer && viewer.setGrid(press(e.currentTarget));
q('pv-lightbtn').onclick = (e) => { q('pv-light').hidden = !press(e.currentTarget); };
q('pv-infobtn').onclick = (e) => { q('pv-info').hidden = !press(e.currentTarget); };
q('pv-li').oninput = (e) => viewer && viewer.setLight({ intensity: +e.target.value });
q('pv-la').oninput = (e) => viewer && viewer.setLight({ azimuth: +e.target.value });
q('pv-le').oninput = (e) => viewer && viewer.setLight({ elevation: +e.target.value });
q('pv-ev').oninput = (e) => viewer && viewer.setLight({ env: +e.target.value });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && previewOpen) closePreview(); });

function maps(object) {
  let normal = 0, color = 0;
  object.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material || [])) { if (m.normalMap) normal++; if (m.map) color++; }
  });
  return { normal, color };
}

function infoTable(a, cell, mp) {
  const rows = [
    [L('路径', 'Path'), a.dp],
    [L('文件夹', 'Folder'), libName(a)],
    [L('格式', 'Format'), a.e.toUpperCase() + ' · ' + fmtBytes(a.s)],
    [L('三角面', 'Triangles'), fmtNum(a.tr)],
    [L('顶点', 'Vertices'), fmtNum(a.ve)],
    [L('网格 / 材质', 'Meshes / materials'), (a.me ?? '—') + ' / ' + (a.ma ?? '—')],
    [L('贴图', 'Textures'), a.tx == null ? '—' : a.tx + (a.mt ? L('（最大 ', ' (largest ') + a.mt + L('px）', 'px)') : '')],
  ];
  if (mp) rows.push([L('用上的贴图', 'Maps in use'), (mp.color ? L('颜色贴图 ', 'colour ') + mp.color + L(' 处', '') : L('无颜色贴图', 'no colour map')) + ' · ' + (mp.normal ? L('法线贴图 ', 'normal ') + mp.normal + L(' 处', '') : L('无法线贴图', 'no normal map'))]);
  rows.push([L('动画', 'Animations'), a.an ?? '—'], [L('尺寸 X×Y×Z', 'Size X×Y×Z'), fmtDims(a.d)]);
  if (cell) rows.push([L('网格 1 格', 'Grid cell'), fmtLen(cell)]);
  if (a.st && a.st !== 'ok') rows.push([L('为什么隐藏', 'Why hidden'), reason(a)]);
  return '<table>' + rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('') + '</table>';
}

async function openPreview(a) {
  current = a;
  previewOpen = true;
  pv.hidden = false;
  q('pv-title').textContent = a.n;
  q('pv-title').title = a.dp;
  q('pv-info').innerHTML = infoTable(a);
  if (!viewer) viewer = createViewer(q('pv-stage'));
  viewer.clear();
  const token = ++loadToken;
  const load = q('pv-load');
  load.hidden = false;
  load.className = 'pv-load';
  load.textContent = L('正在读取 ', 'Reading ') + a.n + '…';
  q('pv-clip').hidden = true;
  try {
    const m = await loadModel(a.p, (d, t) => { if (token === loadToken && t) load.textContent = L('正在读取 ', 'Reading ') + fmtBytes(d) + ' / ' + fmtBytes(t); });
    if (token !== loadToken) { disposeObject(m.object); m.revoke(); return; }
    load.textContent = L('正在显示…', 'Drawing…');
    const st = objectStats(m.object, m.animations);
    Object.assign(a, fill(a, st));
    const cell = viewer.show(m.object, m.animations);
    const mode = [...q('pv-modes').children].find((b) => b.getAttribute('aria-pressed') === 'true');
    viewer.setMode(mode ? mode.dataset.mode : 'tex');
    q('pv-info').innerHTML = infoTable(a, cell, maps(m.object));
    const clip = q('pv-clip');
    if (m.animations.length) {
      clip.innerHTML = '<option value="-1">' + L('不播放动画', 'No animation') + '</option>' + m.animations.map((c, i) => `<option value="${i}">${esc(c.name || L('动画 ', 'Animation ') + (i + 1))}</option>`).join('');
      clip.value = '0';
      clip.hidden = false;
      clip.onchange = () => viewer.animations(m.animations, Number(clip.value));
    }
    load.hidden = true;
    current._revoke = m.revoke;
    updateCard(a);
    if (!thumbs.has(a.h) && a.h) {
      try {
        const url = await renderThumb(m.object, 192);
        thumbs.set(a.h, url);
        updateCard(a);
        request('putThumb', { h: a.h, url, stats: st }).catch(() => {});
      } catch (_) { /* optional */ }
    }
  } catch (e) {
    if (token !== loadToken) return;
    console.error(e);
    load.className = 'pv-load err';
    load.textContent = L('打不开这个模型：', 'Cannot open this model: ') + (e.message || e);
  }
}

function closePreview() {
  loadToken++;
  pv.hidden = true;
  previewOpen = false;
  if (viewer) viewer.clear();
  if (current && current._revoke) { current._revoke(); delete current._revoke; }
}

// ---------- start ----------

async function boot() {
  banner('');
  setStatus(L('正在连接本机助手…', 'Connecting to the local helper…'));
  try {
    const ping = firstPing || (await request('ping', {}, { timeout: 6000 }));
    firstPing = null;
    helperOk = true;
    defaults = ping.defaults;
  } catch (e) {
    helperOk = false;
    showHelperMissing();
    apply();
    return;
  }
  cfg = await loadCfg(defaults);
  if (!cfg.folders.length) {
    setStatus(L('还没设置素材文件夹', 'No asset folder set yet'));
    apply();
    openSettings();
    return;
  }
  await scan();
}

// ---------- language: Mira's own (the helper reads it) unless the person picked one ----------

let firstPing = window.__ASSET_PING__ || null;
let langPref = (firstPing && firstPing.langPref) || 'auto';
async function setLangPref(pref) {
  try { await request('setLang', { pref }, { timeout: 5000 }); } catch (_) { /* without the helper: this page only */ }
  try { sessionStorage.setItem('asset-lib-lang', pref); } catch (_) { /* sandbox */ }
  location.reload();
}
$('langbtn').onclick = () => setLangPref(getLang() === 'en' ? 'zh' : 'en');

// Keeps the helper answering quickly while this page is open (it slows down when nobody asks).
setInterval(() => { if (helperOk && document.visibilityState !== 'hidden') request('ping', {}, { timeout: 6000 }).catch(() => {}); }, 120000);
boot();
