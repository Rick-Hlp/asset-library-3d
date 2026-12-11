// Game-asset QA hints for the 3D preview: what in a model's numbers suggests it is not ready to drop
// into a game. Pure (no DOM, no three.js) so it is unit-tested in node; formatting comes in as `fmt`.
import { L } from './i18n.js';

export const LIMITS = { tris: 150000, texSize: 2048, meshes: 100, maxDim: 500, minDim: 0.01 };

// Facts the stored stats (objectStats) do not keep: counted once on the loaded model.
export function qaFacts(object, extensions) {
  let skinned = 0, noNormals = 0, noUV = 0, nodes = 0;
  object.traverse((o) => {
    nodes++;
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) skinned++;
    const a = o.geometry && o.geometry.attributes;
    if (!a || !a.position) return;
    if (!a.normal) noNormals++;
    if (!a.uv) noUV++;
  });
  return { skinned, noNormals, noUV, nodes, extensions: (extensions || []).slice() };
}

// st: objectStats (tr, me, tx, mt, d, y0); q: qaFacts. Returns the hints in the interface language.
export function assetHints(st, q, fmt) {
  const out = [];
  const d = st.d || [0, 0, 0];
  const maxDim = Math.max(...d);
  if (st.tr > LIMITS.tris) out.push(L('面数 ' + fmt.num(st.tr) + '，超过 ' + fmt.num(LIMITS.tris) + '，进游戏建议减面或做 LOD', fmt.num(st.tr) + ' triangles, over ' + fmt.num(LIMITS.tris) + ': decimate or add LODs for games'));
  if (st.mt > LIMITS.texSize) out.push(L('最大贴图 ' + st.mt + 'px，超过 ' + LIMITS.texSize + 'px', 'Largest texture ' + st.mt + 'px, over ' + LIMITS.texSize + 'px'));
  if (st.me > LIMITS.meshes) out.push(L(st.me + ' 个网格（约等于 draw call 数），建议合并', st.me + ' meshes (about that many draw calls): consider merging'));
  if (maxDim > LIMITS.maxDim) out.push(L('最长边 ' + fmt.len(maxDim) + '，偏大，检查单位或缩放', 'Longest side ' + fmt.len(maxDim) + ' is large: check units or scale'));
  else if (maxDim > 0 && maxDim < LIMITS.minDim) out.push(L('最长边 ' + fmt.len(maxDim) + '，偏小，检查单位或缩放', 'Longest side ' + fmt.len(maxDim) + ' is tiny: check units or scale'));
  if (st.y0 != null && d[1] > 0 && Math.abs(st.y0) > d[1] * 0.05) out.push(L('底部在 y=' + fmt.len(st.y0) + '，没有落在地面 y=0', 'Bottom is at y=' + fmt.len(st.y0) + ', not on the ground (y=0)'));
  if (q.noNormals) out.push(L(q.noNormals + ' 个网格没有法线', q.noNormals + ' mesh(es) without normals'));
  if (q.noUV && st.tx) out.push(L(q.noUV + ' 个网格没有 UV', q.noUV + ' mesh(es) without UVs'));
  return out;
}

// The words 「质检去沟通」 puts after the model tag: one line, the ask first, then the numbers.
export function qaRequest(name, st, q, hints, fmt) {
  const facts = [
    L('三角面 ', 'triangles ') + fmt.num(st.tr), L('顶点 ', 'vertices ') + fmt.num(st.ve), L('网格 ', 'meshes ') + st.me,
    L('材质 ', 'materials ') + st.ma, L('贴图 ', 'textures ') + st.tx + (st.mt ? L('（最大 ', ' (max ') + st.mt + L('px）', 'px)') : ''),
    L('动画 ', 'animations ') + st.an, L('蒙皮网格 ', 'skinned meshes ') + q.skinned,
    L('尺寸 ', 'size ') + (st.d ? st.d.map(fmt.len).join('×') : '—'), L('底部 y=', 'bottom y=') + (st.y0 == null ? '—' : fmt.len(st.y0)),
  ];
  if (q.extensions.length) facts.push(L('扩展 ', 'extensions ') + q.extensions.join(','));
  const ask = L('请对 ' + name + ' 做一次只读的游戏资产质检（有 blender-asset-qa 技能就按它查：浮空/穿插、法线、非流形、未应用缩放、UV、面数与贴图），列出问题、严重程度和改法，不要改动原文件。',
    'Please do a read-only game-asset QA of ' + name + ' (follow the blender-asset-qa skill if you have it: floating or intersecting parts, normals, non-manifold geometry, unapplied scale, UVs, triangle count and textures); list each problem with its severity and fix, and do not modify the file.');
  const line = ask + ' ' + L('预览页统计：', 'Preview stats: ') + facts.join(L('，', ', ')) + (hints.length ? ' ' + L('预览页提示：', 'Preview hints: ') + hints.join(L('；', '; ')) : '');
  return line.replace(/\s+/g, ' ').slice(0, 1200);
}
