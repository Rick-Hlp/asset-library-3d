// Entry of the full-speed library page (helper/web/library.html). The shim must run first.
import './web-shim.js';
import { bootLang } from './lang-boot.js';
bootLang().then(() => import('./rail.js'));
