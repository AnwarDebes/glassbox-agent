// core/refuse.js: a step is refused when the sentence says something that this kind of step has no place for.
//   gbxRefuse(step, text)   '' = the step may stand; otherwise the reason in plain words
// "Go back" has no place for a thing, so "go back to the seller with a new offer" is not "go back". The intent model
// never saw ordinary tasks as "none of these", so it is sure where it should not be; this looks at what is left over.
// Asked in core/intent.js for every reading. When a kind of step is refused the next kind in the list is no better, so the sentence is
// not "not understood": it is work for the general loop (core/door.js makes a mission of it).
(() => {
  const set = s => new Set(s.trim().split(/\s+/)), rx = s => new RegExp('(?<![\\p{L}\\p{N}])(?:' + s + ')(?![\\p{L}\\p{N}])', 'iu');  // whole words, also with å, ø, é
  // kinds of step that hold nothing but themselves
  const BARE = set('submit forward back reload closeothers duptab pintab unpintab mutetab unmutetab listtabs wait screenshot zoomin zoomout zoomreset');
  // every word of the training sentences of these kinds (data/agent_intent.json), and in the last lines words people put beside them
  const KNOWN = set(`a all and answers are back bigger bit can capture clone close copy could decrease default do duplicate et every except for form forward fremover go
    grab gå have i in increase inn it larger list make me minutes moment more ms mute my navigate normal now of once one open other out page pause percent picture pin
    please previous refresh reload reset restore return s screenshot second seconds sekunder send show silence skjemaet skjermbilde sleep smaller snap snapshot submit ta
    tab tabs take text the then this tilbake to unmute unpin vent wait want what which windows you zoom
    hold on hand half minute min last next step just again another time times little litt on off up down is that these screen whole full current here right away minutt minutter
    sekund også så nå er den dette denne siden side fanen fane sida skjema svarene send inn på nytt ett to tre fem ti ten five three two twenty thirty sixty til forrige neste
    size zoom browser history survey answer application window give`);
  const TABS = set(`close shut lukk steng exit this the current active open that tab tabs page pages window site one it its please now then and can could would will you i we want to need
    just am on in i'm are is here denne den dette fanen fane siden sida vinduet nettsiden nå så takk er du kan vennligst right away`);
  const OPENING = set(`open create start make launch get me a an new another one more separate blank empty fresh private incognito browser window windows tab tabs please now then and can could
    would you i want to need in with the lag åpne start et en ny nytt nye eget egen vindu fane tomt tom privat takk`);
  // a step of this kind must have one of these words
  const NEED = {wait: /\b(?:wait|hold|pause|sleep|give|vent|stopp)\b|\d\s*(?:ms|s|secs?|seconds?|min|minutes?|sekund(?:er)?|minutt(?:er)?)\b/i, closeothers: /\b(?:close|shut|keep|leave|only|lukk|behold)\b/i};
  // facts about a person that the memory holds
  const FACT = /^(?:tele)?(?:phone|mobile|cell)(?: number)?$|^(?:e-?mail|e-post)(?: address|adresse)?$|^(?:city|town|income|salary|country|gender|sex|age|address|street|birthday|company|employer|username|user name|password|passord|adresse|alder|kjønn|land|by|inntekt|brukernavn|fødselsdag|fødselsdato|firma|stilling|jobb|telefon(?:nummer)?|postnummer)$|^(?:post ?code|zip(?: code)?|pin(?: code)?|job(?: title)?|date of birth|birth date)$|^(?:(?:first|last|full|middle|family|for|etter)?[ -]?(?:name|navn)|surname)$/i;
  const POLITE = /^(?:[^\p{L}\p{N}]|(?:now|then|and|also|please|can|could|would|you|i want|i'd like|want|to|just|jeg vil(?: at)?|du|skal|kan|nå|så|og|vennligst)(?![\p{L}\p{N}]))*/iu;
  // things done to something of a site or a person: never a wish to hear, to see the newest, to find out or to get
  const ACT = set(`add create make delete remove erase edit send retrieve cancel change update rate review sign signup register submit contact notify duplicate pin unpin mute unmute post repost favorite favourite like follow
    unfollow subscribe unsubscribe share reply forward pay transfer report apply schedule move rename archive mark upload invite accept decline confirm return refund exchange sell hold save complete fill enter type redeem request
    legg opprett lag slett fjern endre oppdater avbestill avbryt meld registrer bekreft flytt betal svar returner selg fyll lagre søk`);
  const LIST = set('browse view list explore compare filter sort track search find locate bla sammenlign finn');
  const ENJOY = rx('play(?:ing|s)?|listen(?:ing)?|hear(?:ing)?|watch(?:ing)?|stream(?:ing)?|sing|dance|mood|music|beats|start|put|throw|turn|høre?|spille?|se på|sett på|musikk');
  const CLIP = /\b(?:videos?(?! ?-?games?)|clips?|vlogs?|episodes?|upload\w*|post(?:ed|s)?|channel\w*|youtube\w*|released?|publish\w*|(?:new|newest|latest|fresh|stuff|recent|anything|something) (?:from|by|of)|his|her|their|he|she|they|out|kanal\w*|fra)\b/i;
  const LOGIN = set(`log in login into logging sign signing on me to with my the this that site page here account saved stored password credentials username user name using please now then and can could would you i want need logg inn på meg med
    lagret passord brukernavn konto min mitt denne siden google facebook apple microsoft`);
  const IN = rx('(?:log(?:ging)?|sign(?:ing)?|logge?)[\\s-]*(?:me |meg )?(?:in|on|into|inn|på)|login');
  const WORK = /\b(?:jobs?|vacanc\w*|positions?|openings?|careers?|work|employ\w*|internships?|apprentice\w*|cv|resume|stilling\w*|\w*jobb\w*|ledige?|arbeid\w*)\b/i;
  const first = s => words(s.replace(POLITE, ''))[0] || '';
  const words = s => s.toLowerCase().replace(/\S+@\S+|https?:\S+|"[^"]*"|“[^”]*”/g, ' ').match(/\p{L}[\p{L}'’-]*/gu) || [];
  const ME = /^(?:me|meg|us|oss|myself|mir|uns|mich|me|moi|nous|mí|nosotros|mig|mij|mi)$/i;
  const NAMES = {to: 'a receiver', from: 'a giver', not: 'an exception', if: 'a condition', unless: 'a condition', say: 'a message', ask: 'a question', old: 'an old value', new: 'a new value'};
  const MEMORY = /\b(?:memory|remember(?:ed)?|you (?:have )?(?:know|saved|stored|learned)|about me|my (?:saved |stored )?(?:details|data|information|profile)|minnet?|hukommelse\w*|om meg|du (?:vet|husker|har lagret))\b/i;
  const parts = f => ['to', 'from', 'not', 'if', 'unless', 'say', 'ask', 'old', 'new'].filter(k => f[k] && (k !== 'to' || f.to.some(x => !ME.test(x))) && (!Array.isArray(f[k]) || f[k].length));
  globalThis.gbxRefuse = (st, text) => {
    const s = String(text || ''), k = st.type;
    if (k === 'closetab' && !st.which && st.index === undefined && !st.rel) { const x = words(s).filter(w => !TABS.has(w)); return x.length ? 'says more than “close this tab”: ' + x.slice(0, 4).join(' ') : ''; }
    if (k === 'forget') {
      const own = /^(?:forget|glem)\b/i.test(s.replace(POLITE, ''));
      if (MEMORY.test(s) || (st.key && FACT.test(st.key))) return '';
      if (!own) return 'is not about what I remember';
      if (st.all && !/\b(?:everything|all|alt)\b[\s.!]*(?:now|please|nå|takk)?[\s.!]*$/i.test(s)) return 'is not about everything I remember'; }
    const w1 = first(s), n = String(((st.target || {}).text) || st.phrase || '').split(/\s+/).filter(Boolean).length, quoted = /["“]/.test(s);
    if (k === 'goal') {
      if (['latest', 'play', 'answer', 'lookup'].includes(st.goal) && st.score !== 1 && ACT.has(w1)) return 'is something to do: ' + w1;
      if (st.goal === 'latest' && st.score !== 1 && words(s).length > 3 && (LIST.has(w1) || /\d{2}/.test(s) || !CLIP.test(s))) return 'does not speak of a video';
      if (st.goal === 'play' && st.score !== 1 && (LIST.has(w1) || w1 === 'show' || /^\W*\d/.test(s) || (words(s).length > 4 && !ENJOY.test(s)))) return 'does not ask to hear or watch';
      return ''; }
    if (k === 'login') { if (ACT.has(w1) && w1 !== 'sign') return 'is something else to do: ' + w1; const x = words(s.replace(/\S+\.\S+/g, ' ')).filter(w => !LOGIN.has(w));
      return !IN.test(s) ? 'does not say log in' : x.length >= 3 ? 'says more: ' + x.slice(0, 4).join(' ') : ''; }
    if (k === 'apply' && /^(?:apply|send (?:the |my |out )?applications?|søk)/i.test(s.replace(POLITE, '')) && rx('best|first|top|them|these|those|all|found|it|this|here|beste|første|dem|disse|alle|denne|her').test(s)) return '';  // "apply for the three best": the jobs found before
    if (k === 'findjobs' || k === 'apply' || (k === 'long' && /job/.test(st.goal || ''))) return WORK.test(s) ? '' : 'does not speak of a job';
    // "check the price" is a look, "check the box" is a tick
    if (k === 'check' && /^check$/.test(w1) && !quoted && !/\b(?:box|checkbox|tick|option|agree|terms|newsletter)\b/i.test(s) && (n >= 5 || /^\W*check\s+(?:out|if|whether|for|on|when|how|what|who|where|that|my|its|their|(?:the\s+)?(?:latest\s+|current\s+)?(?:price|prices|status|availab|review|score|standing|schedule|time|hour|opening|balance|flight|weather|fare|rating|detail|order|deliver))/i.test(s.replace(POLITE, '')))) return 'asks to look something up';
    if (k === 'read' && st.what === 'target' && !quoted && n >= 5 && /^(?:get|give|show|find|fetch|grab)$/.test(w1) && !/\b(?:text|value|title|url|links?|headings?|table|page|field|box)\b/i.test(s)) return 'asks for more than a text on this page';
    if (k === 'find' && !quoted && n >= 6 && !/\b(?:page|here|text|word|words|phrase|side|siden|teksten|ordet)\b/i.test(s)) return 'is not a text on this page';
    if ((k === 'newwindow' || k === 'newtab') && !st.url) { const x = words(s).filter(w => !OPENING.has(w)); return x.length >= 2 ? 'says more: ' + x.slice(0, 4).join(' ') : ''; }
    if (!BARE.has(k) && k !== 'remember' && k !== 'forget') return '';
    if (NEED[k] && !NEED[k].test(s)) return 'does not say so';
    if (BARE.has(k) && k !== 'wait' && !/^zoom/.test(k) && /\d/.test(s)) return 'has a number';
    const fr = globalThis.gbxFrames ? gbxFrames(s) : [], has = [...new Set(fr.flatMap(parts))].filter(r =>
      !(k === 'listtabs' && r === 'ask') && !(k === 'closeothers' && r === 'not' && /\b(?:this|current|one|denne|den)\b/i.test(s)) && !(k === 'wait' && (r === 'to' || r === 'if')) && !(k === 'remember' && (r === 'if' || r === 'to')) && !(/^zoom/.test(k) && (r === 'to' || r === 'new' || r === 'old')));
    if (has.length) return 'has ' + [...new Set(has.map(r => NAMES[r]))].join(' and ');
    if (k === 'forget') return '';
    // "remember that ..." or a plain statement about the person
    if (k === 'remember') return /^(?:save|remember|store|note|keep in mind|keep that|memori[sz]e|make a note|learn|husk|lagre|noter|merk deg|my|our|mine|i|i'm|i've|we|call me|the|mitt?|mine|vår[et]?|jeg|vi)\b/i.test(s.replace(POLITE, '')) ? '' : 'asks for something to be done';
    if (k === 'closeothers') return /\b(?:tabs?|fane\w*|windows?|others?|andre|everything|alt|rest)\b/i.test(s) ? '' : 'does not speak of tabs';
    const x = words(s).filter(w => !KNOWN.has(w));
    return x.length >= 2 ? 'says more: ' + x.slice(0, 4).join(' ') : ''; };
})();
