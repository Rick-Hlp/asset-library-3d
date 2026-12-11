import assert from 'node:assert/strict';
import { assetHints, qaFacts, qaRequest, LIMITS } from '../src/qa.js';
import { setLang } from '../src/i18n.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const fmt = { num: (x) => String(x), len: (m) => +m.toFixed(2) + ' m' };
const base = { tr: 1000, ve: 600, me: 1, ma: 1, tx: 1, mt: 1024, an: 0, d: [1, 1, 1], y0: 0 };
const clean = { skinned: 0, noNormals: 0, noUV: 0, nodes: 2, extensions: [] };

t('a clean model has no hints', () => { setLang('zh'); assert.deepEqual(assetHints(base, clean, fmt), []); });

t('each limit raises its own hint', () => {
  setLang('zh');
  const h = assetHints({ ...base, tr: LIMITS.tris + 1, mt: 4096, me: 120, y0: -0.2 }, { ...clean, noNormals: 2, noUV: 1 }, fmt);
  assert.equal(h.length, 6);
  assert.match(h[0], /面数 150001/); assert.match(h[1], /4096px/); assert.match(h[2], /120 个网格/);
  assert.match(h[3], /y=-0.2/); assert.match(h[4], /2 个网格没有法线/); assert.match(h[5], /没有 UV/);
});

t('size hints: too big and too small, not both', () => {
  setLang('en');
  assert.match(assetHints({ ...base, d: [800, 1, 1] }, clean, fmt).join(), /is large/);
  assert.match(assetHints({ ...base, d: [0.005, 0.002, 0.001], y0: 0 }, clean, fmt).join(), /is tiny/);
});

t('missing UVs only matter when the model has textures', () => {
  setLang('en');
  assert.equal(assetHints({ ...base, tx: 0 }, { ...clean, noUV: 3 }, fmt).length, 0);
});

t('bottom within 5% of the height counts as on the ground', () => {
  assert.equal(assetHints({ ...base, d: [1, 2, 1], y0: -0.09 }, clean, fmt).length, 0);
  assert.equal(assetHints({ ...base, d: [1, 2, 1], y0: -0.11 }, clean, fmt).length, 1);
});

t('qaFacts counts skinning, missing normals / UVs, nodes and keeps extensions', () => {
  const mesh = (attrs, skinned) => ({ isMesh: true, isSkinnedMesh: !!skinned, geometry: { attributes: attrs } });
  const kids = [mesh({ position: 1, normal: 1, uv: 1 }, true), mesh({ position: 1 }), { isMesh: false }];
  const root = { traverse(fn) { fn(this); kids.forEach(fn); } };
  const ext = ['EXT_meshopt_compression'];
  const q = qaFacts(root, ext);
  assert.deepEqual(q, { skinned: 1, noNormals: 1, noUV: 1, nodes: 4, extensions: ext });
  assert.notEqual(q.extensions, ext);
});

t('the QA request is one line, asks first, carries stats and hints, both languages', () => {
  setLang('zh');
  const zh = qaRequest('a.glb', base, { ...clean, skinned: 1, extensions: ['KHR_draco_mesh_compression'] }, ['面数 x'], fmt);
  assert.ok(!/\n/.test(zh)); assert.match(zh, /^请对 a\.glb 做一次只读/); assert.match(zh, /蒙皮网格 1/); assert.match(zh, /KHR_draco/); assert.match(zh, /预览页提示：面数 x/);
  setLang('en');
  const en = qaRequest('a.glb', base, clean, [], fmt);
  assert.match(en, /^Please do a read-only/); assert.ok(!/Preview hints/.test(en)); assert.ok(!/[一-龥]/.test(en));
  assert.ok(qaRequest('x', base, clean, Array(200).fill('long hint text'), fmt).length <= 1200);
});

console.log(n + ' checks passed');
