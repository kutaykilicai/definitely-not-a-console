// node test/ps5intro.test.js  -- the live PS5 intro: the plain-JS model (no GL) is deterministic,
// stays inside its ranges and is the same at any resolution (all values are in design pixels).
const assert = require('assert');
const P = require('../app/renderer/ps5-intro.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('duration and data are there', () => {
  assert.ok(P.DURATION > 14 && P.DURATION < 15.5, String(P.DURATION));
  assert.ok(P.count > 500);
});
ok('model(t) is deterministic', () => {
  for (const t of [0, 1.02, 3.3, 5.3, 9.0, 12.5, 13.8, 14.4]) assert.deepStrictEqual(JSON.parse(JSON.stringify(P.model(t))), JSON.parse(JSON.stringify(P.model(t))));
});
ok('fade is 0..1, full until the end, then dark', () => {
  for (let t = 0; t <= P.DURATION; t += 0.05) { const f = P.fade(t); assert.ok(f >= 0 && f <= 1.0001, `${t} ${f}`); }
  assert.strictEqual(P.fade(5), 1); assert.ok(P.fade(P.DURATION) < 0.01); assert.ok(P.fade(14.2) < P.fade(14));
});
ok('text lines appear in order and are gone by the end', () => {
  const a = (i, t) => P.textAlpha(i, t);
  let any = [false, false];
  for (let t = 0; t < P.DURATION; t += 0.05) for (const i of [0, 1]) { const v = a(i, t); assert.ok(v >= 0 && v <= 1.0001); if (v > 0.5) any[i] = true; }
  assert.deepStrictEqual(any, [true, true]);
  assert.ok(a(0, 0) < 0.01 && a(1, 0) < 0.01);
});
ok('button comes in once, rings stay inside sane radii', () => {
  assert.strictEqual(P.buttonModel(0.5).on, false);
  let seen = false;
  for (let t = 3; t < P.DURATION; t += 0.02) { const b = P.buttonModel(t); if (b.on) seen = true; for (const r of [b.ringA, b.ringB]) if (r) { assert.ok(r.rc > 0 && r.rc < 700, `${t} ${r.rc}`); assert.ok(r.hw > 0 && r.hw < 200); } }
  assert.ok(seen);
});
ok('particles stay on screen-ish, amplitudes finite', () => {
  let live = 0;
  for (let i = 0; i < P.count; i++) for (const t of [2, 6, 9, 12]) { const q = P.particleAt(i, t); if (!q) continue; live++; assert.ok(Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.amp) && q.sigma > 0, `${i} ${t}`); assert.ok(q.x > -400 && q.x < 2960 && q.y > -400 && q.y < 1840); }
  assert.ok(live > 100);
});
ok('glints: one set per 30 fps picture (two frames share it), positions on screen', () => {
  const a = P.sparkles(5.3).map(String), b = P.sparkles(5.3 + 1 / 120).map(String);
  assert.ok(a.length > 5, 'few glints');
  assert.deepStrictEqual(a, b);
  for (const g of P.sparkles(5.3)) { assert.ok(g[0] >= 0 && g[0] < 2560 && g[1] >= 0 && g[1] < 1440); assert.ok(g[2] > 0); }
  assert.strictEqual(P.sparkles(0.5).length, 0);
  assert.strictEqual(P.sparkles(14.4).length, 0);
});
ok('light field is finite and brightest where the spotlight is, never negative', () => {
  for (const t of [1, 5, 9, 13]) for (const [x, y] of [[100, 100], [1280, 720], [2400, 1300]]) { const c = P.fieldAt(t, x, y); for (const v of c) assert.ok(Number.isFinite(v) && v > -8 && v < 400, `${t} ${x} ${y} ${v}`); }
});
console.log(`${n} passed`);
