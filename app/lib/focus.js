// Foreground with a check: ask, look, ask again. Windows refuses SetForegroundWindow now and then
// (another app took the foreground, a multi-monitor switch); without a check the controller then
// drives whatever window is in front (the desktop, a game behind the menu).
async function takeForeground({ alive, foreground, hwnd, tries = 10, waitMs = 120, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let a = null, n = 0;
  for (; n < tries; n++) {
    a = await alive(hwnd).catch(() => null);
    if (!a || !a.alive || a.isfg) break;
    await foreground(hwnd).catch(() => null);
    await sleep(waitMs);
  }
  return { fg: !!(a && a.isfg), tries: n, fgwin: a && a.fg, alive: !!(a && a.alive) };
}
// A busy flag left on by a step that never finished must not block the way back for good.
const busyStale = (s, now, maxMs = 15000) => !!s && !!s.busy && !!s.busyAt && now - s.busyAt > maxMs;
// Preferred display: a non-primary display whose label contains pref as a word, or whose size is "WxH".
function pickDisplay(displays, primaryId, pref) {
  const primary = displays.find((d) => d.id === primaryId) || displays[0];
  pref = String(pref == null ? 'TV' : pref).trim();
  if (!pref || /^primary$/i.test(pref)) return primary;
  const res = /^\d+x\d+$/i.test(pref) ? pref.toLowerCase() : null;
  const re = res ? null : new RegExp(`\\b${pref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const hit = displays.filter((d) => d.id !== primaryId).find((x) => (res
    ? `${x.size.width}x${x.size.height}` === res || `${Math.round(x.bounds.width * (x.scaleFactor || 1))}x${Math.round(x.bounds.height * (x.scaleFactor || 1))}` === res
    : re.test(x.label || '')));
  return hit || primary;
}
module.exports = { takeForeground, busyStale, pickDisplay };
