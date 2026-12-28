// Which goal does a request name, when neither the fixed patterns (goals.js) nor the instruction model (intent.js) know
// the sentence? A Tsetlin Machine votes from the words: the newest video of someone, something to play, something to
// find out, something to get. What the request is about is what remains when the words around it are taken away.
(() => {
  const words = s => String(s).toLowerCase().replace(/[\u2019']s\b/g, ' s').match(/[\p{L}\p{N}]+/gu) || [];
  // Groups of words that mean the same to a goal. A Tsetlin Machine reasons well over such facts and poorly over single words.
  const GROUP = {
    fresh: /^(?:new|newest|latest|recent|recently|fresh|freshest|lately|today|yesterday|last|siste|nyeste|sist|nylig)$/, upload: /^(?:upload\w*|post(?:ed|s)?|publish\w*|releas\w*|videos?|clips?|episodes?|channel|youtuber|made|video|kanal)$/,
    music: /^(?:music|songs?|jazz|rock|pop|beats|piano|guitar|podcast|playlist|album|sounds?|tunes?|rap|techno|classical|lofi|musikk|sang|trailer|documentary|movie|film|remix|concerto|symphony|metal|blues)$/,
    enjoy: /^(?:hear|listen\w*|watch\w*|play\w*|stream\w*|mood|dance|studying|background|h\u00f8re|h\u00f8r|sing)$/, puton: /^(?:put|throw|turn|sett|start)$/,
    ask: /^(?:how|who|when|why|where|what|whats|which|hvem|hva|n\u00e5r|hvor|hvorfor|hvordan|if|whether)$/, know: /^(?:tell|know|wonder\w*|curious|explain|forgot|learn|find|check|idea|fact|meaning|definition|lurer|fortell|remember|understand|about|mean|means)$/,
    get: /^(?:book|get|need|buy|order|reserve|rent|hire|want|compare|arrange|plan|bestill|trenger|kj\u00f8p\w*|leie|looking)$/, goods: /^(?:tickets?|flights?|hotel|apartment|car|phone|laptop|shoes|table|train|job|present|pizza|dentist|prices?|offers?|cheap|used|recipe|room|bike|restaurant|sofa|doctor|plumber|headphones|stay|jacket|insurance|billett\w*|bil|sko)$/,
    you: /^(?:you|your|yourself|du|deg)$/, chat: /^(?:hello|hey|hi|thanks?|great|nice|good|ok|okay|no|yes|lol|hmm|wrong|slow|faster|funny|boring|stop|stupid|sorry|hei|takk|cool|bye|well|whatever|love|hate|like)$/, by: /^(?:from|by|av|fra)$/, amount: /^(?:many|much|old|tall|far|long|high|big|deep|fast|population|height|capital|time|weather)$/,
  };
  globalThis.gbxGoalFeatures = src => { const w = words(src), f = new Set();
    w.forEach((x, i) => { f.add('w:' + x); if (i) f.add('b:' + w[i - 1] + '_' + x); });
    const has = new Set(); w.forEach(x => { for (const k in GROUP) if (GROUP[k].test(x)) has.add(k); });
    for (const k in GROUP) f.add((has.has(k) ? 'is:' : 'no:') + k);
    for (const k of has) for (const j of has) if (k < j) f.add('is:' + k + '+' + j);
    if (w.length) { f.add('f:' + w[0]); for (const k in GROUP) if (GROUP[k].test(w[0])) f.add('starts:' + k); }
    f.add('n:' + (w.length < 3 ? 'few' : w.length < 6 ? 'some' : 'many'));
    return [...f]; };
  const AROUND = {
    latest: 'what did has have is there i want missed the last few days s see show me put on one by from upload uploads uploaded post posted publish published release released make made anything something new newest latest recent most recently lately today yesterday this week thing clip video videos episode channel his her their please been up to a an any of out freshest catch did do hva la ut sist nylig dag whats was on',
    play: 'i want to hear feel like listening listen put on can could you me start let us give would love watch stream need in the background am mood for some a jeg vil h\u00f8re sett p\u00e5 litt turn throw dance please hearing',
    answer: 'tell me do you happen to know i wonder wondering was can could find out need explain check am curious about any idea fortell meg lurer p\u00e5 give a fact learn forgot something the definition meaning of whats please',
    lookup: 'book me help get i need reserve am looking for compare prices where can order want to buy jeg trenger plan arrange show offers bestill hungry find somewhere en et ny please',
  };
  const KEEP = {answer: /^(?:how|who|when|why|what|where|definition|meaning)$/, lookup: /^(?:flight|hotel|stay|rent)$/};
  globalThis.gbxGuessGoal = src => {
    const model = globalThis.GBX_GOAL && (globalThis.GBX_BRAIN === 'nn' ? GBX_GOAL.nn : GBX_GOAL.tm); if (!model) return null;
    const f = gbxGoalFeatures(src), sc = globalThis.GBX_BRAIN === 'nn' ? gbxNNScores(model, f) : gbxScores(model, f), order = sc.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]), kind = GBX_GOAL.classes[order[0][1]];
    if (kind === 'none' || order[0][0] <= 0 || order[0][0] - order[1][0] < (globalThis.GBX_BRAIN === 'nn' ? GBX_GOAL.sure_nn : GBX_GOAL.sure)) return null;  // unsure: say so rather than do the wrong thing
    const gone = new Set(AROUND[kind].split(' ')), keep = KEEP[kind];
    let w = words(src); const drop = x => gone.has(x) && !(keep && keep.test(x));
    while (w.length && drop(w[0])) w.shift();
    while (w.length && drop(w[w.length - 1])) w.pop();
    if (kind === 'latest') w = w.filter(x => x !== 's');
    const q = w.join(' '); if (!q) return null;
    const about = '\u201c' + q + '\u201d', yt = 'www.youtube.com';
    return {type: 'goal', goal: kind, q, host: kind === 'latest' || kind === 'play' ? yt : '', src, standing: false, score: order[0][0], margin: order[0][0] - order[1][0],
      rule: globalThis.GBX_BRAIN === 'nn' ? '' : gbxExplain(model, f, order[0][1]), text: {latest: 'Play the newest video from ', play: 'Play ', answer: 'Find out: ', lookup: 'Find a place to get '}[kind] + about};
  };
})();
