// Mira's Settings › Plugins › 3D 素材库 page: the same folder form as the right-bar page.
import { CSS, toast, L } from './shared.js';
import { request } from './bus.js';
import { bootLang } from './lang-boot.js';
import { createSettings, loadCfg, FORM_CSS } from './settings-form.js';

document.head.insertAdjacentHTML('beforeend', '<style>' + CSS + FORM_CSS + '</style>');
const mount = document.createElement('div');
document.body.appendChild(mount);

(async () => {
  await bootLang();
  const p = window.__ASSET_PING__ || null;
  const cfg = await loadCfg(p && p.defaults);
  const before = (p && p.langPref) || 'auto';
  createSettings({
    mount, cfg, libs: [],
    onSave: async (saved) => {
      if ((saved.lang || 'auto') !== before) {
        try { await request('setLang', { pref: saved.lang || 'auto' }, { timeout: 5000 }); } catch (_) { /* no helper */ }
        try { sessionStorage.setItem('asset-lib-lang', saved.lang || 'auto'); } catch (_) { /* sandbox */ }
        location.reload();
        return;
      }
      toast(L('已保存，下次打开素材库时按新设置扫描', 'Saved; the library scans with these settings next time it opens'));
    },
  });
})();
