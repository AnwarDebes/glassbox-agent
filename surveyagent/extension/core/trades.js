// Which jobs are the same kind of work, in English and Norwegian (both), with some Swedish and Danish: "Backend Developer" and
// "Systemutvikler" are, "Kokk" and "Butikkmedarbeider" are not. Used to judge a job, to count years of the same kind of work and to
// search a Norwegian site with Norwegian words.
//   gbxTrade(title)  -> ["developer"]     gbxSameTrade(a, b)     gbxTradeWords(title, lang)  -> words to search with
(() => {
  // name: English words | ... / Norwegian words | ...     "*" stands for the rest of a word; the first word of each language is the one to search with
  const LIST = `
developer: developer* | programmer* | software engineer* | software developer* | coder | backend* | back-end | frontend* | front-end | full stack | fullstack* | web developer | app developer | software architect | java | kotlin | python developer / utvikler* | systemutvikler* | programmerer* | webutvikler* | apputvikler* | it-utvikler* | programvareutvikler* | utviklar* | systemutviklar* | udvikler* | utvecklare*
data: data analyst* | analyst* | data scientist* | data engineer* | machine learning | business intelligence | statistician* | bi developer / dataanalytiker* | analytiker* | dataingeni\u00f8r* | maskinl\u00e6ring* | statistiker* | analytikar* | dataanalytikar*
it: system administrator* | sysadmin* | devops* | network engineer* | it support* | it technician* | helpdesk | service desk | cloud engineer* | it consultant* | infrastructure engineer* / driftstekniker* | systemadministrator* | nettverkstekniker* | it-konsulent* | it-support* | brukerst\u00f8tte* | it-medarbeider* | it-tekniker* | driftsingeni\u00f8r* | driftsteknikar*
design: designer* | graphic designer* | ux* | ui designer* | illustrator* | art director* / designer* | grafisk designer* | interaksjonsdesigner* | illustrat\u00f8r* | formgiver* | formgjevar*
nurse: nurse* | midwife | registered nurse / sykepleier* | sjukepleiar* | spesialsykepleier* | jordmor* | sygeplejersk* | sjuksk\u00f6tersk*
care: care assistant* | carer* | care worker* | healthcare assistant* | support worker* | personal assistant | home care* | caregiver* / helsefagarbeider* | helsefagarbeidar* | hjelpepleier* | hjelpepleiar* | pleieassistent* | pleiemedarbeider* | omsorgsarbeider* | omsorgsarbeidar* | vernepleier* | vernepleiar* | helseassistent* | personlig assistent* | hjemmehjelp*
doctor: doctor* | physician* | general practitioner / lege* | overlege* | fastlege*
therapist: physiotherapist* | occupational therapist* | psychologist* | pharmacist* / fysioterapeut* | ergoterapeut* | psykolog* | farmas\u00f8yt*
dental: dentist* | dental assistant* | dental nurse* / tannlege* | tannhelsesekret\u00e6r* | tannpleier* | tannlegeassistent*
teacher: teacher* | tutor* | lecturer* | instructor* / l\u00e6rer* | l\u00e6rar* | kontaktl\u00e6rer* | kontaktl\u00e6rar* | adjunkt* | lektor* | fagl\u00e6rer* | underviser* | l\u00e4rare*
childcare: nursery teacher* | kindergarten* | childcare* | nursery assistant* | nanny | early years / barnehagel\u00e6rer* | barnehagel\u00e6rar* | barnehageassistent* | pedagogisk leder* | pedagogisk leiar* | barnehagemedarbeider* | barne- og ungdomsarbeider* | assistent i barnehage | sfo*
shop: shop assistant* | sales assistant* | store assistant* | retail* | cashier* | store manager* | store associate* / butikkmedarbeider* | butikkmedarbeidar* | butikksjef* | kassemedarbeider* | ekspedit\u00f8r* | butikkansatt* | varep\u00e5fyller*
sales: sales representative* | account manager* | account executive* | salesperson | key account* | sales manager* | business developer* / selger* | seljar* | salgskonsulent* | salgssjef* | salgsrepresentant* | d\u00f8rselger* | utesalg* | innesalg*
service: customer service* | customer support* | call cent* | support agent* | claims handler* | customer advisor* / kundebehandler* | kundeservice* | kundekonsulent* | kunder\u00e5dgiver* | kundesenter* | kunder\u00e5dgjevar* | saksbehandler* | sakshandsamar* | skadebehandler*
cook: cook* | chef* | kitchen assistant* | kitchen porter* | baker* | pastry* / kokk* | kj\u00f8kkensjef* | kj\u00f8kkenassistent* | kj\u00f8kkenmedarbeider* | kj\u00f8kenmedarbeidar* | baker* | konditor* | institusjonskokk*
waiter: waiter* | waitress* | bartender* | barista* | server | food and beverage* | restaurant worker* / servit\u00f8r* | serveringsmedarbeider* | bartender* | barista* | restaurantmedarbeider* | hovmester* | serveringspersonale* | caf\u00e9medarbeider* | kafemedarbeider*
hotel: receptionist* | front desk* | hotel* | housekeeping* | room attendant* | concierge* / resepsjonist* | hotellmedarbeider* | hotellresepsjonist* | romrenholder* | stuepike*
cleaner: cleaner* | cleaning* | janitor* / renholder* | renholdsoperat\u00f8r* | reinhaldar* | renholdsmedarbeider* | vaskehjelp* | renholdsleder*
warehouse: warehouse* | forklift* | picker* | packer* | storekeeper* | terminal worker* | logistics worker* / lagermedarbeider* | lagermedarbeidar* | lagerarbeider* | lagerarbeidar* | truckf\u00f8rer* | terminalarbeider* | lageransatt* | plukker*
driver: driver* | courier* | chauffeur* / sj\u00e5f\u00f8r* | lastebilsj\u00e5f\u00f8r* | buss-sj\u00e5f\u00f8r* | yrkessj\u00e5f\u00f8r* | varebilsj\u00e5f\u00f8r* | bud | bussj\u00e5f\u00f8r* | taxisj\u00e5f\u00f8r*
electrician: electrician* | electrical installer* / elektriker* | elektrikar* | energimont\u00f8r* | elektromont\u00f8r* | automatiker*
plumber: plumber* | pipefitter* / r\u00f8rlegger* | r\u00f8rleggar*
carpenter: carpenter* | joiner* / t\u00f8mrer* | t\u00f8mrar* | snekker* | snikkar* | m\u00f8belsnekker*
builder: construction worker* | bricklayer* | painter* | scaffolder* | excavator operator* | labourer* | roofer* / anleggsarbeider* | anleggsarbeidar* | bygningsarbeider* | maskinf\u00f8rer* | betongarbeider* | murer* | maler* | stillasbygger* | taktekker* | hjelpearbeider*
project: project manager* | programme manager* | program manager* | project coordinator* | scrum master* | site manager* / prosjektleder* | prosjektleiar* | prosjektkoordinator* | byggeleder* | anleggsleder* | prosjektmedarbeider*
engineer: mechanical engineer* | civil engineer* | structural engineer* | process engineer* | electrical engineer* | engineer / ingeni\u00f8r* | sivilingeni\u00f8r* | konstrukt\u00f8r* | byggingeni\u00f8r* | maskiningeni\u00f8r* | prosessingeni\u00f8r* | elektroingeni\u00f8r*
mechanic: mechanic* | welder* | service technician* | fitter* | maintenance technician* / mekaniker* | mekanikar* | bilmekaniker* | sveiser* | sveisar* | industrimekaniker* | platearbeider* | servicetekniker* | vedlikeholdsmekaniker*
production: production worker* | process operator* | machine operator* | factory worker* | assembler* / produksjonsmedarbeider* | prosessoperat\u00f8r* | operat\u00f8r* | industriarbeider* | fabrikkarbeider* | maskinoperat\u00f8r* | produksjonsarbeider*
accounts: accountant* | bookkeeper* | auditor* | controller* | payroll* | finance manager* / regnskapsf\u00f8rer* | rekneskapsf\u00f8rar* | regnskapsmedarbeider* | revisor* | controller* | l\u00f8nnsmedarbeider* | \u00f8konomimedarbeider* | \u00f8konomikonsulent* | \u00f8konomisjef* | regnskapskonsulent*
hr: human resources | hr* | recruiter* | recruitment* | talent acquisition / hr* | personalkonsulent* | rekrutterer* | rekrutteringsr\u00e5dgiver* | personalsjef* | personalr\u00e5dgiver*
office: office assistant* | secretary* | administrative assistant* | administrator* | office manager* | executive assistant* / kontormedarbeider* | kontormedarbeidar* | sekret\u00e6r* | administrasjonskonsulent* | administrativ* | kontorleder* | f\u00f8rstekonsulent* | sentralbord*
marketing: marketing* | communications* | content* | social media* | copywriter* | brand manager* | journalist* | editor* / markedskoordinator* | markedsf\u00f8rer* | markedskonsulent* | markedssjef* | kommunikasjonsr\u00e5dgiver* | kommunikasjonsr\u00e5dgjevar* | innholdsprodusent* | journalist* | tekstforfatter* | redakt\u00f8r*
law: lawyer* | legal counsel | solicitor* | paralegal* / jurist* | advokat* | advokatfullmektig* | juridisk r\u00e5dgiver*
guard: security guard* | security officer* | guard* / vekter* | vektar* | ordensvakt* | sikkerhetsvakt*
social: social worker* | youth worker* | child welfare* / sosionom* | milj\u00f8terapeut* | milj\u00f8arbeider* | milj\u00f8arbeidar* | barnevern* | sosialkonsulent* | milj\u00f8personale*
research: researcher* | research assistant* | phd* | postdoc* | research fellow* | scientist* / forsker* | forskar* | stipendiat* | postdoktor* | forskningsassistent* | vitenskapelig assistent*
outdoors: gardener* | farm worker* | fisherman* | landscaper* | aquaculture* / gartner* | anleggsgartner* | fisker* | fiskeoppdrett* | g\u00e5rdsarbeider* | r\u00f8kter* | r\u00f8ktar* | skogsarbeider*
beauty: hairdresser* | beautician* | barber* / fris\u00f8r* | hudpleier* | barber*
bank: financial advisor* | bank advisor* | insurance advisor* | underwriter* / bankr\u00e5dgiver* | finansiell r\u00e5dgiver* | forsikringsr\u00e5dgiver* | kreditt*
estate: estate agent* | real estate* | property manager* / eiendomsmegler* | eigedomsmeklar* | eiendomsforvalter* | forvalter*
caretaker: caretaker* | facility manager* | handyman* / vaktmester* | vaktmeister* | driftsleder* | eiendomsdrifter*
leader: team leader* | department manager* | general manager* | operations manager* | head of* | managing director* / avdelingsleder* | avdelingsleiar* | teamleder* | daglig leder* | dagleg leiar* | driftssjef* | leder | leiar`;
  const esc = s => s.replace(/[.+^${}()|[\]\\/]/g, '\\$&'), T = LIST.trim().split('\n').map(l => { const i = l.indexOf(':'), [en, no] = l.slice(i + 1).split(' / ').map(p => p.split('|').map(w => w.trim())), all = [...en, ...no].map(w => esc(w).replace(/\*/g, '\\p{L}*').replace(/[ -]/g, '[\\s-]?')); return {name: l.slice(0, i), en: en[0].replace('*', ''), no: no[0].replace('*', ''), rx: new RegExp('(?<![\\p{L}\\p{N}])(?:' + all.join('|') + ')(?![\\p{L}\\p{N}])', 'iu')}; });
  // the word that comes last in a title says most: a "sales engineer" sells, a "warehouse team leader" works in a warehouse
  const trade = title => { const s = String(title || '').replace(/[\u00ad]/g, '').split(/\s[-\u2013|,]\s|,/)[0], l = T.filter(t => t.rx.test(s)); const own = l.filter(t => !WIDE.includes(t.name)); return own.length ? own : l; }, WIDE = ['leader', 'engineer'];  // "software engineer" is a developer, "kitchen manager" works in a kitchen
  globalThis.gbxTrade = title => trade(title).map(t => t.name);
  globalThis.gbxSameTrade = (a, b) => { const x = trade(a), y = trade(b); return x.length > 0 && x.some(t => y.includes(t)); };
  globalThis.gbxTradeWords = (title, lang) => trade(title).map(t => lang === 'no' ? t.no : t.en);
})();
