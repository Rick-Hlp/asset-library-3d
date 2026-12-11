// Sandboxed functions for the storage bus to the local helper: each call moves up to three chunks
// (a function takes and returns at most 1 MB) and folds the acknowledgement into the same call, so
// a big answer costs one bridge call per ~730 KB on each side. Only this plugin's own storage.

// Page side: optionally write { ack: { key, value } }, then read up to 4 keys.
export async function pull(args, ctx) {
  const a = args || {};
  if (a.ack && typeof a.ack.key === 'string') await ctx.space.storage.set(a.ack.key, a.ack.value);
  const out = {};
  for (const k of (Array.isArray(a.keys) ? a.keys : []).slice(0, 4)) if (typeof k === 'string') out[k] = await ctx.space.storage.get(k);
  return out;
}

// Helper side: write (null removes) up to 12 keys, then read up to 2 keys back.
export async function put(args, ctx) {
  const a = args || {};
  const kv = a.kv && typeof a.kv === 'object' ? a.kv : {};
  let n = 0;
  for (const k of Object.keys(kv).slice(0, 12)) {
    if (kv[k] === null) await ctx.space.storage.remove(k);
    else await ctx.space.storage.set(k, kv[k]);
    n++;
  }
  const read = {};
  for (const k of (Array.isArray(a.read) ? a.read : []).slice(0, 2)) if (typeof k === 'string') read[k] = await ctx.space.storage.get(k);
  return { n, read };
}

// Helper side, one call per poll: hand over (and remove) every pending request q.*, at most 6.
export async function take(args, ctx) {
  const keys = await ctx.space.storage.keys();
  const out = {};
  let n = 0;
  for (const k of keys) {
    if (!k.startsWith('q.') || n >= 6) continue;
    out[k] = await ctx.space.storage.get(k);
    await ctx.space.storage.remove(k);
    n++;
  }
  return { q: out, keys: keys.length > 200 ? keys.filter((k) => /^[rpca]\./.test(k)) : keys };
}
