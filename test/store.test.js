// node test/store.test.js — store overlay nav, console filter, keyboard search
const assert = require('assert');
const STORE = require('../app/renderer/store.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
const el = () => ({ className: '', dataset: {}, innerHTML: '', querySelectorAll() { return []; }, querySelector() { return null; } });
const t = (k) => k;

const items = [
  { title: 'PS Port', console: 'ps5', link: 'https://e/a', date: '2026-10-22T00:00:00.000Z' },
  { title: 'Switch Port', console: 'switch', link: 'https://e/b', date: '2026-10-21T00:00:00.000Z' },
  { title: '360 Port', console: 'x360', link: 'https://e/c', date: '2026-10-20T00:00:00.000Z' },
];
ok('filter by console', () => {
  assert.deepEqual(STORE.filterItems(items, 'ps5').map((x) => x.title), ['PS Port', 'Switch Port', '360 Port']);
  assert.deepEqual(STORE.filterItems(items, 'switch').map((x) => x.title), ['Switch Port', 'PS Port', '360 Port']);
});
ok('search matches any console by title', () => {
  assert.deepEqual(STORE.filterItems(items, 'ps5', 'switch').map((x) => x.title), ['Switch Port']);
  assert.deepEqual(STORE.filterItems(items, 'ps5', 'PORT').map((x) => x.title), ['PS Port', 'Switch Port', '360 Port']);
  assert.deepEqual(STORE.filterItems(items, 'ps5', 'yok'), []);
});
ok('nav: A opens the featured item, down then A opens the next', () => {
  const v = new STORE.View(el());
  v.open({ items: items.filter((x) => x.console === 'ps5').concat([{ title: 'PS2', console: 'ps5', link: 'https://e/d', date: '2026-10-19T00:00:00.000Z' }]), consoleId: 'ps5', t, lang: 'tr' });
  assert.equal(v.input('select').type, 'open');
  assert.equal(v.input('select').item.title, 'PS Port');
  assert.equal(v.input('down').type, 'focus');
  assert.equal(v.current().title, 'PS2');
  assert.equal(v.input('select').item.link, 'https://e/d');
  assert.equal(v.input('back').type, 'close');
});
ok('Y and typing search, B clears then closes', () => {
  const v = new STORE.View(el());
  v.open({ items, consoleId: 'ps5', t, lang: 'tr' });
  assert.equal(v.zone, 'hero');
  assert.equal(v.input('y').type, 'focus');
  assert.equal(v.zone, 'search');
  v.type('sw');
  assert.equal(v.items.length, 1);
  assert.equal(v.items[0].title, 'Switch Port');
  assert.equal(v.input('back').type, 'focus');
  assert.equal(v.q, '');
  assert.equal(v.input('back').type, 'close');
});
ok('up from the hero focuses search', () => {
  const v = new STORE.View(el());
  v.open({ items: items.filter((x) => x.console === 'ps5'), consoleId: 'ps5', t, lang: 'tr' });
  assert.equal(v.input('up').type, 'focus');
  assert.equal(v.zone, 'search');
});
ok('cover <img> is used when an item has image', () => {
  const box = el();
  const v = new STORE.View(box);
  v.open({ items: [{ title: 'GT4', console: 'ps5', link: 'https://e/g', date: '2026-10-22T00:00:00.000Z', image: 'ps5file://local/gt4.webp' }], consoleId: 'ps5', t, lang: 'tr' });
  assert.ok(/<img src="ps5file:\/\/local\/gt4.webp"/.test(box.innerHTML));
});
console.log(`${n} store tests passed`);
