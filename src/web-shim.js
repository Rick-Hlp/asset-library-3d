// The library page outside Mira's plugin frame (opened beside the conversation in Mira's browser
// tab, served by the local helper): stands in for the `space` object the plugin frame provides, so
// rail.js runs unchanged, and gives it the system's light / dark colours.
const BASE = location.pathname.replace(/\/[^/]*$/, '/');
async function post(p, body) {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw Object.assign(new Error(t || r.statusText), { code: r.status === 404 ? 'missing' : 'error' });
  return t ? JSON.parse(t) : null;
}
window.__ASSET_WEB__ = { base: BASE, post };
window.space = {
  storage: {
    get: (key) => post('api/storage', { op: 'get', key }).then((r) => (r ? r.value : null)),
    set: (key, value) => post('api/storage', { op: 'set', key, value }),
    remove: (key) => post('api/storage', { op: 'remove', key }),
    keys: () => post('api/storage', { op: 'keys' }).then((r) => r.keys || []),
  },
  ui: { toast() { throw new Error('use the page toast'); }, visible: () => true },
  fn: () => Promise.reject(Object.assign(new Error('no functions here'), { code: 'invalid' })),
};
document.title = '素材库 · 全速版';
document.head.insertAdjacentHTML('beforeend', `<style>:root { --background:#ffffff; --foreground:#1a1c1f; --card:#ffffff; --border:#dcdde0; --muted-foreground:#6b6e74; --primary:#2a58c0; --primary-foreground:#fff; --destructive:#b93636; }
@media (prefers-color-scheme: dark) { :root { --background:#1b1b1b; --foreground:#ecebe7; --card:#252525; --border:#3a3a3a; --muted-foreground:#9c9b97; --primary:#faf9f5; --primary-foreground:#1b1b1b; --destructive:#ff9991; } }</style>`);
