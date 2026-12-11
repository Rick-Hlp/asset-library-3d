// Pure rules shared by the pages and the tests: which files count, which are duplicates,
// which are intermediate versions, and how a full path is written on Windows or macOS.

export const MODEL_EXTS = ['glb', 'gltf', 'fbx', 'obj'];

// Folders that never hold assets of anyone's (compared lower-case): always skipped.
export const ALWAYS_SKIP_DIRS = ['node_modules', '__pycache__', '.git', '.svn', '.hg'];

// Named by habit rather than by content: skipped only with the optional name rules on.
export const DEFAULT_SKIP_DIRS = [
  'tmp', 'temp', 'cache', '.cache',
  'backup', 'backups', 'bak', 'autosave', 'autosaves', 'trash', '.trash',
  '备份', '临时', '废弃', '回收站',
  'dist', 'dist-release', 'build', '.next', 'model-cache',
];

// With the name rules on, a file whose name contains one of these (lower-case) is an intermediate.
export const DEFAULT_SKIP_WORDS = ['_tmp', '-tmp', '_temp', '-temp', '_wip', '-wip', '_draft', '-draft', '_bak.', '-bak.', '_backup', 'autosave', '草稿', '临时', '备份'];

// A generator run (Tripo pipeline: out/runs/<task>/{raw,clean,remesh,packed}) keeps every stage of one
// model side by side. Only the most finished stage present in a run counts; the rest are intermediates.
export const STAGE_RANK = { packed: 0, final: 0, clean: 1, remesh: 2, rigged: 2, raw: 3 };
const DECODED = /\.decoded-[0-9a-f]{6,}$/i;
// The same pipeline also names stages in the file: <asset>-底模 / -绑定 / -动作轨 / -绑定动作合包 / -压缩.
// The compressed pack is what the game loads; lower number = more finished.
const NAME_STAGES = [['压缩', 0], ['绑定动作合包', 1], ['动作合包', 1], ['绑定', 2], ['动作轨', 3], ['备选动作轨', 3], ['底模', 4]];
const NAME_STAGE_RE = new RegExp('^(.+?)[-_](' + NAME_STAGES.map((x) => x[0]).sort((a, b) => b.length - a.length).join('|') + ')$');


const VERSION_DIR = /^(?:v|ver|version|rev)[\s._-]?(\d{1,4})$|^(?:版本|第)\s?(\d{1,4})\s?版?$/i;
const VERSION_SUFFIX = /[\s._-](?:v|ver|version|rev)[\s._-]?(\d{1,4})$|[\s._-]?版本\s?(\d{1,4})$/i;
const FINAL_SUFFIX = /[\s._-](?:final|最终|定稿|最终版)$/i;
const COPY_SUFFIX = /(?:\s\(\d+\)|\s?-\s?副本(?:\s?\d+)?|\scopy(?:\s\d+)?|_copy\d*)$/i;

export function extOf(name) {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function isModel(name) {
  return MODEL_EXTS.includes(extOf(name));
}

// entry: { nameRules (bool, default off), skipDirs, skipWords, exclude } — what the person set.
// Without name rules nothing is left out by its name: only hidden folders, the always-skipped ones,
// and the folders / words the person listed themselves.
export function makeFilter(entry) {
  const e = entry || {};
  const on = e.nameRules === true;
  const skipDirs = new Set([...ALWAYS_SKIP_DIRS, ...(on ? DEFAULT_SKIP_DIRS : []), ...(e.skipDirs || [])].map((x) => String(x).toLowerCase()));
  const words = [...(on ? DEFAULT_SKIP_WORDS : []), ...(e.skipWords || [])].map((x) => String(x).toLowerCase()).filter(Boolean);
  const skipPaths = (e.exclude || []).map((x) => String(x).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  return {
    dir(name, rel) {
      const n = name.toLowerCase();
      if (n.startsWith('.') || skipDirs.has(n)) return false;
      const r = rel.toLowerCase();
      return !skipPaths.some((p) => r === p || r.startsWith(p + '/') || (!p.includes('/') && n === p));
    },
    // Returns null when the file is a candidate, or the reason it is excluded.
    file(name, rel) {
      const n = name.toLowerCase();
      const r = rel.toLowerCase();
      if (skipPaths.some((p) => r === p || r.startsWith(p + '/'))) return '设置里排除的路径';
      if (words.some((w) => n.includes(w))) return on && DEFAULT_SKIP_WORDS.some((w) => n.includes(w)) ? '中间文件（名字规则）' : '设置里排除的文件名';
      if (on && DECODED.test(n.replace(/\.[^.]+$/, ''))) return '中间件（解码副本，名字规则）';
      return null;
    },
  };
}

// Groups a file with its other versions: same folder (version folders folded) and same base name
// once version, "final" and copy marks are removed. Returns { key, version, final }.
export function versionKey(rel) {
  const parts = rel.split('/');
  const file = parts.pop();
  const ext = extOf(file);
  let base = file.slice(0, file.length - ext.length - (ext ? 1 : 0));
  let version = -1;
  let final = false;
  const dirs = parts.map((d) => {
    const m = VERSION_DIR.exec(d);
    if (m) { version = Math.max(version, Number(m[1] || m[2])); return '<v>'; }
    return d;
  });
  base = base.replace(COPY_SUFFIX, '');
  if (FINAL_SUFFIX.test(base)) { final = true; base = base.replace(FINAL_SUFFIX, ''); }
  const vm = VERSION_SUFFIX.exec(base);
  if (vm) {
    // A version in the file name ranks below a version folder only when both exist.
    const v = Number(vm[1] || vm[2]);
    version = version >= 0 ? version * 10000 + v : v;
    base = base.slice(0, vm.index);
  }
  return { key: (dirs.join('/') + '/' + base + '.' + ext).toLowerCase(), version, final };
}

// Marks the stages of a generator run that a more finished stage replaces (sets a.x).
export function markStages(assets) {
  const runs = new Map();
  for (const a of assets) {
    if (a.x) continue;
    const parts = a.r.split('/');
    for (let i = parts.length - 2; i >= 1; i--) {
      const rank = STAGE_RANK[parts[i].toLowerCase()];
      if (rank === undefined) continue;
      const run = parts.slice(0, i).join('/').toLowerCase();
      a._stage = { run, rank, name: parts[i] };
      const r = runs.get(run) || { best: 99, n: new Set() };
      r.best = Math.min(r.best, rank);
      r.n.add(rank);
      runs.set(run, r);
      break;
    }
  }
  // Stage words in the file name, per folder and asset name.
  const named = new Map();
  for (const a of assets) {
    if (a.x || a._stage) continue;
    const i = a.r.lastIndexOf('/');
    const file = a.r.slice(i + 1).replace(/\.[^.]+$/, '');
    const m = NAME_STAGE_RE.exec(file);
    if (!m) continue;
    const run = (a.r.slice(0, i + 1) + m[1]).toLowerCase();
    const rank = NAME_STAGES.find((x) => x[0] === m[2])[1];
    a._stage = { run: 'name:' + run, rank, name: m[2] };
    const key = 'name:' + run;
    const r = runs.get(key) || { best: 99, n: new Set() };
    r.best = Math.min(r.best, rank);
    r.n.add(rank);
    runs.set(key, r);
  }
  for (const a of assets) {
    const s = a._stage;
    if (!s) continue;
    delete a._stage;
    const r = runs.get(s.run);
    if (r.n.size > 1 && s.rank > r.best) a.x = '中间件（生成管线「' + s.name + '」阶段，留更完整的那份）';
  }
  return assets;
}

// Variants of one model: the same name once the marks an artist or a tool adds for a variant are
// taken off — LOD / high / low / decimate / remesh / stage words / versions / copies / face counts.
// A file whose remaining name says nothing (raw, model, mesh…) or that sits in a variant folder
// (raw/, packed/, v24/, high/, lod1/…) is keyed by the folder above those.
const VARIANT_DIR = /^(?:raw|clean|remesh|packed|final|rigged|export|exports|out|output|high|low|hi|lo|hp|lp|highpoly|lowpoly|high[-_ ]?poly|low[-_ ]?poly|lod\d*|v\d{1,4}|ver\d{1,4}|version\d{1,4}|rev\d{1,4}|高面|低面|减面|高模|低模|中模)$/i;
const VARIANT_MARK = new RegExp('(?:[\\s._-](?:' + [
  'lod\\d*', 'high(?:poly)?', 'low(?:poly)?', 'hi(?:poly)?', 'lo(?:poly)?', 'hp', 'lp', 'mid(?:poly)?', 'near', 'far', 'medium',
  'high[-_]poly', 'low[-_]poly', 'decimated?(?:[-_]?\\d+)?', 'remesh(?:ed)?(?:[-_]?\\d+)?', 'optimi[sz]ed', 'simplified', 'retopo',
  'raw', 'clean(?:ed)?', 'packed', 'compressed', 'draco', 'meshopt', 'baked', 'final', 'export(?:ed)?', 'game', 'web', 'mobile',
  'v\\d{1,4}', 'ver\\d{1,4}', 'rev\\d{1,4}', '\\d{3,7}(?:f|tri|tris|faces)', '\\d+k', 'copy\\d*', '\\(\\d+\\)',
  '(?:lp|hp|lod|low|high|lo|hi)[-_]?\\d+',
  '高面', '低面', '减面', '高模', '低模', '中模', '压缩', '底模', '绑定', '动作轨', '备选动作轨', '绑定动作合包', '动作合包', '最终版?', '定稿', '副本\\d*',
].join('|') + '))+$', 'i');
const GENERIC = /^(?:raw|model|mesh|scene|object|untitled|output|out|export|asset|result|base|main|default|file|clean|packed|final|\d+)$/i;

export function variantKey(rel) {
  const parts = rel.split('/');
  const file = parts.pop();
  const ext = extOf(file);
  let base = file.slice(0, file.length - ext.length - (ext ? 1 : 0)).toLowerCase();
  base = base.replace(DECODED, '');
  for (let k = 0; k < 4; k++) { const b = base.replace(VARIANT_MARK, ''); if (b === base || !b) break; base = b; }
  base = base.replace(/[\s._-]+$/, '');
  let dirs = parts.slice();
  let inVariantDir = false;
  while (dirs.length && VARIANT_DIR.test(dirs[dirs.length - 1])) { dirs.pop(); inVariantDir = true; }
  // Everything in raw/ clean/ packed/ high/ low/ … under one folder is one model's variants.
  if (inVariantDir || !base || GENERIC.test(base)) return (dirs.join('/') + '/*').toLowerCase();
  return base;
}

// assets: [{ r: rel, h: hash, x: excluded reason | undefined, pri, lib }]
// opts.nameRules: also hide old versions and generator stages by their names (off by default).
// Sets on each: st = 'ok' | 'dup' | 'old' | 'excl', of = the rel it yields to, g = its variant group.
export function classify(assets, opts = {}) {
  const nameRules = opts.nameRules === true;
  if (nameRules) markStages(assets);
  for (const a of assets) { a.st = a.x ? 'excl' : 'ok'; delete a.of; delete a.g; }
  // 1. Same bytes: keep the one in the earlier folder, then the shortest path (then alphabetical).
  const byHash = new Map();
  for (const a of assets) {
    if (a.st !== 'ok' || !a.h) continue;
    const list = byHash.get(a.h);
    if (list) list.push(a); else byHash.set(a.h, [a]);
  }
  for (const list of byHash.values()) {
    if (list.length < 2) continue;
    list.sort((p, q) => (p.pri || 0) - (q.pri || 0) || p.r.split('/').length - q.r.split('/').length || p.r.length - q.r.length || (p.r < q.r ? -1 : 1));
    for (const a of list.slice(1)) { a.st = 'dup'; a.of = list[0].r; }
  }
  // 2. With name rules: versions of one asset keep "final", else the highest version number.
  if (nameRules) {
    const groups = new Map();
    for (const a of assets) {
      if (a.st !== 'ok') continue;
      const v = versionKey(a.r);
      a._v = v;
      const list = groups.get(v.key);
      if (list) list.push(a); else groups.set(v.key, [a]);
    }
    for (const list of groups.values()) {
      if (list.length > 1) {
        list.sort((p, q) => (q._v.final - p._v.final) || (q._v.version - p._v.version) || (p.r < q.r ? -1 : 1));
        for (const a of list.slice(1)) { a.st = 'old'; a.of = list[0].r; }
      }
      for (const a of list) delete a._v;
    }
  }
  // 3. Variant groups among what is shown: one card, every variant kept and switchable.
  for (const a of assets) if (a.st === 'ok') a.g = (a.lib != null ? a.lib + ':' : '') + variantKey(a.r);
  return assets;
}

// Writes rel (always "/"-separated) under root the way root's own system writes paths.
export function fullPath(root, rel) {
  const r = String(root || '').trim();
  if (!r) return rel;
  const win = /^[A-Za-z]:[\\/]?/.test(r) || (r.includes('\\') && !r.includes('/')) || r.startsWith('\\\\');
  const sep = win ? '\\' : '/';
  const base = r.replace(/[\\/]+$/, '');
  return (base || sep) + sep + rel.split('/').join(sep);
}

// Short stable id for a string (FNV-1a, base36).
export function shortId(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
