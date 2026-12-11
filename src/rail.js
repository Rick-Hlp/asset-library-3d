// Right-rail page: every library this person has scanned, in one searchable list.
// It reads only the plugin's storage (it has no file of its own), so 3D preview and rescanning
// happen on a library's folder page.
import { space, call, CSS, createBrowser, loadLibs, loadAssets, loadThumbs, fmtTime, esc } from './shared.js';

document.head.insertAdjacentHTML('beforeend', '<style>' + CSS + `
  .libs { padding: 0 12px 4px; display: flex; flex-wrap: wrap; gap: 6px; font-size: 12px; }
  .libs .chip { border: 1px solid var(--border, #ddd); border-radius: 12px; padding: 1px 8px; }
  .guide { padding: 16px; line-height: 1.7; }
  .guide code { font: 12px ui-monospace, monospace; background: color-mix(in srgb, var(--foreground, #000) 7%, transparent); padding: 1px 4px; border-radius: 4px; }
  .guide pre { font: 12px ui-monospace, monospace; background: color-mix(in srgb, var(--foreground, #000) 6%, transparent); padding: 8px; border-radius: 6px; white-space: pre-wrap; }
</style>`);

const app = document.createElement('div');
app.className = 'app';
document.body.appendChild(app);

const refresh = document.createElement('button');
refresh.type = 'button';
refresh.className = 'btn';
refresh.textContent = '刷新';
const browser = createBrowser({ mount: app, headExtra: refresh, emptyText: '还没有素材库' });
const libsLine = document.createElement('div');
libsLine.className = 'libs';
browser.head.appendChild(libsLine);

const GUIDE = `<div class="guide">
  <b>还没有素材库。</b> 在要收录的文件夹里放一个入口文件，比如 <code>素材库.assetlib.json</code>：
  <pre>{
  "name": "气垫船素材",
  "root": "这个文件夹的完整路径，如 /Users/me/models 或 E:\\\\素材"
}</pre>
  然后在 Mira 里打开这个文件：插件会扫描整个文件夹（含子文件夹），去掉重复副本和旧版本，生成缩略图。扫描结果会汇总到这里。<br>
  也可以直接跟智能体说「把 某某文件夹 加进 3D 素材库」，它会帮你建好入口文件。
</div>`;

let lastStamp = '';

async function load() {
  refresh.disabled = true;
  try {
    browser.setStatus('正在读取…');
    const libs = Object.values(await loadLibs()).sort((p, q) => (p.name < q.name ? -1 : 1));
    lastStamp = libs.map((l) => l.id + ':' + (l.scannedAt || 0) + ':' + (l.t || 0)).join('|');
    const items = [];
    const thumbs = new Map();
    for (const lib of libs) {
      for (const a of await loadAssets(lib)) items.push({ a, lib });
      for (const [k, v] of await loadThumbs(lib)) thumbs.set(k, v);
    }
    browser.setData(items, thumbs, libs);
    const existingGuide = app.querySelector('.guide');
    if (existingGuide) existingGuide.remove();
    if (!libs.length) {
      app.querySelector('.grid').insertAdjacentHTML('beforebegin', GUIDE);
      browser.setStatus('');
    } else {
      const shown = items.filter((x) => x.a.st === 'ok').length;
      browser.setStatus(`${libs.length} 个素材库，${shown} 个素材 · 3D 预览和重新扫描请打开对应素材库的入口文件`);
    }
    libsLine.innerHTML = libs.map((l) => `<span class="chip" title="${esc(l.root || l.entry || '')}">${esc(l.name)} · ${l.shown ?? 0} 个 · 扫描于 ${esc(fmtTime(l.scannedAt))}</span>`).join('');
  } catch (e) {
    console.error(e);
    browser.setStatus('读不了素材库：' + (e.message || e));
  } finally {
    refresh.disabled = false;
  }
}

// Reload when the page comes back into view and a scan has finished meanwhile.
async function checkChanged() {
  try {
    const libs = Object.values(await call(() => space.storage.get('libs')) || {});
    const stamp = libs.sort((p, q) => (p.name < q.name ? -1 : 1)).map((l) => l.id + ':' + (l.scannedAt || 0) + ':' + (l.t || 0)).join('|');
    if (stamp !== lastStamp) await load();
  } catch (_) { /* next time */ }
}

refresh.onclick = load;
if (space.ui && space.ui.onVisible) space.ui.onVisible((v) => { if (v !== false) checkChanged(); });
setInterval(() => { if (document.visibilityState === 'visible') checkChanged(); }, 15000);
load();
