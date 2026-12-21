// Goals: requests said the way people say them ("play despacito", "find the latest video from ...", "who is ...")
// turned into the steps a person would take. Fixed patterns in English and Norwegian, no model: a sentence that fits
// none of them goes on to the intent model in intent.js. gbxGoal(sentence) returns a list of steps, or null.
(() => {
  const SITES = {youtube: 'www.youtube.com', google: 'www.google.com', gmail: 'mail.google.com', wikipedia: 'www.wikipedia.org', facebook: 'www.facebook.com', instagram: 'www.instagram.com',
    twitter: 'x.com', reddit: 'www.reddit.com', linkedin: 'www.linkedin.com', netflix: 'www.netflix.com', spotify: 'open.spotify.com', amazon: 'www.amazon.com', github: 'github.com',
    tiktok: 'www.tiktok.com', twitch: 'www.twitch.tv', ebay: 'www.ebay.com', imdb: 'www.imdb.com', stackoverflow: 'stackoverflow.com', pinterest: 'www.pinterest.com', whatsapp: 'web.whatsapp.com',
    chatgpt: 'chatgpt.com', outlook: 'outlook.live.com', 'google maps': 'www.google.com/maps', 'google translate': 'translate.google.com', nrk: 'www.nrk.no', vg: 'www.vg.no', dagbladet: 'www.dagbladet.no',
    finn: 'www.finn.no', komplett: 'www.komplett.no', prisjakt: 'www.prisjakt.no', elkjop: 'www.elkjop.no', 'elkj\u00f8p': 'www.elkjop.no', power: 'www.power.no', yr: 'www.yr.no'};
  const low = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const off1 = (a, b) => { if (a === b) return true; if (a.length < 6 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i); };
  globalThis.gbxSite = name => { const n = low(name).replace(/^(?:the|www\.)\s*/, '').replace(/\.(?:com|org|no)$/, '').replace(/\s+(?:site|website|page|app|homepage)$/, '');
    const k = Object.keys(SITES).find(s => off1(n, s)); return k ? {name: k, host: SITES[k]} : null; };
  const OPEN = '(?:open(?: up)?|go to|go on|goto|go into|visit|launch|navigate to|take me to|bring up|\u00e5pne|g\u00e5 til|g\u00e5 inn p\u00e5|bes\u00f8k)';
  const FIND = '(?:search(?: for)?|look(?: up| for)?|find(?: me)?|show me|get me|s\u00f8k(?: etter)?|finn(?: meg)?|vis(?: meg)?|let etter)';
  const PLAY = '(?:play|watch|listen to|put on|spill(?: av)?|se p\u00e5|h\u00f8r p\u00e5)';
  const CLICK = '(?:click(?: on)?|press|tap|select|choose|pick|klikk(?: p\u00e5)?|trykk(?: p\u00e5)?|velg)';
  const ON = '(?:on|in|inside|at|from|p\u00e5|i|hos)', THE = '(?:(?:the|a|an|den|det|en|et) )?';
  const ORD = {first: 1, top: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, latest: 1, newest: 1, last: -1, 'f\u00f8rste': 1, '\u00f8verste': 1, andre: 2, tredje: 3, nyeste: 1, siste: -1};
  const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
  const KIND = {video: 'video', videoen: 'video', result: 'result', resultatet: 'result', resultat: 'result', treff: 'result', treffet: 'result', hit: 'result', article: 'article', artikkelen: 'article', artikkel: 'article',
    story: 'article', post: 'article', product: 'product', item: 'product', produktet: 'product', annonsen: 'product', channel: 'channel', kanalen: 'channel'};
  const LATEST = '(?:latest|newest|last|most recent|recent|siste|nyeste)', VID = '(?:youtube[- ]?)?(?:videos?|videoen|uploads?|clip)';
  const q = s => '\u201c' + s + '\u201d', rx = s => new RegExp(s, 'i');
  const strip = s => String(s).replace(/["\u201c\u201d\u00ab\u00bb]/g, '').replace(/\s+/g, ' ').trim();
  const noThe = s => strip(s).replace(/^(?:the|a|an|some|any|den|det|en|et|noe|litt)\s+/i, '');

  const bare = h => h.replace(/^www\./, '');
  const open = host => ({type: 'open', url: 'https://' + host + (host.includes('/') ? '' : '/'), newtab: false, text: 'Open ' + bare(host)});
  const web = s => ({type: 'search', q: s, web: true, text: 'Search the web for ' + q(s)});
  const site = (host, s) => ({type: 'sitesearch', site: host, q: s, text: 'Search ' + bare(host) + ' for ' + q(s)});
  const pick = (what, ord) => ({type: 'pick', what, ord, text: (what === 'video' ? 'Play the ' : 'Open the ') + (ord < 0 ? 'last' : NTH[ord] || 'first') + ' ' + what});
  const click = (text, label) => ({type: 'click', a: 'click', target: {text, role: '', ord: 0, near: ''}, text: label || 'Click ' + q(text)});
  const media = (act, text) => ({type: 'media', act, text});
  const yt = SITES.youtube;
  // a goal: the planner (planner.js) works out the actions, one at a time, from what it sees
  const goal = (kind, what, text, host) => ({type: 'goal', goal: kind, q: what, host: host || '', text});
  const latest = who => [goal('latest', who, 'Play the newest video from ' + q(who), yt)];
  const playIt = what => [goal('play', what, 'Play ' + q(what), yt)];

  function read(s) {
    let r, w;
    const m = p => (r = rx('^' + p + '$').exec(s));
    // "i want to see ..." says nothing about what to do; what follows does
    if (m('(?:i (?:want|would like|need)(?: you)? to|i\'d like to|help me(?: to)?|let\'?s|jeg vil(?: gjerne)?|kan du) (.+)')) {
      const rest = r[1], t = rest.replace(/^(?:see|know|check|learn about|read about|se|vite) /i, '');
      return read(t) || (t !== rest ? [goal('answer', noThe(t), 'Find out: ' + noThe(t))] : null); }

    if (globalThis.gbxLongGoal && (w = gbxLongGoal(s))) return w;

    // --- sites
    if ((w = gbxSite(s)) && !/^(?:finn|vg|yr|nrk)$/i.test(s)) return [open(w.host)];
    if (m(OPEN + ' ' + THE + '(.+?)') && (w = gbxSite(r[1]))) return [open(w.host)];
    if (m('(?:log ?in|sign in|logg inn)(?: to| on| p\u00e5)? (.+)') && (w = gbxSite(r[1]))) return [open(w.host), {type: 'login', text: 'Log in with the saved login'}];

    // --- the newest video of someone
    const A = '(?:(?:' + [FIND, OPEN, PLAY, CLICK].join('|') + ') )?' + THE;
    let who = '';
    if (m(A + LATEST + ' ' + VID + ' (?:from|by|of|to|on|for|fra|av|til|p\u00e5) (.+)')) who = r[1];
    else if (m(A + LATEST + ' (.+?) ' + VID + '(?: on youtube| p\u00e5 youtube)?')) who = r[1];
    else if (m(A + '(.+?)(?:\'s|s\')? ' + LATEST + ' ' + VID + '(?: on youtube| p\u00e5 youtube)?')) who = r[1];
    if (who) { who = noThe(who).replace(/ (?:on|p\u00e5) youtube$/i, '').replace(/(?:'s)?(?: youtube)?(?: channel| kanal(?:en)?)$/i, '');
      if (/^youtube$/i.test(who)) return [open(yt), pick('video', 1)];
      if (!/^(?:page|this page|list|search|and|or|channel|this channel)$/i.test(who)) return latest(who); }

    // --- one of several things on the page: the first result, the second video
    if (m('(?:' + [OPEN, PLAY, CLICK, 'show me', 'read'].join('|') + ') ' + THE + '(' + Object.keys(ORD).join('|') + ') (?:youtube |search )?(' + Object.keys(KIND).join('|') + ')')) return [pick(KIND[low(r[2])], ORD[low(r[1])])];

    // --- playing and the player
    const IT = '(?: (?:the |this )?(?:video|music|song|it|again|playback|videoen|musikken))';
    if (m('(?:play|resume|unpause|continue|start|spill av|fortsett)' + IT) || /^(?:play|resume|unpause)$/i.test(s)) return [media('play', 'Play')];
    if (m('(?:pause|stop|stopp)' + IT) || /^pause$/i.test(s)) return [media('pause', 'Pause')];
    if (m('(mute|unmute|demp) (?:the |this )?(?:video|sound|music|videoen|lyden)')) return [/^un/i.test(r[1]) ? media('unmute', 'Turn the sound on') : media('mute', 'Turn the sound off')];
    if (/^(?:make (?:it|the video|this) |go |enter |open )?(?:the video )?(?:full ?-?screen|fullskjerm)(?: mode)?$/i.test(s)) return [click('full screen', 'Full screen')];
    if (m('(?:skip|hopp over) ' + THE + '(?:ads?|advert|commercial|reklamen?)')) return [click('skip', 'Skip the ad')];
    if (m(PLAY + ' (.+?) ' + ON + ' (\\S+)') && (w = gbxSite(r[2]))) return w.host === yt ? playIt(noThe(r[1])) : [site(w.host, noThe(r[1]))];
    if (m(PLAY + ' (.+)') && !/\b(?:page|button|link|tab|menu)\b/i.test(r[1])) return playIt(noThe(r[1]).replace(/^(?:song|video|videos of|video of|sangen) /i, ''));
    if (/^(?:like|dislike|subscribe|unsubscribe|follow|share|abonner|f\u00f8lg)(?: to| p\u00e5)?(?: (?:(?:the|this|den|denne) )?(?:video|channel|kanalen?|post|page|videoen|it))?$/i.test(s)) return [click(low(s.split(' ')[0]))];

    // --- small things every page has
    if ((r = /^(?:(?:go to |open |click |show |g\u00e5 til )?(?:the )?)?(next|neste|previous|forrige) (?:page|results|side)$/i.exec(s))) { const n = /^ne/i.test(r[1]);
      return n ? [click('next', 'Next page')] : null; }   // "go to the previous page" means back
    if (m('(accept|allow|agree to|reject|decline|refuse|deny|godta|aksepter|avvis|avsl\u00e5)(?: all| alle)?(?: the)? (?:cookies?|informasjonskapsler)')) { const yes = /accept|allow|agree|godta|aksepter/i.test(r[1]);
      return [{type: 'cookies', yes, text: yes ? 'Accept the cookies' : 'Reject the cookies'}]; }
    if (m('(?:close|dismiss|remove|hide|get rid of|lukk|fjern) ' + THE + '(?:popup|pop-up|dialog|banner|overlay|vinduet|boksen)')) return [{type: 'closepopup', text: 'Close the pop-up'}];
    if (m('(?:go|g\u00e5|rull)(?: back)?(?: up| down)? (?:to|til) (?:the )?(top|bottom|toppen|bunnen)(?: of the page)?')) { const t = /top/i.test(r[1]); return [{type: 'scroll', dir: t ? 'top' : 'bottom', times: 1, text: 'Scroll to the ' + (t ? 'top' : 'bottom')}]; }
    if (m('scroll (down|up)(?: a)? (?:little|bit|little bit)')) return [{type: 'scroll', dir: low(r[1]), times: 0.5, text: 'Scroll ' + low(r[1]) + ' a little'}];
    if (m('(?:show me|see|go to|vis(?: meg)?) (?:the )?(comments|reviews|kommentarer|kommentarene|anmeldelser)')) return [{type: 'scroll', a: 'scrollto', target: {text: low(r[1]).replace(/ene$/, 'er'), role: '', ord: 0, near: ''}, text: 'Scroll to the ' + low(r[1])}];
    if (/^(?:summari[sz]e|sum up|give me a summary of|oppsummer)(?: (?:this|the|it|denne|siden|page|article|text|site))*$/i.test(s)) return [{type: 'summary', text: 'Pick out the main points of this page'}];
    if (m('(?:translate|oversett)(?: this| the| denne)?(?: page| site| siden| it)?(?: (?:to|into|til) (english|norwegian|norsk|engelsk|spanish|german|french|arabic))?')) {
      const to = {norwegian: 'no', norsk: 'no', spanish: 'es', german: 'de', french: 'fr', arabic: 'ar'}[low(r[1] || '')] || 'en'; return [{type: 'translate', to, text: 'Open this page in Google Translate'}]; }
    if (m('(?:write|send|compose|skriv)(?: an?| en| ny)?(?: new)? (?:e-?mail|mail|e-post)(?: (?:to|til) (.+?))?(?: (?:about|with subject|om) (.+))?')) { const to = /^\S+@\S+$/.test(r[1] || '') ? r[1] : '';
      return [{type: 'open', url: 'https://mail.google.com/mail/?view=cm&fs=1' + (to ? '&to=' + encodeURIComponent(to) : '') + (r[2] ? '&su=' + encodeURIComponent(strip(r[2])) : ''), newtab: false,
        text: 'Start a new e-mail in Gmail' + (to ? ' to ' + to : '') + ' (you send it yourself)'}]; }

    // --- searching a named site
    if (m('(?:' + [FIND, OPEN].join('|') + ') (.+?) ' + ON + ' (\\S+(?: maps| translate)?)') && (w = gbxSite(r[2]))) return w.name === 'google' ? [web(noThe(r[1]))] : [site(w.host, noThe(r[1]))];
    if (m('(?:search|s\u00f8k)(?: on| in| inside| p\u00e5| i)? (\\S+) (?:for|etter) (.+)') && (w = gbxSite(r[1]))) return w.name === 'google' ? [web(strip(r[2]))] : [site(w.host, strip(r[2]))];
    if (m('(?:' + [FIND, OPEN].join('|') + ') ' + THE + '(\\S+) (?:page|article|side|artikkel)(?: about| on| for| of| om)? (.+)') && (w = gbxSite(r[1]))) return [site(w.host, noThe(r[2]))];
    if (m('(?:open|go to|visit) ' + THE + '(.+?)(?:\'s)?(?: youtube)? channel(?: on youtube)?')) return [goal('channel', strip(r[1]), 'Open the channel ' + q(strip(r[1])), yt)];
    if (m('(?:find me|finn meg|show me) (.+)') && /\b(?:videos?|channel|kanal(?:en)?)\b/i.test(r[1])) return [site(yt, noThe(r[1]).replace(/\b(videos?|channel) (?:to|of|by|from)\b/i, '$1'))];

    // --- questions and things to look up
    const here = /\b(?:tabs?|title|url|page|this|heading|headings|links|faner|it|you|we|your|du|do|think|not)\b/i;
    if (/^(?:what|who|whose|when|where|why|how|which|hva|hvem|n\u00e5r|hvor|hvorfor|hvordan)(?:'s|'re)?\s/i.test(s) && s.split(' ').length >= 3 && !here.test(s)) return [goal('answer', s, 'Find out: ' + s)];
    if (m('(?:the )?(?:weather|v\u00e6ret|v\u00e6r)(?: forecast)?(?: (?:in|for|i) (.+))?')) return [goal('answer', s, 'Find out: ' + s)];
    if (m('(?:buy|order|shop for|kj\u00f8p|bestill) (.+)')) return [goal('lookup', 'buy ' + noThe(r[1]), 'Find a place to buy ' + q(noThe(r[1])))];
    if (m('(?:find me|finn meg) (.+)')) return [web(noThe(r[1]).replace(/^(?:information|info|results) (?:about|on|for) /i, ''))];
    if (m('(?:find|finn|let etter) (.+)') && !/\b(?:page|siden|text|word|words|phrase|information|info|results)\b/i.test(s) && !/["\u201c]/.test(s)) return [{type: 'lookfor', q: noThe(r[1]), text: 'Find ' + q(noThe(r[1])) + ' here, or search for it'}];
    return null;
  }
  const POLITE = /^(?:(?:hey|hi|ok|okay|please|kindly|now|then|and|also|next|first|finally|just|can you|could you|would you|will you|i want you to|i need you to|vennligst|deretter|s\u00e5|n\u00e5)[,\s]+(?!page\b|side\b|results\b))+/i;
  globalThis.gbxGoal = src => {
    const s = String(src).replace(/^\s*(?:[-*\u2022]|\d+[.)])\s*/, '').replace(POLITE, '').replace(/[.!?;,\s]+$/, '').replace(/\s+(?:please|for me|takk)$/i, '').replace(/\s+/g, ' ').trim();
    const g = s && s.length < 160 && !/https?:\/\/|\b[\w-]+\.(?:com|no|org|net|io)\/\S/i.test(s) ? read(s) : null;
    return g && g.map(x => ({standing: false, rule: '', score: 1, margin: 1, ...x, src})); };

  // Words that name the same button in English and Norwegian, for pages in the other language.
  const SAME = [['videos', 'videoer'], ['subscribe', 'abonner', 'abonn\u00e9r'], ['settings', 'innstillinger'], ['search', 's\u00f8k'], ['next', 'neste', 'next page', 'neste side'], ['previous', 'forrige', 'prev'],
    ['log in', 'login', 'sign in', 'logg inn', 'logg p\u00e5'], ['log out', 'logout', 'sign out', 'logg ut', 'logg av'], ['sign up', 'register', 'create account', 'registrer', 'registrer deg', 'opprett konto'],
    ['accept all', 'accept', 'allow all', 'godta alle', 'godta', 'aksepter alle', 'tillat alle'], ['reject all', 'reject', 'decline', 'avvis alle', 'avvis'], ['cart', 'basket', 'handlekurv', 'handlevogn'],
    ['add to cart', 'add to basket', 'legg i handlekurv', 'legg i handlekurven'], ['comments', 'kommentarer'], ['home', 'hjem', 'startside', 'forsiden'], ['history', 'historikk', 'logg'], ['menu', 'meny'], ['close', 'lukk'],
    ['save', 'lagre'], ['share', 'del'], ['like', 'lik', 'liker', 'like this video', 'liker denne videoen'], ['download', 'last ned'], ['help', 'hjelp'], ['contact', 'contact us', 'kontakt', 'kontakt oss'], ['about', 'om', 'om oss'],
    ['images', 'bilder'], ['news', 'nyheter'], ['maps', 'kart'], ['live', 'direkte'], ['profile', 'profil'], ['edit', 'rediger', 'redigere'], ['delete', 'slett'], ['continue', 'fortsett'], ['submit', 'send inn'],
    ['skip', 'skip ad', 'skip ads', 'hopp over', 'hopp over annonse'], ['full screen', 'fullscreen', 'fullskjerm'], ['reviews', 'anmeldelser'], ['show more', 'vis mer', 'vis flere'], ['back', 'tilbake'], ['send', 'send melding']];
  globalThis.gbxSame = text => { const l = low(text); return [...new Set(SAME.filter(g => g.includes(l)).flat())].filter(x => x !== l); };
})();
