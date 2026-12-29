// From an advertisement to a receipt: which step comes next in an application. A Tsetlin Machine (GBX_APPLY, trained in the made-up
// world of train/gen_apply.cjs) chooses from yes/no facts about the page; gbxApplyAllowed is a separate check that never lets it send
// while something is missing, send twice, or call it done without a sign of it.
//   gbxApplyFacts(see, mem)   gbxApplyNext(facts, see, mem)  -> {action, rule}
//   gbxApplyButtons(form)     which button goes on, which one sends, which one starts without an account
(() => {
  const ACTIONS = globalThis.GBX_APPLY_ACTIONS = ['cookies', 'close_popup', 'ask_person', 'log_in', 'wait', 'open_apply', 'attach', 'fill', 'fix', 'ask_answers', 'next', 'send', 'confirm', 'hand_over', 'put_aside', 'done', 'give_up'];
  // see: form, way ('button' | 'mail' | ''), closed, already, said, cookies, popup, human, login, has_login, known, files, unknown, person, errors, next, send, confirm, loading, may
  // mem: pressed (the application was sent off), waits, did, fail: how often each action was done or failed on this page
  globalThis.gbxApplyFacts = (s, m) => {
    const f = [s.form ? 'page:form' : 'page:ad', 'way:' + (s.way || 'none')];
    for (const k of ['closed', 'already', 'said', 'cookies', 'popup', 'human', 'login', 'has_login', 'known', 'files', 'unknown', 'person', 'errors', 'loading', 'may']) if (s[k]) f.push(k);
    if (s.next) f.push('button:next'); if (s.send) f.push('button:send'); if (s.confirm) f.push('button:confirm');
    if (m.pressed) f.push('pressed'); if ((m.waits || 0) >= 6) f.push('waited'); if ((m.waits || 0) >= 2) f.push('waited_a_little');
    for (const a of ACTIONS) if ((m.fail[a] || 0) >= 2) f.push('failed:' + a); if ((m.did.fix || 0) >= 2) f.push('fixed_before');
    return f; };
  // What somebody who knows the way would do. It labels the examples the machine learns from, and stands in when the machine is wrong.
  globalThis.gbxApplyTeacher = facts => {
    const h = x => facts.includes(x), out = a => h('failed:' + a);
    if (h('said') || h('already')) return 'done';
    if (h('human')) return 'ask_person';
    if (h('cookies') && !out('cookies')) return 'cookies';
    if (h('loading') && !h('waited')) return 'wait';
    if (h('pressed')) { if (h('button:confirm') && !out('confirm')) return 'confirm'; if (h('errors')) return h('known') ? 'fill' : h('unknown') ? 'ask_answers' : h('fixed_before') || out('fix') ? 'ask_person' : 'fix'; return h('waited') ? 'done' : 'wait'; }
    if (h('closed') && h('page:ad')) return 'give_up';
    if (h('popup') && !out('close_popup')) return 'close_popup';
    if (h('login')) return h('has_login') && !out('log_in') ? 'log_in' : 'ask_person';
    if (h('page:form')) {
      if (h('files')) return out('attach') ? 'ask_person' : 'attach'; if (h('known') && !out('fill')) return 'fill';
      if (h('errors') && !h('unknown')) return h('fixed_before') || out('fix') ? 'ask_person' : 'fix';
      if (h('unknown')) return 'ask_answers'; if (h('person')) return 'ask_person';
      if (h('button:next') && !out('next')) return 'next'; if (h('button:send')) return out('send') ? 'ask_person' : h('may') ? 'send' : 'put_aside';
      return h('waited_a_little') ? 'ask_person' : 'wait'; }
    if (h('way:button') && !out('open_apply')) return 'open_apply'; if (h('way:mail')) return 'hand_over';
    return h('waited_a_little') ? 'hand_over' : 'wait';
  };
  globalThis.gbxApplyAllowed = (a, s, m) => a === 'done' ? !!(s.said || s.already || (m.pressed && (m.waits || 0) >= 6)) : a === 'send' ? !!(s.send && s.may && !m.pressed && !s.known && !s.files && !s.unknown && !s.person && !s.errors) : a === 'next' ? !!(s.next && s.form && !s.unknown && !s.files) : a === 'confirm' ? !!(s.confirm && m.pressed)
    : a === 'put_aside' ? !!(s.form && s.send && !s.may && !m.pressed) : a === 'open_apply' ? s.way === 'button' && !m.pressed : a === 'log_in' ? !!(s.login && s.has_login) : a === 'give_up' ? !!s.closed : a === 'cookies' ? !!s.cookies : a === 'close_popup' ? !!s.popup : a === 'attach' ? !!s.files : a === 'fill' ? !!s.known : a === 'fix' ? !!s.errors : a === 'ask_answers' ? !!(s.unknown || s.errors) : a === 'hand_over' ? !m.pressed && !s.form : true;
  globalThis.gbxApplyNext = (facts, s, m) => {
    const sc = globalThis.GBX_APPLY ? gbxScores(GBX_APPLY.next, facts) : null, teacher = () => gbxApplyTeacher(facts); if (!sc) return {action: teacher(), rule: '', at: 0};
    let b = 0; for (let i = 1; i < sc.length; i++) if (sc[i] > sc[b]) b = i; const a = ACTIONS[b];
    return gbxApplyAllowed(a, s, m) && (m.fail[a] || 0) < 3 ? {action: a, rule: gbxExplain(GBX_APPLY.next, facts, b), own: true} : (() => { const b = teacher(); return {action: gbxApplyAllowed(b, s, m) ? b : 'ask_person', rule: '', own: false, was: a}; })(); };
  globalThis.gbxApplySay = a => ({cookies: 'answer the cookie question', close_popup: 'close what is in the way', ask_person: 'ask you', log_in: 'log in with your saved login', wait: 'wait for the page', open_apply: 'open the application form', attach: 'attach the files', fill: 'fill in what I know', fix: 'put right what the page did not accept', ask_answers: 'ask you what I do not know', next: 'go on to the next page', send: 'send the application', confirm: 'confirm that it may be sent', hand_over: 'write the papers for you', put_aside: 'keep it ready for your yes', done: 'finished', give_up: 'leave this one'})[a];

  // ---- buttons, by what stands on them
  const NEVER = /\b(?:(?:run|take|do|start|fill|play|answer)\b.{0,30}\bagain|start over|restart|retake|(?:another|new) response|draft|kladd|utkast|cancel|avbryt|back|tilbake|previous|forrige|delete|slett|remove|fjern|reset|nullstill|clear|t\u00f8m|add (?:another|more|a|an|work|education|experience|new)|legg til|linkedin|google|facebook|indeed|seek|apple|import|autofill|download|last ned|print|skriv ut|share|del (?:p\u00e5|med|stilling)|help|hjelp|chat|log ?out|logg ut|sign ?out|log ?in|logg inn|sign ?in|choose file|velg fil|browse|upload|last opp|bla gjennom|edit|rediger|endre|save (?:for )?later|lagre (?:til )?senere|save (?:this )?job|lagre stilling|search|s\u00f8k etter|filter|subscribe|abonner|job alert|jobbvarsel|close|lukk|privacy|personvern|terms|vilk\u00e5r|see (?:all|more)|vis (?:flere|alle)|read more|les mer)\b/i;
  const SEND = /^(?:\W*)(?:send|send (?:inn|off|in|n\u00e5|now|it|away)|send (?:inn |in |off )?(?:din |my |your |the |min |en |an )?(?:s\u00f8knad(?:en)?|application|cv|form|skjema(?:et)?|interesse|details|answers|svar(?:ene)?)(?: (?:min|mi|n\u00e5|no|now|til .{2,40}|to .{2,40}))?|submit(?: (?:my |your |the |an? )?(?:application|form|now|resume|cv))?(?: (?:for|to) .{2,40})?|apply(?: now| for (?:this|the) (?:job|position|role)| for job)?|finish(?: (?:and|&) (?:send|submit))?|complete(?: (?:my |the |your )?application)?|fullf\u00f8r(?: (?:og send|s\u00f8knad(?:en)?))?(?: (?:inn|s\u00f8knad(?:en)?))?|(?:lever|hand in|turn in)(?: (?:inn |din |my |the |your )?(?:s\u00f8knad(?:en)?|application))?(?: min)?|registrer(?: s\u00f8knad(?:en)?)?|s\u00f8k(?: (?:n\u00e5|p\u00e5 (?:stillingen|jobben)|stillingen|jobben))?|(?:sign|accept|confirm|bekreft|signer|godta) (?:and|og|&) (?:send|submit|apply|send inn)(?: .{2,30})?|express interest|meld interesse|send interesse|superrask s\u00f8knad)(?:\W*)$/i;
  const NEXT = /^(?:\W*)(?:next(?: (?:step|page|section|question))?|continue(?: .{2,30})?|proceed(?: .{2,30})?|(?:save|lagre) (?:and|&|og) (?:continue|next|proceed|fortsett|neste|g\u00e5 (?:videre|til neste))(?: .{2,20})?|save changes and continue|neste(?: (?:steg|side|trinn|sp\u00f8rsm\u00e5l))?(?:\s*:.{2,30})?|fortsett(?: .{2,30})?|videre(?: til .{2,30})?|g\u00e5 (?:videre|til neste.{0,20}|til oppsummering)|til (?:neste.{0,20}|oppsummering(?:en)?)|review(?: (?:my |your |and |the )?.{2,30})?|preview(?: application)?|go to review|se over(?: .{2,30})?|forh\u00e5ndsvis(?: s\u00f8knad(?:en)?)?|ok|start(?: s\u00f8knad(?:en)?| application)?|begin(?: application)?|(?:start|begin|take|continue|next)(?: (?:the|this|our|my|your|new))*(?: (?:survey|quiz|questionnaire|poll|study|assessment|test|questions?))(?: now)?|(?:start|begynn|til) (?:unders\u00f8kelsen|sp\u00f8rreunders\u00f8kelsen|sp\u00f8rsm\u00e5lene|quizen)|umfrage starten|let(?:'|\u2019)?s (?:go|start|begin)|get started|n\u00e6sta|weiter)(?:\W*)$/i, PASS = /^(?:\W*)(?:skip(?: .{2,30})?|hopp over(?: .{2,30})?|pass|not now|ikke n\u00e5|ikkje no)(?:\W*)$/i;
  const YES = /^(?:\W*)(?:(?:yes|ja)(?:[, !].{0,40})?|confirm(?: .{2,30})?|bekreft(?: .{2,30})?|ok|i(?:'|\u2019)m sure|submit(?: .{2,30})?|send(?: .{2,30})?)(?:\W*)$/i;
  const GUEST = /\b(?:(?:as|som) (?:a )?(?:guest|gjest)|guest|without (?:an? )?(?:account|logging in|log ?in|registering|registration|signing (?:in|up)|a profile)|uten (?:\u00e5 )?(?:logge inn|innlogging|konto|profil|registrering|registrere)|apply manually|manual(?:ly)? apply|enter manually|fill (?:in|out) manually|s\u00f8k manuelt|fyll (?:ut|inn) (?:selv|manuelt|skjema(?:et)?)|skriv inn selv)\b/i, SOCIAL = /linkedin|google|facebook|indeed|apple|microsoft|bank ?id|vipps|seek|xing/i;
  // Any form: the button that hands it in is the one whose words say so ("Place order", "Opret konto"), or the one that stands in it.
  const ANEW = /\b(?:(?:run|take|do|start|fill|play|answer)\b.{0,30}\bagain|start over|restart|retake|(?:another|new) response)\b/i;  // it begins from the start: not the way to the end
  const NOT_THIS = 'back cancel close clear upload download print share help more menu show_more show_less login forgot remove cart add select_all copy undo'.split(' '), ADDS = /^\W*(?:add|legg til|\+)(?!\p{L})/iu;
  globalThis.gbxFormButtons = (form, langs) => {
    const own = gbxApplyButtons(form), card = form.fields.some(f => /^cc-/.test(f.auto)), pass = form.fields.filter(f => f.type === 'password').length, l = form.buttons.filter(b => !b.filter && (!b.nav || b.inForm) && !SOCIAL.test(b.text) && !ADDS.test(b.text) && !ANEW.test(b.text));
    const rate = b => { if (!b.inForm && l.some(x => x !== b && (x.own || x.text) === (b.own || b.text))) return 0;  // "Reserve" in every row of a list belongs to the rows
      const m = gbxMeaning(b.own || b.text, langs), en = gbxMeaning(b.text, ['en']), is = c => Math.max(m[c] || 0, en[c] || 0), risk = gbxRisk(b.own || b.text, {langs, submit: b.submit, link: b.link && !b.submit, form: {password: pass, card}}); if (risk === 'remove' || (!risk && !b.submit) || NOT_THIS.some(c => is(c) === 3) || (b.link && !b.submit)) return 0;
      if (NEXT.test(b.text) || is('next') === 3 || is('continue') === 3) return 0; return (risk ? 3 : 0) + (b.submit ? 2 : 0) + (b.inForm ? 1.5 : 0) + (b.main ? 1 : 0) + (['send', 'post', 'buy', 'signup', 'book', 'confirm', 'save'].some(c => is(c) > 1) ? 2 : 0) - (b.off ? 2 : 0) - (NOT_THIS.some(c => is(c) === 2) ? 3 : 0); };
    const best = l.map(b => [rate(b), b]).filter(x => x[0] > 2.5).sort((x, y) => y[0] - x[0])[0], going = l.filter(b => !b.link || b.submit).find(b => { const m = gbxMeaning(b.own || b.text, langs); return (m.next === 3 || m.continue === 3) && !m.shop; });
    // neither says so in words that are known ("Create my profile"): the one button of the form that is no way back, no help and no list
    const alone = own.send || own.next || best || going ? [] : l.filter(b => b.inForm && !b.link && !NEVER.test(b.text) && !/^\W*(?:start (?:over|again)|reset)/i.test(b.text) && !NOT_THIS.some(c => Math.max(gbxMeaning(b.own || b.text, langs)[c] || 0, gbxMeaning(b.text, ['en'])[c] || 0) > 1) && gbxRisk(b.own || b.text, {langs}) !== 'remove');
    const send = own.send || (best && best[1]) || (alone.length === 1 ? alone[0] : null), next = own.next || (send ? null : going) || null; return {...own, send: next && own.next && !own.send && form.step && form.step.n < form.step.of ? null : send === next ? null : send, next}; };

  globalThis.gbxApplyButtons = form => {
    const l = form.buttons.filter(b => !b.nav && !b.filter), score = (b, rx) => rx.test(b.text) || (rx === NEXT && form.survey && b.main && /^[\s>\u00bb\u203a\u2192\u276f\u2794\u279c]+$/.test(b.text)) ? (b.off ? 1 : 4) + (b.submit ? 2 : 0) + (b.inForm ? 1 : 0) + (b.main ? 1 : 0) - (b.link ? 1.5 : 0) : 0;
    const best = (rx, skip) => l.map(b => [NEVER.test(b.text) || (skip && skip(b)) ? 0 : score(b, rx), b]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).map(x => x[1])[0] || null;
    let next = best(NEXT), send = best(SEND), confirm = form.dialog ? best(YES) : null; const guest = l.find(b => GUEST.test(b.text) && !SOCIAL.test(b.text)) || null;
    if (!next && !send) next = best(PASS);  // a question that may be left out
    // a form with one button of its own that says something else ("OK", "Save", "Join us"): that button sends it
    if (!next && !send) { const own = l.filter(b => b.submit && b.inForm && !NEVER.test(b.text)); if (own.length === 1) send = own[0]; }
    // "Save" on a page that says it is step 2 of 5 goes on; a page that is the last step has no further one
    if (form.step && form.step.n < form.step.of && !next && send && !/send|submit|apply|s\u00f8k|lever/i.test(send.text)) { next = send; send = null; } if (form.step && form.step.n < form.step.of && next && send) send = null;
    return {next, send, confirm, guest}; };
})();
