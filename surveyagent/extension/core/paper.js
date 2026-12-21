// A small writer of PDF files: text in Helvetica down an A4 page, real text in reading order, so that both people and the
// programs employers use can read it. No library, no server: the file is made here, from the words it is given.
//   const d = gbxPaper({title, author, lang, footer});  d.text('...', {size, font, color, ...}); ... await d.bytes()
(() => {
  // widths of the letters 32..255 in thousandths, from Adobe's published metrics for Helvetica and Helvetica Bold
  const W = {r: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 350 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611 350 350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500', b: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 350 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611 350 350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556'};
  const width = {r: W.r.split(' ').map(Number), b: W.b.split(' ').map(Number)}; width.i = width.r;
  const EXTRA = {0x20ac: 128, 0x201a: 130, 0x192: 131, 0x201e: 132, 0x2026: 133, 0x2020: 134, 0x2021: 135, 0x2c6: 136, 0x2030: 137, 0x160: 138, 0x2039: 139, 0x152: 140, 0x17d: 142, 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x2dc: 152, 0x2122: 153, 0x161: 154, 0x203a: 155, 0x153: 156, 0x17e: 158, 0x178: 159, 0x2010: 45, 0x2011: 45, 0x2212: 150, 0x202f: 32, 0x2009: 32, 0x25cf: 149, 0x25aa: 149, 0x2043: 149, 0x2192: 45};
  // the number a letter has in the file, or -1 when Helvetica has no such letter
  const code = ch => { const u = ch.codePointAt(0); return u === 9 || u === 10 ? 32 : u >= 32 && u < 127 || u >= 160 && u < 256 ? u : EXTRA[u] || -1; };
  globalThis.gbxPlainLetters = s => [...String(s)].every(c => code(c) >= 0 || /[\u200b-\u200f\ufe0f\ufeff]/.test(c));  // can this be written with the built-in letters?
  const A4 = [595.28, 841.89], n2 = x => (Math.round(x * 100) / 100).toString();
  const measure = (s, size, font = 'r') => { let w = 0; for (const ch of String(s)) { const c = code(ch); w += c < 0 ? 0 : width[font][c - 32]; } return w * size / 1000; };
  globalThis.gbxPaper = (o = {}) => {
    const M = o.margin || 56, bottom = 58, T = o.tight || 1, pages = [], links = [], d = {lost: 0, pages, y: 0};
    let ops;
    const page = () => { ops = []; pages.push(ops); links.push([]); d.y = A4[1] - M; };
    const str = s => { let out = '('; for (const ch of String(s)) { const c = code(ch); if (c < 0) { if (!/[\u200b-\u200f\ufe0f\ufeff]/.test(ch)) d.lost++; continue; } out += c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 127 ? String.fromCharCode(c) : '\\' + c.toString(8).padStart(3, '0'); } return out + ')'; };
    const rgb = c => c.match(/\w\w/g).map(h => n2(parseInt(h, 16) / 255)).join(' ');
    const put = (s, x, y, size, font, color) => { ops.push(`BT /${font.toUpperCase()} ${n2(size)} Tf ${rgb(color)} rg 1 0 0 1 ${n2(x)} ${n2(y)} Tm ${str(s)} Tj ET`); };
    d.room = A4[0] - 2 * M; d.measure = measure;
    d.keep = h => { if (d.y - h < bottom) page(); };  // what belongs together is not torn apart by the end of a page
    d.space = h => { d.y -= h * (T < 1 ? T * T : 1); };
    d.rule = (color = 'd5dbe6', h = 0.7) => { ops.push(`${rgb(color)} RG ${h} w ${M} ${n2(d.y)} m ${n2(A4[0] - M)} ${n2(d.y)} l S`); };
    d.wrap = (s, size, font, w, lead = 0) => { const out = []; let first = lead; for (const para of String(s).split('\n')) { let line = ''; for (let word of para.split(/ +/)) {
        while (measure(word, size, font) > w) { let k = word.length - 1; while (k > 1 && measure(word.slice(0, k), size, font) > w) k--; if (line) out.push(line); out.push(word.slice(0, k)); word = word.slice(k); line = ''; }  // a word longer than the line
        const t = line ? line + ' ' + word : word; if (measure(t, size, font) <= w - (out.length ? 0 : first) || !line) line = t; else { out.push(line); line = word; } } out.push(line); } return out; };
    // one piece of text: {size, font: r|b|i, color, lead (line height), left (indent), mark (put before it), right (text at the right edge of its first line), label (in bold, in front), after, link}
    d.text = (s, q = {}) => {
      const size = q.size || 10, font = q.font || 'r', color = q.color || '1a2234', lead = (q.lead || size * 1.36) * T, x = M + (q.left || 0), lab = q.label ? measure(q.label, size, 'b') + size * 0.5 : 0, side = q.right ? measure(q.right, q.rsize || size, 'r') + 14 : 0;
      const lines = d.wrap(s, size, font, d.room - (q.left || 0) - side, lab);
      lines.forEach((l, i) => {
        if (d.y - lead < bottom) page();
        d.y -= lead; const y = d.y + lead * 0.26;
        if (i === 0 && q.mark) put(q.mark, x - (q.hang || 11), y, size, 'r', q.mcolor || color);
        if (i === 0 && lab) put(q.label, x, y, size, 'b', color);
        const lx = q.align === 'center' ? M + (d.room - measure(l, size, font)) / 2 : i === 0 ? x + lab : x;
        if (l) put(l, lx, y, size, font, color);
        if (i === 0 && q.right) put(q.right, A4[0] - M - measure(q.right, q.rsize || size), y, q.rsize || size, 'r', q.rcolor || '5b6477');
        if (q.link) links[links.length - 1].push([lx, y - 2, lx + measure(l, size, font), y + size, q.link]);
      });
      d.y -= q.after || 0;
      return lines.length;
    };
    // several short pieces on one line, each perhaps with an address behind it, joined by a separator
    d.parts = (list, q = {}) => { const size = q.size || 9.5, lead = q.lead || size * 1.45, sep = '   |   '; let x = M; d.keep(lead); d.y -= lead;
      list.forEach((p, i) => { const w = measure(p.text, size); if (i) { if (x + measure(sep, size) + w > A4[0] - M) { x = M; d.keep(lead); d.y -= lead; } else { put(sep, x, d.y + 3, size, 'r', 'a9b1c1'); x += measure(sep, size); } }
        put(p.text, x, d.y + 3, size, 'r', q.color || '404a60'); if (p.link) links[links.length - 1].push([x, d.y + 1, x + w, d.y + size + 2, p.link]); x += w; }); d.y -= q.after || 0; };
    page();
    // the file itself: numbered objects, pages compressed the way every reader knows
    d.bytes = async () => {
      if (o.footer && pages.length > 1) pages.forEach((p, i) => { ops = p; const t = o.footer + '   ' + (i + 1) + ' / ' + pages.length; put(t, A4[0] - M - measure(t, 8), 34, 8, 'r', '8a93a5'); });
      const enc = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255), chunks = [], at = []; let len = 0;
      const add = b => { chunks.push(b); len += b.length; }, obj = (n, head, stream) => { at[n] = len; add(enc(n + ' 0 obj\n' + head)); if (stream) { add(enc('\nstream\n')); add(stream); add(enc('\nendstream')); } add(enc('\nendobj\n')); };
      const hex = s => '<FEFF' + Array.from({length: s.length}, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase() + '>';
      const squeeze = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      add(Uint8Array.of(37, 80, 68, 70, 45, 49, 46, 55, 10, 37, 226, 227, 207, 211, 10));
      const P = 7, kids = pages.map((_, i) => P + i * 2), first = P + pages.length * 2; let next = first; const notes = [];
      links.forEach((l, i) => { notes[i] = l.map(([a, b, c, e, u]) => { const n = next++; return [n, `<</Type/Annot/Subtype/Link/Rect[${[a, b, c, e].map(n2).join(' ')}]/Border[0 0 0]/A<</S/URI/URI(${u.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, encodeURIComponent)})>>>>`]; }); });
      obj(1, `<</Type/Catalog/Pages 2 0 R/Lang(${o.lang || 'en'})/ViewerPreferences<</DisplayDocTitle true>>>>`); obj(2, `<</Type/Pages/Kids[${kids.map(k => k + ' 0 R').join(' ')}]/Count ${pages.length}>>`);
      ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique'].forEach((f, i) => obj(3 + i, `<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`));
      obj(6, `<</Title ${hex(o.title || '')}/Author ${hex(o.author || '')}>>`);
      for (let i = 0; i < pages.length; i++) { obj(kids[i], `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${A4.join(' ')}]/Resources<</Font<</R 3 0 R/B 4 0 R/I 5 0 R>>>>/Contents ${kids[i] + 1} 0 R${notes[i].length ? '/Annots[' + notes[i].map(x => x[0] + ' 0 R').join(' ') + ']' : ''}>>`);
        const z = await squeeze(enc(pages[i].join('\n'))); obj(kids[i] + 1, `<</Length ${z.length}/Filter/FlateDecode>>`, z); }
      notes.flat().forEach(([n, body]) => obj(n, body));
      const xref = len; add(enc(`xref\n0 ${next}\n0000000000 65535 f \n` + Array.from({length: next - 1}, (_, i) => String(at[i + 1]).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${next}/Root 1 0 R/Info 6 0 R>>\nstartxref\n${xref}\n%%EOF\n`));
      const out = new Uint8Array(len); let k = 0; for (const c of chunks) { out.set(c, k); k += c.length; } return out;
    };
    return d;
  };
  globalThis.gbxB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
})();
