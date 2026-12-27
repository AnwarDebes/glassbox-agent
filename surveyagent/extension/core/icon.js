// What a small picture shows: a bin, a gear, a heart. For buttons that carry no name at all, neither in their text nor in the code of the page.
// The picture is drawn once more, small and in black and white; what can be said about it in yes and no goes to a Tsetlin Machine (icon_model.js)
// that was trained on open icon sets and tested on sets it had never seen. How sure it is comes with the word.
//   gbxInk(el)          -> {dots: Uint8Array of 24 x 24, wide: width / height} or null when there is no picture that can be read
//   gbxInkFacts(ink)    -> Uint8Array, one yes or no for each name in gbxInkNames()
//   gbxIcon(el)         -> {word: 'trash', p: the chance that it is right} or null when it shows none of the words it knows
//   gbxPic(el), gbxPicWord(pic)  the same in two halves: the first in the page, the second in the background
//   gbxSign(el)         -> '+' | '-' | ''
(() => {
  const N = 24, S = 3, W = N * S, SKIP = 'defs,clipPath,mask,symbol,marker,pattern,linearGradient,radialGradient,filter,title,desc,style', SHAPES = 'path,line,circle,ellipse,rect,polyline,polygon';
  let pen = null; const fresh = () => { const c = document.createElement('canvas'); c.width = c.height = W; return c.getContext('2d', {willReadFrequently: true}); };

  // ---- the colours: what differs from the ground is ink
  const rgba = s => { const m = /rgba?\(([^)]+)\)/.exec(String(s)); if (!m) return null; const v = m[1].split(/[\s,\/]+/).map(x => /%$/.test(x) ? parseFloat(x) / 100 : parseFloat(x)); return [v[0], v[1], v[2], v[3] === undefined ? 1 : v[3]]; };
  const ground = el => { for (let p = el; p; p = p.parentElement || (p.getRootNode && p.getRootNode().host)) { const c = rgba(getComputedStyle(p).backgroundColor); if (c && c[3] > 0.6) return c; } return [255, 255, 255, 1]; };
  // the points of the drawing that are ink, measured against the ground it was drawn on
  const inkOf = (g, base) => { const p = g.getImageData(0, 0, W, W).data, d = new Uint8Array(W * W); let top = 0; for (let i = 0; i < d.length; i++) { const j = i * 4, v = Math.max(Math.abs(p[j] - base[0]), Math.abs(p[j + 1] - base[1]), Math.abs(p[j + 2] - base[2])); d[i] = v; if (v > top) top = v; } if (top < 24) return null; const t = top * 0.36; for (let i = 0; i < d.length; i++) d[i] = d[i] > t ? 1 : 0; return d; };
  const boxOf = d => { let x0 = W, y0 = W, x1 = -1, y1 = -1; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (d[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : {x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1}; };
  // draws twice: once to see where the ink is, once so that it fills the square. paint(g, k, dx, dy) draws with that scale and shift
  const twice = (g, base, paint) => {
    const clear = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; g.fillRect(0, 0, W, W); };
    clear(); paint(g, 1, 0, 0); let d = inkOf(g, base), b = d && boxOf(d); if (!b || (b.w < 3 && b.h < 3)) return null;
    const k = W / Math.max(b.w, b.h), dx = (W - b.w * k) / 2 - b.x * k, dy = (W - b.h * k) / 2 - b.y * k; clear(); paint(g, k, dx, dy); d = inkOf(g, base); if (!d) return null;
    const dots = new Uint8Array(N * N); let n = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let c = 0; for (let a = 0; a < S; a++) for (let e = 0; e < S; e++) c += d[(y * S + a) * W + x * S + e]; if (c > 3) { dots[y * N + x] = 1; n++; } }
    return n < 6 || n > N * N * 0.97 ? null : {dots, wide: b.w / b.h}; };

  // ---- pictures drawn with lines (svg)
  const num = (e, k) => { try { return e[k].baseVal.value; } catch (x) { return parseFloat(e.getAttribute(k)) || 0; } };
  const pathOf = e => { const p = new Path2D(), v = k => num(e, k); switch (e.localName) {
    case 'path': return new Path2D(e.getAttribute('d') || '');
    case 'line': p.moveTo(v('x1'), v('y1')); p.lineTo(v('x2'), v('y2')); return p;
    case 'circle': p.arc(v('cx'), v('cy'), v('r'), 0, Math.PI * 2); return p;
    case 'ellipse': p.ellipse(v('cx'), v('cy'), v('rx'), v('ry'), 0, 0, Math.PI * 2); return p;
    case 'rect': { const w = v('width'), h = v('height'), r = Math.min(v('rx') || v('ry'), w / 2, h / 2); if (r > 0 && p.roundRect) p.roundRect(v('x'), v('y'), w, h, r); else p.rect(v('x'), v('y'), w, h); return p; }
    default: { const l = (e.getAttribute('points') || '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []; for (let i = 0; i + 1 < l.length; i += 2) p[i ? 'lineTo' : 'moveTo'](+l[i], +l[i + 1]); if (e.localName === 'polygon') p.closePath(); return p; } } };
  const own = e => { const l = e.transform && e.transform.baseVal, m = l && l.numberOfItems ? new DOMMatrix() : null; if (m) for (let i = 0; i < l.numberOfItems; i++) m.multiplySelf(DOMMatrix.fromMatrix(l.getItem(i).matrix)); return m; };
  // every shape of the picture with the way from its own numbers to the screen; <use> brings a shape that stands somewhere else in the page
  const shapesOf = svg => { const out = [], put = (e, m) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return; let o = 1; for (let p = e; p && p !== svg.parentElement; p = p.parentElement) { const v = parseFloat(getComputedStyle(p).opacity); if (v < 1) o *= v; if (p === svg) break; } if (o > 0.05) out.push({e, m, s, o}); };
    for (const e of svg.querySelectorAll(SHAPES + ',use')) { if (e.closest(SKIP) && svg.contains(e.closest(SKIP))) continue; const m = e.getScreenCTM && e.getScreenCTM(); if (!m) continue; if (e.localName !== 'use') { put(e, DOMMatrix.fromMatrix(m)); continue; }
      const id = (e.getAttribute('href') || e.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '').split('#'), t = !id[0] && id[1] && e.getRootNode().getElementById(id[1]); if (!t) continue; let base = DOMMatrix.fromMatrix(m).translate(num(e, 'x'), num(e, 'y'));
      const vb = t.localName === 'symbol' && t.viewBox && t.viewBox.baseVal; if (vb && vb.width) { const r = svg.viewBox && svg.viewBox.baseVal, w = num(e, 'width') || (r && r.width) || svg.clientWidth || vb.width, h = num(e, 'height') || (r && r.height) || svg.clientHeight || vb.height, k = Math.min(w / vb.width, h / vb.height); base = base.translate((w - vb.width * k) / 2, (h - vb.height * k) / 2).scale(k).translate(-vb.x, -vb.y); }
      for (const x of t.matches(SHAPES) ? [t] : t.querySelectorAll(SHAPES)) { let c = new DOMMatrix(); for (let p = x; p && p !== t.parentElement; p = p.parentElement) { const q = own(p); if (q) c = q.multiply(c); if (p === t) break; } put(x, base.multiply(c)); } }
    return out; };
  const color = (c, el) => /^url|context/.test(c) ? 'rgb(119,119,119)' : c === 'currentcolor' ? getComputedStyle(el).color : c;
  const svgInk = (svg, base) => { const r = svg.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return null; const l = shapesOf(svg); if (!l.length || l.length > 60) return null; const z = W / Math.max(r.width, r.height); pen = pen || fresh();
    return twice(pen, base, (g, k, dx, dy) => { for (const x of l) { let p; try { p = pathOf(x.e); } catch (e) { continue; } const s = x.s, m = x.m; g.setTransform(k * z * m.a, k * z * m.b, k * z * m.c, k * z * m.d, k * z * (m.e - r.left) + dx, k * z * (m.f - r.top) + dy);
      if (s.fill !== 'none' && x.e.localName !== 'line') { g.globalAlpha = x.o * (parseFloat(s.fillOpacity) || (s.fillOpacity === '0' ? 0 : 1)); g.fillStyle = color(s.fill, x.e); g.fill(p, s.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'); }
      const w = parseFloat(s.strokeWidth); if (s.stroke !== 'none' && w > 0) { g.globalAlpha = x.o * (parseFloat(s.strokeOpacity) || (s.strokeOpacity === '0' ? 0 : 1)); g.strokeStyle = color(s.stroke, x.e); g.lineWidth = s.vectorEffect === 'non-scaling-stroke' ? w / Math.sqrt(Math.abs(m.a * m.d - m.b * m.c) || 1) : w; g.lineCap = s.strokeLinecap; g.lineJoin = s.strokeLinejoin; g.stroke(p); } } }); };

  // ---- pictures that are a letter of an icon font, and small image files of the same website
  const glyphOf = el => { for (const e of [el, ...el.querySelectorAll('i,span,b,em,div')].slice(0, 6)) { for (const q of ['::before', '::after']) { const s = getComputedStyle(e, q), t = s.content.replace(/^["']|["']$/g, ''); if (t && t !== 'none' && t !== 'normal' && [...t].length < 3 && !/[\p{L}\p{N}\s]/u.test(t)) return {t, s}; } const t = e.childElementCount ? '' : (e.textContent || '').trim(); if (t && [...t].length < 3 && /[\ue000-\uf8ff]/.test(t)) return {t, s: getComputedStyle(e)}; } return null; };
  const fontInk = (q, base) => { const f = k => `${q.s.fontStyle} ${q.s.fontWeight} ${k}px ${q.s.fontFamily}`; if (document.fonts && !document.fonts.check(f(24), q.t)) return null; pen = pen || fresh(); const draw = t => twice(pen, base, (g, k, dx, dy) => { g.setTransform(k, 0, 0, k, dx, dy); g.font = f(44); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = q.s.color; g.fillText(t, W / 2, W / 2); }), a = draw(q.t), none = a && draw('\u{10fffe}'); return a && none && a.dots.every((x, i) => x === none.dots[i]) ? null : a; };
  const imgInk = (img, base) => { if (!img.complete || !img.naturalWidth) return null; try { const g = fresh(), z = W / Math.max(img.naturalWidth, img.naturalHeight); return twice(g, base, (g, k, dx, dy) => { g.setTransform(k, 0, 0, k, dx, dy); g.drawImage(img, 0, 0, img.naturalWidth * z, img.naturalHeight * z); }); } catch (e) { return null; } };

  globalThis.gbxInk = el => { try { const svg = el.localName === 'svg' ? el : [...el.querySelectorAll('svg')].find(s => s.getBoundingClientRect().width > 3), base = ground(el), other = base[0] + base[1] + base[2] > 382 ? [0, 0, 0, 1] : [255, 255, 255, 1]; if (svg) return svgInk(svg, base) || svgInk(svg, other); const q = glyphOf(el); if (q) return fontInk(q, base) || fontInk(q, other); const img = el.localName === 'img' ? el : el.querySelector('img'); return img ? imgInk(img, base) || imgInk(img, other) : null; } catch (e) { return null; } };

  // ---- what can be said about the picture in yes and no
  let names = null; const NAMES = []; const facts = (ink, name) => { const D = ink.dots, F = [], add = (v, n) => { F.push(v ? 1 : 0); if (name) NAMES.push(n()); }, at = (x, y) => x >= 0 && y >= 0 && x < N && y < N ? D[y * N + x] : 0;
    for (let i = 0; i < N * N; i++) add(D[i], () => `dot ${i % N},${i / N | 0}`);
    // what lies outside the picture; what is neither outside nor ink is a hole
    const out = new Uint8Array(N * N), run = (seed, ok, mark, eight) => { const st = [seed]; let n = 0, sx = 0, sy = 0; mark[seed] = 1; while (st.length) { const i = st.pop(), x = i % N, y = i / N | 0; n++; sx += x; sy += y; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { if ((!a && !b) || (!eight && a && b)) continue; const u = x + a, v = y + b, j = v * N + u; if (u >= 0 && v >= 0 && u < N && v < N && !mark[j] && ok(j)) { mark[j] = 1; st.push(j); } } } return {n, x: sx / n, y: sy / n}; };
    for (let i = 0; i < N; i++) for (const j of [i, (N - 1) * N + i, i * N, i * N + N - 1]) if (!D[j] && !out[j]) run(j, k => !D[k], out, false);
    const seen = out.slice(), holes = [], mark = new Uint8Array(N * N), parts = []; for (let i = 0; i < N * N; i++) { if (!D[i] && !seen[i]) { const h = run(i, k => !D[k], seen, false); if (h.n > 1) holes.push(h); } if (D[i] && !mark[i]) { const p = run(i, k => D[k], mark, true); if (p.n > 1) parts.push(p); } } holes.sort((a, b) => b.n - a.n); parts.sort((a, b) => b.n - a.n);
    const ink_ = D.reduce((a, b) => a + b, 0), hole_ = holes.reduce((a, h) => a + h.n, 0);
    // coarser: 8 x 8 cells of ink, 12 x 12 cells of the shape with its holes filled
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let c = 0; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) c += D[(v * 3 + b) * N + u * 3 + a]; for (const t of [1, 4, 8]) add(c >= t, () => `cell ${u},${v} ink ${t}+`); }
    for (let v = 0; v < 12; v++) for (let u = 0; u < 12; u++) { let c = 0; for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) c += out[(v * 2 + b) * N + u * 2 + a] ? 0 : 1; add(c > 1, () => `shape ${u},${v}`); }
    for (const t of [1, 2, 3, 4, 6]) { add(holes.length >= t, () => `holes ${t}+`); add(parts.length >= t + 1, () => `parts ${t + 1}+`); } for (const t of [0.05, 0.15, 0.3, 0.5]) add(hole_ / (N * N) >= t, () => `hole area ${t}+`);
    for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) { add(holes[0] && (holes[0].x / 8 | 0) === u && (holes[0].y / 8 | 0) === v, () => `big hole at ${u},${v}`); add(parts[1] && (parts[1].x / 8 | 0) === u && (parts[1].y / 8 | 0) === v, () => `second part at ${u},${v}`); }
    for (const t of [0.35, 0.6, 0.85]) { add(ink.wide <= t, () => `narrower than ${t}`); add(ink.wide >= 1 / t, () => `wider than ${(1 / t).toFixed(2)}`); } for (const t of [0.12, 0.2, 0.3, 0.42, 0.58, 0.75]) add(ink_ / (N * N) >= t, () => `ink ${t}+`);
    const twin = f => { let c = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (D[y * N + x] && f(x, y)) c++; return c / (ink_ || 1); }, M = N - 1; for (const [n, f] of [['left and right', (x, y) => at(M - x, y)], ['top and bottom', (x, y) => at(x, M - y)], ['a quarter turn', (x, y) => at(M - y, x)], ['a half turn', (x, y) => at(M - x, M - y)], ['the diagonal', (x, y) => at(y, x)]]) { const v = twin(f); for (const t of [0.72, 0.9]) add(v >= t, () => `same by ${n} ${t}+`); }
    // how often a line across the picture meets ink
    for (let i = 1; i < N; i += 3) { let r = 0, c = 0; for (let j = 0; j < N; j++) { if (at(j, i) && !at(j - 1, i)) r++; if (at(i, j) && !at(i, j - 1)) c++; } for (const t of [1, 2, 3, 4]) { add(r >= t, () => `row ${i} meets ink ${t}+`); add(c >= t, () => `column ${i} meets ink ${t}+`); } }
    // which way the edges run, in 6 x 6 cells
    for (let v = 0; v < 6; v++) for (let u = 0; u < 6; u++) { let h = 0, w = 0, a = 0, b = 0; for (let y = v * 4; y < v * 4 + 4; y++) for (let x = u * 4; x < u * 4 + 4; x++) { const gx = at(x + 1, y) - at(x - 1, y), gy = at(x, y + 1) - at(x, y - 1); if (gy && !gx) h++; else if (gx && !gy) w++; else if (gx && gy) { if (gx * gy < 0) a++; else b++; } } add(h > 2, () => `flat edge ${u},${v}`); add(w > 2, () => `upright edge ${u},${v}`); add(a > 1, () => `edge falling ${u},${v}`); add(b > 1, () => `edge rising ${u},${v}`); }
    return Uint8Array.from(F); };
  globalThis.gbxInkFacts = ink => facts(ink, false);
  globalThis.gbxInkNames = () => { if (!names) { NAMES.length = 0; facts({dots: new Uint8Array(N * N), wide: 1}, true); names = NAMES.slice(); } return names; };

  // ---- the machine: every rule names dots and facts that must be there and others that must not; the rules that hold vote for their word
  let model = null; const load = () => { if (model || !globalThis.GBX_ICON) return model; const b = s => s ? s.split('.').map(x => parseInt(x, 36)) : []; return (model = {words: GBX_ICON.words, bias: GBX_ICON.bias, sure: GBX_ICON.sure, rules: GBX_ICON.rules.split(';').map(r => { const [k, v, p, n] = r.split(','); return {k: parseInt(k, 36), v: parseInt(v, 36), p: b(p), n: b(n)}; })}); };
  globalThis.gbxIconVotes = x => { const m = load(); if (!m) return null; const s = Float64Array.from(m.bias); next: for (const r of m.rules) { for (const j of r.p) if (!x[j]) continue next; for (const j of r.n) if (x[j]) continue next; s[r.k] += r.v; } return s; };
  const named = s => { if (!s) return null; const m = model; let a = 0, all = 0; for (let i = 1; i < s.length; i++) if (s[i] > s[a]) a = i; for (const v of s) all += Math.exp((v - s[a]) / 100); return m.words[a] ? {word: m.words[a], p: 1 / all} : null; };
  globalThis.gbxIcon = el => { const ink = load() && gbxInk(el); return ink ? named(gbxIconVotes(gbxInkFacts(ink))) : null; };
  // The page only says what can be seen (gbxPic, a short text that is kept for pictures drawn alike); the rules are asked in the background (gbxPicWord), so that no page has to load them
  const pics = new Map(), wordsOf = new Map(), pack = x => { let t = ''; for (let i = 0; i < x.length; i += 8) { let b = 0; for (let k = 0; k < 8; k++) b = b << 1 | (x[i + k] || 0); t += String.fromCharCode(b); } return btoa(t); }, unpack = s => { const t = atob(s), x = new Uint8Array(t.length * 8); for (let i = 0; i < t.length; i++) for (let k = 0; k < 8; k++) x[i * 8 + k] = t.charCodeAt(i) >> (7 - k) & 1; return x; };
  globalThis.gbxPic = el => { const k = (el.getAttribute('class') || '') + '|' + el.innerHTML.slice(0, 4000); let v = pics.get(k); if (v === undefined) { const ink = gbxInk(el); v = ink ? pack(gbxInkFacts(ink)) : ''; if (!v && el.querySelector('img') && !(el.querySelector('img') || {}).complete) return ''; if (pics.size > 500) pics.clear(); pics.set(k, v); } return v; };
  globalThis.gbxPicWord = s => { if (!s || !load()) return null; let w = wordsOf.get(s); if (w === undefined) { w = named(gbxIconVotes(unpack(s))); if (wordsOf.size > 3000) wordsOf.clear(); wordsOf.set(s, w); } return w; };
  // a plus or a minus, bare or in a ring, told by its lines alone
  const signs = new Map(); globalThis.gbxSign = el => { const k = el.innerHTML.slice(0, 1500); let v = signs.get(k); if (v !== undefined) return v; v = ''; const ink = gbxInk(el); if (ink) { if (ink.wide >= 2.2 && ink.dots.reduce((a, b) => a + b, 0) >= N * N / ink.wide * 0.6) v = '-'; else if (ink.wide > 0.75 && ink.wide < 1.33) for (const inv of [0, 1]) { const at = (x, y) => ink.dots[y * N + x] ^ inv, run = f => { let best = 0, n = 0; for (let i = 5; i < 19; i++) { n = f(i) ? n + 1 : 0; if (n > best) best = n; } return best; }, row = Math.max(run(i => at(i, 11)), run(i => at(i, 12))), col = Math.max(run(i => at(11, i)), run(i => at(12, i))), free = [[6, 6], [15, 6], [6, 15], [15, 15]].every(([x, y]) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (at(x + a, y + b)) return false; return true; }); if (free && row >= 8 && col >= 8) { v = '+'; break; } if (free && row >= 8 && col <= 5) { v = '-'; break; } } } if (signs.size > 300) signs.clear(); signs.set(k, v); return v; };
})();
