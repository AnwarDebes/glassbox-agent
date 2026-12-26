// "... but do not send it" and "ask me before you send it" in many languages. core/plain.js builds the rules from these words (gbxHold, gbxAskFirst).
// English and Norwegian have rules of their own there. One entry per language:
//   has        a quick look: when none of these stands in the order, this language has nothing to say here
//   but, and   words that begin such a part      if    a condition decides: then it is no rule for the whole order
//   tell       "tell Tom not to send it" is said to Tom, not to the agent
//   no         do not send, order, book, buy, pay, publish, save it      mid   the same inside a sentence ("without sending it")
//   ask        ask me first, ask me before ..., wait for my OK
//   free       this language writes no blanks between words      any   the word for "and" is joined to the next word, or the verb says it
// Data only, UTF-8.
globalThis.GBX_HOLDS = (() => {
  const TAIL = '[^.;!?,\\u060c\\u3002\\uff0c\\u3001]{2,60}', L = '\\p{L}[\\p{L}\\p{M}]*';
  const H = {};

  { const V = '(?:send(?:e|en|et)?|schick(?:e|en|t)?|reich(?:e|en)?|bestell(?:e|en)?|buch(?:e|en)?|reservier(?:e|en)?|kauf(?:e|en)?|bezahl(?:e|en)?|zahl(?:e|en)?|veröffentlich(?:e|en)?|post(?:e|en)?|speicher(?:e|n)?|bestätig(?:e|en)?|übermitt(?:le|eln)|gib|geben)',
      I = '(?:absenden|abschicken|einreichen|einsenden|senden|schicken|bestellen|buchen|reservieren|kaufen|bezahlen|zahlen|veröffentlichen|posten|speichern|bestätigen|übermitteln|abgeben)', O = '(?:es|das|sie|ihn|diese[ns]?|noch|bitte|(?:das|die|den|dein|deine|mein|meine)\\s+' + L + ')';
    H.de = {has: 'nicht|nie|ohne |überlass|selbst|frag|wart', but: 'aber|jedoch|doch|allerdings|nur|bloß', and: 'und|dann|danach|anschließend', if: 'wenn|falls|sofern|sobald|sollte|solange|außer', tell: 'sag|sage|sagen|schreib|schreibe|schreiben|erinnere|erinner|informiere|teile|antworte|frag|frage(?!\\s+mich)',
      no: ['(?:bitte\\s+)?' + V + '(?:\\s+(?:Sie|' + O + '))*\\s+(?:noch\\s+)?(?:nicht|nichts|niemals|nie)(?:\\s+(?:ab|ein|los|weg|raus|auf|sofort|gleich|automatisch))*', '(?:' + O + '\\s+)*(?:noch\\s+)?(?:nicht|nichts|niemals|nie)\\s+(?:(?:gleich|sofort|automatisch)\\s+)?' + I, '(?:überlass|überlasse|überlassen)\\s+(?:Sie\\s+)?(?:mir\\s+)?(?:den\\s+letzten\\s+(?:Klick|Schritt)|das\\s+(?:Absenden|Abschicken|Bezahlen|Buchen|Bestellen)|die\\s+(?:Bezahlung|Zahlung|Buchung|Bestellung))(?:\\s+mir)?',
        'ich\\s+(?:schicke|sende|bestelle|buche|bezahle|zahle|reiche)\\s+(?:es|sie|ihn|das)\\s+(?:(?:dann|später)\\s+)?selbst(?:\\s+(?:ab|ein))?'],
      mid: ['ohne\\s+(?:(?:es|sie|ihn|das|etwas|(?:das|die|den)\\s+' + L + ')\\s+)?(?:abzusenden|abzuschicken|einzureichen|einzusenden|abzugeben|zu\\s+' + I + ')'], ask: ['frag(?:e|en|t)?\\s+(?:Sie\\s+)?mich(?:\\s+(?:erst|zuerst|vorher|noch\\s+(?:ein)?mal))*(?:\\s*,?\\s*(?:bevor|ehe)\\s+(?:du|Sie|ihr)\\s+' + TAIL + '|\\s+vor\\s+dem\\s+' + L + ')?', 'wart(?:e|en)?\\s+(?:Sie\\s+)?auf\\s+meine?n?\\s+(?:ok|okay|zustimmung|freigabe|bestätigung|erlaubnis|genehmigung)(?:\\s*,?\\s*(?:bevor|ehe)\\s+' + TAIL + ')?',
        '(?:' + V + '(?:\\s+(?:Sie|' + O + '))*\\s+)?(?:nicht|nichts)(?:\\s+(?:ab|ein))?\\s*,?\\s+ohne\\s+(?:mich\\s+(?:(?:vorher|erst|zuerst)\\s+)?zu\\s+fragen|meine?n?\\s+(?:ok|zustimmung|freigabe|bestätigung|erlaubnis|genehmigung))']}; }

  { const V = '(?:envo(?:ie|ies|yez|yer)|soumet(?:s|tez|tre)|command(?:e|es|ez|er)|réserv(?:e|es|ez|er)|achèt(?:e|es)|achet(?:ez|er)|pai(?:e|es)|pay(?:e|es|ez|er)|publi(?:e|es|ez|er)|post(?:e|es|ez|er)|enregistr(?:e|es|ez|er)|sauvegard(?:e|es|ez|er)|confirm(?:e|es|ez|er)|valid(?:e|es|ez|er)|transmet(?:s|tez|tre))', P = "(?:l['\u2019]\\s*|(?:le|la|les|y|en)\\s+)?", O = '(?:\\s+(?:le|la|les|ce|cette|mon|ma)\\s+' + L + ')?';
    H.fr = {has: 'pas|rien|jamais|sans |laisse|demande|attend', but: 'mais|cependant|toutefois|seulement|juste', and: 'et|puis|ensuite', if: 'si|quand|lorsque|sauf|dès', tell: "dis|dites|écris|écrivez|demande(?!-)|demandez(?!-)|rappelle|rappelez|informe|informez|réponds|répondez",
      no: ["(?:surtout\\s+)?n(?:e\\s+|['\u2019]\\s*)" + P + V + '\\s+(?:pas|rien|jamais)(?:\\s+(?:encore|tout\\s+de\\s+suite|maintenant))*' + O, '(?:surtout\\s+)?ne\\s+(?:pas|rien|jamais)\\s+(?:encore\\s+)?' + P + V + O,
        "laisse(?:z)?-moi\\s+(?:" + P + V + "(?:\\s+moi-même)?|le\\s+dernier\\s+clic|la\\s+dernière\\s+étape|le\\s+paiement|l['\u2019]envoi)"],
      mid: ['sans\\s+' + P + V + O], ask: ["demande(?:z|s)?-moi(?:\\s+(?:d['\u2019]abord|confirmation|mon\\s+(?:accord|avis)|la\\s+permission))*(?:\\s+avant\\s+(?:de\\s+|d['\u2019]\\s*|que\\s+)" + TAIL + ')?', 'attend(?:s|ez)\\s+(?:mon\\s+(?:accord|feu\\s+vert|ok|approbation|autorisation)|ma\\s+(?:confirmation|validation))(?:\\s+(?:avant|pour)\\s+' + TAIL + ')?',
        "(?:n(?:e\\s+|['\u2019]\\s*)" + P + V + '\\s+(?:pas|rien)' + O + '\\s+)?sans\\s+(?:me\\s+demander(?:\\s+avant)?|mon\\s+(?:accord|autorisation))']}; }

  { const V = '(?:env[ií](?:e|es|en|a|as|ar)|mand(?:e|es|en|ar)|reserv(?:e|es|en|ar)|compr(?:e|es|en|ar)|pag(?:ue|ues|uen|ar)|publi(?:que|ques|quen|car)|guard(?:e|es|en|ar)|confirm(?:e|es|en|ar)|pid(?:a|as|an)|pedir|present(?:e|es|en|ar)|entreg(?:ue|ues|uen|ar))', O = '(?:\\s+(?:todavía|aún|nada|ahora|(?:el|la|los|las|mi)\\s+' + L + '))*';
    H.es = {has: 'no |nunca|jamás|todavía|sin |déja|pregunt|pregúnt|esper', but: 'pero|sin\\s+embargo|solo|sólo|aunque', and: 'y|e|luego|después', if: 'si|cuando|a\\s+menos|salvo|excepto', tell: 'di|dile|diles|dígale|pide|pídele|escribe|escríbele|recuerda|recuérdale|avisa|informa|responde',
      no: ['(?:todavía\\s+|aún\\s+)?(?:no|nunca|jamás)\\s+(?:(?:me|se)\\s+)?(?:(?:lo|la|los|las)\\s+)?' + V + '(?:lo|la|los|las)?' + O, 'déja(?:me|lo)\\s+(?:a\\s+mí\\s+)?(?:el\\s+último\\s+(?:clic|paso)|el\\s+pago|el\\s+envío)(?:\\s+a\\s+mí)?'],
      mid: ['sin\\s+(?:enviar|mandar|reservar|comprar|pagar|publicar|guardar|confirmar|pedir|presentar|entregar)(?:lo|la|los|las)?' + O], ask: ['preg[uú]nt(?:a|e|en)me(?:\\s+primero)?(?:\\s+antes(?:\\s+de\\s+' + TAIL + ')?)?', '(?:espera|espere|esperar)\\s+(?:a\\s+)?mi\\s+(?:aprobación|confirmación|visto\\s+bueno|ok|permiso)(?:\\s+(?:antes|para)\\s+' + TAIL + ')?', '(?:no\\s+(?:(?:lo|la)\\s+)?' + V + '(?:lo|la)?\\s+)?sin\\s+(?:preguntarme(?:\\s+antes)?|mi\\s+(?:permiso|aprobación|confirmación))']}; }

  { const I = '(?:(?:invi|mand|prenot|ordin|compr|acquist|pag|pubblic|salv|conferm|present|consegn)ar|spedir|trasmetter)', P = "(?:(?:lo|la|li|le)\\s+|l['\u2019]\\s*)?", O = '(?:\\s+(?:ancora|nulla|niente|adesso|ora|(?:il|la|lo)\\s+' + L + '))*';
    H.it = {has: 'non |mai |senza |lascia|chied|aspett|attend', but: 'ma|però|tuttavia|solo|soltanto', and: 'e|ed|poi', if: 'se|quando|a\\s+meno|salvo', tell: "di['\u2019]|dì|digli|dille|chiedi(?!mi)|scrivi|scrivigli|ricorda|informa|rispondi",
      no: ['(?:non|mai)\\s+(?:ancora\\s+)?' + P + '(?:' + I + '(?:e|lo|la|li|le)|(?:invi|mand|prenot|ordin|compr|acquist|pag|pubblic|salv|conferm|present|consegn)(?:a|i|hi|ate)|spedi(?:re|sci|te))' + O, "lascia(?:mi|\\s+a\\s+me)\\s+(?:l['\u2019]ultimo\\s+(?:clic|passo)|il\\s+pagamento|l['\u2019]invio)"],
      mid: ['senza\\s+' + I + '(?:e|lo|la|li|le)' + O], ask: ['chied(?:i|a|ete)mi(?:\\s+(?:conferma|il\\s+permesso))*(?:\\s+prima(?:\\s+(?:di|che)\\s+' + TAIL + ')?)?', "(?:aspetta|attendi|aspetti)\\s+(?:il\\s+mio\\s+(?:ok|consenso|via\\s+libera|permesso)|la\\s+mia\\s+(?:conferma|approvazione))(?:\\s+(?:prima|per)\\s+" + TAIL + ')?', '(?:non\\s+' + P + I + '(?:e|lo|la)\\s+)?senza\\s+(?:chiedermelo|chiedermi(?:\\s+prima)?|il\\s+mio\\s+(?:ok|consenso|permesso))']}; }

  { const V = '(?:envi(?:e|es|em|a|ar)|mand(?:e|es|em|ar)|reserv(?:e|es|em|ar)|compr(?:e|es|em|ar)|pag(?:ue|ues|uem|ar)|publi(?:que|ques|quem|car)|salv(?:e|es|ar)|guard(?:e|es|ar)|confirm(?:e|es|ar)|submet(?:a|as|am|er)|encomend(?:e|es|ar)|entreg(?:ue|ues|ar))', O = '(?:\\s+(?:ainda|nada|já|agora|(?:o|a|os|as|meu|minha)\\s+' + L + '))*';
    H.pt = {has: 'não |nunca|sem |deix|pergunt|esper|aguard', but: 'mas|porém|contudo|só|apenas|somente', and: 'e|depois|então', if: 'se|quando|a\\s+menos|salvo|exceto', tell: 'diga|diz|peça|pede|escreva|escreve|lembre|lembra|informe|responda',
      no: ['(?:ainda\\s+)?(?:não|nunca)\\s+(?:(?:o|a|os|as)\\s+)?' + V + '(?:-(?:o|a|os|as))?' + O, 'deix(?:e|a)\\s+(?:o\\s+último\\s+(?:clique|passo)|o\\s+pagamento|o\\s+envio)\\s+(?:para\\s+mim|comigo)'],
      mid: ['sem\\s+(?:(?:o|a|os|as)\\s+)?(?:' + V + '|(?:enviá|mandá|reservá|comprá|pagá|publicá|salvá|guardá|confirmá|submetê|entregá)-l[oa]s?)' + O], ask: ['(?:pergunt(?:e|a)-?\\s*me|me\\s+pergunt(?:e|a))(?:\\s+primeiro)?(?:\\s+antes(?:\\s+de\\s+' + TAIL + ')?)?', '(?:espere|aguarde|espera)\\s+(?:pel[ao]\\s+)?(?:a\\s+|o\\s+)?(?:minha|meu)\\s+(?:confirmação|aprovação|ok|permissão|autorização)(?:\\s+(?:antes|para)\\s+' + TAIL + ')?', '(?:não\\s+(?:(?:o|a)\\s+)?' + V + '\\s+)?sem\\s+(?:me\\s+perguntar(?:\\s+antes)?|a\\s+minha\\s+(?:permissão|autorização|aprovação))']}; }

  { const V = '(?:verstuur|verzend|stuur|dien|bestel|boek|reserveer|koop|betaal|publiceer|plaats|post|bewaar|bevestig|sla)', I = '(?:versturen|verzenden|opsturen|indienen|insturen|bestellen|boeken|reserveren|kopen|betalen|publiceren|plaatsen|posten|opslaan|bewaren|bevestigen)', O = '(?:het|dit|dat|hem|ze|deze|nog|alsjeblieft|(?:het|de|mijn)\\s+' + L + ')';
    H.nl = {has: 'niet|nooit|zonder |laat |vraag|wacht', but: 'maar|echter|alleen|enkel', and: 'en|dan|daarna', if: 'als|indien|wanneer|mits|tenzij', tell: 'zeg|vertel|vraag(?!\\s+(?:het\\s+)?(?:me|mij))|schrijf|herinner|informeer|antwoord',
      no: [V + '(?:\\s+' + O + ')*\\s+(?:nog\\s+)?(?:niet|niets|nooit)(?:\\s+(?:in|op|weg|meteen))*', '(?:' + O + '\\s+)*(?:nog\\s+)?(?:niet|niets|nooit)\\s+(?:meteen\\s+)?' + I, 'laat\\s+(?:de\\s+laatste\\s+(?:klik|stap)|de\\s+betaling|het\\s+(?:versturen|betalen|boeken))\\s+aan\\s+mij(?:\\s+over)?'],
      mid: ['zonder\\s+(?:(?:het|dit|dat|hem|iets|(?:het|de)\\s+' + L + ')\\s+)?(?:te\\s+' + I + '|(?:in|op)\\s+te\\s+(?:dienen|sturen|slaan))'], ask: ['vraag\\s+(?:het\\s+)?(?:me|mij)(?:\\s+(?:het|eerst|om\\s+toestemming))*(?:\\s*,?\\s*voor(?:dat)?\\s+(?:je|u|jij)\\s+' + TAIL + ')?', 'wacht\\s+op\\s+mijn\\s+(?:goedkeuring|akkoord|ok|toestemming|bevestiging)(?:\\s+voor(?:dat)?\\s+' + TAIL + ')?', '(?:' + V + '(?:\\s+' + O + ')*\\s+)?niet(?:\\s+(?:in|op))?\\s+zonder\\s+(?:het\\s+)?(?:(?:me|mij|het\\s+me)\\s+(?:eerst\\s+)?te\\s+vragen|mijn\\s+(?:toestemming|goedkeuring|akkoord))']}; }

  { const V = '(?:skicka|sänd|lämna|beställ|boka|reservera|köp|betala|publicera|posta|spara|bekräfta)', O = '(?:in|den|det|dem|formuläret|meddelandet|ansökan|beställningen|mejlet|något)';
    H.sv = {has: 'inte(?![a-zåäö])|ej |aldrig|inget|utan |lämna |fråga|vänta', but: 'men|dock|bara|endast', and: 'och|sedan|så', if: 'om|när|ifall|såvida', tell: 'säg|be|skriv|påminn|informera|svara|berätta',
      no: [V + '(?:\\s+' + O + ')*\\s+(?:inte|ej|aldrig|inget)(?:\\s+(?:in|iväg|än|ännu|av|direkt|' + O + '))*', '(?:inte|ej|aldrig)\\s+' + V + '(?:\\s+(?:iväg|' + O + '))*', 'lämna\\s+(?:det\\s+)?(?:sista\\s+(?:klicket|steget)|betalningen)\\s+(?:till|åt)\\s+mig'],
      mid: ['utan\\s+att\\s+' + V + '(?:\\s+(?:iväg|' + O + '))*'], ask: ['fråga\\s+mig(?:\\s+(?:först|igen|om\\s+lov))*(?:\\s+innan\\s+du\\s+' + TAIL + ')?', 'vänta\\s+på\\s+(?:mitt\\s+(?:ok|godkännande|klartecken)|min\\s+bekräftelse)(?:\\s+innan\\s+' + TAIL + ')?', '(?:' + V + '(?:\\s+' + O + ')*\\s+)?inte(?:\\s+' + O + ')*\\s+utan\\s+att\\s+fråga\\s+mig(?:\\s+först)?']}; }

  { const V = '(?:send|indsend|afsend|aflever|bestil|book|reserver|køb|betal|udgiv|offentliggør|post|gem|bekræft)', I = '(?:sende|indsende|afsende|aflevere|bestille|booke|reservere|købe|betale|udgive|offentliggøre|gemme|bekræfte)', O = '(?:den|det|dem|formularen|beskeden|ansøgningen|bestillingen|mailen|noget)';
    H.da = {has: 'ikke|aldrig|uden |overlad|spørg|vent på', but: 'men|dog|kun|bare', and: 'og|så|derefter', if: 'hvis|når|såfremt|medmindre', tell: 'sig|bed|skriv|mind|informer|svar|fortæl',
      no: [V + '(?:\\s+' + O + ')*\\s+(?:ikke|aldrig)(?:\\s+(?:af|ind|endnu|med\\s+det\\s+samme|' + O + '))*', '(?:ikke|aldrig)\\s+' + I + '(?:\\s+' + O + ')*', 'overlad\\s+(?:det\\s+sidste\\s+(?:klik|trin)|betalingen)\\s+til\\s+mig'],
      mid: ['uden\\s+at\\s+' + I + '(?:\\s+(?:af|ind|' + O + '))*'], ask: ['spørg\\s+mig(?:\\s+(?:først|igen|om\\s+lov))*(?:\\s*,?\\s*(?:før|inden)\\s+du\\s+' + TAIL + ')?', 'vent\\s+på\\s+(?:mit\\s+ok|min\\s+(?:godkendelse|bekræftelse))(?:\\s*,?\\s*(?:før|inden)\\s+' + TAIL + ')?', '(?:' + V + '(?:\\s+' + O + ')*\\s+)?ikke(?:\\s+' + O + ')*\\s*,?\\s+uden\\s+at\\s+spørge\\s+mig(?:\\s+først)?']}; }

  { const V = '(?:wysyłaj|wysyłać|wyślij|przesyłaj|składaj|zamawiaj|rezerwuj|kupuj|płać|opłacaj|publikuj|zapisuj|zatwierdzaj|potwierdzaj)(?:cie)?', O = '(?:go|jej|tego|ich|jeszcze|formularza|niczego|zamówienia|wiadomości)';
    H.pl = {has: 'nie |bez |zapytaj|spytaj|czekaj', but: 'ale|lecz|jednak|tylko', and: 'i|oraz|potem|a', if: 'jeśli|jeżeli|gdy|kiedy|chyba', tell: 'powiedz|poproś|napisz|przypomnij|poinformuj|odpowiedz',
      no: ['(?:(?:proszę|' + O + ')\\s+)*(?:nigdy\\s+)?nie\\s+' + V + '(?:\\s+' + O + ')*'],
      mid: ['bez\\s+(?:wysyłania|wysłania|składania|zamawiania|rezerwowania|kupowania|płacenia|publikowania|zapisywania|zatwierdzania)(?:\\s+' + O + ')?'], ask: ['(?:zapytaj|spytaj)(?:cie)?\\s+mnie(?:\\s+(?:najpierw|o\\s+zgodę))*(?:\\s*,?\\s*(?:zanim|przed)\\s+' + TAIL + ')?', '(?:czekaj|poczekaj|zaczekaj)\\s+na\\s+(?:moją\\s+(?:zgodę|akceptację)|moje\\s+potwierdzenie)(?:\\s*,?\\s*(?:zanim|przed)\\s+' + TAIL + ')?', '(?:nie\\s+' + V + '(?:\\s+' + O + ')*\\s+)?bez\\s+mojej\\s+zgody']}; }

  { const O = '(?:ho|ji|je|to|ještě|formulář|objednávku|zprávu|nic)';
    H.cs = {has: 'neod|nepo|neob|nere|neku|nepl|nezv|nepu|neuk|bez |zeptej|čkej|čekej', but: 'ale|však|jen|pouze', and: 'a|pak|potom', if: 'pokud|jestli|jestliže|když|kdyby', tell: 'řekni|napiš|popros|připomeň|odpověz',
      no: ['(?:(?:prosím|' + O + ')\\s+)*ne(?:odesílej|odešli|posílej|pošli|objednávej|rezervuj|kupuj|plať|zveřejňuj|publikuj|ukládej|potvrzuj|podávej)(?:te)?(?:\\s+' + O + ')*'],
      mid: ['bez\\s+(?:odeslání|objednání|zaplacení|rezervace|uložení|zveřejnění)(?:\\s+' + L + ')?'], ask: ['zeptej(?:te)?\\s+se\\s+mě(?:\\s+nejdřív)?(?:\\s*,?\\s*(?:než|předtím\\s+než|před)\\s+' + TAIL + ')?', '(?:počkej|čekej)(?:te)?\\s+na\\s+(?:můj\\s+souhlas|moje\\s+(?:svolení|schválení|potvrzení))', 'bez\\s+mého\\s+souhlasu']}; }

  { const O = '(?:ho|ju|to|ich|ešte|formulár|objednávku|nič)';
    H.sk = {has: 'neod|nepo|neob|nere|neku|nepl|nezv|neuk|nepot|bez |spýtaj|opýtaj', but: 'ale|však|iba|len', and: 'a|potom', if: 'ak|keď|pokiaľ', tell: 'povedz|napíš|popros|pripomeň',
      no: ['(?:(?:prosím|' + O + ')\\s+)*ne(?:odosielaj|odošli|posielaj|pošli|objednávaj|rezervuj|kupuj|plať|zverejňuj|ukladaj|potvrdzuj)(?:te)?(?:\\s+' + O + ')*'],
      mid: ['bez\\s+(?:odoslania|objednania|zaplatenia|uloženia)(?:\\s+' + L + ')?'], ask: ['(?:spýtaj|opýtaj)(?:te)?\\s+sa\\s+ma(?:\\s+najprv)?(?:\\s*,?\\s*(?:kým|skôr\\s+ako|predtým\\s+ako|pred)\\s+' + TAIL + ')?', 'bez\\s+môjho\\s+súhlasu']}; }

  H.hu = {has: 'ne |nélkül|kérdezz|várj|várd', but: 'de|azonban|csak', and: 'és|majd|aztán|utána', if: 'ha|amikor|kivéve', tell: 'mondd|írd|írj|kérd|szólj|válaszolj',
    no: ['(?:(?:még|kérlek|kérem|az\\s+űrlapot)\\s+)*ne\\s+(?:küldd|küldje|küldjön|rendeld|rendelje|foglald|foglalja|vedd|vegye|fizess|fizesd|fizesse|fizessen|tedd|tegye|mentsd|mentse|add|adja)(?:\\s+(?:el|meg|be|ki|fel|le|közzé|még|azt|az\\s+űrlapot))*'],
    mid: ['(?:elküldés|beküldés|megrendelés|fizetés|mentés|foglalás)\\s+nélkül', 'anélkül\\s*,?\\s+hogy\\s+(?:elküldenéd|beküldenéd|megrendelnéd|fizetnél|megvennéd|lefoglalnád)'], ask: ['kérdezz(?:en)?\\s+meg(?:\\s+(?:engem|előbb|először))*(?:\\s*,?\\s*mielőtt\\s+' + TAIL + ')?', 'vár(?:j|d|ja|jon)\\s+(?:meg\\s+)?a\\s+(?:jóváhagyásom|engedélyem|megerősítésem)' + '[\\p{L}]*']};

  H.ro = {has: 'nu |nu-|fără |întreabă|așteaptă', but: 'dar|însă|doar|numai', and: 'și|şi|apoi', if: 'dacă|când', tell: 'spune|scrie|roagă|amintește|răspunde',
    no: ['(?:încă\\s+)?nu(?:-l|-o|-i|-mi)?\\s+(?:(?:îl|o|le|îi|mai|încă)\\s+)*(?:trimite|trimiteți|trimiți|expedia|comanda|comandați|rezerva|rezervați|cumpăra|cumpărați|plăti|plătiți|publica|publicați|salva|salvați|confirma|confirmați|depune)(?:-l|-o|-le)?(?:\\s+(?:încă|formularul|comanda|mesajul|nimic|acum))*'],
    mid: ['fără\\s+(?:a(?:-l|-o)?|să(?:-l|-o)?|să\\s+o)\\s+(?:trimite|trimiți|comanda|comanzi|rezerva|rezervi|cumpăra|cumperi|plăti|plătești|publica|publici|salva|salvezi)(?:\\s+formularul)?'], ask: ['întreabă-mă(?:\\s+(?:mai\\s+întâi|întâi))?(?:\\s+înainte\\s+(?:să|de)\\s+' + TAIL + ')?', 'așteaptă\\s+(?:acordul\\s+meu|aprobarea\\s+mea|confirmarea\\s+mea)', 'fără\\s+(?:să\\s+mă\\s+întrebi|acordul\\s+meu)']};

  { const V = '(?:отправляй|отсылай|посылай|высылай|подавай|заказывай|бронируй|покупай|плати|оплачивай|публикуй|сохраняй|подтверждай|оформляй)(?:те)?|(?:отправлять|отсылать|заказывать|покупать|оплачивать|платить|публиковать|сохранять|бронировать|оформлять)', O = '(?:её|ее|его|их|это|пока|ещё|еще|форму|заявку|заказ|письмо|сообщение|ничего|сразу)';
    H.ru = {has: 'не |без |спроси|дожд|жди', but: 'но|однако|только', and: 'и|а|затем|потом', if: 'если|когда|пока\\s+не', tell: 'скажи|скажите|напиши|напишите|попроси|попросите|напомни|ответь|сообщи',
      no: ['(?:(?:пожалуйста|' + O + ')\\s+)*(?:никогда\\s+)?не\\s+(?:(?:нужно|надо|стоит)\\s+)?(?:' + V + ')(?:\\s+' + O + ')*'],
      mid: ['без\\s+(?:отправки|оплаты|заказа|покупки|бронирования|публикации|сохранения)(?:\\s+' + L + ')?', 'не\\s+(?:отправляя|оплачивая|заказывая|покупая|бронируя|публикуя|сохраняя)(?:\\s+' + O + ')?'], ask: ['спроси(?:те)?\\s+(?:у\\s+)?меня(?:\\s+сначала)?(?:\\s*,?\\s*(?:перед\\s+тем\\s*,?\\s+как|прежде\\s+чем|перед)\\s+' + TAIL + ')?', '(?:дождись|дождитесь|жди|ждите)\\s+моего\\s+(?:подтверждения|согласия|разрешения|одобрения)', 'без\\s+моего\\s+(?:согласия|разрешения|подтверждения|ведома)']}; }

  { const O = '(?:її|його|їх|це|поки|поки\\s+що|ще|форму|заявку|замовлення|лист|нічого)';
    H.uk = {has: 'не |без |спитай|запитай|чекай', but: 'але|проте|однак|лише|тільки', and: 'і|й|та|потім', if: 'якщо|коли', tell: 'скажи|напиши|попроси|нагадай|повідом',
      no: ['(?:(?:будь\\s+ласка|' + O + ')\\s+)*(?:ніколи\\s+)?не\\s+(?:надсилай|відправляй|відсилай|подавай|замовляй|бронюй|купуй|плати|оплачуй|публікуй|зберігай|підтверджуй)(?:те)?(?:\\s+' + O + ')*'],
      mid: ['без\\s+(?:надсилання|відправлення|відправки|оплати|замовлення|купівлі|бронювання|публікації|збереження)(?:\\s+' + L + ')?'], ask: ['(?:спитай|запитай)(?:те)?\\s+(?:у\\s+)?мене(?:\\s+спочатку)?(?:\\s*,?\\s*(?:перш\\s+ніж|перед\\s+тим\\s*,?\\s+як|перед)\\s+' + TAIL + ')?', '(?:дочекайся|чекай)\\s+(?:моєї\\s+(?:згоди)|мого\\s+(?:дозволу|підтвердження|схвалення))', 'без\\s+моєї\\s+згоди']}; }

  H.bg = {has: 'не |недей|без да|питай', but: 'но|обаче|само', and: 'и|после|след\\s+това', if: 'ако|когато', tell: 'кажи|напиши|помоли|напомни',
    no: ['(?:все\\s+още\\s+)?(?:не|недей(?:те)?\\s+да)\\s+(?:(?:го|я|ги)\\s+)?(?:изпращай|изпраща|изпращаш|пращай|поръчвай|поръчваш|резервирай|резервираш|купувай|купуваш|плащай|плащаш|публикувай|публикуваш|запазвай|запазваш|потвърждавай)(?:те)?(?:\\s+(?:го|я|ги|още|формуляра|нищо))*'],
    mid: ['без\\s+да\\s+(?:(?:го|я|ги)\\s+)?(?:изпращаш|изпратиш|поръчваш|плащаш|купуваш|резервираш|публикуваш|запазваш)(?:\\s+(?:го|я|ги|формуляра))?'], ask: ['(?:попитай|питай)(?:те)?\\s+ме(?:\\s+първо)?(?:\\s*,?\\s*преди\\s+(?:да\\s+)?' + TAIL + ')?']};

  { const O = '(?:ga|je|ih|to|još|obrazac|formular|poruku|ništa)';
    H.hr = {has: 'ne |nemoj|bez |pitaj', but: 'ali|no|samo', and: 'i|pa|zatim|onda|te', if: 'ako|kad|kada|osim', tell: 'reci|napiši|zamoli|podsjeti|podseti|odgovori',
      no: ['(?:(?:molim|' + O + ')\\s+)*(?:ne|nemoj(?:te)?)\\s+(?:' + O + '\\s+)*(?:slati|šalji(?:te)?|poslati|pošalji(?:te)?|naručuj(?:te)?|naručiti|naručivati|rezerviraj(?:te)?|rezervirati|rezervisati|rezerviši(?:te)?|kupuj(?:te)?|kupiti|kupovati|plaćaj(?:te)?|platiti|plaćati|objavljuj(?:te)?|objaviti|spremaj(?:te)?|spremiti|sačuvati|potvrditi|potvrđuj(?:te)?|predati)(?:\\s+' + O + ')*'],
      mid: ['bez\\s+(?:slanja|naručivanja|plaćanja|kupnje|kupovine|rezerviranja|rezervisanja|spremanja|objavljivanja)(?:\\s+' + L + ')?'], ask: ['pitaj(?:te)?\\s+me(?:\\s+prvo)?(?:\\s*,?\\s*(?:prije|pre)\\s+' + TAIL + ')?', 'bez\\s+(?:mog|mojeg|moje)\\s+(?:odobrenja|dopuštenja|dozvole|pristanka)']}; }

  H.sl = {has: 'ne |brez |vprašaj', but: 'ampak|vendar|toda|samo|le', and: 'in|nato|potem', if: 'če|ko|kadar', tell: 'reci|povej|napiši|prosi',
    no: ['(?:(?:še|ga|je|jih|tega|prosim)\\s+)*ne\\s+(?:(?:ga|je|jih|tega)\\s+)?(?:pošlji|pošiljaj|oddaj|naroči|naročaj|rezerviraj|kupi|kupuj|plačaj|plačuj|objavi|shrani|potrdi)(?:te)?(?:\\s+(?:ga|je|jih|tega|še|obrazca|ničesar))*'],
    mid: ['brez\\s+(?:pošiljanja|oddaje|naročanja|plačila|nakupa|rezervacije|shranjevanja)(?:\\s+' + L + ')?'], ask: ['vprašaj(?:te)?\\s+me(?:\\s+najprej)?(?:\\s*,?\\s*preden\\s+' + TAIL + ')?']};

  { const V = '(?:στείλεις|στείλετε|στέλνεις|υποβάλεις|υποβάλετε|παραγγείλεις|παραγγείλετε|κλείσεις|κλείσετε|κρατήσεις|αγοράσεις|αγοράσετε|πληρώσεις|πληρώσετε|δημοσιεύσεις|δημοσιεύσετε|αποθηκεύσεις|αποθηκεύσετε|επιβεβαιώσεις)', P = '(?:(?:το|τη|την|τον|τα|τις)\\s+)?';
    H.el = {has: 'μη|χωρίς|ρώτ|περίμενε', but: 'αλλά|όμως|μόνο|απλά', and: 'και|κι|μετά|ύστερα', if: 'αν|εάν|όταν|εκτός', tell: 'πες|πείτε|γράψε|ζήτα|ζήτησε|υπενθύμισε|απάντησε',
      no: ['(?:(?:ακόμα|ακόμη|παρακαλώ)\\s+)*μην?\\s+' + P + V + '(?:\\s+(?:ακόμα|ακόμη|τη\\s+φόρμα|την\\s+παραγγελία|τίποτα))*'],
      mid: ['χωρίς\\s+να\\s+' + P + V + '(?:\\s+τη\\s+φόρμα)?'], ask: ['ρώτ(?:α|ησέ|ησε|ήστε)\\s+με(?:\\s+πρώτα)?(?:\\s+πριν\\s+' + TAIL + ')?', 'περίμενε\\s+(?:το\\s+οκ|την\\s+έγκρισή|την\\s+άδειά|την\\s+επιβεβαίωσή)\\s+μου', 'χωρίς\\s+να\\s+με\\s+ρωτήσεις']}; }

  H.fi = {has: 'älä|älkää|mättä|matta|kysy|odota', but: 'mutta|vain|ainoastaan', and: 'ja|sitten', if: 'jos|kun|ellei|mikäli', tell: 'sano|kerro|pyydä|kirjoita|muistuta|vastaa',
    no: ['(?:älä|älkää)\\s+(?:(?:vielä|kuitenkaan|sitä|lomaketta)\\s+)*(?:lähetä|lähettäkö|tilaa|tilatko|varaa|varatko|osta|ostako|maksa|maksako|julkaise|julkaisko|tallenna|vahvista|jätä)(?:\\s+(?:sitä|vielä|lomaketta|mitään|hakemusta))*'],
    mid: ['(?:(?:sitä|lomaketta)\\s+)?(?:lähettämättä|tilaamatta|varaamatta|ostamatta|maksamatta|julkaisematta|tallentamatta)(?:\\s+(?:sitä|lomaketta))?'], ask: ['kysy(?:kää)?\\s+(?:minulta|multa)(?:\\s+(?:ensin|lupa))*(?:\\s*,?\\s*ennen\\s+' + TAIL + ')?', 'odota\\s+(?:minun\\s+)?(?:hyväksyntääni|lupaani|vahvistustani)']};

  H.et = {has: 'ära |mata|küsi', but: 'aga|kuid|ainult', and: 'ja|siis|seejärel', if: 'kui|juhul', tell: 'ütle|kirjuta|palu',
    no: ['ära\\s+(?:(?:seda|veel)\\s+)*(?:saada|telli|broneeri|osta|maksa|avalda|salvesta|kinnita|esita)(?:\\s+(?:seda|veel|ära|vormi))*'],
    mid: ['(?:ilma\\s+)?(?:seda\\s+)?(?:saatmata|esitamata|tellimata|maksmata|ostmata|broneerimata|salvestamata)'], ask: ['küsi(?:ge)?\\s+(?:minult|mult)(?:\\s+(?:enne|luba))*(?:\\s*,?\\s*(?:enne\\s+)?kui\\s+' + TAIL + ')?']};
  H.lv = {has: 'nesūt|nenos|neies|nepas|nerez|nepēr|nemaks|nepub|nesag|jautā', but: 'bet|tikai', and: 'un|tad|pēc\\s+tam', if: 'ja|kad', tell: 'pasaki|uzraksti|palūdz',
    no: ['(?:(?:to|vēl)\\s+)*ne(?:sūti|nosūti|iesniedz|pasūti|rezervē|pērc|maksā|publicē|saglabā)(?:et|iet)?(?:\\s+(?:to|vēl|veidlapu))*'], mid: ['(?:to\\s+)?ne(?:nosūtot|iesniedzot|pasūtot|maksājot|pērkot)'], ask: ['(?:pajautā|jautā)\\s+man(?:\\s+vispirms)?(?:\\s*,?\\s*pirms\\s+' + TAIL + ')?']};
  H.lt = {has: 'nesi|neiš|nepat|neuž|nerez|nepirk|nemok|neskelb|paklausk', but: 'bet|tačiau|tik', and: 'ir|tada|paskui', if: 'jei|jeigu|kai', tell: 'pasakyk|parašyk|paprašyk',
    no: ['(?:(?:jos|jo|to|dar)\\s+)*ne(?:siųsk|išsiųsk|pateik|užsakyk|užsakinėk|rezervuok|pirk|mokėk|skelbk|išsaugok)(?:ite)?(?:\\s+(?:jo|jos|to|dar|formos))*'], mid: ['(?:jos\\s+|jo\\s+)?ne(?:išsiųsdamas|pateikdamas|užsakydamas|mokėdamas|pirkdamas)'], ask: ['paklausk(?:ite)?\\s+manęs(?:\\s+pirma)?(?:\\s*,?\\s*prieš\\s+' + TAIL + ')?']};

  { const V = '(?:gönderme|yollama|sipariş\\s+verme|sipariş\\s+etme|satın\\s+alma|ödeme\\s+yapma|ödeme|rezervasyon\\s+yapma|rezerve\\s+etme|yayınlama|yayımlama|paylaşma|kaydetme|onaylama|teslim\\s+etme)', O = '(?:formu|onu|bunu|siparişi|mesajı|başvuruyu|henüz|sakın|lütfen)';
    H.tr = {has: 'nderme|yollama|verme|etme|alma|yapma|ödeme|yayınlama|yayımlama|paylaşma|onaylama|meyin|mayın|meden|madan|bana sor|onay', but: 'ama|fakat|ancak|sadece|yalnızca', and: 've|sonra|ardından', if: 'eğer|' + L + '(?:sa|se|rsa|rse|yorsa)', tell: '(?!x)x',
      no: ['(?:' + O + '\\s+)*' + V + '(?:y[iı]n(?:[iı]z)?)?'], mid: ['(?:(?:onu|bunu)\\s+)?(?:göndermeden|yollamadan|sipariş\\s+vermeden|satın\\s+almadan|ödeme\\s+yapmadan|rezervasyon\\s+yapmadan|yayınlamadan|kaydetmeden|onaylamadan)(?!\\s+önce)'],
      ask: ['(?:(?:' + O + '\\s+)*(?:gönder|yolla|öde|ödeme\\s+yap|sipariş\\s+ver|satın\\s+al|yayınla|kaydet|onayla)[\\p{L}]*d[ae]n\\s+önce\\s+)?(?:(?:bana\\s+sor|benden\\s+onay\\s+al|onayımı\\s+al)(?:un(?:uz)?|ın(?:ız)?)?|onayımı\\s+bekle(?:yin)?)']}; }

  H.id = {has: 'jangan|tidak |tanpa |tanya|tunggu', but: 'tapi|tetapi|namun|hanya|cuma', and: 'dan|lalu|kemudian', if: 'jika|kalau|bila|apabila', tell: 'beri\\s+tahu|katakan|tulis|minta|ingatkan|balas|suruh',
    no: ['(?:jangan|tidak\\s+usah|tidak\\s+perlu)\\s+(?:(?:dulu|dahulu|sampai)\\s+)?(?:(?:di)?kirim(?:kan)?|(?:di)?ajukan|(?:di)?pesan|(?:di)?beli|(?:di)?bayar|(?:di)?terbitkan|(?:di)?publikasikan|(?:di)?posting|(?:di)?simpan|(?:di)?konfirmasi|hantar|tempah)(?:\\s+(?:dulu|dahulu|itu|formulirnya|formulir|pesannya|borang|apa-apa|sekarang))*'],
    mid: ['tanpa\\s+(?:mengirim(?:kan)?|memesan|membeli|membayar|menyimpan|menghantar)(?:nya)?(?:\\s+(?:formulir|borang|pesan)(?:nya)?)?'], ask: ['tanya(?:kan)?\\s+(?:ke\\s+|kepada\\s+)?(?:saya|aku)(?:\\s+(?:dulu|dahulu|terlebih\\s+dahulu))?(?:\\s+sebelum\\s+' + TAIL + ')?', 'tunggu\\s+(?:persetujuan|konfirmasi|izin)\\s+(?:saya|ku)', 'tanpa\\s+(?:izin|persetujuan)\\s+saya']};

  H.vi = {has: 'đừng|chớ|không|chưa|khoan|hỏi|chờ', but: 'nhưng|chỉ|song', and: 'và|rồi|sau\\s+đó', if: 'nếu|khi|trừ', tell: 'bảo|nói|viết|nhắc|nhờ',
    no: ['(?:đừng|chớ|không|chưa|khoan)\\s+(?:(?:vội|có|được|hãy)\\s+)?(?:gửi|nộp|đặt|mua|thanh\\s+toán|trả\\s+tiền|đăng|lưu|xác\\s+nhận)(?:\\s+(?:nó|đi|vội|biểu\\s+mẫu|đơn|gì|hàng))*'],
    ask: ['hỏi\\s+(?:ý\\s+kiến\\s+)?(?:tôi|mình|em|anh|chị)(?:\\s+trước)?(?:\\s+(?:trước\\s+)?khi\\s+' + TAIL + ')?', 'chờ\\s+tôi\\s+(?:đồng\\s+ý|xác\\s+nhận|cho\\s+phép)']};

  H.ar = {has: 'لا |بدون|دون|اسأل|استأذن|استشر|انتظر', any: 1, but: 'لكن|ولكن|فقط', and: 'و|ثم|وبعدها', if: 'إذا|إن|لو|عندما', tell: 'قل|أخبر|اكتب|اطلب|ذكر',
    no: ['(?:و?لكن\\s+)?و?لا\\s+(?:ترسل|ترسلي|ترسلوا|ترسله|ترسلها|تقدم|تقدمه|تقدمها|تطلب|تطلبه|تحجز|تحجزه|تشتر|تشتري|تشتره|تشتريه|تدفع|تدفعه|تنشر|تنشره|تحفظ|تحفظه|تؤكد|تؤكده)(?:\\s+(?:النموذج|الطلب|الرسالة|أي\\s+شيء|الآن|بعد))*'],
    mid: ['(?:بدون|دون)\\s+(?:أن\\s+ترسله|أن\\s+ترسلها|أن\\s+ترسل|إرساله|إرسالها|إرسال|الدفع|دفع|الشراء|شراء|الحجز|حجز|حفظ)(?:\\s+(?:النموذج|الطلب|الرسالة))?'], ask: ['(?:و?لكن\\s+)?و?(?:اسألني|اسأليني|استأذني|استشرني)(?:\\s+أولا(?:ً)?)?(?:\\s+قبل\\s+(?:أن\\s+)?' + TAIL + ')?', 'انتظر\\s+(?:موافقتي|تأكيدي)']};
  H.fa = {has: 'نکن|ندهید|نده|نفرست|نخر|بپرس|اجازه', any: 1, but: 'اما|ولی|فقط', and: 'و|سپس|بعد', if: 'اگر|وقتی', tell: 'بگو|بنویس',
    no: ['(?:(?:آن\\s+را|آنرا|فرم\\s+را|هنوز|لطفا|لطفاً)\\s+)*(?:(?:ارسال|ثبت|رزرو|خرید|پرداخت|منتشر|ذخیره)\\s*ن(?:کنید|کن)|سفارش\\s+ند(?:هید|ه)|نفرست(?:ید)?|نخر(?:ید)?)'], ask: ['(?:قبل\\s+از\\s+[^.;!?,\\u060c]{2,40}?\\s+)?از\\s+من\\s+(?:اجازه\\s+بگیر(?:ید)?|بپرس(?:ید)?)']};
  H.he = {has: 'אל |בלי|לא |מבלי|שאל|חכה', any: 1, but: 'אבל|אך|רק', and: 'ו|ואז|ולאחר\\s+מכן', if: 'אם|כאשר|כש' + L, tell: 'תגיד|אמור|כתוב|תכתוב|בקש|תבקש',
    no: ['(?:אל|בלי|לא|מבלי)\\s+(?:ת?שלחי?|לשלוח|תגישי?|להגיש|תזמיני?|להזמין|תקני?|לקנות|תשלמי?|לשלם|תפרסמי?|לפרסם|תשמרי?|תשמור|לשמור|תאשרי?|לאשר)(?:\\s+(?:אותו|אותה|את\\s+' + L + '|עדיין|עכשיו))*'], ask: ['ו?(?:תשאלי?|שאלי?)\\s+אותי(?:\\s+קודם)?(?:\\s+לפני\\s+' + TAIL + ')?', 'חכה\\s+לאישור\\s+שלי']};

  { const O = '(?:इसे|उसे|फ़ॉर्म|फॉर्म|फ़ॉर्म|अभी|कृपया|को)', K = '(?:जमा|सबमिट|ऑर्डर|बुक|भुगतान|सेव|पोस्ट|प्रकाशित|पुष्टि)', D = '(?:करो|करें|करना|कीजिए|कीजिएगा)';
    H.hi = {has: 'मत|न |ना |नहीं|बिना|मुझसे', but: 'लेकिन|पर|मगर|परंतु|बस|केवल', and: 'और|फिर', if: 'अगर|यदि|जब', tell: '(?!x)x',
      no: ['(?:' + O + '\\s+)*(?:(?:मत|न|ना)\\s+(?:भेजो|भेजें|भेजना|भेजिए|भेजिएगा|खरीदो|खरीदें|खरीदना)|(?:भेजना|खरीदना)\\s+(?:मत|नहीं)|' + K + '\\s+(?:मत|न|ना|नहीं)\\s+' + D + ')'], mid: ['(?:(?:इसे|उसे)\\s+)?(?:भेजे|जमा\\s+किए|सबमिट\\s+किए|भुगतान\\s+किए|खरीदे|बुक\\s+किए)\\s+बिना'],
      ask: ['(?:(?:' + O + '\\s+)*(?:भेजने|जमा\\s+करने|सबमिट\\s+करने|भुगतान\\s+करने|खरीदने|बुक\\s+करने)\\s+से\\s+पहले\\s+)?मुझसे\\s+(?:पहले\\s+)?(?:पूछो|पूछें|पूछना|पूछिए|पूछ\\s+लें|पूछ\\s+लेना|पूछ\\s+लो)(?:\\s+पहले)?']}; }

  { const N = '(?:제출|전송|발송|주문|예약|구매|결제|게시|발행|저장|확정)', X = '\\s*(?:마(?:세요|십시오|라|요)?|말고|말아(?:요|\\s*주세요|\\s*줘)?|않고)', O = '(?:아직|양식은|양식을|그것을|그건|폼은|폼을)';
    H.ko = {has: '지\\s*(?:마|말|않)|물어|확인|허락', any: 1, but: '하지만|그러나|단|다만|그런데', and: '그리고|그런\\s+다음', if: '만약|' + L + '(?:면|경우)', tell: L + '(?:에게|한테)(?=\\s.*(?:라고|말하|전하|쓰))',
      no: ['(?:' + O + '\\s+)*' + N + '(?:은|는|을|를)?\\s*하지' + X, '(?:' + O + '\\s+)*(?:보내|사|지불하)지' + X],
      ask: ['(?:(?:' + N + '|삭제)(?:하기)?|보내기)\\s*전에\\s*(?:(?:저|나|제)(?:에게|한테)?\\s*)?(?:먼저\\s*)?(?:물어|확인|허락)[\\p{L}]*(?:\\s*(?:주세요|줘|봐|보세요|받아))*', '(?:먼저\\s+)?(?:저|나)(?:에게|한테)\\s+(?:먼저\\s+)?물어[\\p{L}]*(?:\\s*(?:주세요|줘|보세요))?']}; }

  { const N = '(?:点击|點擊|按)?(?:提交|发送|發送|传送|傳送|送出|寄出|下单|下單|预订|預訂|预定|购买|購買|付款|支付|付钱|付錢|结账|結帳|发布|發布|发表|發表|保存|储存|儲存|确认|確認)', O = '(?:它|表单|表單|订单|訂單|邮件|郵件|出去)?';
    H.zh = {has: '不|别|別|勿|无需|無需|前|先问|先問', free: 1, but: '但是|但|不过|不過|只是|只', and: '然后|然後|并且|并|並|再', if: '如果|若|假如|要是|除非|的话|的話', tell: '告诉|告訴|叫|让|讓|提醒|通知|写信|寫信',
      no: ['(?:请|請)?(?:先)?(?:不要|别|別|不用|勿|先不|暂不|暫不|无需|無需|不必)(?:急着|直接|立即|马上|立刻|现在|真的|真)?' + N + O], ask: ['(?:在)?' + N + O + '(?:之)?前[，,]?(?:请|請)?(?:先)?(?:问|問|询问|詢問|征求|徵求|经过|經過)(?:一下)?我(?:一下|的(?:同意|意见|意見|许可|許可))?', '(?:请|請)?先(?:问|問)(?:一下)?我(?:一下)?']}; }

  { const N = '(?:送信|提出|注文|予約|購入|お支払い|支払い|支払|決済|投稿|公開|保存|確定)', E = '(?:ください|下さい|ね)?', O = '(?:フォーム(?:は|を)|それ(?:は|を)|まだ)*';
    H.ja = {has: 'ない|せず|なしで|やめて|ずに|前に', free: 1, but: 'ただし|でも|だけど|しかし|ですが', and: 'そして|それから', if: 'もし|場合|なら|たら|れば', tell: 'に(?:伝え|言っ|書い|頼ん)',
      no: [O + N + '(?:は|を)?(?:まだ)?(?:しないで' + E + '|しないこと|せずに|なしで|行わないで' + E + '|やめて' + E + ')', O + '(?:送ら|払わ|買わ)(?:ないで' + E + '|ずに)'], ask: ['(?:' + N + '|削除)(?:する|の)?前に(?:は)?[、,]?(?:私に|必ず|一度)*(?:確認|聞い|尋ね|質問)(?:を)?(?:取っ|し)?(?:て)?' + E]}; }
  H.th = {has: 'อย่า|ไม่|ห้าม|ถาม', free: 1, but: 'แต่|เพียง', and: 'และ|แล้ว', if: 'ถ้า|หาก|เมื่อ', tell: 'บอก|เขียน',
    no: ['(?:อย่าเพิ่ง|อย่า|ยังไม่ต้อง|ไม่ต้อง|ห้าม)\\s*(?:กด)?(?:ส่ง|สั่งซื้อ|สั่ง|จอง|ซื้อ|จ่ายเงิน|จ่าย|ชำระเงิน|โพสต์|เผยแพร่|บันทึก|ยืนยัน)(?:แบบฟอร์ม|ฟอร์ม|มัน|ข้อความ)?(?:นะ|ครับ|ค่ะ|คะ)*'], ask: ['ถาม(?:ฉัน|ผม|ดิฉัน)ก่อน(?:ที่จะ|จะ)?[^\\s.,]{0,30}']};
  return H;
})();
