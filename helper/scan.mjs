// Scanning the folders from the settings: walk (stat only), hash what changed since last time, read
// cheap stats (GLB/glTF from the JSON alone, OBJ by counting lines), then sort out duplicates, old
// versions and intermediates with the same rules the tests cover. Never writes into those folders.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { isModel, extOf, makeFilter, classify, shortId } from '../src/rules.js';

export const slash = (p) => String(p).replace(/\\/g, '/');
// The path as the person's own system writes it (what 「去沟通」 puts in the composer).
export const nativePath = (p) => (process.platform === 'win32' ? slash(p).replace(/\//g, '\\') : slash(p));

async function sha1(file) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(file).on('error', rej).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex')));
  });
}

// ---------- stats without a renderer ----------

function mat(n) {
  if (n.matrix && n.matrix.length === 16) return n.matrix.slice();
  const [tx, ty, tz] = n.translation || [0, 0, 0];
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale || [1, 1, 1];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
function mul(a, b) { // column-major a*b
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function gltfStats(j) {
  const acc = j.accessors || [], meshes = j.meshes || [], nodes = j.nodes || [];
  let tris = 0, verts = 0, meshCount = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let normalMaps = 0, colorMaps = 0;
  for (const m of j.materials || []) {
    if (m.normalTexture) normalMaps++;
    if (m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture) colorMaps++;
  }
  const visit = (i, parent, depth) => {
    const n = nodes[i];
    if (!n || depth > 64) return;
    const world = mul(parent, mat(n));
    if (n.mesh != null && meshes[n.mesh]) {
      meshCount++;
      const inst = n.extensions && n.extensions.EXT_mesh_gpu_instancing;
      const copies = inst && inst.attributes && acc[inst.attributes.TRANSLATION] ? acc[inst.attributes.TRANSLATION].count : 1;
      for (const p of meshes[n.mesh].primitives || []) {
        const pos = p.attributes && acc[p.attributes.POSITION];
        if (!pos) continue;
        const mode = p.mode == null ? 4 : p.mode;
        const count = p.indices != null && acc[p.indices] ? acc[p.indices].count : pos.count;
        if (mode === 4) tris += Math.floor(count / 3) * copies;
        else if (mode === 5 || mode === 6) tris += Math.max(0, count - 2) * copies;
        verts += pos.count * copies;
        if (pos.min && pos.max) {
          const k = pos.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[pos.componentType] || 1) : 1;
          const a = pos.min.map((v) => v / k), b = pos.max.map((v) => v / k);
          for (let c = 0; c < 8; c++) {
            const v = [c & 1 ? b[0] : a[0], c & 2 ? b[1] : a[1], c & 4 ? b[2] : a[2]];
            for (let r = 0; r < 3; r++) {
              const w = world[r] * v[0] + world[4 + r] * v[1] + world[8 + r] * v[2] + world[12 + r];
              if (w < lo[r]) lo[r] = w;
              if (w > hi[r]) hi[r] = w;
            }
          }
        }
      }
    }
    for (const c of n.children || []) visit(c, world, depth + 1);
  };
  const scene = (j.scenes || [])[j.scene || 0];
  for (const r of scene ? scene.nodes || [] : nodes.map((_, i) => i)) visit(r, ID, 0);
  const ok = lo[0] <= hi[0];
  return {
    tr: tris, ve: verts, me: meshCount, ma: (j.materials || []).length, tx: (j.images || []).length,
    an: (j.animations || []).length, sk: (j.skins || []).length, nm: normalMaps, cm: colorMaps,
    d: ok ? [0, 1, 2].map((r) => +(hi[r] - lo[r]).toFixed(4)) : null,
  };
}

async function glbJson(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const head = Buffer.alloc(20);
    await fh.read(head, 0, 20, 0);
    if (head.readUInt32LE(0) !== 0x46546c67) return null;
    const len = head.readUInt32LE(12);
    if (len <= 0 || len > 64 * 1048576) return null;
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, 20);
    return JSON.parse(buf.toString('utf8'));
  } finally { await fh.close(); }
}

async function objStats(file, size) {
  if (size > 300 * 1048576) return null;
  let tris = 0, verts = 0, tail = '';
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const line = (l) => {
    if (l.charCodeAt(0) === 118 && l.charCodeAt(1) === 32) { // "v "
      verts++;
      const p = l.split(/\s+/);
      for (let r = 0; r < 3; r++) { const v = Number(p[r + 1]); if (v < lo[r]) lo[r] = v; if (v > hi[r]) hi[r] = v; }
    } else if (l.charCodeAt(0) === 102 && l.charCodeAt(1) === 32) { // "f "
      tris += Math.max(0, l.trim().split(/\s+/).length - 3);
    }
  };
  await new Promise((res, rej) => {
    fs.createReadStream(file, { encoding: 'utf8', highWaterMark: 1 << 20 }).on('error', rej).on('data', (d) => {
      const parts = (tail + d).split('\n');
      tail = parts.pop();
      for (const l of parts) line(l);
    }).on('end', () => { if (tail) line(tail); res(); });
  });
  const ok = lo[0] <= hi[0];
  return { tr: tris, ve: verts, d: ok ? [0, 1, 2].map((r) => +(hi[r] - lo[r]).toFixed(4)) : null };
}

export async function quickStats(file, ext, size) {
  try {
    if (ext === 'glb') { const j = await glbJson(file); return j ? gltfStats(j) : null; }
    if (ext === 'gltf') return size < 64 * 1048576 ? gltfStats(JSON.parse(await fsp.readFile(file, 'utf8'))) : null;
    if (ext === 'obj') return await objStats(file, size);
  } catch (_) { /* unreadable: the page fills it in when it loads the model */ }
  return null;
}

// ---------- the walk ----------

async function walk(root, filter, max, out) {
  const queue = [''];
  let dirs = 0;
  while (queue.length && out.length < max) {
    const rel = queue.shift();
    let list;
    try { list = await fsp.readdir(rel ? path.join(root, rel) : root, { withFileTypes: true }); } catch (_) { continue; }
    dirs++;
    for (const e of list) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (filter.dir(e.name, r)) queue.push(r); continue; }
      if (!e.isFile() || !isModel(e.name)) continue;
      out.push({ rel: r, name: e.name, x: filter.file(e.name, r) || undefined });
      if (out.length >= max) break;
    }
  }
  return dirs;
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

// folders: [{ path, name, on }]; cache: Map(abs -> { s, m, h, st }); options: { exclude, skipWords, skipDirs, maxFiles }
export async function scan(folders, cache, options = {}, onProgress = () => {}) {
  const T = options.T || ((zh) => zh);
  const t0 = Date.now();
  const filter = makeFilter(options);
  const libs = [];
  const files = [];
  const max = Number(options.maxFiles) || 30000;
  for (let i = 0; i < folders.length; i++) {
    const f = folders[i];
    const root = path.resolve(String(f.path || '').trim());
    const lib = { i, name: f.name || path.basename(root) || root, path: nativePath(root), on: f.on !== false, n: 0 };
    libs.push(lib);
    if (!lib.on) continue;
    let st;
    try { st = await fsp.stat(root); } catch (_) { lib.err = T('文件夹不存在或读不了', 'The folder does not exist or cannot be read'); continue; }
    if (!st.isDirectory()) { lib.err = T('这不是文件夹', 'Not a folder'); continue; }
    const found = [];
    lib.dirs = await walk(root, filter, max - files.length, found);
    for (const x of found) files.push({ ...x, lib: i, root, abs: path.join(root, x.rel) });
    lib.n = found.length;
    onProgress(T('已列出 ' + files.length + ' 个模型', files.length + ' models listed'));
  }
  let changed = 0, done = 0;
  await pool(files, 4, async (f) => {
    let st;
    try { st = await fsp.stat(f.abs); } catch (_) { f.gone = true; return; }
    f.s = st.size;
    f.m = Math.round(st.mtimeMs);
    const c = cache.get(f.abs);
    if (c && c.s === f.s && c.m === f.m && c.h) { f.h = c.h; f.st = c.st; }
    else {
      changed++;
      try { f.h = await sha1(f.abs); } catch (_) { f.err = true; }
      f.st = await quickStats(f.abs, extOf(f.name), f.s);
      cache.set(f.abs, { s: f.s, m: f.m, h: f.h, st: f.st });
    }
    if (++done % 50 === 0) onProgress(T('核对 ', 'checked ') + done + ' / ' + files.length);
  });
  const live = files.filter((f) => !f.gone);
  const seen = new Set(live.map((f) => f.abs));
  for (const k of [...cache.keys()]) if (!seen.has(k)) cache.delete(k);
  // classify on "<folder>/<rel>" so versions never fold across folders; dups do (earlier folder wins).
  const rows = live.map((f) => ({ r: f.lib + '/' + f.rel, h: f.h, x: f.x, pri: f.lib, lib: f.lib, f }));
  classify(rows, { nameRules: options.nameRules === true });
  const byR = new Map(rows.map((r) => [r.r, r]));
  const assets = rows.map(({ st, of, f, x, g }) => {
    const p = slash(f.abs);
    const a = { id: shortId(p), p, dp: nativePath(f.abs), n: f.name, e: extOf(f.name), s: f.s, m: f.m, L: f.lib, r: f.rel, h: f.h ? f.h.slice(0, 16) : '', st: f.err ? 'err' : st };
    if (of) { const w = byR.get(of); if (w) a.of = shortId(slash(w.f.abs)); }
    if (x) a.x = x;
    if (g) a.g = shortId(g);
    if (f.st) Object.assign(a, f.st);
    return a;
  });
  return { libs, assets, changed, ms: Date.now() - t0, cut: files.length >= max };
}
