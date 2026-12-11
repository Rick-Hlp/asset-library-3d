// Decide the interface language before a page renders: ask the local helper (it knows the person's
// pick and Mira's own interface language), fall back to the browser's language without it.
import { setLang, pickLang } from './i18n.js';
import { request } from './bus.js';

export async function bootLang() {
  let pref = null, locale = null;
  try { pref = sessionStorage.getItem('asset-lib-lang'); } catch (_) { /* sandbox */ }
  try {
    const p = await request('ping', {}, { timeout: 5000 });
    window.__ASSET_PING__ = p;
    if (p.langPref) pref = p.langPref;
    locale = p.locale;
  } catch (_) { /* no helper: the page says how to install it */ }
  setLang(pickLang(pref, locale));
}
