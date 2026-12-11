// Entry of the full-speed 3D preview (helper/web/viewer.html): language first, then the page.
import './web-shim.js';
import { bootLang } from './lang-boot.js';
bootLang().then(() => import('./viewer-web.js'));
