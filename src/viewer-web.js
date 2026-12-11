// The full-speed 3D preview, opened in Mira's own browser tab beside the conversation. Served by the
// local helper (helper/web.mjs), so model bytes come straight off the disk instead of through the
// plugin sandbox's rate-limited storage.
import { CSS, fmtBytes, fmtNum, fmtDims, fmtLen, esc, L } from './shared.js';
import { qaFacts, assetHints, qaRequest } from './qa.js';
import { setSource, loadModel, objectStats, renderThumb, disposeObject, createViewer, MODES, BACKGROUNDS, VIEWS, DEFAULT_LOOK } from './three-kit.js';

const BASE = location.pathname.replace(/\/[^/]*$/, '/'); // /v/<token>/
const api = (p) => BASE + p;
async function getJson(p) { const r = await fetch(api(p)); if (!r.ok) throw new Error((await r.text()) || r.statusText); return r.json(); }
async function postJson(p, body) {
  const r = await fetch(api(p), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(t || r.statusText);
  return t ? JSON.parse(t) : null;
}

setSource({
  async readAll(p, onProgress) {
    const r = await fetch(api('file?p=' + encodeURIComponent(p)));
    if (!r.ok) throw new Error((await r.text()) || L('读不了这个文件', 'Cannot read this file'));
    const total = Number(r.headers.get('content-length')) || 0;
    if (!onProgress || !r.body || !total) return r.arrayBuffer();
    const out = new Uint8Array(total);
    const rd = r.body.getReader();
    let off = 0;
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      out.set(value, off);
      off += value.length;
      onProgress(off, total);
    }
    return out.buffer;
  },
  list: (d) => getJson('list?d=' + encodeURIComponent(d)),
});

// Outside Mira's plugin frame there are no theme variables: follow the system's light / dark.
const THEME = `:root { --background:#ffffff; --foreground:#1a1c1f; --card:#ffffff; --border:#dcdde0; --muted-foreground:#6b6e74; --primary:#2a58c0; --primary-foreground:#fff; --destructive:#b93636; }
@media (prefers-color-scheme: dark) { :root { --background:#1b1b1b; --foreground:#ecebe7; --card:#252525; --border:#3a3a3a; --muted-foreground:#9c9b97; --primary:#faf9f5; --primary-foreground:#1b1b1b; --destructive:#ff9991; } }`;
document.head.insertAdjacentHTML('beforeend', '<style>' + THEME + CSS + `
html, body { height: 100%; overflow: hidden; }
body { display: flex; flex-direction: column; }
.top { display: flex; gap: 6px; align-items: center; padding: 8px 10px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.top .t { flex: 1; min-width: 120px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.top .t small { font-weight: 400; color: var(--muted-foreground); margin-left: 6px; }
.body { flex: 1; position: relative; min-height: 0; }
#stage { position: absolute; inset: 0; }
#stage canvas { display: block; width: 100%; height: 100%; touch-action: none; outline: none; }
.side { position: absolute; top: 8px; right: 8px; width: 236px; max-height: calc(100% - 16px); overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.side[hidden] { display: none; }
.box { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; font-size: 12px; opacity: .97; }
.box h3 { margin: 0 0 6px; font-size: 12px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
.box h3 span { flex: 1; }
.row { display: flex; gap: 4px; flex-wrap: wrap; }
.row .btn { padding: 2px 7px; }
.sl { display: grid; grid-template-columns: 48px 1fr 34px; gap: 6px; align-items: center; margin-top: 4px; }
.sl input { width: 100%; }
.sl output { text-align: right; color: var(--muted-foreground); font-variant-numeric: tabular-nums; }
.dial { display: block; margin: 2px auto 0; touch-action: none; cursor: grab; }
.dial:active { cursor: grabbing; }
.hint { color: var(--muted-foreground); font-size: 11px; line-height: 1.4; }
.info { position: absolute; left: 8px; bottom: 8px; max-width: min(380px, calc(100% - 260px)); max-height: 55%; overflow: auto; }
.info[hidden] { display: none; }
.info td:first-child { color: var(--muted-foreground); padding-right: 10px; white-space: nowrap; vertical-align: top; }
.info td:last-child { word-break: break-all; }
.info h4 { margin: 8px 0 4px; font-size: 12px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
.info h4 span { flex: 1; }
.info ul.qa { margin: 0; padding-left: 16px; }
.info ul.qa li.warn { color: var(--destructive); }
.info ul.qa li.ok { color: var(--muted-foreground); list-style: none; margin-left: -16px; }
.load { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); color: var(--muted-foreground); text-align: center; width: min(320px, 80%); }
.load[hidden] { display: none; }
.err { color: var(--destructive); }
.chk { display: flex; align-items: center; gap: 4px; margin-right: 8px; }
#toast { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); background: var(--foreground); color: var(--background); padding: 7px 14px; border-radius: 8px; opacity: 0; transition: opacity .2s; pointer-events: none; z-index: 50; max-width: 80%; }
#toast.show { opacity: .94; }
@media (max-width: 760px) { .side { width: 214px; } .info { max-width: calc(100% - 16px); } }
`) + '</style>';

document.body.innerHTML = `
  <div class="top">
    <span class="t" id="title">${L('3D 预览', '3D preview')}</span>
    <select class="btn" id="variant" hidden title="${L('同一素材的其它版本（比如高面和减面），切换时灯光和视角不变', 'Other versions of this asset (such as high and low poly); lighting and view stay when you switch')}"></select>
    <button type="button" class="btn" id="reset" title="${L('回到初始视角', 'Back to the first view')}">${L('重置视角', 'Reset view')}</button>
    <button type="button" class="btn" id="shotbtn" title="${L('把当前画面存成图片', 'Save the current view as a picture')}">${L('截图', 'Screenshot')}</button>
    <button type="button" class="btn" id="sidebtn" aria-pressed="true">${L('面板', 'Panel')}</button>
    <button type="button" class="btn" id="infobtn" aria-pressed="true">${L('信息', 'Info')}</button>
    <button type="button" class="btn primary" id="talk" title="${L('把这个模型作为标签放进左边当前会话的输入框，不发送', 'Put this model as a tag into the composer on the left, without sending')}">${L('去沟通', 'Talk')}</button>
    <button type="button" class="btn primary" id="talklook" title="${L('保存当前灯光和视角，并把模型标签、这些数值和一张当前画面截图放进输入框', 'Save the current lighting and view, and put a tag for them (model, values, screenshot) into the composer')}">${L('保存灯光并去沟通', 'Save lighting & talk')}</button>
  </div>
  <div class="body">
    <div id="stage"></div>
    <div class="side" id="side">
      <div class="box"><h3><span>${L('显示', 'Display')}</span></h3><div class="row" id="modes"></div>
        <div class="row" style="margin-top:6px"><label class="chk"><input type="checkbox" id="wireOver">${L('叠加线框', 'Wire overlay')}</label><label class="chk"><input type="checkbox" id="bbox">${L('包围盒', 'Bounding box')}</label></div></div>
      <div class="box"><h3><span>${L('灯光', 'Lighting')}</span><button type="button" class="btn" id="lightreset" title="${L('恢复默认灯光', 'Back to the default lighting')}">${L('默认', 'Default')}</button></h3>
        <canvas class="dial" id="dial" width="180" height="180" style="width:180px;height:180px" title="${L('拖动小太阳：绕一圈改方向，往中心拖抬高', 'Drag the sun: around for direction, toward the centre for height')}"></canvas>
        <div class="hint" id="dialhint">${L('拖小太阳：转圈改方向，越靠中心越高。相机图标是你现在的视角方向。', 'Drag the sun: around for direction, toward the centre for height. The camera marks your view.')}</div>
        <div class="sl"><label for="li">${L('亮度', 'Intensity')}</label><input id="li" type="range" min="0" max="6" step="0.05"><output id="lio"></output></div>
        <div class="sl"><label for="ev">${L('环境光', 'Ambient')}</label><input id="ev" type="range" min="0" max="3" step="0.05"><output id="evo"></output></div>
        <div class="sl"><label for="ex">${L('曝光', 'Exposure')}</label><input id="ex" type="range" min="0.2" max="3" step="0.05"><output id="exo"></output></div>
        <div class="row" style="margin-top:6px"><label class="chk"><input type="checkbox" id="shadow">${L('投影', 'Shadow')}</label></div></div>
      <div class="box"><h3><span>${L('视角', 'View')}</span></h3><div class="row" id="views"></div>
        <div class="sl"><label for="fov">${L('视野', 'Field of view')}</label><input id="fov" type="range" min="15" max="90" step="1"><output id="fovo"></output></div>
        <div class="row" style="margin-top:6px"><label class="chk"><input type="checkbox" id="rot">${L('自动旋转', 'Auto-rotate')}</label><label class="chk"><input type="checkbox" id="grid">${L('网格', 'Grid')}</label></div></div>
      <div class="box"><h3><span>${L('背景', 'Background')}</span></h3><div class="row" id="bgs"></div></div>
      <div class="box" id="animbox" hidden><h3><span>${L('动画', 'Animation')}</span></h3><select id="clip" class="btn" style="width:100%"></select>
        <div class="sl"><label for="spd">${L('速度', 'Speed')}</label><input id="spd" type="range" min="0" max="2" step="0.05" value="1"><output id="spdo">1×</output></div></div>
    </div>
    <div class="box info" id="info"></div>
    <div class="load" id="load">${L('正在打开…', 'Opening…')}</div>
  </div>
  <div id="toast"></div>`;

const $ = (id) => document.getElementById(id);
function toast(t) { const el = $('toast'); el.textContent = t; el.className = 'show'; clearTimeout(el._t); el._t = setTimeout(() => { el.className = ''; }, 2600); }

const viewer = createViewer($('stage'), { preserve: true });
const params = new URLSearchParams(location.search);
let asset = null;
let anims = [];
let saved = null; // the look saved for this asset

// ---------- controls ----------

function btnGroup(el, items, key, onPick) {
  for (const it of items) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.textContent = it.label; b.dataset.id = it.id;
    b.onclick = () => onPick(it.id);
    el.appendChild(b);
  }
  return () => { for (const b of el.children) b.setAttribute('aria-pressed', String(b.dataset.id === viewer.look[key])); };
}
const syncModes = btnGroup($('modes'), MODES, 'mode', (id) => { viewer.set({ mode: id }); syncAll(); });
const syncBgs = btnGroup($('bgs'), BACKGROUNDS, 'bg', (id) => { viewer.set({ bg: id }); syncAll(); });
for (const v of VIEWS) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn'; b.textContent = v.label;
  b.onclick = () => { viewer.view(v.id); drawDial(); };
  $('views').appendChild(b);
}
const sliders = [['li', 'intensity', (v) => v.toFixed(2)], ['ev', 'env', (v) => v.toFixed(2)], ['ex', 'exposure', (v) => v.toFixed(2)], ['fov', 'fov', (v) => v + '°']];
for (const [id, key, fmt] of sliders) {
  $(id).oninput = (e) => { viewer.set({ [key]: +e.target.value }); $(id + 'o').textContent = fmt(+e.target.value); };
}
for (const [id, key] of [['shadow', 'shadow'], ['grid', 'grid'], ['wireOver', 'wireOver'], ['bbox', 'bbox']]) {
  $(id).onchange = (e) => viewer.set({ [key]: e.target.checked });
}
$('rot').onchange = (e) => viewer.setAutoRotate(e.target.checked);
$('lightreset').onclick = () => { const d = DEFAULT_LOOK; viewer.set({ intensity: d.intensity, azimuth: d.azimuth, elevation: d.elevation, env: d.env, exposure: d.exposure }); syncAll(); };
$('reset').onclick = () => { viewer.reset(); drawDial(); };
// Narrow tab: the panel and the info box would cover each other, so only one shows at a time.
const narrow = () => window.innerWidth < 760;
function showPart(which, on) {
  $(which === 'side' ? 'sidebtn' : 'infobtn').setAttribute('aria-pressed', String(on));
  $(which).hidden = !on;
  if (on && narrow()) { const other = which === 'side' ? 'info' : 'side'; $(other).hidden = true; $(other === 'side' ? 'sidebtn' : 'infobtn').setAttribute('aria-pressed', 'false'); }
}
$('sidebtn').onclick = () => showPart('side', $('side').hidden);
$('infobtn').onclick = () => showPart('info', $('info').hidden);
if (narrow()) showPart('side', true);
$('clip').onchange = () => viewer.animations(anims, Number($('clip').value));
$('spd').oninput = (e) => { viewer.setSpeed(+e.target.value); $('spdo').textContent = (+e.target.value).toFixed(2) + '×'; };

function syncAll() {
  const k = viewer.look;
  syncModes(); syncBgs();
  for (const [id, key, fmt] of sliders) { $(id).value = k[key]; $(id + 'o').textContent = fmt(+k[key]); }
  $('shadow').checked = !!k.shadow; $('grid').checked = !!k.grid; $('wireOver').checked = !!k.wireOver; $('bbox').checked = !!k.bbox;
  drawDial();
}

// ---------- the light dial: a top view of the model, the sun on it; rim = horizon, centre = overhead ----------

const dial = $('dial');
const dctx = dial.getContext('2d');
const DPR = Math.min(window.devicePixelRatio || 1, 2);
dial.width = dial.height = 180 * DPR;
dctx.scale(DPR, DPR);
const C = 90, R = 76;
function sunXY() {
  const L = viewer.look;
  const r = R * (1 - L.elevation / 90);
  const a = (L.azimuth * Math.PI) / 180;
  return [C + r * Math.sin(a), C + r * Math.cos(a)]; // azimuth 0 = toward +Z (the model's front), drawn at the bottom
}
function drawDial() {
  const css = getComputedStyle(document.body);
  const fg = css.getPropertyValue('--foreground').trim() || '#222';
  const mut = css.getPropertyValue('--muted-foreground').trim() || '#888';
  dctx.clearRect(0, 0, 180, 180);
  dctx.strokeStyle = mut; dctx.globalAlpha = 0.5; dctx.lineWidth = 1;
  for (const e of [0, 30, 60]) { dctx.beginPath(); dctx.arc(C, C, R * (1 - e / 90), 0, Math.PI * 2); dctx.stroke(); }
  dctx.globalAlpha = 1;
  dctx.fillStyle = mut; dctx.font = '10px system-ui'; dctx.textAlign = 'center';
  dctx.fillText(L('正面', 'front'), C, C + R + 11); dctx.fillText(L('背面', 'back'), C, C - R - 3);
  dctx.save(); dctx.translate(C - R - 5, C); dctx.rotate(-Math.PI / 2); dctx.fillText(L('左', 'left'), 0, 0); dctx.restore();
  dctx.save(); dctx.translate(C + R + 5, C); dctx.rotate(Math.PI / 2); dctx.fillText(L('右', 'right'), 0, 0); dctx.restore();
  // the model, as a small box at the centre
  dctx.fillStyle = fg; dctx.globalAlpha = 0.35; dctx.fillRect(C - 9, C - 9, 18, 18); dctx.globalAlpha = 1;
  // the camera on the rim, looking in
  const ca = (viewer.cameraAzimuth() * Math.PI) / 180;
  const cx = C + (R + 1) * Math.sin(ca), cy = C + (R + 1) * Math.cos(ca);
  dctx.save(); dctx.translate(cx, cy); dctx.rotate(-ca);
  dctx.fillStyle = fg; dctx.fillRect(-7, -4, 14, 9); dctx.beginPath(); dctx.moveTo(-4, -4); dctx.lineTo(4, -4); dctx.lineTo(0, -9); dctx.fill();
  dctx.restore();
  // the sun and its ray
  const [sx, sy] = sunXY();
  dctx.strokeStyle = '#f5a300'; dctx.setLineDash([3, 3]); dctx.beginPath(); dctx.moveTo(sx, sy); dctx.lineTo(C, C); dctx.stroke(); dctx.setLineDash([]);
  dctx.fillStyle = '#ffc928'; dctx.strokeStyle = '#b87800';
  dctx.beginPath(); dctx.arc(sx, sy, 8, 0, Math.PI * 2); dctx.fill(); dctx.stroke();
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; dctx.beginPath(); dctx.moveTo(sx + 10 * Math.cos(a), sy + 10 * Math.sin(a)); dctx.lineTo(sx + 13 * Math.cos(a), sy + 13 * Math.sin(a)); dctx.stroke(); }
  const L_ = viewer.look;
  $('dialhint').textContent = L('方向 ' + Math.round(((L_.azimuth % 360) + 360) % 360) + '° · 高度 ' + Math.round(L_.elevation) + '°。拖小太阳：转圈改方向，越靠中心越高；相机图标是你现在的视角。', 'Direction ' + Math.round(((L_.azimuth % 360) + 360) % 360) + '° · height ' + Math.round(L_.elevation) + '°. Drag the sun: around for direction, toward the centre for height; the camera marks your view.');
}
function dialAt(ev) {
  const r = dial.getBoundingClientRect();
  const x = ev.clientX - r.left - C, y = ev.clientY - r.top - C;
  const d = Math.min(R, Math.hypot(x, y));
  viewer.set({ azimuth: Math.round(((Math.atan2(x, y) * 180) / Math.PI + 360) % 360), elevation: Math.max(2, Math.min(89, Math.round(90 * (1 - d / R)))) });
  drawDial();
}
let dragging = false;
dial.addEventListener('pointerdown', (e) => { dragging = true; dial.setPointerCapture(e.pointerId); viewer.showLamp(true); dialAt(e); });
dial.addEventListener('pointermove', (e) => { if (dragging) dialAt(e); });
const end = () => { dragging = false; setTimeout(() => { if (!dragging) viewer.showLamp(false); }, 900); };
dial.addEventListener('pointerup', end);
dial.addEventListener('pointercancel', end);
viewer.controls.addEventListener('change', () => { if (!dragging) drawDial(); });

// ---------- info ----------

function maps(object) {
  let normal = 0, color = 0;
  object.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material || [])) { if (m.normalMap) normal++; if (m.map) color++; } });
  return { normal, color };
}
function infoTable(a, st, cell, mp, q) {
  const rows = [
    [L('路径', 'Path'), a.dp], [L('格式', 'Format'), a.e.toUpperCase() + ' · ' + fmtBytes(a.s)],
    [L('三角面', 'Triangles'), fmtNum(st.tr)], [L('顶点', 'Vertices'), fmtNum(st.ve)], [L('网格 / 材质', 'Meshes / materials'), st.me + ' / ' + st.ma],
    [L('贴图', 'Textures'), st.tx + (st.mt ? L('（最大 ', ' (largest ') + st.mt + L('px）', 'px)') : '')],
    [L('用上的贴图', 'Maps in use'), (mp.color ? L('颜色 ', 'colour ') + mp.color + L(' 处', '') : L('无颜色贴图', 'no colour map')) + ' · ' + (mp.normal ? L('法线 ', 'normal ') + mp.normal + L(' 处', '') : L('无法线贴图', 'no normal map'))],
    [L('动画', 'Animations'), st.an + (q.skinned ? L('（蒙皮网格 ', ' (skinned meshes ') + q.skinned + L('）', ')') : '')],
    [L('尺寸 X×Y×Z', 'Size X×Y×Z'), fmtDims(st.d)], [L('底部高度', 'Bottom at'), st.y0 == null ? '—' : 'y = ' + fmtLen(st.y0)], [L('网格 1 格', 'Grid cell'), fmtLen(cell)],
  ];
  if (q.extensions.length) rows.push([L('glTF 扩展', 'glTF extensions'), q.extensions.join(', ')]);
  return '<table>' + rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('') + '</table>';
}
const FMT = { num: fmtNum, len: fmtLen };
function qaBox(hints) {
  return `<h4><span>${L('质检提示', 'QA hints')}</span><button type="button" class="btn" id="qatalk" title="${L('把模型标签和一段质检要求（含这些统计和提示）放进左边当前会话的输入框，不发送', 'Put the model tag and a QA request (with these stats and hints) into the composer on the left, without sending')}">${L('质检去沟通', 'QA & talk')}</button></h4><ul class="qa">` +
    (hints.length ? hints.map((h) => `<li class="warn">${esc(h)}</li>`).join('') : `<li class="ok">${L('统计上没看到明显问题。完整检查点「质检去沟通」交给智能体。', 'Nothing obvious in the numbers. For a full check, press QA & talk to hand it to an agent.')}</li>`) + '</ul>';
}
let qa = null; // { text } for the shown model

// ---------- talking ----------

function lookRows() {
  const k = viewer.look;
  const bg = (BACKGROUNDS.find((b) => b.id === k.bg) || {}).label;
  const mode = (MODES.find((m) => m.id === k.mode) || {}).label;
  return [[L('亮度', 'Intensity'), k.intensity.toFixed(2)], [L('方向', 'Direction'), Math.round(k.azimuth) + '°'], [L('高度', 'Height'), Math.round(k.elevation) + '°'], [L('环境光', 'Ambient'), k.env.toFixed(2)],
    [L('曝光', 'Exposure'), k.exposure.toFixed(2)], [L('投影', 'Shadow'), k.shadow ? L('开', 'on') : L('关', 'off')], [L('背景', 'Background'), bg], [L('显示', 'Display'), mode], [L('视野', 'Field of view'), Math.round(k.fov) + '°']];
}
function currentLook() { return { ...viewer.look, camera: viewer.cameraState() }; }

async function talk(withLook, qaText) {
  if (!asset) return;
  const b = qaText ? $('qatalk') : withLook ? $('talklook') : $('talk');
  b.disabled = true;
  try {
    const body = { id: asset.id };
    if (qaText) body.qa = qaText;
    if (withLook) {
      const look = currentLook();
      await postJson('api/look', { h: asset.h, g: asset.g, look });
      saved = look;
      body.rows = lookRows();
      body.raw = look;
      body.shot = viewer.shot(viewer.look.bg === 'none' ? 'image/png' : 'image/jpeg');
    }
    const r = await postJson('api/talk', body);
    if (r.ok && qaText) toast(L('已把模型标签和质检要求放进左边输入框，看一眼再发送', 'The model tag and the QA request are in the composer on the left; check it, then send'));
    else if (r.ok) toast(withLook ? L('已保存灯光：输入框里放了一个「灯光方案」标签（含模型、数值、截图）', 'Lighting saved: one lighting-page tag (model, values, screenshot) is in the composer') : L('已把模型标签放进左边输入框，补充几句再发送', 'The model tag is in the composer on the left; add a few words and send'));
    else if (r.code === 'no_composer') toast(L('没找到左边打开的会话输入框：先点开要沟通的会话或频道', 'No open conversation composer: open the conversation or channel first'));
    else toast(L('没放进去：', 'Not added: ') + (r.error || r.code));
  } catch (e) {
    toast(L('没放进去：', 'Not added: ') + (e.message || e));
  } finally { if (b) b.disabled = false; }
}
$('talk').onclick = () => talk(false);
$('talklook').onclick = () => talk(true);
$('shotbtn').onclick = () => {
  const a = document.createElement('a');
  a.href = viewer.shot('image/png');
  a.download = (asset ? asset.n.replace(/\.[^.]+$/, '') : 'shot') + L('-预览.png', '-preview.png');
  a.click();
};

// ---------- open ----------

let loadToken = 0;
async function loadInto(a, keepView) {
  const load = $('load');
  const token = ++loadToken;
  load.hidden = false; load.className = 'load'; load.textContent = L('正在读取 ', 'Reading ') + a.n + '…';
  const cam = keepView ? viewer.cameraState() : null;
  const t0 = performance.now();
  const m = await loadModel(a.p, (d, t) => { if (token === loadToken) load.textContent = L('正在读取 ', 'Reading ') + fmtBytes(d) + ' / ' + fmtBytes(t); });
  if (token !== loadToken) { disposeObject(m.object); m.revoke(); return; }
  const ms = performance.now() - t0;
  const st = objectStats(m.object, m.animations);
  const q = qaFacts(m.object, m.extensions);
  const hints = assetHints(st, q, FMT);
  qa = { text: qaRequest(a.n, st, q, hints, FMT), hints };
  const cell = viewer.show(m.object, m.animations);
  if (cam) viewer.setCamera(cam); else if (saved && saved.camera) viewer.setCamera(saved.camera);
  syncAll();
  $('info').innerHTML = infoTable(a, st, cell, maps(m.object), q) + qaBox(hints) + `<div class="hint" style="margin-top:4px">${L('读取并显示用时 ', 'Read and drawn in ')}${(ms / 1000).toFixed(2)}${L(' 秒', ' s')}${saved && !keepView ? L(' · 已恢复上次保存的灯光和视角', ' · saved lighting and view restored') : ''}</div>`;
  $('qatalk').onclick = () => talk(false, qa && qa.text);
  anims = m.animations || [];
  $('animbox').hidden = !anims.length;
  if (anims.length) {
    $('clip').innerHTML = '<option value="-1">' + L('不播放', 'None') + '</option>' + anims.map((c, i) => `<option value="${i}">${esc(c.name || L('动画 ', 'Animation ') + (i + 1))}</option>`).join('');
    $('clip').value = '0';
  }
  load.hidden = true;
  window.__ready = { ms, tris: st.tr, hints: hints.length, skinned: q.skinned, extensions: q.extensions };
  if (!a.th) renderThumb(m.object, 192).then((url) => postJson('api/thumb', { h: a.h, url, stats: st })).catch(() => {});
}

function showAsset(a) {
  asset = a;
  document.title = a.n + L(' · 3D 预览', ' · 3D preview');
  $('title').innerHTML = esc(a.n) + '<small>' + esc(a.lib || '') + '</small>';
  $('title').title = a.dp;
  const vs = a.variants || [];
  const sel = $('variant');
  sel.hidden = vs.length < 2;
  sel.innerHTML = vs.map((v) => `<option value="${esc(v.id)}"${v.id === a.id ? ' selected' : ''}>${esc((v.tr === 0 && v.an ? L('只有动画', 'animation only') : fmtNum(v.tr) + L(' 面', ' tris')) + ' · ' + v.n)}</option>`).join('');
}
$('variant').onchange = async (e) => {
  try {
    const a = await getJson('api/asset?id=' + encodeURIComponent(e.target.value));
    showAsset(a);
    history.replaceState(null, '', location.pathname + '?id=' + encodeURIComponent(a.id));
    await loadInto(a, true);
  } catch (err) { $('load').className = 'load err'; $('load').textContent = L('打不开这个版本：', 'Cannot open this version: ') + (err.message || err); }
};

async function open() {
  const load = $('load');
  try {
    const a = await getJson('api/asset?id=' + encodeURIComponent(params.get('id') || ''));
    showAsset(a);
    saved = a.look || null;
    if (saved) viewer.set(saved);
    syncAll();
    await loadInto(a, false);
    setTimeout(fillThumbs, 1500);
  } catch (e) {
    load.className = 'load err';
    load.textContent = L('打不开这个模型：', 'Cannot open this model: ') + (e.message || e);
    window.__ready = { error: String(e.message || e) };
  }
}

// While the preview is open and idle, render the thumbnails the library is still missing (at disk speed).
async function fillThumbs() {
  let list;
  try { list = await getJson('api/missing'); } catch (_) { return; }
  for (const a of list) {
    if (document.visibilityState === 'hidden') await new Promise((r) => setTimeout(r, 3000));
    let m;
    try {
      m = await loadModel(a.p, null);
      const st = objectStats(m.object, m.animations);
      const url = await renderThumb(m.object, 192);
      await postJson('api/thumb', { h: a.h, url, stats: st });
    } catch (_) { postJson('api/thumb', { h: a.h, fail: true }).catch(() => {}); } finally { if (m) { disposeObject(m.object); m.revoke(); } }
    await new Promise((r) => setTimeout(r, 30));
  }
}

open();
