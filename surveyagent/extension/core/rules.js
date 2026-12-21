// Instructions: turn what a person wrote into rules the agent can carry out.
// gbxParseRules(text) splits the text into sentences and reads each as one rule:
//   answer  IF the question has Q THEN answer V        "For gender, choose Mann"  "My age is 25"
//   prefer  IF an option says V THEN choose it         "Always choose Vet ikke"
//   avoid   NEVER use what says Q                      "Never click Avbryt"
//   skip    IF the question has Q THEN leave it        "Skip questions about income"
//   click   IF a button says Q THEN click it           "Click Godta alle"
//   stop    IF the page says Q THEN stop               "Stop if the page says payment"
//   nav / back / reload / scroll / wait                done once, in order, when a run starts
// A sentence that fits none of these becomes {type: 'unknown'} and is shown as not used; nothing is guessed.
// No model is involved here. step.js applies the rules inside the page, under the same limits as the
// Tsetlin Machine's own choices (verification stops, identity fields and the approval before submitting).
(() => {
  const Q_SYN = [['age', 'alder', 'how old', 'hvor gammel'], ['gender', 'sex', 'kj\u00f8nn', 'kjonn'],
    ['email', 'e-mail', 'epost', 'e-post'], ['postcode', 'postal code', 'post code', 'zip', 'zip code', 'postnummer'],
    ['city', 'town', 'poststed'], ['name', 'navn', 'fornavn'], ['country', 'land'], ['income', 'salary', 'inntekt', 'l\u00f8nn'],
    ['phone', 'telephone', 'mobile', 'telefon', 'mobil']];
  const V_SYN = [['male', 'man', 'mann'], ['female', 'woman', 'kvinne'], ['yes', 'ja'], ['no', 'nei'],
    ["don't know", 'do not know', 'not sure', 'vet ikke']];
  const VERB = '(?:answer|choose|select|pick|tick|check|type|write|enter|say|put|use|set|fill in|reply)';
  const LEAD = new Set(['the', 'a', 'an', 'any', 'every', 'all', 'each', 'question', 'questions', 'field', 'fields', 'box', 'page', 'survey',
    'it', 'is', 'are', 'asked', 'asks', 'asking', 'ask', 'about', 'contains', 'contain', 'containing', 'mentions', 'mention',
    'mentioning', 'includes', 'include', 'with', 'says', 'say', 'for', 'that', 'which', 'you', 'they', 'i', 'am', 'has', 'have',
    'text', 'word', 'words', 'of', 'on', 'in', 'to', 'button', 'link', 'option', 'options', 'me', 'my', 'your', 'shows', 'show', 'there']);
  const TAIL = /\s+(?:questions?|fields?|box|button|link|option|is asked|appears|comes up|shows up|is shown)$/i;
  const low = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const wordIn = (hay, w) => new RegExp('(?<![\\p{L}\\p{N}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'iu').test(hay);
  const widen = (s, table, loose) => { const l = low(s);
    const g = table.find(t => t.includes(l)) || (loose && table.find(t => t.some(w => wordIn(l, w))));
    return g ? [...new Set([l, ...g])] : [l]; };

  function parseOne(src) {
    const held = [];
    // quoted words are kept whole and never read as part of the grammar
    let s = src.replace(/"([^"]+)"|\u201c([^\u201d]+)\u201d|\u00ab([^\u00bb]+)\u00bb|(?<![\p{L}\p{N}])'([^']+)'(?![\p{L}\p{N}])/gu,
      (m, a, b, c, d) => { held.push(a || b || c || d); return '\u0001' + (held.length - 1) + '\u0001'; });
    s = s.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s*/, '').replace(/[.!;,\s]+$/, '').replace(/^(?:please|and|then|also)\s+/i, '').trim();
    const back = x => String(x || '').replace(/\u0001(\d+)\u0001/g, (m, i) => held[+i]).replace(/[.!;,\s]+$/, '').trim();
    const whole = x => String(x || '').replace(/\u0001(\d+)\u0001/g, (m, i) => held[+i]).trim();  // quoted words exactly as written
    const quoted = x => /^\s*\u0001\d+\u0001\s*$/.test(x || '');
    const cleanQ = x => { if (quoted(x)) return whole(x);
      const m = /\u0001\d+\u0001/.exec(x || ''); if (m) return whole(m[0]);  // "the question contains “X”": the quoted part is the point
      let w = back(x).replace(TAIL, '').split(/\s+/);
      while (w.length > 1 && LEAD.has(w[0].toLowerCase().replace(/[,:]/g, ''))) w.shift();
      return w.join(' ').replace(TAIL, '').replace(/^[,:\s]+|[,:\s?]+$/g, ''); };
    const cleanV = x => quoted(x) ? whole(x) : back(String(x).replace(/^(?:with|the option|option|the answer|as|that|:)\s+/i, ''));
    const rule = (type, q, v) => ({type, q: q ? (type === 'answer' || type === 'skip' ? widen(q, Q_SYN, true) : [low(q)]) : [],
      v: v ? widen(v, V_SYN) : [], say: v || ''});
    let m;
    if ((m = /^(?:go to|open|navigate to|visit|load)\s+(?:the (?:page|site|url|address)\s+)?(\S+)$/i.exec(back(s)))) {
      const u = /^https?:\/\//i.test(m[1]) ? m[1] : /^[\w-]+(\.[\w-]+)+(\/\S*)?$|^localhost(:\d+)?(\/\S*)?$/i.test(m[1]) ? 'https://' + m[1] : '';
      if (u) return {type: 'nav', url: u, q: [], v: []};
    }
    if (/^(?:go )?back(?: one page)?$/i.test(s)) return {type: 'back', q: [], v: []};
    if (/^(?:reload|refresh)(?: the page)?$/i.test(s)) return {type: 'reload', q: [], v: []};
    if ((m = /^scroll (?:to the )?(down|up|bottom|top)/i.exec(s))) return {type: 'scroll', dir: m[1].toLowerCase(), q: [], v: []};
    if ((m = /^wait (?:for )?(\d+(?:[.,]\d+)?)\s*(ms|milliseconds?|s|sec|secs|seconds?|min|minutes?)?\b/i.exec(s))) {
      const n = parseFloat(m[1].replace(',', '.')), u = (m[2] || 's').toLowerCase();
      return {type: 'wait', ms: Math.min(60000, Math.round(u.startsWith('ms') || u.startsWith('mil') ? n : u.startsWith('min') ? n * 60000 : n * 1000)), q: [], v: []};
    }
    if ((m = /^stop\s+(?:the run\s+)?(?:if|when|on|at)\s+(.+)$/i.exec(s))) return rule('stop', cleanQ(m[1]));
    if ((m = new RegExp('^(?:never|do not|don\'t|dont|avoid)\\s+(?:click(?:ing)?|press(?:ing)?|tap|use|using|' + VERB + ')?(?:\\s+on)?\\s*(.+)$', 'i').exec(s))) return rule('avoid', cleanQ(m[1]));
    if ((m = /^(?:skip|ignore|leave)\s+(.+?)(?:\s+(?:empty|blank|alone|unanswered|open))?$/i.exec(s))) return rule('skip', cleanQ(m[1]));
    if ((m = /^(?:click|press|tap|hit|push)(?:\s+on)?\s+(.+)$/i.exec(s))) return rule('click', cleanQ(m[1]));
    if ((m = new RegExp('^(?:if|when|whenever|for|on|in|at)\\b(.+?)[,:]?\\s+(?:then\\s+)?(?:always\\s+)?(?:you\\s+)?(?:should\\s+|must\\s+)?' + VERB + '\\s+(.+)$', 'i').exec(s)))
      return rule('answer', cleanQ(m[1]), cleanV(m[2]));
    if ((m = new RegExp('^(?:always\\s+)?' + VERB + '\\s+(.+?)\\s+(?:for|on|to|in|into|when|if|as|whenever)\\s+(.+)$', 'i').exec(s)))
      return rule('answer', cleanQ(m[2]), cleanV(m[1]));
    if ((m = /^(?:my|the|our)\s+(.+?)\s+(?:is|are|=|:)\s+(.+)$/i.exec(s))) return rule('answer', cleanQ(m[1]), cleanV(m[2]));
    if ((m = new RegExp('^(?:always\\s+|prefer\\s+)' + VERB + '?\\s*(.+)$', 'i').exec(s)) || (m = new RegExp('^' + VERB + '\\s+(.+)$', 'i').exec(s)))
      return rule('prefer', '', cleanV(m[1]));
    return {type: 'unknown', q: [], v: []};
  }

  const show = a => a.map(x => '\u201c' + x + '\u201d').join(' or ');
  const clause = r => ({
    answer: () => 'IF question has ' + show(r.q) + ' THEN answer ' + show(r.v),
    prefer: () => 'IF an option says ' + show(r.v) + ' THEN choose it',
    avoid: () => 'NEVER use what says ' + show(r.q),
    skip: () => 'IF question has ' + show(r.q) + ' THEN leave it unanswered',
    click: () => 'IF a button says ' + show(r.q) + ' THEN click it, once per page',
    stop: () => 'IF page says ' + show(r.q) + ' THEN stop',
    nav: () => 'AT START open ' + r.url, back: () => 'AT START go back one page', reload: () => 'AT START reload the page',
    scroll: () => 'AT START scroll ' + r.dir, wait: () => 'AT START wait ' + r.ms / 1000 + ' s',
    unknown: () => 'Not understood, so not used',
  })[r.type]();

  globalThis.gbxParseRules = text => {
    const parts = [];
    for (const line of String(text || '').split(/\r?\n/)) {
      // one sentence, one rule; a full stop inside quotes or inside an address does not end a sentence
      let depth = false, cur = '';
      const push = () => { if (cur.trim()) parts.push(cur.trim()); cur = ''; };
      for (let i = 0; i < line.length; i++) { const ch = line[i];
        if (ch === '"') depth = !depth; else if (ch === '\u201c') depth = true; else if (ch === '\u201d') depth = false;
        if (!depth && (ch === ';' || ((ch === '.' || ch === '!') && /\s/.test(line[i + 1] || ' ')))) { push(); continue; }
        if (!depth && /^,?\s+(?:and\s+)?then\s/i.test(line.slice(i))) { push(); i += /^,?\s+(?:and\s+)?then\s/i.exec(line.slice(i))[0].length - 1; continue; }
        cur += ch; }
      push();
    }
    return parts.filter(p => /[\p{L}\p{N}]/u.test(p)).map((src, i) => { const r = parseOne(src);
      r.id = 'r' + (i + 1); r.src = src; r.on = r.type !== 'unknown'; r.text = clause(r); return r; });
  };
})();
