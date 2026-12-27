// Bring a control into view. scrollIntoView also moves frames that no person can scroll (overflow: hidden), and then half
// of an app is gone from the screen. Here what can be scrolled by hand is moved first. A closed frame is moved only when
// there is no other way, by the least, and gbxLetGo() puts it back before the page is looked at again.
globalThis.gbxLetGo = () => { const l = globalThis.__gbxMoved || []; globalThis.__gbxMoved = []; for (const [p, y, x, y1, x1] of l.reverse()) if (p.isConnected && Math.abs(p.scrollTop - y1) < 2 && Math.abs(p.scrollLeft - x1) < 2) { p.scrollTop = y; p.scrollLeft = x; } };
globalThis.gbxBring = (el, near) => {
  if (!el || !el.getBoundingClientRect) return;
  const up = e => e.assignedSlot || e.parentElement || (e.getRootNode && e.getRootNode().host) || null, root = document.scrollingElement || document.documentElement, shut = [];
  const mid = (a, size, from, room) => near ? (a < from ? a - from : a + size > from + room ? a + size - from - room : 0) : a + size / 2 - (from + room / 2);
  const roll = (p, y, x) => { if (Math.abs(y) > 1 || Math.abs(x) > 1) p.scrollTo({top: p.scrollTop + y, left: p.scrollLeft + x, behavior: 'instant'}); };
  let fixed = false; for (let p = el; p && p !== root; p = up(p)) { const s = getComputedStyle(p); if (/hidden|clip/.test(s.overflowY + s.overflowX) && p !== el && !/auto|scroll/.test(s.overflowY)) shut.push([p, p.scrollTop, p.scrollLeft]); if (fixed) continue; if (s.position === 'fixed') fixed = true; if (p === el || p === document.body) continue;
    const v = /auto|scroll|overlay/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1, h = /auto|scroll|overlay/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1; if (!v && !h) continue;
    const a = el.getBoundingClientRect(), b = p.getBoundingClientRect(); roll(p, v ? mid(a.top, a.height, b.top + p.clientTop, p.clientHeight) : 0, h && (a.left < b.left || a.right > b.left + p.clientWidth) ? mid(a.left, a.width, b.left + p.clientLeft, p.clientWidth) : 0); }
  const closed = [document.body, document.documentElement].filter(e => e && /hidden|clip/.test(getComputedStyle(e).overflowY)); if (closed.length) shut.push([root, root.scrollTop, root.scrollLeft]);
  else if (!fixed) { const a = el.getBoundingClientRect(); roll(root, mid(a.top, a.height, 0, innerHeight), a.left < 0 || a.right > innerWidth ? mid(a.left, a.width, 0, innerWidth) : 0); }
  el.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
  for (const [p, y, x] of shut) if (Math.abs(p.scrollTop - y) > 1 || Math.abs(p.scrollLeft - x) > 1) (globalThis.__gbxMoved = globalThis.__gbxMoved || []).push([p, y, x, p.scrollTop, p.scrollLeft]);
};

// A page that draws its form anew as soon as a field gets the cursor or a letter: the same field, as it stands there now.
globalThis.gbxSameField = (el, at) => { if (el.isConnected) return el;
  const like = x => !!x && x.tagName === el.tagName && x.type === el.type && (el.id ? x.id === el.id : el.name ? x.name === el.name : (x.placeholder || '') === (el.placeholder || '') && x.className === el.className), a = document.activeElement; if (like(a)) return a;
  const l = [...document.querySelectorAll(el.tagName)].filter(like), far = x => { const r = x.getBoundingClientRect(); return Math.abs(r.left - at.left) + Math.abs(r.top - at.top); };
  return l.length < 2 || !at ? l[0] || null : l.sort((p, q) => far(p) - far(q))[0]; };
