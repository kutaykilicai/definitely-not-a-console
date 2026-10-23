/* New-ports store overlay. Three skins (PS5 / Xbox 360 / Switch). Pure view + pad nav. */
(function (root) {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) % 360; return h; };

  function guessConsole(it) {
    const s = `${(it && it.title) || ''} ${(it && it.link) || ''}`.toLowerCase();
    if (/\b(switch|nintendo|eden|yuzu|ryujinx|nso|totk|botw|zelda|mario|smash|splatoon|pokemon|pokémon|kirby|metroid)\b/.test(s)) return 'switch';
    if (/\b(xbox|x360|360|xenia|series|naruto|halo|gears|fable|forza|stuntman)\b/.test(s)) return 'x360';
    return 'ps5';
  }
  function filterItems(items, consoleId, q) {
    const query = String(q || '').trim().toLowerCase();
    const list = items || [];
    if (query) return list.filter((it) => `${it.title || ''} ${it.link || ''}`.toLowerCase().includes(query));
    const mine = [], other = [];
    for (const it of list) ((it.console || guessConsole(it)) === consoleId ? mine : other).push(it);
    return mine.concat(other);
  }

  class View {
    constructor(el) {
      this.el = el; this.all = []; this.items = []; this.i = 0; this.zone = 'hero'; this.q = '';
    }
    open({ items, consoleId, theme, t, lang }, keep) {
      this.all = items || [];
      this.consoleId = consoleId;
      this.theme = theme;
      this.t = t;
      this.lang = lang || 'tr';
      if (!keep) { this.q = ''; this.i = 0; this.zone = 'hero'; }
      this.items = filterItems(this.all, consoleId, this.q);
      if (this.i >= this.items.length) this.i = Math.max(0, this.items.length - 1);
      if (!this.items.length) this.zone = 'search';
      else if (this.zone === 'row' && this.i < 1) this.i = this.items.length > 1 ? 1 : 0;
      this.el.className = `on ${consoleId}`;
      if (consoleId === 'switch') this.el.dataset.theme = theme === 'black' ? 'black' : 'white';
      else delete this.el.dataset.theme;
      this.render();
    }
    close() { this.el.className = ''; this.el.innerHTML = ''; }
    current() { return this.items[this.i] || null; }
    apply() {
      const inp = this.el.querySelector('.st-q');
      this._caret = inp ? inp.selectionStart : this.q.length;
      this.items = filterItems(this.all, this.consoleId, this.q);
      if (this.i >= this.items.length) this.i = Math.max(0, this.items.length - 1);
      if (!this.items.length) this.zone = 'search';
      this.render();
    }
    type(ch) {
      this.zone = 'search';
      if (ch === '\b') this.q = this.q.slice(0, -1);
      else this.q += ch;
      this.apply();
      return { type: 'focus' };
    }
    bindSearch() {
      const inp = this.el.querySelector('.st-q');
      if (!inp) return;
      inp.addEventListener('input', () => { this.q = inp.value; this.apply(); });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this.items[0]) { this.zone = 'hero'; this.i = 0; this.render(); }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (this.q) { this.q = ''; this.apply(); }
          else inp.blur();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (this.items.length) { this.zone = 'hero'; this.i = 0; this.render(); }
        }
        e.stopPropagation();
      });
      inp.addEventListener('focus', () => { if (this.zone !== 'search') { this.zone = 'search'; this.el.querySelector('.st-find')?.classList.add('focus'); } });
      if (this.zone === 'search') {
        inp.focus();
        const n = this._caret != null ? this._caret : inp.value.length;
        try { inp.setSelectionRange(n, n); } catch { /* */ }
      }
    }
    render() {
      const t = this.t;
      const brand = this.consoleId === 'x360' ? t('storeX360') : this.consoleId === 'switch' ? t('storeSwitch') : t('storePs5');
      const find = `<div class="st-find${this.zone === 'search' ? ' focus' : ''}"><input class="st-q" type="search" spellcheck="false" autocomplete="off" placeholder="${esc(t('storeSearch'))}" value="${esc(this.q)}"></div>`;
      const bar = `<div class="st-bar"><div class="st-brand">${esc(brand)}</div><div class="st-sub">${esc(t('storeNew'))}</div>${find}</div>`;
      if (!this.items.length) {
        this.el.innerHTML = bar + `<div class="st-empty">${esc(this.q ? t('storeNone') : t('updFeedNone'))}</div>`;
        this.bindSearch();
        return;
      }
      const feat = this.items[0];
      const rest = this.items.slice(1);
      const date = (d) => { try { return new Date(d).toLocaleDateString(this.lang === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short' }); } catch { return ''; } };
      const pic = (it) => {
        const h = hue(it.title);
        const ph = `linear-gradient(145deg, hsl(${h} 50% 42%), hsl(${(h + 40) % 360} 55% 18%))`;
        const img = it.image ? `<img src="${esc(it.image)}" alt="" draggable="false">` : '';
        return `<div class="pic${it.image ? '' : ' ph'}" style="background-image:${esc(ph)}">${img}</div>`;
      };
      const card = (it, idx, style) => `<div class="st-tile${this.zone === 'row' && this.i === idx ? ' focus' : ''}" data-i="${idx}"${style ? ` style="${style}"` : ''}>${pic(it)}${it.installed ? `<span class="ok">${esc(t('updInstalled'))}</span>` : ''}<div class="nm">${esc(it.title)}</div></div>`;
      let side = '';
      if (this.consoleId === 'x360') {
        side = `<div class="st-side">${rest.slice(0, 3).map((it, k) => card(it, k + 1, `top:${k * 148}px`)).join('')}</div>`;
      }
      const rowItems = this.consoleId === 'x360' ? rest.slice(3) : rest;
      const stride = this.consoleId === 'x360' ? 354 : this.consoleId === 'switch' ? 424 : 448;
      const scroll = Math.max(0, (this.zone === 'row' ? this.i - 1 : 0) - 2);
      const rowHtml = rowItems.map((it, k) => {
        const idx = this.consoleId === 'x360' ? k + 4 : k + 1;
        const left = (this.consoleId === 'x360' ? k : k - scroll) * stride;
        return card(it, idx, `left:${left}px`);
      }).join('');
      this.el.innerHTML = bar
        + `<div class="st-hero${this.zone === 'hero' ? ' focus' : ''}" data-i="0">${pic(feat)}<div class="scrim"></div><div class="tx"><h2>${esc(feat.title)}</h2><p>${esc([feat.installed ? t('updInstalled') : t('storeOpen'), date(feat.date)].filter(Boolean).join(' · '))}</p></div></div>`
        + side
        + `<div class="st-rowt">${esc(this.q ? t('search') : t('storeLatest'))}</div>`
        + `<div class="st-row">${rowHtml}</div>`;
      this.el.querySelectorAll('[data-i]').forEach((e) => e.addEventListener('mousedown', (ev) => { ev.preventDefault(); this.pick(+e.dataset.i); }));
      this.bindSearch();
    }
    pick(i) {
      if (i === 0) { this.zone = 'hero'; this.i = 0; }
      else { this.zone = 'row'; this.i = i; }
      this.render();
    }
    input(a) {
      if (a === 'y') { this.zone = 'search'; this.render(); return { type: 'focus' }; }
      if (a === 'back') {
        if (this.q) { this.q = ''; this.zone = this.items.length ? 'hero' : 'search'; this.i = 0; this.apply(); return { type: 'focus' }; }
        return { type: 'close' };
      }
      if (!this.items.length) return a === 'select' ? { type: 'close' } : null;
      if (a === 'select') {
        if (this.zone === 'search') { this.zone = 'hero'; this.i = 0; this.render(); return { type: 'focus' }; }
        return { type: 'open', item: this.current() };
      }
      const last = this.items.length - 1;
      if (a === 'up' && this.zone === 'hero') { this.zone = 'search'; this.render(); return { type: 'focus' }; }
      if (a === 'down' && this.zone === 'search') { this.zone = 'hero'; this.i = 0; this.render(); return { type: 'focus' }; }
      if (a === 'down' && this.zone === 'hero' && last > 0) { this.zone = 'row'; this.i = 1; this.render(); return { type: 'focus' }; }
      if (a === 'up' && this.zone === 'row') { this.zone = 'hero'; this.i = 0; this.render(); return { type: 'focus' }; }
      if ((a === 'left' || a === 'right') && this.zone === 'row') {
        const d = a === 'left' ? -1 : 1; const j = this.i + d;
        if (j < 1 || j > last) return { type: 'bump' };
        this.i = j; this.render(); return { type: 'focus' };
      }
      if ((a === 'left' || a === 'right') && (this.zone === 'hero' || this.zone === 'search')) return { type: 'bump' };
      return null;
    }
  }

  const api = { View, filterItems };
  if (typeof module !== 'undefined') module.exports = api; else root.STORE = api;
})(typeof window !== 'undefined' ? window : globalThis);
