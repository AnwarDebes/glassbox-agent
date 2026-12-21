// Files a person gives the agent, as lines of text: [{text, size, bold, gap}], the form core/cvread.js reads.
//   gbxPdfLines(pages)     pages: [{width, items}] as pdf.js gives them; two columns are read one after the other
//   gbxDocxLines(bytes)    a Word file (.docx), unpacked here without any library
//   gbxTextLines(text)     plain text
(() => {
  const DATE = /(19|20)\d{2}|\b\d{1,2}[./]\d{2,4}\b|^(present|now|today|n\u00e5|d\.d\.)$/i;
  // pieces of one column -> lines; a wide gap inside a line is kept as three spaces, because that is where dates stand
  const rows = its => { const out = []; for (const i of [...its].sort((a, b) => b.y - a.y || a.x - b.x)) { const r = out.find(q => Math.abs(q.y - i.y) < Math.max(2, 0.38 * Math.min(q.size, i.size))); if (r) { r.its.push(i); r.size = Math.max(r.size, i.size); } else out.push({y: i.y, size: i.size, its: [i]}); } return out.sort((a, b) => b.y - a.y); };
  const say = r => { r.its.sort((a, b) => a.x - b.x); let s = '', end = null; for (const i of r.its) { if (end !== null) { const gap = i.x - end; if (gap > 1.7 * r.size) s += '   '; else if (gap > 0.12 * r.size && !/\s$/.test(s) && !/^\s/.test(i.s)) s += ' '; } s += i.s; end = Math.max(end === null ? -1e9 : end, i.x + i.w); }
    const chars = r.its.reduce((n, i) => n + i.s.length, 0); return {text: s.replace(/\s+$/, ''), size: Math.round(r.size * 10) / 10, bold: r.its.reduce((n, i) => n + (i.bold ? i.s.length : 0), 0) > chars * 0.6, y: r.y}; };
  // Is there an empty band down the page with real text on both sides? A band with only dates on one side is the date column of a list.
  const gutter = (its, width) => { let best = null; const all = rows(its);
    for (let x = width * 0.22; x < width * 0.78; x += 3) { const cross = its.filter(i => i.x < x - 1 && i.x + i.w > x + 1); if (cross.length > Math.max(2, its.length * 0.05)) continue;
      const L = its.filter(i => i.x + i.w <= x + 1), R = its.filter(i => i.x >= x - 1), l = rows(L), r = rows(R); if (l.length < 6 || r.length < 6) continue;
      const small = l.length < r.length ? l : r, dated = small.filter(q => DATE.test(say(q).text)).length / small.length; if (dated > 0.45) continue;
      const top = Math.max(...L.map(i => i.y)), both = all.filter(q => q.its.some(i => i.x + i.w <= x + 1) && q.its.some(i => i.x >= x - 1)).length, left = Math.max(...L.map(i => i.x + i.w)), right = Math.min(...R.map(i => i.x)); if (right - left < 9 && cross.length === 0) continue;
      if (both > 0.9 * small.length && small.every(q => say(q).text.length < 22)) continue;  // two halves of the same lines
      const score = Math.min(l.length, r.length) - 3 * cross.length + Math.min(40, right - left) / 10; if (!best || score > best.score) best = {x, score, cross, top}; }
    return best; };
  globalThis.gbxPdfLines = pages => { const out = [];
    for (const p of pages) { const its = p.items.filter(i => i.str && i.str.trim()).map(i => ({s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, size: i.height || Math.hypot(i.transform[2], i.transform[3]) || 10, bold: !!i.bold}));
      const g = gutter(its, p.width || 595), parts = [];
      if (!g) parts.push(rows(its)); else { const wide = new Set(g.cross), lowTop = Math.min(...['L', 'R'].map(k => Math.max(...its.filter(i => !wide.has(i) && (k === 'L' ? i.x + i.w <= g.x + 1 : i.x >= g.x - 1)).map(i => i.y))));
        const head = its.filter(i => wide.has(i) || i.y > lowTop + 6), rest = its.filter(i => !head.includes(i)); parts.push(rows(head), rows(rest.filter(i => i.x + i.w <= g.x + 1)), rows(rest.filter(i => i.x + i.w > g.x + 1))); }
      for (const rs of parts) { const steps = rs.slice(1).map((r, i) => rs[i].y - r.y).sort((a, b) => a - b), mid = steps[Math.floor(steps.length / 2)] || 14; rs.forEach((r, i) => { const l = say(r); if (l.text.trim()) out.push({...l, gap: !i ? out.length > 0 : rs[i - 1].y - r.y > mid * 1.35}); }); } }
    return out.map(({y, ...l}) => l); };

  // ---- zip, as far as a Word file needs it
  const unzip = async (bytes, want) => { const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), td = new TextDecoder(); let e = bytes.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('This is not a Word file');
    const out = {}; let at = v.getUint32(e + 16, true); for (let n = v.getUint16(e + 10, true); n > 0; n--) { if (v.getUint32(at, true) !== 0x02014b50) break; const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), nl = v.getUint16(at + 28, true), xl = v.getUint16(at + 30, true), cl = v.getUint16(at + 32, true), pos = v.getUint32(at + 42, true), name = td.decode(bytes.subarray(at + 46, at + 46 + nl)); at += 46 + nl + xl + cl;
      if (!want(name)) continue; const from = pos + 30 + v.getUint16(pos + 26, true) + v.getUint16(pos + 28, true), raw = bytes.subarray(from, from + size);
      out[name] = td.decode(how ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : raw); } return out; };
  const ent = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([\da-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
  const paragraphs = xml => { const out = []; for (const m of xml.matchAll(/<w:p[ >](?:(?!<w:p[ >])[\s\S])*?<\/w:p>/g)) { const p = m[0]; let s = '', bold = 0, all = 0, size = 0;
      for (const r of p.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)) { const b = /<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/.test(r[0]), z = /<w:sz w:val="(\d+)"/.exec(r[0]); let t = ''; for (const x of r[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g)) t += x[2] ? (x[2] === 'tab' ? '   ' : '\n') : ent(x[1]); s += t; const n = t.trim().length; all += n; if (b) bold += n; if (z && n) size = Math.max(size, +z[1] / 2); }
      const style = (/<w:pStyle w:val="([^"]+)"/.exec(p) || [])[1] || '', head = /heading|overskrift|title|tittel/i.test(style), list = /<w:numPr>/.test(p) || /list|liste|bullet|punkt/i.test(style);
      const ls = s.split('\n'); ls.forEach((l, i) => out.push({text: (list && !i && l.trim() ? '\u2022 ' : '') + l.replace(/\s+$/, ''), bold: head || (all > 0 && bold > all * 0.6), ...(head ? {size: Math.max(size, 14)} : size ? {size} : {size: 11})})); } return out; };
  globalThis.gbxDocxLines = async bytes => {
    const f = await unzip(bytes, n => /^word\/(document|header\d*)\.xml$/.test(n)); if (!f['word/document.xml']) throw new Error('This Word file has no text'); const out = [];
    const seen = new Set(), clean = x => x.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:(?:del|moveFrom) [\s\S]*?<\/w:(?:del|moveFrom)>/g, '');
    for (const k of Object.keys(f).filter(k => /header/.test(k)).sort()) for (const l of paragraphs(clean(f[k]))) if (l.text.trim() && !seen.has(l.text)) { seen.add(l.text); out.push(l); }
    // text boxes first (a name is often in one), then the text; a table row of short cells is one line, otherwise cell after cell
    let doc = clean(f['word/document.xml']); const boxes = []; doc = doc.replace(/<w:txbxContent>([\s\S]*?)<\/w:txbxContent>/g, (m, x) => { boxes.push(x); return ''; }); boxes.forEach(b => out.push(...paragraphs(b), {text: ''}));
    const parts = doc.split(/(<w:tbl>[\s\S]*?<\/w:tbl>)/); for (const part of parts) { if (!part.startsWith('<w:tbl>')) { out.push(...paragraphs(part)); continue; }
      const table = [...part.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map(r => [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>|<w:tc [\s\S]*?<\/w:tc>/g)].map(c => paragraphs(c[0]).filter(l => l.text.trim())));
      if (table.some(r => r.length > 1 && r.filter(c => c.length > 6).length > 1)) { const n = Math.max(...table.map(r => r.length)); for (let c = 0; c < n; c++) { table.forEach(r => out.push(...(r[c] || []))); out.push({text: ''}); } }  // a page laid out in columns
      else for (const r of table) { const a = r[0] || [], b = r.slice(1).flat(); if (r.length > 1 && a.length === 1 && b.length) { out.push({...b[0], text: DATE.test(a[0].text) || a[0].text.length < 30 ? a[0].text + '   ' + b[0].text : b[0].text, bold: a[0].bold || b[0].bold}); out.push(...b.slice(1)); } else r.forEach(c => out.push(...c)); } }
    return out; };
  globalThis.gbxTextLines = text => String(text || '').replace(/\r\n?/g, '\n').replace(/\t+/g, '   ').split('\n').map(text => ({text}));
})();
