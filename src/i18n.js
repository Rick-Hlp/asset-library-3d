// Interface language: 'zh' or 'en'. Chosen before any page renders (see the *-entry.js files):
// the person's own pick if they made one, else Mira's interface language (the local helper reads
// it), else the browser's.
let lang = 'zh';
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'zh';
  try { document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'; } catch (_) { /* no document */ }
}
export const getLang = () => lang;
export const isEn = () => lang === 'en';
// L('中文', 'English'): the words for the current language.
export const L = (zh, en) => (lang === 'en' ? en : zh);
export function pickLang(pref, locale) {
  if (pref === 'zh' || pref === 'en') return pref;
  const l = String(locale || (typeof navigator !== 'undefined' && navigator.language) || 'zh').toLowerCase();
  return l.startsWith('zh') ? 'zh' : 'en';
}
