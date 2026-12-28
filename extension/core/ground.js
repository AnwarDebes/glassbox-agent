// Grounding: which control on the page does an instruction mean?
// gbxGroundFeatures(step, cands, page) turns every control into named yes/no facts about how well it fits the
// step ("its name is exactly the words asked for", "it is a button", "it is the second of the matches").
// The grounding model (a Tsetlin Machine, or the neural baseline) scores those facts; the best control wins.
// Pure functions over plain data: the same file runs in the page, in the side panel and in Node for training.
(() => {
  const STOP = new Set('the a an to of on in for and my your this that it is at den det en et på til i og'.split(' '));
  const words = s => String(s == null ? '' : s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const same = (a, b) => a === b || a + 's' === b || b + 's' === a;
  const LV = ['none', 'some', 'most', 'all', 'phrase', 'exact'];
  // How well the wanted words are found in a text: 0 none, 1 some, 2 most, 3 all, 4 all in a row, 5 nothing else.
  const level = (want, text) => {
    const t = words(text);
    if (!want.length || !t.length) return 0;
    const k0 = want.filter(w => !STOP.has(w)), k = k0.length ? k0 : want;
    const hit = k.filter(w => t.some(x => same(x, w))).length;
    if (!hit) return 0;
    if (hit < k.length) return hit / k.length >= 0.6 ? 2 : 1;
    const t0 = t.filter(w => !STOP.has(w)), ts = t0.length ? t0 : t;
    if (ts.length === k.length && k.every((w, i) => same(ts[i], w))) return 5;
    for (let i = 0; i + k.length <= ts.length; i++) if (k.every((w, j) => same(ts[i + j], w))) return 4;
    return 3;
  };
  // What kind of value a field is for, read from its type and its names.
  const SEM = {email: /e-?mail|e-?post/, password: /pass|pwd/, username: /user|login|brukernavn|account ?name/,
    phone: /phone|\btel|mobil/, name: /name|navn/, zip: /zip|postal|postcode|postnummer/, city: /city|town|poststed/,
    address: /address|street|adresse/, search: /search|query|\bq\b|s[øo]k/, url: /\burl\b|website|nettside/,
    number: /number|amount|quantity|antall/, date: /date|birth|dato/, card: /card|kort/, country: /country|\bland\b/,
    company: /company|organi[sz]ation|firma/};
  const semOf = c => { const s = [c.itype, c.auto, c.label, ...(c.alts || [])].join(' ').toLowerCase(), out = new Set();
    for (const k in SEM) if (SEM[k].test(s)) out.add(k);
    return out; };
  globalThis.gbxSemKey = key => { const s = String(key || '').toLowerCase();
    for (const k in SEM) if (SEM[k].test(s)) return k;
    return ''; };
  const TEXTK = ['text', 'password', 'textarea', 'combo'], CHECKK = ['checkbox', 'radio', 'switch'], OPTK = ['radio', 'option', 'checkbox', 'menuitem', 'switch'];
  const fits = (a, k) => a === 'type' || a === 'clear' ? TEXTK.includes(k) || (a === 'type' && k === 'select')
    : a === 'select' ? k === 'select' || k === 'combo' || OPTK.includes(k)
    : a === 'check' || a === 'uncheck' ? CHECKK.includes(k) : true;
  const ROLEK = {button: ['button', 'summary'], link: ['link'], tab: ['tab'], checkbox: ['checkbox', 'switch'], radio: ['radio'],
    field: TEXTK, select: ['select', 'combo'], option: ['option', 'radio', 'menuitem'], image: ['image'], menu: ['menuitem', 'link', 'button']};

  function analyse(step, cands) {
    const a = step.a, t = step.target || {}, T = words(t.text), N = words(t.near), V = words(step.value);
    const info = cands.map(c => {
      // "select Express in Shipping": for an option the value names it and the target names its question
      const byValue = a === 'select' && OPTK.includes(c.kind) && V.length > 0;
      const want = byValue ? V : T, near = byValue ? T : N;
      const L = level(want, c.label), X = Math.max(0, ...(c.alts || []).map(x => level(want, x)));
      return {want, L, X, comb: Math.max(L, X - 0.5), fit: fits(a, c.kind) && !c.disabled,
        role: t.role ? (ROLEK[t.role] || []).includes(c.kind) : null, nl: near.length ? level(near, c.ctx) : -1, sem: semOf(c)};
    });
    const able = cands.map((_, i) => i).filter(i => info[i].fit && info[i].role !== false);
    const withT = able.filter(i => info[i].want.length);
    const max = Math.max(0, ...withT.map(i => info[i].comb));
    // the controls an ordinal counts over: the best matches of the words, or everything of the right sort when no words were given
    // one shared word out of several is not a match: "Contact support" does not mean the "Contact" link
    const pool = withT.length ? (max >= 1.5 ? withT.filter(i => info[i].comb === max) : []) : able;
    return {a, t, V, info, pool, vk: step.vk || '', busy: cands.some(c => TEXTK.includes(c.kind) && c.value)};
  }

  globalThis.gbxGroundFeatures = (step, cands, page) => {
    const {a, t, V, info, pool, vk, busy} = analyse(step, cands);
    return cands.map((c, i) => {
      const I = info[i], f = ['a:' + a, 'k:' + c.kind, I.fit ? 'fit' : 'unfit'], j = pool.indexOf(i);
      if (I.want.length) {
        f.push('tgt', 'm:' + LV[I.L], 'x:' + LV[I.X]);
        if (I.L >= 3) f.push(words(c.label).length <= I.want.length + 1 ? 'tight' : 'loose');
        if (j >= 0) f.push('best', pool.length === 1 ? 'best1' : 'bestmany'); else f.push('notbest');
        if (j === 0) f.push('bestfirst');
      } else {
        f.push('notgt');
        if (j === 0) f.push('firstfit');
        if (j >= 0 && j === pool.length - 1) f.push('lastfit');
      }
      if (I.role !== null) f.push(I.role ? 'role_yes' : 'role_no');
      if (t.ord) f.push(j >= 0 && j === (t.ord < 0 ? pool.length - 1 : t.ord - 1) ? 'ord_yes' : 'ord_no');
      if (I.nl >= 0) f.push(I.nl >= 3 ? 'near_yes' : I.nl > 0 ? 'near_some' : 'near_no');
      if (vk) f.push(I.sem.has(vk) || (vk === 'username' && I.sem.has('email')) ? 'sem_yes' : I.sem.size ? 'sem_no' : 'sem_unk');
      f.push('r:' + (c.region || 'main'), c.inView ? 'view' : 'offview');
      if (page && page.dialog) f.push(c.dlg ? 'dlg_in' : 'dlg_out');
      if (c.disabled) f.push('disabled');
      if (c.focused) f.push('focused');
      if (TEXTK.includes(c.kind)) f.push(c.value ? 'filled' : 'empty');
      if (CHECKK.includes(c.kind)) f.push(c.checked ? 'on' : 'off');
      if (c.submit) f.push('submit', busy ? 'submit_live' : 'submit_idle');
      if (V.length && c.options) f.push('opt:' + LV[Math.max(0, ...c.options.map(o => level(V, o)))]);
      if (c.itype) f.push('it:' + c.itype);
      return f;
    });
  };

  // The teacher the models learn from: the choice a careful person would make from the same facts.
  // Used only to label training pages (train/gen_data.cjs); the extension itself asks the trained model.
  globalThis.gbxGroundTeacher = (step, cands, page) => {
    const feats = gbxGroundFeatures(step, cands, page).map(f => new Set(f));
    const has = (i, n) => feats[i].has(n);
    let c = cands.map((_, i) => i).filter(i => has(i, 'fit') && !has(i, 'role_no') && !has(i, 'disabled'));
    const keep = test => { const k = c.filter(test); if (k.length) c = k; return k.length > 0; };
    const must = test => { c = c.filter(test); };
    if (c.some(i => has(i, 'tgt'))) must(i => has(i, 'best'));
    else if ((step.a === 'select' || (step.a === 'type' && cands.some(x => x.options))) && step.value && !(step.target && step.target.text))
      keep(i => has(i, 'opt:exact') || has(i, 'opt:phrase'));
    if (step.target && step.target.near) { if (!keep(i => has(i, 'near_yes'))) must(i => has(i, 'near_some')); }
    if (step.target && step.target.ord) must(i => has(i, 'ord_yes'));
    if (page && page.dialog) keep(i => has(i, 'dlg_in'));
    if (step.vk) { if (!keep(i => has(i, 'sem_yes')) && !(step.target && step.target.text)) must(i => !has(i, 'sem_no')); }
    if (step.a === 'type' && !(step.target && step.target.text)) { keep(i => has(i, 'focused')); keep(i => has(i, 'empty')); }
    if (step.a === 'select' && step.value) keep(i => !cands[i].options || has(i, 'opt:exact') || has(i, 'opt:phrase') || has(i, 'opt:all'));
    keep(i => has(i, 'tight') || !has(i, 'loose'));
    keep(i => has(i, 'submit_live'));
    return c.length ? c[0] : -1;
  };
  globalThis.gbxWords = words;
  globalThis.gbxLevel = level;
})();
