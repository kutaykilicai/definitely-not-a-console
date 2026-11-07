// node test/focus.test.js -- checked foreground, stale busy flag, preferred display
const assert = require('assert');
const F = require('../app/lib/focus.js');
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok', name); };
const D = [{ id: 1, label: 'LG ULTRAGEAR', size: { width: 2560, height: 1440 }, bounds: { width: 2560, height: 1440 } },
  { id: 2, label: 'ASUS VP228', size: { width: 1920, height: 1080 }, bounds: { width: 1920, height: 1080 } },
  { id: 3, label: 'LG TV', size: { width: 1280, height: 720 }, bounds: { width: 1280, height: 720 } }];
(async () => {
  await ok('TV found by name', () => assert.equal(F.pickDisplay(D, 1, 'TV').id, 3));
  await ok('no TV: primary', () => assert.equal(F.pickDisplay(D.slice(0, 2), 1, 'TV').id, 1));
  await ok('by size and primary keyword', () => { assert.equal(F.pickDisplay(D, 1, '1920x1080').id, 2); assert.equal(F.pickDisplay(D, 1, 'primary').id, 1); assert.equal(F.pickDisplay(D, 1, '').id, 1); });
  await ok('"TV" does not match inside a word', () => assert.equal(F.pickDisplay([D[0], { ...D[1], label: 'TVX' }], 1, 'TV').id, 1));
  await ok('foreground retried until it holds', async () => {
    let calls = 0; const r = await F.takeForeground({ hwnd: 7, sleep: async () => {}, alive: async () => ({ alive: true, isfg: calls >= 3, fg: 1 }), foreground: async () => { calls++; } });
    assert.equal(r.fg, true); assert.equal(calls, 3);
  });
  await ok('foreground gives up after tries', async () => {
    const r = await F.takeForeground({ hwnd: 7, tries: 4, sleep: async () => {}, alive: async () => ({ alive: true, isfg: false }), foreground: async () => {} });
    assert.equal(r.fg, false); assert.equal(r.tries, 4);
  });
  await ok('dead window: no retry', async () => { let c = 0; const r = await F.takeForeground({ hwnd: 7, sleep: async () => {}, alive: async () => null, foreground: async () => { c++; } }); assert.equal(c, 0); assert.equal(r.alive, false); });
  await ok('busy flag goes stale after 15 s', () => { assert.equal(F.busyStale({ busy: true, busyAt: 1 }, 16002), true); assert.equal(F.busyStale({ busy: true, busyAt: 1 }, 5000), false); assert.equal(F.busyStale({ busy: false, busyAt: 0 }, 99999), false); });
  console.log(`\n${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
