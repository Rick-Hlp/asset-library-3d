// 「去沟通」: put an asset's full path into the composer of the conversation open in the Mira window
// (a channel / DM / thread field, or a session's composer), without sending. Mira has no "insert a
// reference" call for plugins yet, so this uses the window's own semantic drive (read the field,
// set its text).
//
// Which field: a window keeps composers of views that are not in front (a DM's field stays mounted,
// made inert, behind an open thread). Only fields outside inert / hidden subtrees count.
//
// It never clobbers what the person typed: it writes when the field is empty, holds only @mentions
// (a thread's prefilled "@assistant"), or still holds only paths this helper put there. Otherwise it
// answers `busy` and the page copies the path to the clipboard instead.

const LIVE = ':not([inert] *):not([hidden] *):not([aria-hidden="true"] *)';
const FIELDS = ['[data-chat-field]' + LIVE, '[data-composer="input"]' + LIVE];
const WINDOWS = [undefined, 'channels'];
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const MENTIONS = /^(?:@[^\s@]+\s*)+/;

export function createTalker(host, log) {
  const written = new Set(); // text this helper left in a field
  let chain = Promise.resolve();

  async function insertOnce(text) {
    for (const target of WINDOWS) {
      for (const sel of FIELDS) {
        const cur = await host.interact({ action: 'read', selector: sel }, target);
        if (!cur.ok) continue;
        const where = cur.window || target || 'main';
        const empty = await host.interact({ action: 'read', selector: sel + '[data-empty]' }, target);
        const now = empty.ok ? '' : norm(cur.text);
        const lead = (now.match(MENTIONS) || [''])[0].trim();
        const rest = norm(now.slice(lead.length));
        if (rest && !written.has(rest)) return { ok: false, code: 'busy', window: where };
        if (rest.split(' ').includes(text)) return { ok: true, already: true, window: where };
        const body = (rest ? rest + ' ' : '') + text;
        const next = (lead ? lead + ' ' : '') + body + ' ';
        const w = await host.interact({ action: 'setValue', selector: sel, value: next }, target);
        if (!w.ok) continue;
        written.add(norm(body));
        log('去沟通：已写入 ' + where + ' 窗口当前的输入框');
        return { ok: true, window: where, appended: !!rest };
      }
    }
    return { ok: false, code: 'no_composer' };
  }

  return {
    insert(text) {
      const run = chain.then(() => insertOnce(text));
      chain = run.catch(() => {});
      return run;
    },
  };
}
