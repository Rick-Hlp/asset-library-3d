// Which bus keys are left over: a request (q.), its answer (r.), progress (p.), stream chunks
// (c.<id>.<slot>) and acknowledgements (a.<id>) whose id is older than maxAge and belongs to no
// stream still running. Ids start with their creation time in base 36 (`<time>-<rest>`).
export const BUS_KEY = /^[rpcqa]\./;
export function staleKeys(keys, activeIds, now = Date.now(), maxAge = 10 * 60000) {
  const out = [];
  for (const k of keys) {
    if (!BUS_KEY.test(k)) continue;
    const id = k.slice(2).split('.')[0];
    if (activeIds.has(id)) continue;
    const t = parseInt(id.split('-')[0], 36);
    if (isFinite(t) && now - t > maxAge) out.push(k);
  }
  return out;
}
