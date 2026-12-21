// Reads a file the person picked in the panel. Nothing leaves the computer: PDF files are read by pdf.js (lib/pdfjs, Apache-2.0),
// Word files by a small reader of our own (core/files.js), and two Tsetlin Machines say what each line is (core/cvread.js).
//   readFileLines(file)   -> lines of text, with their size and whether they are bold
//   readCvFile(file)      -> {facts, title, words}   what the CV says, ready to be looked over and saved in Memory
//   fileB64(file)         -> its bytes as text, to keep the file itself
let pdfLib = null;
async function pdfPages(bytes) {
  if (!pdfLib) { pdfLib = await import(chrome.runtime.getURL('lib/pdfjs/pdf.min.mjs')); pdfLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdfjs/pdf.worker.min.mjs'); }
  const task = pdfLib.getDocument({data: bytes, verbosity: 0, isEvalSupported: false, disableFontFace: true, useSystemFonts: false}), doc = await task.promise, pages = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, 12); n++) { const p = await doc.getPage(n), c = await p.getTextContent(); await p.getOperatorList();  // only then are the names of the fonts known
      const bold = new Map(), isBold = f => { if (!bold.has(f)) { let b = false; try { b = /bold|black|heavy|semibold|demi/i.test(p.commonObjs.get(f).name || ''); } catch (e) {} bold.set(f, b); } return bold.get(f); };
      pages.push({width: p.view[2], items: c.items.map(i => ({...i, bold: isBold(i.fontName)}))}); }
  } finally { task.destroy(); }
  return pages;
}
async function readFileLines(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()), sig = String.fromCharCode(...bytes.slice(0, 4));
  if (sig === '%PDF') return gbxPdfLines(await pdfPages(bytes));
  if (sig.startsWith('PK')) return gbxDocxLines(bytes);
  if (/\.(doc|pages|odt|rtf)$/i.test(file.name)) throw new Error('I can read PDF, Word (.docx) and text files. Save this one as PDF first');
  return gbxTextLines(new TextDecoder().decode(bytes));
}
async function readCvFile(file) {
  if (file.size > 15e6) throw new Error('This file is too large, over 15 MB');
  const lines = await readFileLines(file).catch(e => { throw new Error(/password/i.test(String(e && e.name)) ? 'This PDF is locked with a password' : String(e && e.message || e)); }), words = lines.map(l => l.text || '').join(' ').split(/\s+/).filter(Boolean).length;
  if (words < 12) throw new Error('There is no text in this file. It may be a picture of a CV; save it as a PDF with text from the program it was written in');
  return {...gbxReadCv(lines), words};
}
const fileB64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => no(new Error('The file could not be read')); r.readAsDataURL(file); });
