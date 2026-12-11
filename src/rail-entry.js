import { bootLang } from './lang-boot.js';
bootLang().then(() => import('./rail.js'));
