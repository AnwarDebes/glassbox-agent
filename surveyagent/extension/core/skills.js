// Skills on a page that are more than "use the control called X": the nth video or result, the player, cookie banners,
// pop-ups, and reading out search results or the main points. gbxAct hands these kinds of step over to gbxSkill.
(() => {
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  const shown = el => { const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none'; };
  const AD = '[data-text-ad],#tads,#tadsb,#bottomads,.ad,.ads,[class*=sponsor i],[aria-label*=sponsor i],ytd-ad-slot-renderer,ytd-promoted-video-renderer,ytd-in-feed-ad-layout-renderer,ytd-search-pyv-renderer';
  const OUT = 'nav,header,footer,aside,[role=navigation],[role=banner],[role=contentinfo]';
  const uniq = (list, key) => { const seen = new Set(); return list.filter(x => { const k = key(x); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  const link = a => ({el: a, href: a.href, label: clean(a.getAttribute('title') || a.innerText || a.getAttribute('aria-label')).slice(0, 120)});
  function items(what) {
    if (what === 'video') {
      // YouTube keeps the page it came from for a while: on a channel's videos page only that page's own grid counts
      const root = /(^|\.)youtube\.com$/.test(location.hostname) && /\/videos\/?$/.test(location.pathname) ? [...document.querySelectorAll('[role=main] ytd-rich-grid-renderer,ytd-browse ytd-rich-grid-renderer')].find(shown) : document;
      if (!root) return [];
      const all = [...root.querySelectorAll('a[href*="/watch?v="],a[href*="youtu.be/"],a[href*="/video/"],a[href*="/videos/"]')]
        .filter(a => shown(a) && !a.closest(AD) && !a.closest('nav,footer,[role=navigation],ytd-mini-guide-renderer,ytd-guide-renderer'));
      const id = x => (/[?&]v=([\w-]+)/.exec(x.href) || [0, x.href.split(/[?#]/)[0]])[1], here = (/[?&]v=([\w-]+)/.exec(location.href) || [])[1];
      const by = new Map();  // a picture and a title link to the same video: keep the one that carries the title
      for (const x of all.map(link)) { const k = id(x), o = by.get(k), good = x.label.length > 3 && !/^\d+:\d\d/.test(x.label);
        if (k === here) continue;
        if (!o || (!o.good && good)) by.set(k, {...x, good}); }
      return [...by.values()];
    }
    if (what === 'channel') {
      const pri = [...document.querySelectorAll('ytd-channel-renderer a[href^="/@"],ytd-channel-renderer a[href^="/channel/"]')].filter(shown).map(link);
      const any = [...document.querySelectorAll('a[href^="/@"],a[href^="/channel/"]')].filter(a => shown(a) && !a.closest(AD) && !a.closest('ytd-guide-renderer,ytd-mini-guide-renderer,#guide')).map(link);
      return uniq(pri.concat(any), x => x.href.split(/[?#]/)[0]);
    }
    const heads = [...document.querySelectorAll('h1 a[href],h2 a[href],h3 a[href],h4 a[href],a[href] h2,a[href] h3,a[href] h4,a[data-testid="result-title-a"],article a[href],[role=listitem] a[href],.mw-search-result-heading a[href],li.b_algo h2 a[href]')]
      .map(e => e.closest('a[href]')).filter(a => a && shown(a) && !a.closest(AD) && !a.closest(OUT) && /^https?:|^file:/.test(a.href) && a.href.split('#')[0] !== location.href.split('#')[0] && clean(a.innerText).length > 2);
    return uniq(heads.map(link), x => x.href.split('#')[0]);
  }
  let s0 = '';
  const press = (el, entry, o, extra) => {
    if (!o.quiet) try { el.scrollIntoView({block: 'center', behavior: 'instant'}); } catch (e) {}
    const r = el.getBoundingClientRect(), at = {x: r.left + Math.min(r.width / 2, 80), y: r.top + r.height / 2};
    if (o.dry) return {ok: true, entry, at, wall: s0 === 'pick' ? gbxWall(el) : '', ...extra};
    const spot = o.real && gbxSpot(el);
    if (spot) gbxAim(el);
    if (spot) return {ok: true, entry, at, real: {do: 'click', ...spot, id: -1}, ...extra};
    el.click(); return {ok: true, entry, at, ...extra}; };
  const entry = (what, kind, label) => ({what, kind, label: clean(label).slice(0, 90), text: '', rule: '', score: 1});
  const buttons = root => [...root.querySelectorAll('button,[role=button],a[href],input[type=button],input[type=submit]')].filter(shown);
  const name = b => clean(b.innerText || b.value || b.getAttribute('aria-label') || b.title);

  const DIALOG = 'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],[class*=modal i],[class*=popup i],[id*=popup i]';
  const covers = b => { const r = b.getBoundingClientRect(); return shown(b) && r.width > innerWidth * 0.25 && r.height > innerHeight * 0.2 && r.bottom > 40 && r.top < innerHeight - 40; };
  const CONSENT = /cookie|informasjonskaps|consent|samtykke/i;
  const menuButton = () => [...document.querySelectorAll('button,[role=button],summary,input[type=checkbox][aria-haspopup],label[aria-label]')].find(b => shown(b) && b.getAttribute('aria-expanded') !== 'true' &&
    /^(?:\u2630|menu|meny|main menu|hovedmeny|open menu|\u00e5pne meny|navigation|more|mer|site menu)$/i.test(name(b)) || (shown(b) && b.getAttribute('aria-expanded') !== 'true' && /^(?:menu|meny|main menu|hovedmeny|open menu|\u00e5pne meny)$/i.test(b.getAttribute('aria-label') || '')));
  const DO = {
    observe(s) {
      const walls = [...document.querySelectorAll(DIALOG + ',iframe')].filter(covers), text = b => b.tagName === 'IFRAME' ? b.src + ' ' + b.title + ' ' + b.id : (b.innerText || '').slice(0, 1500), root = document.scrollingElement || document.documentElement;
      const cookie = walls.some(b => CONSENT.test(text(b)));
      return {ok: true, sees_result: items('result').length > 0, sees_item: s.what === 'video' ? items('video').length > 0 : false, sees_channel: s.what === 'video' ? items('channel').length > 0 : false,
        sees_box: [...document.querySelectorAll('input,textarea,[role=combobox],[role=searchbox]')].some(e => shown(e) && (e.type === 'search' || /search|s\u00f8k|query|\bq\b/i.test([e.name, e.id, e.placeholder, e.getAttribute('aria-label'), e.title].join(' ')))),
        cookie_wall: cookie, popup: !cookie && walls.some(b => b.tagName !== 'IFRAME'), menu: !!menuButton(), more_below: root.scrollTop + innerHeight < root.scrollHeight - 60};
    },
    openmenu(s, o) { const b = menuButton(); return b ? press(b, entry('open', 'menu', name(b)), o) : {ok: false, why: 'There is no menu button'}; },
    pick(s, o) {
      let list = items(s.what);
      if (s.what === 'channel' && s.name) { const w = gbxWords(s.name).join('');
        const hit = list.find(x => decodeURIComponent(x.href).toLowerCase().includes('/@' + w)) || list.find(x => gbxWords(x.label.split(/[@\u2022]/)[0]).join('') === w); if (hit) list = [hit, ...list]; }
      if (s.what === 'result' && s.about) {  // the first result that has to do with the question; search engines mix in others
        const w = gbxWords(s.about).filter(y => y.length > 3 && !/^(?:what|when|where|which|with|from|that|does)$/.test(y)), near = x => { let b = x.el; for (let k = 0; k < 5 && b.parentElement && clean(b.innerText).length < 160; k++) b = b.parentElement; return gbxWords(clean(b.innerText).slice(0, 600) + ' ' + x.href); };
        const fit = w.length ? list.find(x => { const n = near(x); return w.filter(y => n.some(z => z.startsWith(y.slice(0, 6)))).length >= Math.ceil(w.length / 2); }) : null;
        if (w.length && list.length && !fit) return {ok: false, retry: true, why: 'None of the results has to do with \u201c' + s.about + '\u201d'};
        if (fit) list = [fit, ...list.filter(x => x !== fit)]; }
      const x = s.ord < 0 ? list[list.length - 1] : list[(s.ord || 1) - 1];
      if (!x) return {ok: false, retry: true, why: list.length ? 'This page shows only ' + list.length + ' ' + s.what + (list.length > 1 ? 's' : '') : 'There is no ' + s.what + ' to open on this page'};
      return press(x.el, entry('open', s.what, x.label || s.what), o, {href: x.href});
    },
    media(s, o) {
      const v = [...document.querySelectorAll('video,audio')].filter(x => x.tagName === 'AUDIO' || shown(x)).sort((a, b) => b.clientWidth - a.clientWidth)[0];
      if (!v) return {ok: false, retry: true, why: 'Nothing is playing on this page'};
      if (v.readyState < 2) return {ok: false, retry: true, why: 'The video has not loaded yet'};  // pausing too early has no effect
      if (!o.dry) { if (s.act === 'play') v.play().catch(() => {}); else if (s.act === 'pause') v.pause(); else v.muted = s.act === 'mute'; }
      return {ok: true, entry: entry(s.act, 'player', document.title)};
    },
    cookies(s, o) {
      const yes = /^(?:accept|allow|agree|i agree|i accept|yes|ok|got it|godta|aksepter|tillat|jeg godtar|jeg samtykker|enig|samtykk)/i;
      const no = /^(?:reject|decline|refuse|deny|only necessary|necessary|essential|continue without|no,? thanks|avvis|avsl\u00e5|kun n\u00f8dvendige|bare n\u00f8dvendige|nei|fortsett uten)/i;
      const box = [...document.querySelectorAll('[role=dialog],dialog,[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=gdpr i],[id*=cmp i],[class*=cmp i]')].filter(shown);
      if (/^consent\./.test(location.hostname) || (window !== top && /cookie|informasjonskaps|consent/i.test(document.body.innerText))) box.push(document.body);
      for (const b of box) { const list = buttons(b).filter(x => (s.yes ? yes : no).test(name(x))), x = list.find(y => /\b(?:all|alle)\b/i.test(name(y))) || list[0] || (s.yes ? null  // no one-press "reject": go into the choices, then save them
            : buttons(b).find(y => /avvis|reject|decline|customi[sz]e|tilpass|manage|innstillinger|options|valg/i.test(name(y)) && name(y).length < 40) || buttons(b).find(y => /^(?:save|lagre|confirm|bekreft)/i.test(name(y))));
        if (x) return press(x, entry('click', 'button', name(x)), o); }
      return {ok: false, retry: true, why: 'There is no cookie question on this page'};
    },
    closepopup(s, o) {
      const box = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],[class*=modal i],[class*=popup i],[class*=overlay i],[id*=popup i]')].filter(shown);
      for (const b of box) { const x = buttons(b).find(y => /^(?:x|\u00d7|\u2715|close|lukk|dismiss|no,? thanks|nei takk|not now|ikke n\u00e5|got it|maybe later)$/i.test(name(y)) || /close|lukk|dismiss/i.test((y.getAttribute('aria-label') || '') + ' ' + (y.getAttribute('class') || '')));
        if (x) return press(x, entry('close', 'pop-up', name(x) || 'Close'), o); }
      return {ok: false, retry: true, why: 'There is no pop-up on this page'};
    },
    results(s) {
      if (/(^|\.)wikipedia\.org$/.test(location.hostname) && document.querySelector('#mw-content-text p')) return DO.summary(s);
      const heads = items('result').slice(0, 5), box = document.querySelector('#rso,#search,#links,#b_results,main') || document.body, lead = clean(box.innerText).slice(0, 420);
      if (!heads.length && lead.length < 80) return {ok: false, retry: true, why: 'No results have appeared'};
      const lines = heads.map((x, i) => { const h = x.el.querySelector('h2,h3,h4'), title = clean(h ? h.innerText : x.label);
        let b = x.el; for (let k = 0; k < 6 && b.parentElement && clean(b.innerText).length < title.length + 100; k++) b = b.parentElement;
        const t = clean(b.innerText).split(title).pop().trim().slice(0, 220); return (i + 1) + '. ' + title + (t.length > 30 ? '\n   ' + t : ''); });
      return {ok: true, entry: entry('read', 'results', document.title), out: lines.length ? lines.join('\n') : lead};
    },
    summary(s) {  // the sentences that carry the page's most used words, in the order they stand
      const root = document.querySelector('article,main,[role=main]') || document.body;
      const ps = [...root.querySelectorAll('p')].filter(shown).map(p => clean(p.innerText).replace(/\[\d+\]/g, '')).filter(t => t.length > 60);
      const sents = ps.slice(0, 80).flatMap(t => t.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [t]).map(clean).filter(t => t.length > 40 && t.length < 700);
      const asked = gbxWords(s.about || '').filter(w => w.length > 2 && !/^(?:the|and|how|who|what|when|where|why|which|does|did|was|were|are)$/.test(w)).map(w => w.slice(0, 5)), year = /^(?:when|n\u00e5r)\b/i.test(s.about || '');
      if (!sents.length) return {ok: false, why: 'This page has too little running text to sum up'};
      const n = new Map(), long = t => gbxWords(t).filter(w => w.length > 4);
      sents.forEach(t => new Set(long(t)).forEach(w => n.set(w, (n.get(w) || 0) + 1)));
      const top = sents.map((t, i) => { const w = long(t); return [w.reduce((a, x) => a + n.get(x), 0) / (w.length + 4) + (i < 2 ? 4 : 0) + 3 * asked.filter(a => gbxWords(t).some(x => x.startsWith(a))).length + (year && /\b1?\d{3}\b/.test(t) ? 3 : 0), i, t]; }).sort((a, b) => b[0] - a[0]).slice(0, 5).sort((a, b) => a[1] - b[1]);
      return {ok: true, entry: entry('read', 'page', document.title), out: document.title + '\n' + top.map(x => '\u2022 ' + x[2]).join('\n')};
    },
  };
  globalThis.gbxSkill = (s, o) => { s0 = s.type; return Object.hasOwn(DO, s.type) ? DO[s.type](s, o) : null; };
  // Wait until the page has stopped building itself: no new elements for a moment.
  globalThis.gbxQuiet = (ms, max) => new Promise(done => {
    let t = 0, cap = 0; const end = () => { clearTimeout(t); clearTimeout(cap); ob.disconnect(); done(true); };
    const ob = new MutationObserver(l => { if (l.some(m => m.addedNodes.length)) { clearTimeout(t); t = setTimeout(end, ms); } });
    ob.observe(document.documentElement, {childList: true, subtree: true}); t = setTimeout(end, ms); cap = setTimeout(end, max); });
})();
