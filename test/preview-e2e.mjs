// Drives the full-speed 3D preview served by the RUNNING local helper (the page Mira opens beside the
// conversation) in headless Chrome, with real library assets. 「去沟通」 requests are intercepted and
// checked, not sent on, so nothing is pasted into the person's open composer.
//   node test/preview-e2e.mjs <id>... [--lang en]   (ids from the helper's index.json)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const pw = await import(process.env.PLAYWRIGHT_CORE || path.join(os.homedir(), 'easyanat-reverse/node_modules/playwright-core/index.mjs'));
const DATA = process.env.ASSET_HELPER_DATA || path.join(os.homedir(), 'Library/Application Support/asset-library-3d');
const web = JSON.parse(fs.readFileSync(path.join(DATA, 'web.json'), 'utf8'));
const argv = process.argv.slice(2);
const lang = argv.includes('--lang') ? argv[argv.indexOf('--lang') + 1] : 'zh-CN';
const ids = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--lang');
const base = `http://localhost:${web.port}/v/${web.token}/viewer.html?id=`;
const out = path.join(path.dirname(new URL(import.meta.url).pathname), 'out', 'preview');
fs.mkdirSync(out, { recursive: true });

const browser = await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let n = 0;
const ok = (s) => { n++; console.log('ok', s); };
try {
  for (const id of ids) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: lang });
    const page = await ctx.newPage();
    const posts = [];
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('**/api/talk', async (r) => { posts.push(JSON.parse(r.request().postData())); await r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); });
    await page.route('**/api/look', async (r) => { posts.push({ look: true }); await r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); });
    // The person's saved language pick (helper's lang.json) wins over the browser's: answer the page's
    // ping with the language under test instead, so the saved pick on this machine is never touched.
    await page.route('**/api/op', async (r) => {
      const body = JSON.parse(r.request().postData() || '{}');
      if (body.op !== 'ping') return r.continue();
      const res = await r.fetch();
      const j = await res.json();
      const set = (o) => { if (o && typeof o === 'object') { if ('langPref' in o) o.langPref = lang.startsWith('zh') ? 'zh' : 'en'; for (const v of Object.values(o)) set(v); } };
      set(j);
      await r.fulfill({ response: res, body: JSON.stringify(j) });
    });
    await page.goto(base + encodeURIComponent(id));
    await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
    const ready = await page.evaluate(() => window.__ready);
    assert.ok(!ready.error, 'opened: ' + ready.error);
    const name = await page.$eval('#title', (e) => e.firstChild.textContent);
    const info = await page.$eval('#info', (e) => e.innerText);
    const zh = lang.startsWith('zh');
    for (const w of zh ? ['三角面', '底部高度', '质检提示', '质检去沟通'] : ['Triangles', 'Bottom at', 'QA hints', 'QA & talk']) assert.ok(info.includes(w), 'info has ' + w);
    if (!zh) assert.ok(!/[一-龥]/.test(info.replace(name, '').replace(/Path\s+\S.*\n/, '')), 'no Chinese in English info');
    ok(`${name}: opened in ${Math.round(ready.ms)} ms, ${ready.tris} tris, ${ready.hints} hint(s), skinned ${ready.skinned}, ext [${ready.extensions}]`);

    // old controls still work: display modes, wire overlay, lighting slider, view buttons
    const modes = await page.$$('#modes button');
    for (const b of modes) { await b.click(); await page.waitForTimeout(120); }
    const pressed = await page.$$eval('#modes button', (bs) => bs.map((b) => b.getAttribute('aria-pressed')));
    assert.equal(pressed[pressed.length - 1], 'true');
    await modes[0].click();
    await page.check('#wireOver'); await page.uncheck('#wireOver');
    await page.$eval('#li', (e) => { e.value = '3.5'; e.dispatchEvent(new Event('input')); });
    assert.equal(await page.$eval('#lio', (e) => e.textContent), '3.50');
    ok(`  display modes (${modes.length}), wire overlay, light slider respond`);

    // animation clips: pick each
    if (await page.$eval('#animbox', (e) => !e.hidden)) {
      const opts = await page.$$eval('#clip option', (os) => os.map((o) => o.value));
      for (const v of opts) { await page.selectOption('#clip', v); await page.waitForTimeout(150); }
      await page.selectOption('#clip', opts[1]);
      ok(`  animation picker: ${opts.length - 1} clip(s) selectable`);
    }

    // variants: switch and back
    if (await page.$eval('#variant', (e) => !e.hidden)) {
      const vs = await page.$$eval('#variant option', (os) => os.map((o) => o.value));
      const other = vs.find((v) => v !== id);
      await page.evaluate(() => { window.__ready = null; });
      await page.selectOption('#variant', other);
      await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
      assert.ok((await page.$eval('#info', (e) => e.innerText)).includes(zh ? '质检提示' : 'QA hints'));
      ok(`  variant switch to ${other} keeps the QA box`);
      await page.evaluate(() => { window.__ready = null; });
      await page.selectOption('#variant', id);
      await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
    }

    // talking: plain talk, QA talk, save lighting & talk
    await page.click('#talk');
    await page.click('#qatalk');
    await page.click('#talklook');
    for (let k = 0; k < 100 && posts.filter((p) => !p.look).length < 3; k++) await page.waitForTimeout(150);
    const talks = posts.filter((p) => !p.look);
    assert.equal(talks.length, 3, 'three talk requests');
    assert.ok(!talks[0].qa && !talks[0].rows, 'plain talk unchanged');
    assert.match(talks[1].qa, zh ? /^请对 .+ 做一次只读的游戏资产质检/ : /^Please do a read-only game-asset QA/);
    assert.ok(talks[2].rows && talks[2].shot && !talks[2].qa, 'lighting talk unchanged');
    assert.ok(posts.some((p) => p.look), 'lighting saved');
    ok('  talk / QA talk / save lighting & talk send the right requests');
    console.log('   QA text: ' + talks[1].qa.slice(0, 220) + (talks[1].qa.length > 220 ? '…' : '') + ' (' + talks[1].qa.length + ' chars)');

    assert.deepEqual(errors, [], 'no page errors');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, id + '-' + lang + '.png') });
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(n + ' checks passed');
