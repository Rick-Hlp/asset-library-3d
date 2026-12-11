// Pure rules shared by the pages and the tests: which files count, which are duplicates,
// which are intermediate versions, and how a full path is written on Windows or macOS.

export const MODEL_EXTS = ['glb', 'fbx', 'obj'];

// Folder names skipped entirely (compared lower-case).
export const DEFAULT_SKIP_DIRS = [
  'node_modules', '__pycache__', '.git', '.svn', 'tmp', 'temp', 'cache', '.cache',
  'backup', 'backups', 'bak', 'autosave', 'autosaves', 'trash', '.trash',
  '备份', '临时', '废弃', '回收站',
];

// A file whose name contains one of these (lower-case) is an intermediate, not a final asset.
export const DEFAULT_SKIP_WORDS = ['_tmp', '-tmp', '_temp', '-temp', '_wip', '-wip', '_draft', '-draft', '_bak', '-bak', '_backup', 'autosave', '草稿', '临时', '备份'];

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

export function makeFilter(entry) {
  const skipDirs = new Set([...DEFAULT_SKIP_DIRS, ...((entry && entry.skipDirs) || [])].map((s) => String(s).toLowerCase()));
  const words = [...DEFAULT_SKIP_WORDS, ...((entry && entry.skipWords) || [])].map((s) => String(s).toLowerCase());
  const skipPaths = ((entry && entry.exclude) || []).map((s) => String(s).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  return {
    dir(name, rel) {
      const n = name.toLowerCase();
      if (n.startsWith('.') || skipDirs.has(n)) return false;
      const r = rel.toLowerCase();
      return !skipPaths.some((p) => r === p || r.startsWith(p + '/'));
    },
    // Returns null when the file is a candidate, or the reason it is excluded.
    file(name, rel) {
      const n = name.toLowerCase();
      const r = rel.toLowerCase();
      if (skipPaths.some((p) => r === p || r.startsWith(p + '/'))) return '排除路径';
      if (words.some((w) => n.includes(w))) return '中间文件';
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

// assets: [{ r: rel, h: hash, x: excluded reason | undefined }]
// Sets on each: st = 'ok' | 'dup' | 'old' | 'excl', and of = the rel it yields to.
export function classify(assets) {
  for (const a of assets) { a.st = a.x ? 'excl' : 'ok'; delete a.of; }
  // 1. Same bytes: keep the one with the shortest path (then alphabetical).
  const byHash = new Map();
  for (const a of assets) {
    if (a.st !== 'ok' || !a.h) continue;
    const list = byHash.get(a.h);
    if (list) list.push(a); else byHash.set(a.h, [a]);
  }
  for (const list of byHash.values()) {
    if (list.length < 2) continue;
    list.sort((p, q) => p.r.split('/').length - q.r.split('/').length || p.r.length - q.r.length || (p.r < q.r ? -1 : 1));
    for (const a of list.slice(1)) { a.st = 'dup'; a.of = list[0].r; }
  }
  // 2. Versions of one asset: keep "final", else the highest version number.
  const groups = new Map();
  for (const a of assets) {
    if (a.st !== 'ok') continue;
    const v = versionKey(a.r);
    a._v = v;
    const list = groups.get(v.key);
    if (list) list.push(a); else groups.set(v.key, [a]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) { delete list[0]._v; continue; }
    list.sort((p, q) => (q._v.final - p._v.final) || (q._v.version - p._v.version) || (p.r < q.r ? -1 : 1));
    for (const a of list.slice(1)) { a.st = 'old'; a.of = list[0].r; }
    for (const a of list) delete a._v;
  }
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
