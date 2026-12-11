// Folder page: opened on a "*.assetlib.json" entry file. Scans the entry's folder for models (only
// what changed since last time), sorts out duplicates and old versions, fills stats and thumbnails,
// saves the index for the right-rail page, and previews any model in 3D.
import { space, call, CSS, createBrowser, loadLibs, loadAssets, loadThumbs, saveAssets, saveThumbs, saveLib, fmtBytes, fmtNum, fmtDims, fmtLen, fmtTime, goTalk, esc, ST_LABEL } from './shared.js';
import { isModel, extOf, makeFilter, classify, shortId } from './rules.js';
import { quickGlb, loadModel, objectStats, renderThumb, disposeObject, createViewer, MODES } from './three-kit.js';

document.head.insertAdjacentHTML('beforeend', '<style>' + CSS + PAGE_CSS() + '</style>');

function PAGE_CSS() {
  return `
  .pv-top { display: flex; gap: 6px; align-items: center; padding: 8px 10px; border-bottom: 1px solid var(--border, #e3e3e3); flex-wrap: wrap; }
  .pv-top .t { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pv-body { flex: 1; position: relative; min-height: 0; }
  .pv-stage { position: absolute; inset: 0; }
  .pv-stage canvas { display: block; width: 100%; height: 100%; touch-action: none; outline: none; }
  .pv-tools { position: absolute; top: 8px; right: 8px; display: flex; flex-direction: column; gap: 6px; align-items: flex-end; max-width: calc(100% - 16px); }
  .pv-tools .grp { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
  .pv-light { background: var(--card, var(--background, #fff)); border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 6px 8px; font-size: 12px; display: grid; grid-template-columns: auto 110px; gap: 2px 8px; align-items: center; }
  .pv-light[hidden] { display: none; }
  .pv-info { position: absolute; left: 8px; bottom: 8px; max-width: min(340px, calc(100% - 16px)); max-height: 55%; overflow: auto; background: var(--card, var(--background, #fff)); border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 6px 10px; font-size: 12px; opacity: .96; }
  .pv-info[hidden] { display: none; }
  .pv-info td:first-child { color: var(--muted-foreground, #666); padding-right: 10px; white-space: nowrap; vertical-align: top; }
  .pv-load { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); color: var(--muted-foreground, #666); text-align: center; width: min(300px, 80%); }
  .pv-load[hidden] { display: none; }
  .err { color: var(--destructive, #b93636); }
  `;
}

const meta = space.artifact.meta();
const app = document.createElement('div');
app.className = 'app';
document.body.appendChild(app);

const rescan = document.createElement('button');
rescan.type = 'button';
rescan.className = 'btn';
rescan.textContent = '重新扫描';
const browser = createBrowser({ mount: app, onOpen: openPreview, headExtra: rescan, emptyText: '正在扫描…' });

let lib = null;
let entry = null;
let assets = [];
let thumbs = new Map();
let scanning = false;

function show() {
  browser.setData(assets.map((a) => ({ a, lib })), thumbs, null);
}

async function readEntry() {
  const r = await call(() => space.artifact.text());
  let j;
  try { j = JSON.parse(r.text || '{}'); } catch (e) { throw new Error('入口文件不是有效的 JSON：' + e.message); }
  if (typeof j !== 'object' || !j) j = {};
  return j;
}

async function boot() {
  try {
    entry = await readEntry();
    const name = String(entry.name || meta.name.replace(/\.assetlib\.json$/i, '') || '素材库');
    const root = typeof entry.root === 'string' ? entry.root.trim() : '';
    const id = shortId(root || 'entry:' + meta.name + ':' + (meta.hash || ''));
    const libs = await loadLibs();
    lib = libs[id] || { id, a: 0, t: 0 };
    Object.assign(lib, { name, root, entry: meta.name });
    try { const info = await call(() => space.artifact.info()); if (info && info.docId) lib.docId = info.docId; } catch (_) { /* optional */ }
    browser.setTitle(name);
    assets = await loadAssets(lib);
    thumbs = await loadThumbs(lib);
    show();
    if (!root) browser.setStatus('提示：入口文件里没写 root（这个文件夹的完整路径），「去沟通」只能复制相对路径');
    await scan();
  } catch (e) {
    console.error(e);
    browser.setStatus('打不开素材库：' + (e.message || e));
  }
}

// ---------- scanning ----------

async function listAll(filter, onDir) {
  const files = [];
  const maxFiles = Number(entry.maxFiles) || 20000;
  const queue = [''];
  let dirs = 0;
  while (queue.length && files.length < maxFiles) {
    const d = queue.shift();
    let res;
    try { res = await call(() => space.artifact.list(d || '.')); } catch (_) { continue; }
    dirs++;
    onDir(dirs, files.length, queue.length);
    for (const e of res.entries || []) {
      const rel = d ? d + '/' + e.name : e.name;
      if (e.kind === 'dir') { if (filter.dir(e.name, rel)) queue.push(rel); }
      else if (isModel(e.name)) files.push({ r: rel, n: e.name, e: extOf(e.name), s: e.size, x: filter.file(e.name, rel) || undefined });
    }
  }
  return { files, dirs, cut: files.length >= maxFiles };
}

async function scan() {
  if (scanning) return;
  scanning = true;
  rescan.disabled = true;
  const t0 = Date.now();
  try {
    const filter = makeFilter(entry);
    browser.setStatus('正在扫描文件夹…', 0);
    const { files, dirs, cut } = await listAll(filter, (d, f, q) => browser.setStatus('正在扫描文件夹… 已看 ' + d + ' 个文件夹，找到 ' + f + ' 个模型', q ? d / (d + q) : 1));
    const old = new Map(assets.map((a) => [a.r, a]));
    const fresh = [];
    let changed = 0;
    for (const f of files) {
      const o = old.get(f.r);
      if (o && o.s === f.s && o.h) { o.x = f.x; fresh.push(o); continue; }
      changed++;
      fresh.push(f);
    }
    // Hash new and changed files (the host computes it); quick stats for GLB from its JSON chunk.
    const todo = fresh.filter((a) => !a.h);
    for (let i = 0; i < todo.length; i++) {
      const a = todo[i];
      browser.setStatus('正在读取新增或改动的文件 ' + (i + 1) + ' / ' + todo.length + '：' + a.n, (i + 1) / todo.length);
      try {
        const info = await call(() => space.artifact.at(a.r).info());
        a.h = String(info.hash || '').slice(0, 20);
        if (a.e === 'glb') Object.assign(a, await quickGlb(a.r));
        delete a.er;
      } catch (e) {
        a.er = String(e.message || e).slice(0, 120);
      }
      if (i % 50 === 49) { classify(fresh); assets = fresh; show(); }
    }
    classify(fresh);
    for (const a of fresh) if (a.er) a.st = 'err';
    assets = fresh;
    const shown = assets.filter((a) => a.st === 'ok').length;
    Object.assign(lib, { scannedAt: Date.now(), count: assets.length, shown, dirs });
    await saveAssets(lib, assets);
    await saveLib(lib);
    show();
    const hiddenN = assets.length - shown;
    browser.setStatus(`共 ${shown} 个素材（另有 ${hiddenN} 个重复、旧版本或排除的已隐藏）· 本次新增或改动 ${changed} 个 · ${dirs} 个文件夹 · 用时 ${Math.round((Date.now() - t0) / 1000)} 秒${cut ? ' · 文件太多，只收了前 ' + files.length + ' 个' : ''}`);
    await makeThumbs();
  } catch (e) {
    console.error(e);
    browser.setStatus('扫描出错：' + (e.message || e));
  } finally {
    scanning = false;
    rescan.disabled = false;
  }
}

// Thumbnails and full stats for shown models without one, smallest first, within the size limit.
async function makeThumbs() {
  const maxBytes = (Number(entry.thumbMaxMB) || 40) * 1048576;
  const todo = assets.filter((a) => a.st === 'ok' && a.h && !thumbs.has(a.h) && !a.nt && a.s <= maxBytes).sort((p, q) => p.s - q.s);
  if (!todo.length) return;
  const base = document.querySelector('.status') ? document.querySelector('.status').textContent : '';
  let done = 0, full = false, sinceSave = 0;
  for (const a of todo) {
    if (previewOpen) await waitPreviewClosed();
    browser.setStatus(base + ' · 正在生成缩略图 ' + (done + 1) + ' / ' + todo.length, (done + 1) / todo.length);
    let m = null;
    try {
      m = await loadModel(a.r, null, { textures: true });
      Object.assign(a, objectStats(m.object, m.animations));
      const url = await renderThumb(m.object);
      thumbs.set(a.h, url);
      browser.refreshThumb(a.h, url);
      sinceSave++;
    } catch (e) {
      a.nt = 1; // do not retry a model that will not load
      a.er = String(e.message || e).slice(0, 120);
    } finally {
      if (m) { disposeObject(m.object); m.revoke(); }
    }
    done++;
    if (sinceSave >= 15) {
      sinceSave = 0;
      if (!(await persistThumbs())) { full = true; break; }
    }
  }
  if (!full && !(await persistThumbs())) full = true;
  await saveAssets(lib, assets).catch(() => {});
  await saveLib(lib).catch(() => {});
  show();
  browser.setStatus(base + (full ? ' · 插件存储已满（5 MB），其余缩略图不再保存' : ' · 缩略图已生成'));
}

async function persistThumbs() {
  try { await saveThumbs(lib, thumbs); await saveLib(lib); return true; } catch (e) {
    if (e && e.code === 'too_large') return false;
    throw e;
  }
}

rescan.onclick = () => scan();
if (space.artifact.onChange) space.artifact.onChange(() => boot());

// ---------- preview ----------

let previewOpen = false;
let closeWaiters = [];
function waitPreviewClosed() { return new Promise((r) => closeWaiters.push(r)); }

const pv = document.createElement('div');
pv.className = 'detail';
pv.hidden = true;
pv.innerHTML = `
  <div class="pv-top">
    <button type="button" class="btn" id="pv-back">← 返回</button>
    <span class="t" id="pv-title"></span>
    <button type="button" class="btn primary" id="pv-talk" title="复制完整路径，粘到当前会话或频道的输入框">去沟通</button>
  </div>
  <div class="pv-body">
    <div class="pv-stage" id="pv-stage"></div>
    <div class="pv-tools">
      <div class="grp" id="pv-modes"></div>
      <div class="grp">
        <select id="pv-clip" class="btn" hidden></select>
        <button type="button" class="btn" id="pv-reset">重置视角</button>
        <button type="button" class="btn" id="pv-rot" aria-pressed="false">旋转</button>
        <button type="button" class="btn" id="pv-grid" aria-pressed="true">网格</button>
        <button type="button" class="btn" id="pv-lightbtn" aria-pressed="false">灯光</button>
        <button type="button" class="btn" id="pv-infobtn" aria-pressed="true">统计</button>
      </div>
      <div class="pv-light" id="pv-light" hidden>
        <label for="pv-li">亮度</label><input id="pv-li" type="range" min="0" max="5" step="0.1" value="1.6">
        <label for="pv-la">方向</label><input id="pv-la" type="range" min="0" max="360" step="5" value="35">
        <label for="pv-le">高度</label><input id="pv-le" type="range" min="5" max="90" step="5" value="50">
        <label for="pv-ev">环境光</label><input id="pv-ev" type="range" min="0" max="3" step="0.1" value="1">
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
q('pv-talk').onclick = () => current && goTalk(lib, current);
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

function infoTable(a, cell) {
  const rows = [
    ['路径', a.r],
    ['格式', a.e.toUpperCase() + ' · ' + fmtBytes(a.s)],
    ['三角面', fmtNum(a.tr)],
    ['顶点', fmtNum(a.ve)],
    ['网格 / 材质', (a.me ?? '—') + ' / ' + (a.ma ?? '—')],
    ['贴图', a.tx == null ? '—' : a.tx + (a.mt ? '（最大 ' + a.mt + 'px）' : '')],
    ['动画', a.an ?? '—'],
    ['尺寸 X×Y×Z', fmtDims(a.d)],
  ];
  if (cell) rows.push(['网格 1 格', fmtLen(cell)]);
  if (a.st && a.st !== 'ok') rows.push(['状态', ST_LABEL[a.st] + (a.of ? '（保留的是 ' + a.of + '）' : '') + (a.x ? '：' + a.x : '')]);
  if (a.er) rows.push(['问题', a.er]);
  return '<table>' + rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('') + '</table>';
}

async function openPreview(a) {
  current = a;
  previewOpen = true;
  pv.hidden = false;
  q('pv-title').textContent = a.n;
  q('pv-info').innerHTML = infoTable(a);
  if (!viewer) viewer = createViewer(q('pv-stage'));
  viewer.clear();
  const token = ++loadToken;
  const load = q('pv-load');
  load.hidden = false;
  load.className = 'pv-load';
  load.textContent = '正在读取 ' + a.n + '…';
  q('pv-clip').hidden = true;
  try {
    const m = await loadModel(a.r, (d, t) => { if (token === loadToken) load.textContent = '正在读取 ' + fmtBytes(d) + ' / ' + fmtBytes(t); });
    if (token !== loadToken) { disposeObject(m.object); m.revoke(); return; }
    Object.assign(a, objectStats(m.object, m.animations));
    const cell = viewer.show(m.object, m.animations);
    const mode = [...q('pv-modes').children].find((b) => b.getAttribute('aria-pressed') === 'true');
    viewer.setMode(mode ? mode.dataset.mode : 'tex');
    q('pv-info').innerHTML = infoTable(a, cell);
    const clip = q('pv-clip');
    if (m.animations.length) {
      clip.innerHTML = '<option value="-1">不播放动画</option>' + m.animations.map((c, i) => `<option value="${i}">${esc(c.name || '动画 ' + (i + 1))}</option>`).join('');
      clip.value = '0';
      clip.hidden = false;
      clip.onchange = () => viewer.animations(m.animations, Number(clip.value));
    }
    load.hidden = true;
    current._revoke = m.revoke;
  } catch (e) {
    if (token !== loadToken) return;
    console.error(e);
    load.className = 'pv-load err';
    load.textContent = '打不开这个模型：' + (e.message || e);
  }
}

function closePreview() {
  loadToken++;
  pv.hidden = true;
  previewOpen = false;
  if (viewer) viewer.clear();
  if (current && current._revoke) { current._revoke(); delete current._revoke; }
  const w = closeWaiters; closeWaiters = [];
  w.forEach((r) => r());
}

boot();
