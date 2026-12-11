// Mira's Settings › Plugins › 3D 素材库 page: the same folder form as the right-rail page.
import { CSS, toast } from './shared.js';
import { request } from './bus.js';
import { createSettings, loadCfg, FORM_CSS } from './settings-form.js';

document.head.insertAdjacentHTML('beforeend', '<style>' + CSS + FORM_CSS + '</style>');
const mount = document.createElement('div');
document.body.appendChild(mount);

(async () => {
  let defaults = null;
  try { defaults = (await request('ping', {}, { timeout: 4000 })).defaults; } catch (_) { /* helper not running: empty form */ }
  const cfg = await loadCfg(defaults);
  createSettings({ mount, cfg, libs: [], onSave: () => toast('已保存，下次打开素材库时按新设置扫描') });
})();
