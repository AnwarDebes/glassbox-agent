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
    if (!o.quiet) try { gbxBring(el); } catch (e) {}
    const r = el.getBoundingClientRect(), at = {x: r.left + Math.min(r.width / 2, 80), y: r.top + r.height / 2};
    if (o.dry) return {ok: true, entry, at, wall: s0 === 'pick' ? gbxWall(el) : '', ...extra};
    const spot = o.real && gbxSpot(el);
    if (spot) gbxAim(el);
    if (spot) return {ok: true, entry, at, real: {do: 'click', ...spot, id: -1}, ...extra};
    el.click(); return {ok: true, entry, at, ...extra}; };
  const entry = (what, kind, label) => ({what, kind, label: clean(label).slice(0, 90), text: '', rule: '', score: 1});
  const buttons = root => [...root.querySelectorAll('button,[role=button],a[href],input[type=button],input[type=submit]')].filter(shown);
  const name = b => clean(b.innerText || b.value || b.getAttribute('aria-label') || b.title);

  // ---- for long work: the list on a page, its next page, one item, rows, offers with a price
  const NEXT = /^(?:next|next page|neste|neste side|older|more results|\u203a|\u00bb|>|next \u203a|next \u00bb|neste \u203a|neste \u00bb)$/i;
  const nextLink = () => { const a = document.querySelector('a[rel~=next][href],link[rel=next][href]') || [...document.querySelectorAll('a[href]')].find(x => shown(x) && (NEXT.test(name(x)) || NEXT.test(clean(x.getAttribute('aria-label')))) && x.getAttribute('aria-disabled') !== 'true' && !/disabled/.test(x.className));
    return a && a.href.split('#')[0] !== location.href.split('#')[0] && /^(?:https?|file):/.test(a.href) ? a.href : ''; };
  globalThis.gbxNextLink = nextLink;
  const PRICE = /(?:(?:kr\.?|nok|\$|\u20ac|\u00a3|usd|eur)\s?(\d[\d\u00a0\u202f .,]*))|(?:(\d[\d\u00a0\u202f .,]*)(?:\s?(?:kr\b|nok\b|\u20ac|usd\b|eur\b|\u00a3)|,-|,\u2013))/i;
  const NOTPRICE = /spar\b|spare|save|rabatt|\boff\b|%|f\u00f8r\b|before|\bwas\b|veil|pr\.? ?m\u00e5?n|\/ ?m[n\u00e5]|per month|m\u00e5ned|frakt|levering|shipping|delivery|bonus|cashback/i;
  const money = s => { const m = PRICE.exec(s); if (!m) return null; let n = (m[1] || m[2]).replace(/[\s\u00a0\u202f]/g, '').replace(/[.,]$/, ''); n = /[.,]\d{2}$/.test(n) ? n.slice(0, -3).replace(/[.,]/g, '') + '.' + n.slice(-2) : n.replace(/[.,]/g, ''); const v = parseFloat(n); return v > 0 ? v : null; };
  const BROKEN = /^(?:404|500|502|503|not found|page not found|server error|internal server error|service unavailable|siden finnes ikke)\b/i, RESTLESS = /^\W*[\d\s.,:]+\W*$|\b\d+\s*(?:s|sec|min|h|hour|day|sek|time|dag|uke|week)\w*\s*(?:ago|siden)\b|\bsiden\b.{0,12}\d|\b(?:views?|visninger|likes?|online now|besøkende)\b/i;  // counters and \u201c5 minutes ago\u201d are no news
  const priceIn = main => [...main.querySelectorAll('[itemprop=price],[class*=price i],[data-price],p,span,div,strong,b')].filter(e => e.childElementCount < 3 && shown(e)).map(e => money(e.innerText || '')).find(Boolean) || null;
  // the same kind of link over and over is a list: headings with links first, else the largest family of alike links
  const listed = what => { const l = items(what === 'video' ? 'video' : 'result'); if (l.length > 1 || what === 'video') return l;
    const fam = new Map(); for (const a of document.querySelectorAll('a[href]')) { if (!shown(a) || a.closest(OUT) || a.closest(AD) || clean(a.innerText).length < 2 || NEXT.test(name(a)) || a.href.split('#')[0] === location.href.split('#')[0]) continue;
      const p = a.parentElement, k = a.tagName + '.' + a.className + '<' + p.tagName + '.' + p.className + '<' + (p.parentElement ? p.parentElement.tagName : ''); if (!fam.has(k)) fam.set(k, []); fam.get(k).push(link(a)); }
    const best = [...fam.values()].sort((x, y) => y.length - x.length)[0] || []; return best.length > 1 ? uniq(best, x => x.href.split('#')[0]) : l; };
  // the card a price or a title stands in. It ends where the next one begins: another link with a price of its own
  const card = (el, cap) => { const page = a => a.href.split('#')[0], next = (b, p) => { const own = [...b.querySelectorAll('a[href]')]; return own.length > 0 && money(b.innerText || '') && [...p.querySelectorAll('a[href]')].some(a => !b.contains(a) && !own.some(o => page(o) === page(a))) && money((p.innerText || '').replace(b.innerText, ' ')); };
    let b = el; while (b.parentElement && b.parentElement !== document.body && clean(b.parentElement.innerText).length < cap && !(money(b.innerText || '') && [...b.parentElement.querySelectorAll('a[href]')].length > b.querySelectorAll('a[href]').length + 6) && !next(b, b.parentElement)) b = b.parentElement; return b; };
  const DIALOG = 'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],[class*=modal i],[class*=popup i],[id*=popup i]';
  const covers = b => { const r = b.getBoundingClientRect(); return shown(b) && r.width > innerWidth * 0.25 && r.height > innerHeight * 0.2 && r.bottom > 40 && r.top < innerHeight - 40; };
  const CONSENT = /cookie|informasjonskaps|consent|samtykke/i;
  const menuButton = () => [...document.querySelectorAll('button,[role=button],summary,input[type=checkbox][aria-haspopup],label[aria-label]')].find(b => shown(b) && b.getAttribute('aria-expanded') !== 'true' &&
    /^(?:\u2630|menu|meny|main menu|hovedmeny|open menu|\u00e5pne meny|navigation|more|mer|site menu)$/i.test(name(b)) || (shown(b) && b.getAttribute('aria-expanded') !== 'true' && /^(?:menu|meny|main menu|hovedmeny|open menu|\u00e5pne meny)$/i.test(b.getAttribute('aria-label') || '')));
  const DO = {
    walls() { const t = document.body ? document.body.innerText.slice(0, 1500) : ''; if (!document.body || document.readyState === 'loading') return {ok: false, why: 'loading'};
      const d = [...document.querySelectorAll(DIALOG + ',iframe')].filter(covers), text = b => b.tagName === 'IFRAME' ? b.src + ' ' + b.title + ' ' + b.id : (b.innerText || '').slice(0, 800); return {ok: true, cookie: d.some(b => CONSENT.test(text(b))), human: false, empty: clean(t).length < 3}; },
    gather(s) { let l = listed(s.what); if (s.about) { const w = gbxWords(s.about).filter(x => x.length > 3), hit = x => { const n = gbxWords(clean(card(x.el, 500).innerText).slice(0, 700)); return w.filter(y => n.some(z => z.startsWith(y.slice(0, 6)))).length >= Math.ceil(w.length / 2); }; if (w.length) l = l.filter(hit); l = l.filter(x => !/^https?:\/\/(?:[\w-]+\.)*(?:google|bing|duckduckgo|microsoft)\.[a-z.]+\/(?!ck\/)/.test(x.href)); }
      if (!l.length) return {ok: false, retry: true, why: 'There is no list on this page'}; return {ok: true, links: l.map(x => ({href: x.href, label: x.label})), next: nextLink()}; },
    item(s) { const h = [...document.querySelectorAll('h1')].find(shown), title = clean(h ? h.innerText : document.title), main = document.querySelector('main,article,[role=main]') || document.body, text = main.innerText || '';
      if (clean(text).length < 3) return {ok: false, retry: true, why: 'The page is empty'};
      if (BROKEN.test(title || clean(text))) return {ok: false, why: 'the page says \u201c' + (title || clean(text)).slice(0, 40) + '\u201d'};
      let value; if (s.field && !/^(?:title|name|price|pris|tittel|navn)/i.test(s.field)) { const w = s.field.toLowerCase(), lines = text.split('\n').map(clean).filter(Boolean), i = lines.findIndex(l => l.toLowerCase().startsWith(w)); if (i >= 0) value = clean(lines[i].slice(w.length).replace(/^[\s:\u2013-]+/, '')) || lines[i + 1] || ''; else { const l = lines.find(l => l.toLowerCase().includes(w)); value = l ? l.slice(0, 160) : ''; } }
      return {ok: true, title, price: priceIn(main), value}; },
    // one look at a page that is watched: its price, whether it says something, what stands on it
    lookat(s) { const main = document.querySelector('main,article,[role=main]') || document.body, text = main.innerText || '', h = [...document.querySelectorAll('h1')].find(shown), title = clean(h ? h.innerText : document.title).slice(0, 120), has = v => clean(text).toLowerCase().includes(clean(v).toLowerCase());
      if (clean(text).length < 3) return {ok: false, retry: true, why: 'The page is empty'}; if (BROKEN.test(title)) return {ok: false, why: 'the page says \u201c' + title.slice(0, 40) + '\u201d'};
      const price = s.what === 'below' ? priceIn(main) : null, ld = s.what === 'stock' ? [...document.querySelectorAll('script[type="application/ld+json"]')].map(x => (/"availability"\s*:\s*"[^"]*?(\w+)"/.exec(x.textContent) || [])[1]).find(Boolean) : '';
      const lines = s.what === 'change' ? [...new Set(text.split('\n').map(clean).filter(l => l.length > 3 && (money(l) || !RESTLESS.test(l))))].slice(0, 400) : [];
      const hit = s.what === 'below' ? !!price && price <= s.value : s.what === 'text' ? has(s.value) : s.what === 'gone' ? !has(s.value) : s.what === 'stock' ? (ld ? /^InStock|^LimitedAvailability|^OnlineOnly/i.test(ld) : /\b(?:in stock|add to (?:cart|basket|bag)|buy now|legg i (?:handle)?(?:kurv|vogn)|available now)\b|p\u00e5 lager|kj\u00f8p n\u00e5/i.test(text) && !/\b(?:out of stock|sold out|unavailable|utsolgt|ikke p\u00e5 lager|ikke tilgjengelig|coming soon|kommer snart)\b/i.test(text)) : false;
      return {ok: true, title, price, hit, lines}; },
    rows() { const tb = [...document.querySelectorAll('table')].filter(shown).sort((a, b) => b.rows.length - a.rows.length)[0];
      if (tb && tb.rows.length > 2) { const head = [...tb.rows[0].cells].map((c, i) => clean(c.innerText).toLowerCase() || 'column ' + (i + 1)), isHead = tb.rows[0].querySelector('th'); return {ok: true, next: nextLink(), rows: [...tb.rows].slice(isHead ? 1 : 0).map(r => [...r.cells].map((c, i) => [isHead ? head[i] || 'column ' + (i + 1) : 'column ' + (i + 1), c.querySelector('button') && !clean([...c.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('')) ? '' : clean(c.innerText)]).filter(x => x[1])) }; }
      const l = listed('result'); if (!l.length) return {ok: false, retry: true, why: 'There is no list on this page'}; return {ok: true, next: nextLink(), rows: l.map(x => [['title', x.label], ['price', money(card(x.el, 400).innerText || '')], ['href', x.href]])}; },   // pairs, because the order of the columns would be lost on the way
    offers(s) { const w = gbxWords(s.about).filter(x => x.length > 1), found = new Map();
      for (const e of document.querySelectorAll('span,div,p,strong,b,a,td,h3,h4')) { if (e.childElementCount > 2 || !shown(e) || e.closest(AD)) continue; const txt = e.innerText || ''; if (txt.length > 40) continue; const v = money(txt); if (!v) continue;
        if (NOTPRICE.test(clean(e.innerText)) || (e.parentElement && clean(e.parentElement.innerText).length < 60 && NOTPRICE.test(clean(e.parentElement.innerText)))) continue;
        const c = card(e, 420), size = parseFloat(getComputedStyle(e).fontSize) || 0, a = c.querySelector('h2 a[href],h3 a[href],h4 a[href],a[href]') || e.closest('a[href]') || c.closest('a[href]'), h = c.querySelector('h2,h3,h4'); if (!a) continue;
        const title = clean((h || a).innerText || a.getAttribute('aria-label')).slice(0, 110) || clean(c.innerText).slice(0, 110), words = gbxWords(clean(c.innerText) + ' ' + title);
        if (!w.every(x => words.some(y => y === x || (x.length > 4 && y.startsWith(x))))) continue; const k = a.href.split('#')[0]; const o = found.get(k); if (!o || size > o.size + 0.5) found.set(k, {title, price: v, raw: clean(txt), href: a.href, size}); }   // the price is what is written largest
      const l = [...found.values()].slice(0, 60); return l.length ? {ok: true, offers: l} : {ok: false, retry: true, why: 'No price for \u201c' + s.about + '\u201d on this page'}; },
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
      if (!o.dry) { const cut = (x, a, b) => Math.min(b, Math.max(a, x)); switch (s.act) { case 'play': v.play().catch(() => {}); break; case 'pause': v.pause(); break; case 'volume': v.muted = false; v.volume = cut(s.to !== undefined ? s.to / 100 : v.volume + s.by / 100, 0, 1); break; case 'seek': v.currentTime = cut(s.to !== undefined ? s.to : v.currentTime + s.by, 0, v.duration || 1e9); break; case 'speed': v.playbackRate = s.to || cut(v.playbackRate + s.by * 0.25, 0.25, 4); break; case 'repeat': v.loop = s.how !== 'off'; break; case 'next': case 'back': case 'shuffle': case 'sleep': return {ok: false, why: 'This player has no button for that'}; default: v.muted = s.act === 'mute'; } }
      return {ok: true, entry: entry(s.act, 'player', document.title)};
    },
    cookies(s, o) {
      const c = gbxCookieBox(); if (!c) return {ok: false, retry: true, why: 'There is no cookie question on this page'};
      // no one-press "reject": go into the choices, take out the ticks that are set, and save them
      const b = s.yes ? c.accept || c.save : c.reject || (s.k ? c.save || c.settings : c.settings || c.save); if (!b) return {ok: false, why: c.pay ? 'Here a refusal costs money (\u201c' + c.pay.text + '\u201d)' : 'The cookie question has no such button'};
      if (!s.yes && b === c.save && !o.dry) for (const x of c.el.querySelectorAll('input[type=checkbox]:checked:not(:disabled),[role=switch][aria-checked=true]:not([aria-disabled=true]),[role=checkbox][aria-checked=true]:not([aria-disabled=true])')) x.click();
      return press(b.el, entry('click', 'button', b.text), o);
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
      if (s.strict) {  // a source must be about the subject: its words stand together more than in passing
        const phrase = gbxWords(s.about).filter(w => w.length > 2).map(w => w.replace(/s$/, '')), all = gbxWords(root.innerText || '').map(w => w.replace(/s$/, '')); let n = 0;
        for (let i = 0; i + phrase.length <= all.length && n < 3; i++) if (phrase.every((w, k) => all[i + k] === w)) n++;
        if (n < 3 && phrase.length < 5) return {ok: false, why: 'it is not really about \u201c' + s.about + '\u201d'}; }
      if (!sents.length) return {ok: false, why: 'This page has too little running text to sum up'};
      const n = new Map(), long = t => gbxWords(t).filter(w => w.length > 4);
      sents.forEach(t => new Set(long(t)).forEach(w => n.set(w, (n.get(w) || 0) + 1)));
      const top = sents.map((t, i) => { const w = long(t); return [w.reduce((a, x) => a + n.get(x), 0) / (w.length + 4) + (i < 2 ? 4 : 0) + 3 * asked.filter(a => gbxWords(t).some(x => x.startsWith(a))).length + (year && /\b1?\d{3}\b/.test(t) ? 3 : 0), i, t]; }).sort((a, b) => b[0] - a[0]).slice(0, 5).sort((a, b) => a[1] - b[1]);
      return {ok: true, entry: entry('read', 'page', document.title), out: document.title + '\n' + top.map(x => '\u2022 ' + x[2]).join('\n')};
    },
  };
  globalThis.gbxSkill = (s, o) => { s0 = s.type; return Object.hasOwn(DO, s.type) ? DO[s.type](s, o) : null; };
  // Wait until the page has stopped building itself: no new elements for a moment.
  globalThis.gbxQuiet = (ms, max) => document.hidden ? 'hidden' : new Promise(done => {  // timers of a page nobody sees run once a minute: the engine waits instead
    let t = 0, cap = 0; const end = () => { clearTimeout(t); clearTimeout(cap); ob.disconnect(); done(true); };
    const ob = new MutationObserver(l => { if (l.some(m => m.addedNodes.length)) { clearTimeout(t); t = setTimeout(end, ms); } });
    ob.observe(document.documentElement, {childList: true, subtree: true}); t = setTimeout(end, ms); cap = setTimeout(end, max); });
})();
