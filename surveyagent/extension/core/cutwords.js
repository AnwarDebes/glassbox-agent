// A text of any language cut into words, the same way for the word books (train/make_lexicon.cjs) and for the agent.
//   gbxCutWords('Turn off the lights', 'en')   [{w: 'turn_off', a: 0, b: 8}, {w: 'the', …}, {w: 'lights', …}]
(() => {
  const NOSPACE = /^(?:zh|tw|ja|th|lo|km|my)$/, seg = {}, segmenter = l => seg[l] || (seg[l] = new Intl.Segmenter(l === 'tw' ? 'zh-Hant' : l, {granularity: 'word'}));
  // two English words that are one: "turn off"
  const TWO = new Set('turn on,turn off,switch on,switch off,log in,log out,sign in,sign out,sign up,set up,check in,check out,pick up,look for,find out,get rid of,home page,at least,right now'.split(',')), LONG = 3;
  const plainAr = w => w.replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0649/g, '\u064a');
  // the small words Arabic writes on to the next word: and, with, for, the
  const bareAr = w => { let x = plainAr(w), m = /^(?:\u0648|\u0641)?(?:\u0628|\u0643)?\u0627\u0644(?=.{3})|^(?:\u0648|\u0641)?\u0644\u0644(?=.{3})/.exec(x); if (m) x = x.slice(m[0].length); return x; };
  const bareHe = w => w.replace(/[\u0591-\u05c7]/g, '');
  globalThis.gbxBareWord = (w, l) => l === 'ar' ? bareAr(w) : l === 'fa' || l === 'ur' ? plainAr(w).replace(/\u200c/g, '') : l === 'he' ? bareHe(w) : w;
  globalThis.gbxCutWords = (text, l) => { const s = String(text), out = []; const put = (t, a) => { const w = gbxBareWord(t.normalize('NFKC').toLowerCase().replace(/[\u2019\u02bc]/g, "'").replace(/[\u00ad\u0307]/g, ''), l); if (w) out.push({w, a, b: a + t.length}); };
    if (NOSPACE.test(l)) for (const x of segmenter(l).segment(s)) { if (x.isWordLike) put(x.segment, x.index); }
    else for (const m of s.matchAll(/\u0001|[\p{L}\p{N}\p{M}\u200c]+(?:['\u2019\u02bc-][\p{L}\p{N}\p{M}]+)*/gu)) put(m[0], m.index);
    if (l !== 'en') return out; const two = []; for (let i = 0; i < out.length; i++) { let n = 0; for (let k = LONG; k > 1 && !n; k--) if (i + k <= out.length && TWO.has(out.slice(i, i + k).map(x => x.w).join(' '))) n = k; if (n) { two.push({w: out.slice(i, i + n).map(x => x.w).join('_'), a: out[i].a, b: out[i + n - 1].b}); i += n - 1; } else two.push(out[i]); } return two; };
})();
