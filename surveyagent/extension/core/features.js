// Features: turn each control into named yes/no facts. A line-for-line port of featurize() in agent.py;
// tests/parity.py checks that both give the same facts on the same pages.
(() => {
  const TOPIC_RX = {
    age: /\bage\b|\bold\b|\balder\b|gammel/, household: /household|people live|persons? live|in your home/,
    children: /child|\bparent\b|\bkids?\b|\bbarn\b/, car: /\bcar\b|vehicle|\bdrive|\bbil\b/,
    employment: /employ|\bwork|occupation|\bjob/, education: /educat|degree|school|qualification/,
  };
  const EMP_RX = {full: /full/, part: /\bpart/, self: /self|freelanc|own business|business owner|contractor/,
    student: /student|in education|studying|pupil|apprentice/, retired: /retire|pension/,
    unemployed: /unemploy|not working|not employed|between jobs|out of work|looking for work|job ?seek|no job/};
  const EDU_RX = {primary: /primary|elementary/, high: /high school|secondary/, bachelor: /bachelor/, master: /master/, phd: /phd|doctor/};
  const PLACEHOLDER_RX = /^\s*(-+|please|select|choose|\.\.\.)/i;
  const NONE_RX = /\bnone\b|\bneither\b|nothing/i;
  const INSTRUCT_RX = /select|choose|pick|mark|click|tick/i;
  const CONSENT_RX = /\b(agree|consent|accept|terms|confirm|i have read)\b/i;
  const FWD_RX = /\b(next|continue|proceed|submit|send|finish|done|forward|complete|go on|confirm|save and continue|start|begin|create|register|sign up|join|apply|ok|okay|agree and continue)\b|[>\u2192\u279D\u2794\u279C\u27A1\u00BB\u203A]\s*$|(?<![a-z\u00e6\u00f8\u00e5\u00e4])(neste|n[\u00e4\u00e6]ste|videre|fortsett|fullf[\u00f8o]r|ferdig|send inn|begynn|bekreft|weiter)(?![a-z\u00e6\u00f8\u00e5\u00e4])/i;
  const BACK_RX = /\b(back|previous|prev|return|tilbake|forrige)\b/i;
  const QUIT_RX = /\b(clear|reset|start over|restart|cancel|exit|quit|close|leave|save and exit|later|avbryt|avslutt|lukk)\b/i;
  const NEG_RX = /\b(disagree|dissatisfied|unsatisfied|unlikely|poor|bad|negative|unhappy|never|rarely|difficult|terrible|awful|horrible|dreadful|worse|worst|not (at all |very )?(satisfied|likely|good|happy|important))\b/i;
  const POS_RX = /\b(agree|satisfied|likely|good|excellent|outstanding|positive|happy|always|often|easy|great|better|best|important)\b/i;
  const NEU_RX = /\b(neither|neutral|not sure|unsure|undecided|no opinion|fair|average|sometimes|okay|don't know|do not know)\b/i;
  const EXT_RX = /\b(strongly|very|extremely|completely|totally|definitely|excellent|terrible|awful|horrible|dreadful|outstanding|always|never|best|worst|not at all)\b/i;
  const NUM_RX = /^\d+(\s*(stars?|points?|\/\s*\d+|out of \d+))?$/i;  // "7", "4 stars", "3/5", "3 out of 5"
  const MALE = ['male', 'man', 'mann', 'gutt'], FEMALE = ['female', 'woman', 'kvinne', 'jente'];
  const OPTK = ['radio', 'checkbox', 'option'];
  const toks = s => s.toLowerCase().match(/[a-z]+/g) || [];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const sentiment = label => { const ext = EXT_RX.test(label) ? 2 : 1;
    if (NEU_RX.test(label)) return 0;
    if (NEG_RX.test(label)) return -ext;
    if (POS_RX.test(label)) return ext;
    return null; };
  const range = label => { const s = label.toLowerCase().replace(/\u2013/g, '-');
    const nums = (s.match(/\d+/g) || []).map(Number);
    if (!nums.length) return null;
    if (/under|below|younger|less than|yngre|mindre enn/.test(s)) return [0, nums[0] - 1];
    if (/\+|or (older|more|over|above|higher)|and (over|older|above|more)|eller (eldre|mer|over)|og (over|eldre|oppover)/.test(s)) return [nums[0], 1e6];
    if (/over|older than|more than|above|eldre enn|mer enn/.test(s)) return [nums[0] + 1, 1e6];
    if (nums.length >= 2) return [nums[0], nums[1]];
    return /^\s*\d+\s*$/.test(s) ? [nums[0], nums[0]] : null; };
  const pmatch = (q, label, p) => { const ql = q.toLowerCase(), l = label.toLowerCase().trim(), res = [];
    if (MALE.includes(l) || FEMALE.includes(l)) res.push(MALE.includes(l) === (p.gender === 'male'));
    if (l === String(p.country).toLowerCase() || [...p.interests, ...p.devices].map(x => x.toLowerCase()).includes(l)) res.push(true);
    const topics = Object.keys(TOPIC_RX).filter(t => TOPIC_RX[t].test(ql));
    for (const t of ['age', 'household']) if (topics.includes(t)) { const r = range(label); if (r) res.push(r[0] <= p[t] && p[t] <= r[1]); }
    for (const t of ['children', 'car']) if (topics.includes(t)) {
      if (/^(yes|ja)\b/.test(l)) res.push(!!p[t]); else if (/^(no|nei)\b/.test(l)) res.push(!p[t]); }
    for (const [t, table] of [['employment', EMP_RX], ['education', EDU_RX]]) if (topics.includes(t))
      for (const key in table) if (table[key].test(l)) res.push(key === p[t]);
    return res.includes(true) ? true : (res.includes(false) ? false : null); };
  const attnIndex = (q, labels) => { if (!INSTRUCT_RX.test(q)) return null;
    const ql = q.toLowerCase(); let best = null;
    labels.forEach((l, i) => { const l2 = l.toLowerCase().trim();
      if (l2 && !/^\d+$/.test(l2) && new RegExp('(?<![a-z])' + esc(l2) + '(?![a-z])').test(ql))
        if (best === null || l2.length > labels[best].trim().length) best = i; });
    return best; };

  globalThis.gbxMemKey = (obs, c) => [obs.url, c.kind, (c.qtext || '').slice(0, 60), c.label].join('\u0001');
  globalThis.gbxIsForward = label => FWD_RX.test(label);
  globalThis.gbxIsBackOrQuit = label => BACK_RX.test(label) || QUIT_RX.test(label);

  globalThis.gbxFeaturize = (obs, p, memory) => {
    const cands = obs.cands, groups = {}, order = [];
    cands.forEach((c, i) => { if (c.group) { if (!groups[c.group]) { groups[c.group] = []; order.push(c.group); } groups[c.group].push(i); } });
    const info = {};
    for (const g of order) {
      const idx = groups[g], k = cands[idx[0]].kind, q = cands[idx[0]].qtext || '';
      const labels = idx.map(i => cands[i].label), chk = idx.map(i => cands[i].checked);
      const isOpt = OPTK.includes(k);
      const pm = labels.map(l => isOpt ? pmatch(q, l, p) : null);
      const attn = isOpt ? attnIndex(q, labels) : null;
      let ans;
      if (k === 'radio') ans = chk.some(Boolean);
      else if (k === 'option') ans = idx.some((i, j) => chk[j] && !(cands[i].val === '' || PLACEHOLDER_RX.test(cands[i].label)));
      else if (k === 'checkbox' && idx.length === 1 && !cands[idx[0]].required && !CONSENT_RX.test(labels[0])) ans = true;
      else if (k === 'checkbox') ans = attn !== null ? chk[attn] : chk.some(Boolean) && !pm.some((m, j) => m === true && !chk[j]);
      else if (k === 'range') { const c0 = cands[idx[0]], v = parseFloat(c0.text);
        ans = !isNaN(v) && v !== (parseFloat(c0.min || 0) + parseFloat(c0.max || 100)) / 2; }
      else ans = !!String(cands[idx[0]].text).trim();
      const nums = labels.map(l => NUM_RX.test(l.trim()) ? parseInt(l.trim(), 10) : null);
      let sent = labels.map(l => isOpt ? sentiment(l) : null);
      let known = sent.filter(x => x !== null);
      if (known.length < 2 || Math.max(...known) === Math.min(...known)) { sent = labels.map(() => null); known = []; }
      info[g] = {idx, pm, attn, ans, anym: pm.includes(true), nums, sent,
                 smax: known.length ? Math.max(...known) : 0, smin: known.length ? Math.min(...known) : 0};
    }
    const firstUn = order.find(g => !info[g].ans) || null;
    const buttons = cands.map((c, i) => c.kind === 'button' ? i : -1).filter(i => i >= 0);
    return cands.map((c, i) => {
      const k = c.kind, f = new Set(['k:' + k, 'd_' + p.disposition]);
      f.add(obs.error ? 'p_error' : 'p_clean');
      f.add(firstUn === null ? 'p_all_answered' : 'p_incomplete');
      const n = memory[gbxMemKey(obs, c)] || 0;
      if (n) f.add(n === 1 ? 'acted1' : 'acted2p');
      toks(c.label).forEach(t => f.add('w:' + t));
      if (k === 'button' || k === 'link') {
        const lab = c.label;
        f.add(QUIT_RX.test(lab) ? 'b_quit' : BACK_RX.test(lab) ? 'b_back' : FWD_RX.test(lab) ? 'b_fwd' : 'b_other');
        if (c.submit) f.add('b_submit');
        if (buttons.length && i === buttons[0]) f.add('b_first');
        if (buttons.length && i === buttons[buttons.length - 1]) f.add('b_last');
        if (buttons.length === 1) f.add('b_only');
      }
      const g = c.group;
      if (g) {
        const gi = info[g], j = gi.idx.indexOf(i), nOpt = gi.idx.length;
        f.add(gi.ans ? 'g_answered' : 'g_unanswered');
        if (g === firstUn) f.add('g_first_unans');
        if (c.required) f.add('g_required');
        if (c.gerror) f.add('g_error');
        if (OPTK.includes(k)) {
          f.add(c.checked ? 'checked' : 'unchecked');
          f.add(nOpt === 1 ? 'g_size_1' : nOpt === 2 ? 'g_size_2' : nOpt <= 5 ? 'g_size_3_5' : 'g_size_6p');
          if (j === 0) f.add('idx_first');
          if (j === nOpt - 1) f.add('idx_last');
          if (nOpt % 2 && j === Math.floor(nOpt / 2)) f.add('idx_mid');
          const m = gi.pm[j];
          f.add(m === true ? 'pm_match' : (m === false || gi.anym) ? 'pm_mismatch' : 'pm_unknown');
          if (gi.anym) f.add('g_any_match');
          if (gi.attn !== null) { f.add('g_attn'); f.add(gi.attn === j ? 'attn_match' : 'attn_other'); }
          const sv = gi.sent[j];
          if (sv !== null) {
            f.add(sv > 0 ? 'sent_pos' : sv < 0 ? 'sent_neg' : 'sent_neu');
            if (Math.abs(sv) === 2) f.add('sent_ext');
            if (sv === gi.smax) f.add('sent_top');
            if (sv === gi.smin) f.add('sent_bottom');
          } else if (gi.sent.some(x => x !== null)) f.add('sent_none');
          if (k === 'checkbox' && nOpt === 1) f.add(CONSENT_RX.test(c.label) ? 'consent_box' : 'plain_box');
          if (NONE_RX.test(c.label)) f.add('none_opt');
          if (k === 'option' && (c.val === '' || PLACEHOLDER_RX.test(c.label))) f.add('placeholder');
          const nums = gi.nums.filter(x => x !== null);
          if (gi.nums[j] !== null && nums.length >= 3) {
            const v = gi.nums[j], sorted = [...nums].sort((a, b) => a - b);
            f.add('l_num');
            if (v === Math.max(...nums)) f.add('l_num_max');
            if (v === Math.min(...nums)) f.add('l_num_min');
            if (v === sorted[Math.floor(nums.length / 2)]) f.add('l_num_mid');
          }
        } else {
          f.add(gi.ans ? 'filled' : 'empty');
          if (c.itype) f.add('it:' + c.itype);
          toks(c.qtext || '').forEach(t => f.add('q:' + t));
        }
      }
      return [...f];
    });
  };
})();
