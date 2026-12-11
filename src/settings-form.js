// The settings form: which folders the library collects (several, Windows or macOS paths), what to
// leave out, and the thumbnail size limit. Saved in the plugin's storage as `cfg`; the right-rail
// page and Mira's Settings › Plugins page both show it.
import { space, call, esc } from './shared.js';

export const FORM_CSS = `
.set { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.set h2 { font-size: 14px; margin: 0; }
.set .tip { font-size: 12px; color: var(--muted-foreground, #6b6b6b); }
.set .rows { display: flex; flex-direction: column; gap: 6px; }
.set .fr { display: grid; grid-template-columns: auto 1fr 110px auto; gap: 6px; align-items: center; }
.set input[type=text], .set textarea { width: 100%; padding: 4px 7px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--background, #fff); font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; }
.set textarea { height: 56px; resize: vertical; }
.set .bad { color: var(--destructive, #b93636); font-size: 11.5px; grid-column: 2 / -1; }
.set .foot { display: flex; gap: 6px; justify-content: flex-end; }
@media (max-width: 420px) { .set .fr { grid-template-columns: auto 1fr auto; } .set .fr .nm { display: none; } }
`;

export async function loadCfg(defaults) {
  const c = await call(() => space.storage.get('cfg'));
  if (c && Array.isArray(c.folders)) return c;
  return { folders: (defaults && defaults.folders) || [], exclude: [], skipWords: [], thumbMaxMB: 10, ...(defaults || {}), fromDefaults: true };
}

export async function saveCfg(cfg) {
  const clean = {
    folders: cfg.folders.map((f) => ({ path: String(f.path || '').trim(), name: String(f.name || '').trim(), on: f.on !== false })).filter((f) => f.path),
    exclude: (cfg.exclude || []).map((s) => String(s).trim()).filter(Boolean),
    skipWords: (cfg.skipWords || []).map((s) => String(s).trim()).filter(Boolean),
    thumbMaxMB: Math.max(1, Math.min(400, Number(cfg.thumbMaxMB) || 10)),
    nameRules: cfg.nameRules === true,
  };
  await call(() => space.storage.set('cfg', clean));
  return clean;
}

const looksAbsolute = (p) => /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(p.trim());

// mount: element; cfg: current; libs: last scan's folder results [{ i, err, n }]; onSave(cfg)
export function createSettings({ mount, cfg, libs, onSave, onCancel }) {
  const draft = JSON.parse(JSON.stringify(cfg));
  if (!draft.folders.length) draft.folders.push({ path: '', name: '', on: true });
  mount.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'set';
  mount.appendChild(el);

  function render() {
    el.innerHTML = `
      <h2>素材文件夹</h2>
      <div class="tip">每行一个文件夹的完整路径（Windows 如 <code>E:\\素材\\模型</code>，macOS 如 <code>/Users/你/素材</code>）。子文件夹一起收录；内容完全相同的副本只显示一份，名字相近的（比如高面和减面）合成一张卡片切换查看，一个都不丢。只读，不改任何文件。</div>
      <div class="rows" id="rows"></div>
      <div><button type="button" class="btn" id="add">＋ 添加文件夹</button></div>
      <h2>额外排除</h2>
      <div class="tip">要跳过的子文件夹（相对素材文件夹的路径，或只写名字），逗号或换行分隔。</div>
      <textarea id="ex" placeholder="例如：archive, 06-待合入资产/tripo-test"></textarea>
      <div class="tip">文件名里含这些字的当中间文件跳过：</div>
      <input type="text" id="sw" placeholder="例如：_proxy, _lowpoly">
      <h2>按文件名隐藏（可选）</h2>
      <label class="tip" style="display:flex;gap:6px;align-items:flex-start"><input type="checkbox" id="nr"><span>打开后，按常见命名再藏一层：版本号（v24 / _v2 / _final 只留最新）、生成管线阶段（raw / clean / remesh 旁有 packed、底模 / 绑定 旁有 压缩）、解码副本、_wip / _tmp / _bak 和 dist / build / 备份 等文件夹。命名不统一的项目可能误藏，默认关；关着时只藏内容完全相同的副本，名字相近的合成一张卡片切换查看。</span></label>
      <div class="tip">超过多少 MB 的模型不自动生成缩略图（打开预览不受限）：<input type="text" id="mx" style="width:60px"> MB</div>
      <div class="foot">${onCancel ? '<button type="button" class="btn" id="cancel">取消</button>' : ''}<button type="button" class="btn primary" id="save">保存并重新扫描</button></div>`;
    const rows = el.querySelector('#rows');
    draft.folders.forEach((f, i) => {
      const lib = (libs || []).find((l) => l.i === i && l.path && f.path && l.path.replace(/[\\/]+$/, '') === f.path.trim().replace(/[\\/]+$/, ''));
      const r = document.createElement('div');
      r.className = 'fr';
      r.innerHTML = `<input type="checkbox" title="收录这个文件夹" ${f.on !== false ? 'checked' : ''}>
        <input type="text" class="p" placeholder="文件夹完整路径" value="${esc(f.path || '')}">
        <input type="text" class="nm" placeholder="显示名（可不填）" value="${esc(f.name || '')}">
        <button type="button" class="btn" title="移除">移除</button>
        ${lib && lib.err ? `<div class="bad">${esc(lib.err)}</div>` : lib ? `<div class="tip" style="grid-column:2/-1">上次收录 ${lib.n} 个模型文件</div>` : ''}`;
      const [on, p, nm, rm] = r.querySelectorAll('input, button');
      on.onchange = () => { f.on = on.checked; };
      p.oninput = () => { f.path = p.value; };
      nm.oninput = () => { f.name = nm.value; };
      rm.onclick = () => { draft.folders.splice(i, 1); render(); };
      rows.appendChild(r);
    });
    el.querySelector('#ex').value = (draft.exclude || []).join(', ');
    el.querySelector('#sw').value = (draft.skipWords || []).join(', ');
    el.querySelector('#mx').value = draft.thumbMaxMB || 10;
    el.querySelector('#nr').checked = draft.nameRules === true;
    el.querySelector('#add').onclick = () => { draft.folders.push({ path: '', name: '', on: true }); render(); };
    if (onCancel) el.querySelector('#cancel').onclick = onCancel;
    el.querySelector('#save').onclick = async () => {
      draft.exclude = el.querySelector('#ex').value.split(/[,，\n]/);
      draft.skipWords = el.querySelector('#sw').value.split(/[,，\n]/);
      draft.thumbMaxMB = el.querySelector('#mx').value;
      draft.nameRules = el.querySelector('#nr').checked;
      const bad = draft.folders.find((f) => f.path.trim() && !looksAbsolute(f.path));
      if (bad) { alertIn('「' + bad.path + '」不是完整路径'); return; }
      const saved = await saveCfg(draft);
      if (onSave) onSave(saved);
    };
  }
  function alertIn(t) {
    let b = el.querySelector('.bad.top');
    if (!b) { b = document.createElement('div'); b.className = 'bad top'; el.querySelector('.foot').before(b); }
    b.textContent = t;
  }
  render();
}
