// 「去沟通」: put references into the composer of the conversation open in the Mira window, without
// sending. A model goes in as a file tag: the file is registered as a document of the space's Library
// (group 「3D 素材库」, the file itself stays where it is when it sits in a workspace) and its
// mirasim://doc link is pasted, which the channel composer turns into a tag. A session composer gets
// the file path pasted as a file (its own attachment tag). Pasting inserts at the person's caret, so
// nothing already typed is replaced.
//
// Which field: a window keeps composers of views that are not in front (a DM's field stays mounted,
// made inert, behind an open thread). Only fields outside inert / hidden subtrees count.
import fs from 'node:fs';
import path from 'node:path';

const LIVE = ':not([inert] *):not([hidden] *):not([aria-hidden="true"] *)';
const CHAT = '[data-chat-field]' + LIVE;
const SESSION = '[data-composer="input"]' + LIVE;
const WINDOWS = [undefined, 'channels'];

export function createTalker(host, log, dataDir, T = (zh) => zh) {
  const GROUP = () => T('3D 素材库', '3D Assets');
  const mapFile = path.join(dataDir, 'docs.json');
  let docs = {};
  try { docs = JSON.parse(fs.readFileSync(mapFile, 'utf8')); } catch (_) { /* none yet */ }
  const checked = new Set();
  let chain = Promise.resolve();

  async function call(frame, type) {
    const reqId = 'alh-d-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return host.request({ ...frame, reqId }, (m) => (m.type === type && m.reqId === reqId ? m : undefined), 20000);
  }

  // The Library document for a file (made once, reused; made again if someone deleted it).
  async function docFor(file, group) {
    const key = path.resolve(file);
    const known = docs[key];
    if (known && !checked.has(known.id)) {
      const r = await call({ type: 'spaceDocGet', id: known.id }, 'spaceDoc').catch(() => null);
      if (r && r.doc && !r.doc.trashed) checked.add(known.id); else delete docs[key];
    }
    if (docs[key]) return docs[key].id;
    const r = await call({ type: 'spaceDocCreate', kind: 'file', path: key, folder: group || GROUP() }, 'spaceDocDone');
    if (!r.ok || !r.id) throw Object.assign(new Error(T('资料库没收下这个文件：', 'The Library did not take this file: ') + (r.error || T('未知原因', 'unknown reason'))), { code: 'doc_failed' });
    docs[key] = { id: r.id, at: Date.now() };
    checked.add(r.id);
    fs.writeFileSync(mapFile, JSON.stringify(docs));
    log('登记进资料库：' + path.basename(key) + ' → ' + r.id);
    return r.id;
  }

  async function field() {
    for (const target of WINDOWS) {
      for (const [sel, kind] of [[CHAT, 'chat'], [SESSION, 'session']]) {
        const r = await host.interact({ action: 'read', selector: sel }, target);
        if (!r.ok) continue;
        // Mounted is not enough (a page switched away keeps it): the drive's text lookup only takes
        // elements that are on screen, so finding the field's own text there means it is visible.
        const label = String(r.text || '').replace(/\s+/g, ' ').trim();
        const seen = label ? await host.interact({ action: 'read', text: label }, target) : { ok: false };
        if (seen.ok) return { sel, kind, target, window: r.window || target || 'main' };
      }
    }
    return null;
  }

  async function paste(f, args) {
    const r = await host.interact({ action: 'paste', selector: f.sel, ...args }, f.target);
    if (!r.ok) throw Object.assign(new Error(r.error || T('粘贴失败', 'Paste failed')), { code: 'paste_failed' });
    return r;
  }

  // files: absolute paths to reference; text: words to add after them
  async function insertOnce({ files, text }) {
    const f = await field();
    if (!f) return { ok: false, code: 'no_composer' };
    if (f.kind === 'chat') {
      const links = [];
      for (const [i, file] of files.entries()) links.push('mirasim://doc/' + (await docFor(file, i ? GROUP() + T('/截图', '/Screenshots') : GROUP())));
      await paste(f, { value: ' ' + links.join(' ') + ' ' + (text ? text + ' ' : '') });
    } else {
      await paste(f, { uris: files });
      if (text) await paste(f, { value: ' ' + text + ' ' });
    }
    log('去沟通：已放进 ' + f.window + ' 窗口' + (f.kind === 'chat' ? '会话频道' : '会话') + '的输入框（' + files.map((x) => path.basename(x)).join('、') + '）');
    return { ok: true, window: f.window, kind: f.kind };
  }

  // 「保存灯光并去沟通」: one Library page per saved look — the model (embedded, it opens in 3D), the
  // numbers, the screenshot and the raw values — and ONE tag of that page in the composer, so many
  // looks stay short and each tag says which model and which look it is.
  async function lookPage({ file, shot, rows, raw, title }) {
    const modelId = await docFor(file, GROUP());
    const shotId = shot ? await docFor(shot, GROUP() + T('/截图', '/Screenshots')) : null;
    const md = ['# ' + title, '', T('模型：[', 'Model: [') + path.basename(file) + '](mirasim://doc/' + modelId + ')', '',
      T('| 项 | 值 |', '| Setting | Value |'), '|---|---|', ...rows.map(([k, v]) => '| ' + k + ' | ' + v + ' |'), '',
      ...(shotId ? ['![' + T('当前画面', 'Current view') + '](mirasim://doc/' + shotId + ')', ''] : []),
      '![' + path.basename(file) + '](mirasim://doc/' + modelId + ')', '',
      T('原始数值（3D 素材库预览里「保存灯光」存的，可直接复用）：', 'Raw values (saved by 3D Asset Library \'Save lighting\'; reusable as they are):'), '', '```json', JSON.stringify(raw), '```', ''].join('\n');
    const r = await call({ type: 'spaceDocCreate', kind: 'page', title, text: md, folder: GROUP() + T('/灯光方案', '/Lighting') }, 'spaceDocDone');
    if (!r.ok || !r.id) throw Object.assign(new Error(T('资料库没建成灯光页：', 'The Library did not create the lighting page: ') + (r.error || T('未知原因', 'unknown reason'))), { code: 'doc_failed' });
    log('灯光页：' + title + ' → ' + r.id);
    return r.id;
  }

  async function insertLookOnce(req) {
    const f = await field();
    if (!f) return { ok: false, code: 'no_composer' };
    const id = await lookPage(req);
    await paste(f, { value: ' mirasim://doc/' + id + ' ' });
    return { ok: true, window: f.window, kind: f.kind, doc: id };
  }

  return {
    insertLook(req) {
      const run = chain.then(() => insertLookOnce(req));
      chain = run.catch(() => {});
      return run;
    },
    insert(req) {
      const run = chain.then(() => insertOnce(req));
      chain = run.catch(() => {});
      return run;
    },
  };
}
