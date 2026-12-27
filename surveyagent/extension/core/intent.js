// Instructions: turn what a person wrote into steps the agent can carry out.
//   gbxSplit(text)            one sentence per step ("then", "and click ...", full stops and new lines all split)
//   gbxIntentFeatures(s)      named yes/no facts about a sentence: its words, word pairs, whether it holds a quote or an address
//   gbxParseTask(text)        every sentence classified by the intent model (which kind of step is this?) and its
//                             details read out by a small grammar (which button, what text, which tab)
// The intent model is a Tsetlin Machine; the clause that decided is kept with the step so it can be shown.
// A sentence that no clause supports, or whose details cannot be read, becomes {type: 'unknown'}: nothing is guessed.
(() => {
  const QRX = /"([^"]+)"|\u201c([^\u201d]+)\u201d|\u00ab([^\u00bb]+)\u00bb|(?<![\p{L}\p{N}])'([^']+)'(?![\p{L}\p{N}])/gu;
  const TLD = 'com|org|net|no|io|dev|app|ai|co|uk|de|se|dk|fi|fr|es|it|nl|eu|us|ca|au|ch|at|be|pl|in|jp|br|edu|gov|info|me|tv|xyz|shop|store|blog|wiki|html?';
  const URX = new RegExp('(?:https?:\\/\\/|file:\\/\\/\\/?)[^\\s,;]+|\\b(?:localhost|\\d{1,3}(?:\\.\\d{1,3}){3})(?::\\d+)?(?:\\/[^\\s,;]*)?|\\b[\\w-]+(?:\\.[\\w-]+)*\\.(?:' + TLD + ')\\b(?:[\\/:][^\\s,;]*)?', 'gi');
  const POLITE = /^(?:please|kindly|now|then|and|also|next|first|finally|after that|afterwards|can you|could you|would you|will you|i want you to|i need you to|i would like you to|i'd like you to|you should|vennligst|deretter|s\u00e5)[,\s]+/i;
  const VERBS = 'play|watch|pause|resume|like|subscribe|skip|accept|reject|show|buy|translate|summarize|spill|finn|vis|click|press|tap|hit|push|type|write|enter|input|paste|put|set|change|select|choose|pick|check|tick|uncheck|untick|enable|disable|open|go|navigate|visit|scroll|wait|pause|submit|send|close|switch|search|google|read|extract|copy|get|grab|hover|fill|complete|log|sign|reload|refresh|find|locate|highlight|take|capture|bookmark|zoom|clear|empty|remember|forget|stop|answer|download|mute|unmute|pin|unpin|duplicate|list|klikk|trykk|skriv|velg|\u00e5pne|g\u00e5|s\u00f8k|lukk|bytt|vent|les|logg|apply(?= (?:to|for|on|there|here|now))|(?:make|create|lag|lage|opprett)(?= (?:a|an|my|the|me|en|et|min|meg)\\b)|fyll(?= ut)|remind(?= me)|minn(?= meg)|tell(?= me (?:when|if|as))|si(?= fra)';

  // ---- sentences; a full stop after "Dr", "No", "St", one letter or the day in "5. Mai" ends none
  const SHORT = /(?<![\p{L}\p{N}])(?:dr|mr|mrs|ms|prof|st|ave|blvd|rd|mt|ft|no|nos|nr|vs|etc|approx|ca|inc|ltd|co|corp|jr|sr|e\.g|i\.e|a\.m|p\.m|fig|vol|dept|est|min|max|bl\.a|f\.eks|z\.b|str|tel|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|okt|nov|dec|dez|des|\p{Lu}|\d{1,2}(?=$))$/iu;
  // "My age is 31. Answer the survey" are two sentences; "on the 31. December" is one
  const ANEW = new RegExp('^\\.\\s+(?:(?:i|my|please|then|also|use|jeg|min|mitt|mine)(?!\\p{L})|(?:' + VERBS + ')(?=\\s|$))', 'iu');
  globalThis.gbxSplit = text => {
    const parts = [];
    for (const line of String(text || '').split(/\r?\n/)) {
      let quote = false, cur = '';
      const push = () => { const s = cur.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s*/, '').trim(); if (/[\p{L}\p{N}]/u.test(s)) parts.push(s); cur = ''; };
      for (let i = 0; i < line.length; i++) { const ch = line[i], rest = line.slice(i);
        if (ch === '"') quote = !quote; else if (ch === '\u201c') quote = true; else if (ch === '\u201d') quote = false;
        else if (ch === "'" && quote !== true && /(?:^|[\s(,:])$/.test(line.slice(0, i)) && /^'[^\s'][^']*(?:'(?=\p{L})[^']*)*'(?![\p{L}\p{N}])/u.test(rest)) quote = "'"; else if (ch === "'" && quote === "'" && !/^'\p{L}/u.test(rest)) quote = false;
        if (!quote) {
          if (ch === ';' || ((ch === '.' || ch === '!') && /\s/.test(line[i + 1] || ' ') && !(ch === '.' && SHORT.test(cur) && /^\.\s+\S/.test(rest) && !(/\d$/.test(cur) && /^\.\s+\p{Lu}/u.test(rest) && ANEW.test(rest))))) { push(); continue; }
          let m = /^,?\s+(?:and\s+)?(?:then|after that|afterwards|deretter|s\u00e5)[,\s]+/i.exec(rest) ||
                  new RegExp('^,?\\s+(?:and|og)\\s+(?=(?:then\\s+)?(?:' + VERBS + ')(?=\\s|$))', 'i').exec(rest) ||
                  (/^(?:if|when|whenever|for|on|in|at|into|hvis|n\u00e5r|i)\b/i.test(cur.trim()) ? null : new RegExp('^,\\s+(?=(?:' + VERBS + ')(?=\\s|$))', 'i').exec(rest));  // "For gender, choose X" is one rule
          // "type X and press Enter" stays one step: Enter belongs to the typing
          if (m && /^,?\s+(?:and|og)\s+(?:then\s+)?(?:press|hit|trykk)\s+(?:the\s+)?(?:enter|return)\b/i.test(rest) && /^(?:\S+\s+)?(?:type|write|enter|input|skriv|search|fill)/i.test(cur.trim())) m = null;
          if (m && cur.trim()) { push(); i += m[0].length - 1; continue; }
        }
        cur += ch; }
      push();
    }
    return parts;
  };

  // ---- the sentence with its quotes, addresses and numbers set aside
  function mask(src) {
    const Q = [], U = [];
    let s = String(src).replace(QRX, (m, a, b, c, d) => { Q.push(a || b || c || d); return ' \u0001' + (Q.length - 1) + '\u0001 '; });
    s = s.replace(/[.!?;,\s]+$/, '').trim();
    for (let p; (p = POLITE.exec(s));) s = s.slice(p[0].length);
    const E = s.match(/[^\s@\u0001]+@[^\s@\u0001]+\.[^\s@\u0001]+/g) || [];
    const noMail = s.replace(/[^\s@\u0001]+@[^\s@\u0001]+\.[^\s@\u0001]+/g, ' EMAIL ');
    noMail.replace(URX, u => { U.push(u.replace(/[.,;!?)]+$/, '')); return u; });
    const toks = (noMail.replace(URX, ' URL ').replace(/\u0001\d+\u0001/g, ' QUOTE ').replace(/\d+(?:[.,]\d+)?/g, ' NUM ')
      .match(/[\p{L}']+/gu) || []).map(t => /^(QUOTE|URL|NUM|EMAIL)$/.test(t) ? t : t.toLowerCase());
    return {s: s.replace(/\s+/g, ' ').trim(), Q, U, E, toks};
  }
  const FRAMES = ['open', 'newtab', 'newwindow', 'search', 'back', 'forward', 'reload', 'closetab', 'switchtab', 'closeothers', 'duptab', 'pintab', 'unpintab', 'mutetab',
    'unmutetab', 'listtabs', 'click', 'hover', 'clear', 'check', 'uncheck', 'type', 'select', 'press', 'scroll', 'wait', 'waitfor', 'read', 'find', 'screenshot', 'fill', 'submit',
    'login', 'remember', 'forget', 'bookmark', 'zoomin', 'zoomout', 'zoomreset', 'download', 'stopif', 'never', 'skip', 'answer', 'prefer'];
  globalThis.gbxIntentFeatures = src => {
    const m = mask(src), {toks, Q} = m, f = new Set();
    toks.forEach((t, i) => { f.add('w:' + t); if (i) f.add('b:' + toks[i - 1] + '_' + t); });
    if (toks.length) f.add('f:' + toks[0]);
    if (toks.length > 1) f.add('f2:' + toks[0] + '_' + toks[1]);
    f.add('nq:' + Math.min(2, Q.length));
    f.add('len:' + (toks.length <= 3 ? 's' : toks.length <= 7 ? 'm' : 'l'));
    // frames: the kinds of step whose details the grammar can read out of this sentence
    for (const type of FRAMES) { try { if (details(type, m)) f.add('g:' + type); } catch (e) {} }
    return [...f];
  };

  // ---- details
  const Q_SYN = [['age', 'alder', 'how old', 'hvor gammel'], ['gender', 'sex', 'kj\u00f8nn', 'kjonn'],
    ['email', 'e-mail', 'epost', 'e-post'], ['postcode', 'postal code', 'post code', 'zip', 'zip code', 'postnummer'],
    ['city', 'town', 'poststed'], ['name', 'navn', 'fornavn'], ['country', 'land'], ['income', 'salary', 'inntekt', 'l\u00f8nn'],
    ['phone', 'telephone', 'mobile', 'telefon', 'mobil']];
  const V_SYN = [['male', 'man', 'mann'], ['female', 'woman', 'kvinne'], ['yes', 'ja'], ['no', 'nei'],
    ["don't know", 'do not know', 'not sure', 'vet ikke']];
  const low = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const wordIn = (hay, w) => new RegExp('(?<![\\p{L}\\p{N}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'iu').test(hay);
  const widen = (s, table, loose) => { const l = low(s);
    const g = table.find(t => t.includes(l)) || (loose && table.find(t => t.some(w => wordIn(l, w))));
    return g ? [...new Set([l, ...g])] : [l]; };
  const ORD = {first: 1, second: 2, third: 3, fourth: 4, fifth: 5, last: -1, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5,
    'f\u00f8rste': 1, andre: 2, tredje: 3, siste: -1};
  const ROLE = [['button', /buttons?|knapp(?:en)?/], ['link', /links?|lenken?|hyperlink/], ['tab', /tab/], ['checkbox', /check ?box|toggle|switch|avkrysningsboks/],
    ['radio', /radio(?: button)?/], ['field', /(?:text |input )?(?:field|box|input|area)|text ?box|textarea|feltet|felt/],
    ['select', /drop-?down(?: list| menu)?|select(?: box)?|list ?box|nedtrekksliste/], ['option', /option|menu item|item|entry|choice/],
    ['image', /icon|image|picture|logo/], ['menu', /menu/]];
  const KEYS = {enter: 'Enter', return: 'Enter', escape: 'Escape', esc: 'Escape', tab: 'Tab', space: ' ', spacebar: ' ', backspace: 'Backspace',
    delete: 'Delete', 'page down': 'PageDown', 'page up': 'PageUp', pagedown: 'PageDown', pageup: 'PageUp', home: 'Home', end: 'End',
    'arrow down': 'ArrowDown', 'arrow up': 'ArrowUp', 'arrow left': 'ArrowLeft', 'arrow right': 'ArrowRight',
    'down arrow': 'ArrowDown', 'up arrow': 'ArrowUp', 'left arrow': 'ArrowLeft', 'right arrow': 'ArrowRight', down: 'ArrowDown', up: 'ArrowUp'};
  const SECRET = /pass|pwd|pin\b|secret|token|card|cvv|cvc|ssn|security/i;

  const MUST = {back: /back|tilbake|previous/i, forward: /forward|fremover/i, reload: /reload|refresh|p\u00e5 nytt/i, newtab: /tab|fane/i, newwindow: /window|vindu/i,
    closeothers: /other|except|but this|remaining/i, duptab: /duplicat|clone|copy/i, pintab: /pin/i, unpintab: /unpin/i, mutetab: /mute|silence/i, unmutetab: /unmute/i,
    listtabs: /tab|window|fane/i, screenshot: /screenshot|picture|snapshot|capture|skjermbilde/i, submit: /submit|send|hand in/i, login: /\blog|sign|logg/i,
    fill: /^(?:fill|answer|complete|do|finish|fyll|svar)\b.*(?:form|survey|questionnaire|question|skjema|unders\u00f8kelse|this page|everything)/i,
    scroll: /scroll|rull|into view/i, read: /^(?:read|extract|get|grab|copy|fetch|collect|scrape|tell me|show me|what|give me|report|les|hent)\b/i, bookmark: /bookmark|star\b/i, zoomin: /zoom|bigger|larger|increase/i,
    zoomout: /zoom|smaller|decrease/i, zoomreset: /zoom/i, open: /./, closetab: /close|lukk/i, switchtab: /tab|fane|switch|bytt/i};
  function details(type, m) {
    if (MUST[type] && !MUST[type].test(m.s)) return null;
    const back = x => String(x == null ? '' : x).replace(/\s*\u0001(\d+)\u0001\s*/g, (z, i) => ' ' + m.Q[+i] + ' ').replace(/\s+/g, ' ').trim();
    const one = x => { const q = /^\s*\u0001(\d+)\u0001\s*$/.exec(x || ''); return q ? m.Q[+q[1]] : null; };
    const txt = x => one(x) !== null ? one(x) : back(x).replace(/^(?:the|a|an|den|det)\s+/i, '').replace(/[.,;:!?]+$/, '').trim();
    const lead = rx => { const r = rx.exec(m.s); return r ? m.s.slice(r[0].length).trim() : null; };
    const url = () => { const u = m.U[0]; if (!u) return ''; return /^[a-z]+:\/\//i.test(u) ? u : (/^(localhost|\d)/i.test(u) ? 'http://' : 'https://') + u; };
    // "the second Add to cart button next to Blue Mug"
    const tgt = x0 => { let x = ' ' + String(x0 || '') + ' ', near = '', ord = 0, role = '';
      const nm = /\s(?:next to|beside|near|belonging to|in the (?:row|card|section|box|line) (?:of|with|for)|for the (?:item|product|row|entry)|under|ved siden av)\s+(.+)$/i.exec(x);
      if (nm) { near = txt(nm[1]); x = x.slice(0, nm.index) + ' '; }
      x = x.replace(/\s(first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th|f\u00f8rste|andre|tredje|siste)\s(?!(?:and\s+last\s+)?names?(?!\p{L}))/iu, (z, o) => { ord = ORD[o.toLowerCase()]; return ' '; });
      x = x.replace(/^\s*(?:the|a|an|that|this|den|det)\s+/i, ' ');
      for (const [r, rx] of ROLE) {  // "the Save button", "the button Save", "the link called Pricing"
        const a = new RegExp('\\s(' + rx.source + ')\\s*$', 'i').exec(x), b = new RegExp('^\\s*(' + rx.source + ')\\s+(?:that says|called|named|labell?ed|titled|with the text|with text|saying|for|:)?\\s*', 'i').exec(x);
        if (a && x.slice(0, a.index).trim()) { role = r; x = x.slice(0, a.index); break; }
        if (a && !x.slice(0, a.index).trim()) { if (ord) { role = r; x = ''; } break; }  // a lone "Menu" is a name, "the first link" is a kind
        if (b && x.slice(b[0].length).trim()) { role = r; x = ' ' + x.slice(b[0].length); break; }
      }
      x = x.replace(/\s(?:page|section|screen)\s*$/i, ' ').replace(/^\s*(?:the|a|an)\s+/i, ' ');
      const text = txt(x.replace(/^\s*(?:inside|into|in|on)\s+(?=\S)/i, ' '));
      return text || role || ord ? {text, role, ord, near} : null; };
    const val = x => { const v = txt(x), r = /^(?:my|the saved|the stored|mitt?|min)\s+(.+)$/i.exec(one(x) !== null ? '' : v);
      return r ? {ref: low(r[1]).replace(/\s+(?:from|in) (?:memory|my profile)$/, '')} : {value: v}; };
    const rule = (q, v, loose) => ({q: q ? (loose ? widen(q, Q_SYN, true) : [low(q)]) : [], v: v ? widen(v, V_SYN) : [], say: v || ''});
    let r, t;
    switch (type) {
      case 'open': {
        const nt = /\b(?:new|another|separate|ny) (?:tab|fane)\b|in the background/i.test(m.s);
        if (url()) return {url: url(), newtab: nt};
        t = lead(/^(?:go to|open(?: up)?|navigate to|visit|load|browse to|head (?:over )?to|take me to|bring up|show me|g\u00e5 til|\u00e5pne)\s+/i);
        if (/^(?:open|create|start|make|add)\s+(?:a |an |another |one more )?(?:new |blank |empty )*(?:tab|window|fane|vindu)\b/i.test(m.s)) return null;
        t = t && tgt(t);
        return t && t.text ? {type: 'click', a: 'click', target: t} : null; }
      case 'newtab': case 'newwindow': return {url: url()};
      case 'search': t = lead(/^(?:(?:do |run )?(?:a )?(?:web |google )?search(?:es)?(?: the web| online| google| the internet| on google)?(?: for| etter)?|google|look up|find (?:me )?(?:information|info|results) (?:about|on|for)|s\u00f8k(?: p\u00e5 nettet)?(?: etter)?)\s+/i);
        t = t && txt(t.replace(/\s+(?:on google|on the web|online|on the internet|p\u00e5 nettet)$/i, ''));
        return t ? {q: t} : null;
      case 'closetab': case 'switchtab': {
        if (m.U.length) return null;  // an address means "open", not a tab that is already there
        const rel = /\b(next|previous|prev|last|first|left|right|neste|forrige)\b/i.exec(m.s), num = /\btab (?:number |#|no\.? )?(\d+)\b/i.exec(m.s);
        r = /\b(?:tabs?|fanen?)\b\s*(?:with|titled|called|named|about|containing|for|that says|that shows|showing|on|of|med|om)?\s*(.+)$/i.exec(m.s) ||
            /^(?:switch|go|change|jump|move|return|bytt|g\u00e5)(?: back| over)? (?:to|til) (?:the )?(.+?)$/i.exec(m.s);
        const which = one(m.s.replace(/^.*?(?=\u0001)/, '')) || (m.Q[0] != null ? m.Q[0] : r ? txt(r[1].replace(/\s+tab$/i, '')) : '');
        if (num) return {index: +num[1]};
        if (which && !/^(?:tab|fane)$/i.test(which) && !(rel && which.toLowerCase() === rel[1].toLowerCase())) return {which};
        if (rel) return {rel: {prev: 'previous', left: 'previous', right: 'next', neste: 'next', forrige: 'previous'}[rel[1].toLowerCase()] || rel[1].toLowerCase()};
        return type === 'closetab' ? {} : null; }
      case 'click': t = lead(/^(?:(?:left[- ]|single[- ])?click|press|tap|hit|push|choose|pick|select|follow|activate|open|use|go to|navigate to|g\u00e5 til|klikk|trykk|velg)(?: on| p\u00e5)?\s+/i);
        if (t === null && /^(?:log|sign) ?(?:me )?(?:out|off)$|^logout$|^logg ut$/i.test(m.s)) t = m.s.replace(/ me /i, ' ');
        if (/^(?:open|create|start|make|add)\s+(?:a |an |another |one more )?(?:new |blank |empty )*(?:tab|window|fane|vindu)\b/i.test(m.s)) return null;
        t = t && tgt(t); return t ? {a: 'click', target: t} : null;
      case 'hover': t = lead(/^(?:hover|mouse|move the (?:mouse|pointer|cursor)|point|hold the mouse)(?: over| on| to| at)?\s+/i);
        t = t && tgt(t); return t ? {a: 'hover', target: t} : null;
      case 'clear': t = lead(/^(?:clear|empty|erase|wipe|delete the text (?:in|from)|remove the text (?:in|from)|t\u00f8m)\s+/i);
        t = t && tgt(t); return t ? {a: 'clear', target: t} : null;
      case 'check': case 'uncheck': t = lead(type === 'check' ? /^(?:check|tick|enable|turn on|switch on|mark|select|kryss av(?: for)?|huk av(?: for)?)\s+/i
          : /^(?:uncheck|untick|disable|turn off|switch off|unmark|deselect|clear|fjern krysset for)\s+/i);
        t = t && tgt(t); return t ? {a: type, target: t} : null;
      case 'type': {
        let s = m.s, enter = false;
        s = s.replace(/[,\s]+(?:and|then|og)?\s*(?:press|hit|trykk)\s+(?:the\s+)?(?:enter|return)(?: key)?$/i, () => { enter = true; return ''; })
             .replace(/[,\s]+and (?:submit|send)(?: it)?$/i, () => { enter = true; return ''; });
        r = /^(?:type|write|enter|input|put|paste|skriv)(?: in)?\s+(.+?)\s+(?:into|in to|inside|in|to|on|i|inn i)\s+(.+)$/i.exec(s);
        if (r) return {a: 'type', ...val(r[1]), target: tgt(r[2]), enter};
        r = /^(?:fill(?: in| out)?|set|change|populate|fyll(?: inn| ut)?)\s+(.+?)\s+(?:with|to|as|=|med|til)\s+(.+)$/i.exec(s) || /^(?:in|into|for|i)\s+(.+?),?\s+(?:type|write|enter|put|skriv)\s+(.+)$/i.exec(s);
        if (r) return {a: 'type', ...val(r[2]), target: tgt(r[1]), enter};
        r = /^(?:type|write|enter|input|skriv)(?: in)?\s+(.+)$/i.exec(s);
        return r ? {a: 'type', ...val(r[1]), target: null, enter} : null; }
      case 'select':
        r = /^(?:select|choose|pick|set|velg)\s+(.+?)\s+(?:from|in|for|under|as|on|i|fra)\s+(.+)$/i.exec(m.s);
        if (r) return {a: 'select', value: txt(r[1]), target: tgt(r[2])};
        r = /^(?:set|change)\s+(.+?)\s+to\s+(.+)$/i.exec(m.s);
        if (r) return {a: 'select', value: txt(r[2]), target: tgt(r[1])};
        r = /^(?:select|choose|pick|velg)\s+(?:the option\s+|option\s+)?(.+)$/i.exec(m.s);
        return r ? {a: 'select', value: txt(r[1]), target: null} : null;
      case 'press': { const ch = /(?<![\p{L}\d])((?:(?:ctrl|control|strg|cmd|command|meta|win|alt|option|shift)\s*[+ -]\s*)+)(f\d{1,2}|[a-z0-9]|enter|return|tab|escape|esc|delete|backspace|space|home|end|page ?up|page ?down|(?:arrow )?(?:up|down|left|right))(?![\p{L}\d])/iu.exec(m.s);
        if (ch) return {key: [...new Set(ch[1].toLowerCase().split(/[\s+-]+/).filter(Boolean).map(x => /^(?:ctrl|control|strg)$/.test(x) ? 'Control' : /^(?:alt|option)$/.test(x) ? 'Alt' : x === 'shift' ? 'Shift' : 'Meta'))].concat(KEYS[ch[2].toLowerCase()] || (ch[2].length > 1 ? ch[2].toUpperCase() : ch[2].toLowerCase())).join('+')};
        const l = m.s.toLowerCase().replace(/\b(?:the|key|button)\b/g, ' ').replace(/\s+/g, ' ');
        const k = Object.keys(KEYS).sort((a, b) => b.length - a.length).find(k => wordIn(l, k)); if (!k) return null;
        // "press Delete" is a key, "click Delete post" is a button
        const left = l.replace(k, ' ').replace(/\b(?:please|now|then|press|hit|push|tap|strike|use|trykk|p\u00e5|on|once|twice|again|times?|\d+|tast(?:en)?|keyboard|arrow|down|up|my|and|og|to|submit|send|search|confirm|in|it|that|field|box)\b/g, ' ').trim();
        return /\b(?:key|tast(?:en)?)\b/i.test(m.s) || (!left && !/^(?:please |now |then )*(?:click|klikk)\b/i.test(m.s)) ? {key: KEYS[k]} : null; }
      case 'scroll': {
        r = /^scroll(?: the page)?(?: down| up)? (?:to|until you (?:see|reach|find)|til)\s+(?!the (?:top|bottom|end|start)\b)(.+?)(?: is visible| appears| into view)?$/i.exec(m.s) || /^(?:scroll|bring)\s+(.+?)\s+into view$/i.exec(m.s);
        if (r && !/^(?:top|bottom|end|start|bunnen|toppen)$/i.test(txt(r[1]))) return {a: 'scrollto', target: tgt(r[1])};
        const d = /\b(top|start|beginning|toppen)\b/i.test(m.s) ? 'top' : /\b(bottom|end|bunnen)\b/i.test(m.s) ? 'bottom' : /\b(up|opp)\b/i.test(m.s) ? 'up' : 'down';
        const n = /(\d+)\s*(?:times|pages|screens|ganger)/i.exec(m.s);
        return {dir: d, times: n ? Math.min(20, +n[1]) : 1}; }
      case 'wait': r = /(\d+(?:[.,]\d+)?)\s*(ms|milliseconds?|s|sec|secs|seconds?|sekund(?:er)?|min|minutes?|minutt(?:er)?)?\b/i.exec(m.s);
        if (!r) return /\b(?:a|one) (?:second|moment|bit|sec)\b/i.test(m.s) ? {ms: 1000} : null;
        { const n = parseFloat(r[1].replace(',', '.')), u = (r[2] || 's').toLowerCase();
          return {ms: Math.min(120000, Math.round(/^(ms|mil)/.test(u) ? n : /^min/.test(u) ? n * 60000 : n * 1000))}; }
      case 'waitfor': t = lead(/^(?:wait|hold on|pause|vent)(?: here)? (?:for|until|till|til)\s+/i);
        t = t && txt(t.replace(/^(?:the )?(?:page|text|screen|it|you)?\s*(?:says|shows|contains|displays|see|reads|to (?:say|show))\s+/i, '')
          .replace(/^(?:the )?(?:text|message|words?)\s+/i, '').replace(/\s+(?:appears|shows up|is (?:visible|shown|displayed|there|loaded)|to (?:appear|show(?: up)?|load)|loads|has loaded|shows)$/i, ''));
        return t ? {phrase: t} : null;
      case 'read': { const l = m.s.toLowerCase();
        t = lead(/^(?:read|extract|get|grab|copy|fetch|collect|scrape|tell me|show me|what is|what's|what are|give me|report|les|hent)(?: out| me)?\s+/i) || '';
        const what = /\btitle\b/.test(l) && !/\u0001/.test(t) ? 'title' : /\b(?:url|address|adresse)\b/.test(l) ? 'url' : /\bselect(?:ion|ed)\b/.test(l) ? 'selection'
          : /\blinks?\b/.test(l) ? 'links' : /\bheadings?\b|\bheadlines?\b/.test(l) ? 'headings' : /\btables?\b/.test(l) ? 'table'
          : /\b(?:whole|entire|all|page|everything|text|content|siden)\b/.test(l) && !/\u0001/.test(t) ? 'page' : 'target';
        if (what !== 'target') return {what};
        t = txt(t.replace(/^(?:the )?(?:value|text|content|contents)?\s*(?:of|in|from)\s+/i, '').replace(/\s+(?:on|from) (?:the|this) page$/i, ''));
        return t ? {what, phrase: t} : {what: 'page'}; }
      case 'find': t = lead(/^(?:find|locate|highlight|look for|search (?:the|this) page for|search for|show me where|finn)\s+/i);
        t = t && txt(t.replace(/\s+(?:on|in|within) (?:the|this) page$/i, '').replace(/^(?:the )?(?:text|word|words|phrase)\s+/i, ''));
        return t ? {phrase: t} : null;
      case 'remember': {
        r = /\b(?:my|the|our|mitt?|min)\s+(.+?)\s+(?:for|on|at|p\u00e5)\s+(\S+)\s+(?:is|are|=|:|er)\s+(.+)$/i.exec(m.s);
        if (r && m.U.length) return {key: low(r[1]), site: r[2].replace(/^https?:\/\//, '').replace(/\/.*$/, ''), value: txt(r[3]), secret: SECRET.test(r[1])};
        r = /\b(?:my|the|our|mitt?|min)\s+(.+?)\s+(?:is|are|=|:|er)\s+(.+?)(?:\s+(?:for|on|at|p\u00e5)\s+(\S+))?$/i.exec(m.s.replace(/(?:[^\s@\u0001]+@[^\s@\u0001]+)|\S+/g, w => w));
        if (!r) return null;
        { let value = r[2], site = '';
          const tail = /^(.*)\s+(?:for|on|at|p\u00e5)\s+(\S+)$/i.exec(value);
          if (tail && m.U.includes(tail[2].replace(/[.,]$/, '')) && !/@/.test(tail[2])) { value = tail[1]; site = tail[2]; }
          return {key: low(r[1]), value: txt(value), site: site.replace(/^https?:\/\//, '').replace(/\/.*$/, ''), secret: SECRET.test(r[1])}; } }
      case 'forget': if (/\b(?:everything|all)\b/i.test(m.s)) return {all: true};
        r = /^(?:forget|delete|remove|erase|drop|glem|slett)\s+(?:about\s+)?(?:my|the|our|mitt?|min)?\s*(.+?)(?:\s+(?:for|on|at|p\u00e5)\s+(\S+))?$/i.exec(m.s);
        return r ? {key: low(txt(r[1])).replace(/\s+from (?:memory|your memory)$/, ''), site: (r[2] || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '')} : null;
      case 'download': if (url()) return {url: url()};
        t = lead(/^(?:download|save|last ned)\s+/i); t = t && tgt(t.replace(/\s+(?:file|document)$/i, ''));
        return t ? {target: t} : null;
      case 'stopif': t = lead(/^(?:stop|halt|abort|quit|end)(?: the (?:run|task))?\s+(?:if|when|once|as soon as|on|at)\s+/i);
        t = t && txt(t.replace(/^(?:the )?(?:page|text|screen|it|you)?\s*(?:says|shows|contains|mentions|displays|see|asks for)\s+/i, ''));
        return t ? rule(t) : null;
      case 'never': t = lead(/^(?:never|do not|don't|dont|avoid|ikke)\s+(?:ever\s+)?(?:click(?:ing)?|press(?:ing)?|tap|use|using|touch|choose|select|pick|tick|check|answer|klikk|trykk)?(?:\s+on|\s+p\u00e5)?\s*/i);
        // "do not click the Open all link directly": how it is not to be pressed is no part of its name
        t = t && t.replace(/(?:[\s,]+(?:directly|yourself|manually|by\s+hand|at\s+all|at\s+any\s+(?:time|point)|ever|instead|for\s+this|right\s+away|straight\s+away|please))+\W*$/i, '');
        t = t && tgt(t); return t && t.text ? rule(t.text) : null;
      case 'skip': t = lead(/^(?:skip|ignore|leave|hopp over)\s+/i);
        t = t && txt(t.replace(/\s+(?:empty|blank|alone|unanswered|open)$/i, '').replace(/^(?:the |any |all )?(?:questions?|fields?)\s+(?:about|on|for|with|that (?:mention|contain|ask about))\s+/i, '').replace(/\s+(?:questions?|fields?|box)$/i, ''));
        return t ? rule(t, '', true) : null;
      case 'answer': {
        const V = '(?:answer|choose|select|pick|tick|check|type|write|enter|say|put|use|reply|velg|svar)';
        r = new RegExp('^(?:if|when|whenever|for|on|in|at|hvis|n\u00e5r)\\b(.+?)[,:]?\\s+(?:then\\s+)?(?:always\\s+)?(?:you\\s+)?(?:should\\s+|must\\s+)?' + V + '(?:\\s+with)?\\s+(.+)$', 'i').exec(m.s);
        let q, v;
        if (r) { q = r[1]; v = r[2]; }
        else if ((r = new RegExp('^(?:always\\s+)?' + V + '\\s+(.+?)\\s+(?:for|on|to|when|if|whenever|as)\\s+(.+)$', 'i').exec(m.s))) { q = r[2]; v = r[1]; }
        else return null;
        const cq = one(q) !== null ? one(q) : (/\u0001\d+\u0001/.exec(q) ? txt(/\u0001\d+\u0001/.exec(q)[0]) :
          txt(q).replace(/^(?:(?:the|a|any|every|all|each)\s+)?(?:questions?|fields?|page|survey|it|you)?\s*(?:is|are)?\s*(?:asked|asks|asking|about|contains?|containing|mentions?|says?|for|that|which|with|\s)*\s+/i, '')
            .replace(/\s+(?:questions?|fields?|is asked|appears|comes up)$/i, ''));
        return cq && txt(v) ? rule(cq, txt(v), true) : null; }
      case 'prefer': t = lead(/^(?:always|prefer(?: to)?|whenever possible)\s*(?:answer|choose|select|pick|tick|use|say|velg)?\s+/i);
        t = t && txt(t.replace(/^(?:the option|option|the answer)\s+/i, ''));
        return t ? rule('', t) : null;
      case 'fill': return /\s(?:with|med)\s/i.test(m.s) ? null : {};
      case 'login': return /\b(?:out|ut)\b/i.test(m.s) || /^(?:click|press|tap|hit|push|klikk|trykk)\b/i.test(m.s) ? null : {};
      default: return {};
    }
  }

  const q = s => '\u201c' + s + '\u201d';
  const tdesc = t => !t ? '' : [t.ord ? (t.ord < 0 ? 'last' : ['', 'first', 'second', 'third', 'fourth', 'fifth'][t.ord] || t.ord + 'th') : '',
    t.text ? q(t.text) : '', t.role || (t.text ? '' : 'control'), t.near ? 'next to ' + q(t.near) : ''].filter(Boolean).join(' ');
  const vdesc = s => s.ref ? 'your ' + s.ref : q(s.value);
  globalThis.gbxDescribe = s => ({
    open: () => (s.newtab ? 'Open in a new tab: ' : 'Open ') + s.url, newtab: () => 'Open a new tab' + (s.url ? ' with ' + s.url : ''),
    newwindow: () => 'Open a new window' + (s.url ? ' with ' + s.url : ''), search: () => 'Search the web for ' + q(s.q),
    sitesearch: () => 'Search ' + s.site.replace(/^www\./, '') + ' for ' + q(s.q),
    back: () => 'Go back', forward: () => 'Go forward', reload: () => 'Reload the page',
    closetab: () => 'Close ' + (s.which ? 'the tab matching ' + q(s.which) : s.index ? 'tab ' + s.index : s.rel ? 'the ' + s.rel + ' tab' : 'this tab'),
    switchtab: () => 'Switch to ' + (s.which ? 'the tab matching ' + q(s.which) : s.index ? 'tab ' + s.index : 'the ' + s.rel + ' tab'),
    closeothers: () => 'Close all other tabs', duptab: () => 'Duplicate this tab', pintab: () => 'Pin this tab', unpintab: () => 'Unpin this tab',
    mutetab: () => 'Mute this tab', unmutetab: () => 'Unmute this tab', listtabs: () => 'List the open tabs',
    click: () => 'Click ' + tdesc(s.target), hover: () => 'Hover over ' + tdesc(s.target), clear: () => 'Clear ' + tdesc(s.target),
    check: () => 'Tick ' + tdesc(s.target), uncheck: () => 'Untick ' + tdesc(s.target),
    type: () => 'Type ' + vdesc(s) + (s.target ? ' into ' + tdesc(s.target) : '') + (s.enter ? ', then Enter' : ''),
    select: () => 'Choose ' + q(s.value) + (s.target ? ' in ' + tdesc(s.target) : ''), press: () => 'Press ' + (s.key === ' ' ? 'Space' : s.key),
    scroll: () => s.a === 'scrollto' ? 'Scroll to ' + tdesc(s.target) : 'Scroll ' + (s.dir === 'top' || s.dir === 'bottom' ? 'to the ' + s.dir : s.dir) + (s.times > 1 ? ' ' + s.times + ' times' : ''),
    wait: () => 'Wait ' + s.ms / 1000 + ' s', waitfor: () => 'Wait until the page says ' + q(s.phrase),
    read: () => 'Read ' + ({title: 'the page title', url: 'the address', selection: 'the selected text', links: 'the links', headings: 'the headings', table: 'the tables', page: 'the page text'}[s.what] || q(s.phrase)),
    find: () => 'Find ' + q(s.phrase) + ' on the page', screenshot: () => 'Take a screenshot', fill: () => 'Fill in the form on this page',
    submit: () => 'Submit the form', login: () => 'Log in with the saved login for this site',
    remember: () => 'Remember: ' + s.key + (s.site ? ' for ' + s.site : '') + ' = ' + (s.secret ? '\u2022\u2022\u2022\u2022\u2022\u2022' : q(s.value)),
    forget: () => s.all ? 'Forget everything in memory' : 'Forget ' + s.key + (s.site ? ' for ' + s.site : ''),
    bookmark: () => 'Bookmark this page', zoomin: () => 'Zoom in', zoomout: () => 'Zoom out', zoomreset: () => 'Reset the zoom',
    download: () => 'Download ' + (s.url || tdesc(s.target)),
    stopif: () => 'IF page says ' + s.q.map(q).join(' or ') + ' THEN stop', never: () => 'NEVER use what says ' + s.q.map(q).join(' or '),
    skip: () => 'IF question has ' + s.q.map(q).join(' or ') + ' THEN leave it unanswered',
    answer: () => 'IF question has ' + s.q.map(q).join(' or ') + ' THEN answer ' + s.v.map(q).join(' or '),
    prefer: () => 'IF an option says ' + s.v.map(q).join(' or ') + ' THEN choose it',
    unknown: () => 'Not understood, so not done',
  })[s.type]();
  const STANDING = ['stopif', 'never', 'skip', 'answer', 'prefer'];

  // A reading stands only when the sentence says nothing that this kind of step has no place for (core/refuse.js).
  const may = (L, src) => L && L.length && (!globalThis.gbxRefuse || L.every(x => !gbxRefuse(x, src))) ? L : null;
  // One sentence → one step. The model's best supported class whose details can be read wins.
  // what somebody says about themself is something to remember: "I was born in 1988", "I am 31 years old", "I live in Bergen"
  const ME = [[/^(?:i|jeg) (?:was|am|er|ble|vart) (?:born|f\u00f8dt) (?:on |in |the |i |den )*(.*\d.*)$/i, 'birth date'], [/^(?:i am|i'm|i\u2019m|jeg er) (\d{1,3})(?: years?(?: old| of age)?| \u00e5r(?: gammel| gamal)?)?$/i, 'age'],
    [/^(?:i live|i am living|i'm living|i\u2019m living|jeg bor) (?:in|i|p\u00e5) ([\p{Lu}\p{Lt}][^,.;]{1,40})$/u, 'city'], [/^(?:i am|i'm|i\u2019m|jeg er) (?:an? |en |ei )?((?:fe)?male|(?:wo)?man|kvinne|mann|dame)$/i, 'gender'], [/^(?:my name is|i am called|jeg heter) (\p{Lu}[\p{L}'\u2019.-]*(?: (?:(?:de|da|di|del|della|van|von|der|den|la|le|el|al|bin|ibn|ten|ter|af|av|du|dos|das|y|e) )*\p{Lu}[\p{L}'\u2019.-]*){0,5})$/u, 'full name']];
  const aboutMe = src => { const s = String(src || '').trim().replace(/[.!]+$/, ''); for (const [rx, key] of ME) { const m = rx.exec(s) || rx.exec(s.replace(/^./, x => x.toLowerCase())); if (m) return {type: 'remember', key, value: m[1].trim(), site: '', secret: false, src, standing: false, rule: '', score: 1, text: gbxDescribe({type: 'remember', key, value: m[1].trim(), site: ''})}; } return null; };
  globalThis.gbxParseStep = src => {
    const me = aboutMe(src); if (me) return me;
    const g = globalThis.gbxGoal && may(gbxGoal(src), src);
    if (g) return g[0];
    const m = mask(src), feats = gbxIntentFeatures(src), model = GBX_AGENT.intent, sc = gbxBrain('intent', feats);
    const order = sc.map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]).slice(0, 6);
    for (const [v, k] of order) {
      const type = model.classes[k];
      if (v <= 0) break;
      if (type === 'unknown') { const nx = order[order.findIndex(o => o[1] === k) + 1]; if (!nx || v - Math.max(0, nx[0]) > 200) break; continue; }  // "none of these" was learned like every other answer, and is obeyed when it is clear
      const d = details(type, m);
      if (!d) continue;
      const step = {type, ...d, src}; if (!may([step], src)) break;
      if (step.a === 'scrollto') step.type = 'scroll';
      step.standing = STANDING.includes(step.type);
      step.rule = gbxBrainName() === 'tm' ? gbxExplain(model, feats, k) : '';
      step.score = v; step.margin = v - (order.find(o => o[1] !== k) || [0])[0];
      step.text = gbxDescribe(step);
      if (step.type === 'remember' && step.secret) step.src = src.replace(/((?:is|are|=|:|er)\s+).+$/i, '$1[saved in memory]');
      return step;
    }
    return {type: 'unknown', src, standing: false, rule: '', score: order[0][0], text: gbxDescribe({type: 'unknown'})};
  };
  // "The start date is 3 May.", "I want to start in May.", "It is for 4 people.", "Use 3 May as the start date.": said after "Fill in the form", it goes into it
  const TOLD = /^\s*(?:(?:and|also|og)[,\s]+)?(?:(?:the|my|our|his|her|their|its|min|mitt|mine|v\u00e5r|v\u00e5rt)\s+[\p{L}\d][\p{L}\d '\u2019-]{1,40}?\s+(?:is|are|was|should be|will be|shall be|must be|er|skal v\u00e6re|=)\s+\S|[\p{L}-]{3,}(?:en|et|a)\s+(?:er|skal v\u00e6re)\s+\S|(?:i|we|jeg|vi)(?:\s+(?:want|need|would|wish|prefer|plan|intend|am|are|have|was|were|will|can|could|started?|live|work|speak|come|arrive|leave|pay|choose|vil|\u00f8nsker|trenger|er|har|skal|bor|kommer)|['\u2019](?:d|m|re|ve|ll))(?!\p{L})(?!\s+(?:like\s+)?(?:you|to\s+(?:know|see|find|open|read|go))(?!\p{L}))|(?:it|this|that|det|dette)(?:\s+(?:is|er|gjelder)|['\u2019]s)\s+(?:for|about|on|at|from|om|fra)?\s*\S|(?:use|enter|put|write|choose|select|pick|give|type|bruk|skriv|velg)\s+.+\s(?:as|for|in|into|under|som|i)\s+|(?:the\s+)?(?:(?:start|end|birth|arrival|departure|check-?in|check-?out|delivery|due|travel|wedding|event)\s+)?(?:date|day|time|name|phone|e-?mail|address|number|city|country|company|size|colou?r)\s*(?::|=|on\s|at\s|from\s|\d)\s*\S|(?:start|begin|arrive|leave|come|depart)(?:s|ing)?\s+(?:on|at|in|from)\s+\S|(?:for|with|med)\s+\S)/iu;
  globalThis.gbxParseTask = text => {
    const steps = parse(text), out = [];
    for (const s of steps) { const last = out[out.length - 1];
      if (last && last.type === 'long' && last.goal === 'each' && !last.read && s.type === 'read') { last.read = low(s.what === 'target' ? s.phrase : s.what).replace(/^(?:its|their|the)\s+/, ''); last.text += ', noting the ' + last.read; continue; }
      if (last && last.type === 'fillform' && /^[^:=\n]{2,40}\s*[:=]\s*(?!\/\/)\S/.test(s.src || '')) { last.src += '\n' + s.src; continue; }  // "Date: 5 May" on a line of its own goes into the form
      if (last && last.type === 'fillform' && ['unknown', 'remember', 'goal', 'fill', 'select', 'type', 'mission'].includes(s.type) && !s.secret && TOLD.test(s.src || '') && !/https?:|www\./.test(s.src)) { last.src += '\n' + s.src; continue; }
      if (last && last.type === 'fillform' && s.type === 'submit') continue;  // "... and send it": handing it in belongs to it
      if (last && last.type === 'long' && last.goal === 'each' && s.type === 'click' && /^(?:it|them|each)$/i.test((s.target || {}).text || '')) continue;
      out.push(s); }
    return out.map((s, i) => ({...s, id: 's' + (i + 1)})); };
  const parse = text => {
    let host = '';  // the site this task has gone to: "search for" then means that site's own search
    return gbxSplit(text).flatMap(src => (x => x && [x])(aboutMe(src)) || (globalThis.gbxTalk && may(gbxTalk(src), src)) || (globalThis.gbxGoal && may(gbxGoal(src), src)) || (x => x.type === 'unknown' && globalThis.gbxGuessGoal ? [(may([gbxGuessGoal(src)].filter(Boolean), src) || [])[0] || x] : [x])(gbxParseStep(src))).map((s, i) => {
      if (s.type === 'search' && host && !s.web && !/google|\bweb\b|internet|online|nettet/i.test(s.src)) { s.here = host; s.text = 'Search for ' + q(s.q) + ' on ' + host; }
      if (s.type === 'open' && s.url) { try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch (e) {} } else if (s.type === 'sitesearch' || (s.type === 'goal' && s.host)) host = (s.site || s.host).replace(/^www\./, '');
      else if (['search', 'switchtab', 'newtab', 'back'].includes(s.type) && !s.here) host = '';
      return {id: 's' + (i + 1), ...s}; }); };
  globalThis.gbxIntentMask = mask;
  globalThis.gbxIntentDetails = (type, src) => details(type, mask(src));
})();
