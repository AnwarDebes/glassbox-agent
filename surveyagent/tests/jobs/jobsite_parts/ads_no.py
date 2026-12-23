"""Job ads written in Norwegian (Bokmål "nb" and Nynorsk "nn").

Everything here is made up: employers, people, phone numbers (68 05 xx xx is the
Norwegian series set aside for film and TV) and addresses (.example).

published / deadline are days counted from the day the site is started.
must / nice are phrases that stand in the ad text, so they can be checked.
sections: (heading, list) becomes a bullet list, (heading, str) a paragraph.
"""

ADS = []


def ad(id, lang, title, employer, place, county, **more):
    ADS.append(dict(id=id, lang=lang, title=title, employer=employer,
                    place=place, county=county, **more))


ad(41003, "nn", "Sjukepleiar, medisinsk sengepost", "Kvitberga Helsehus", "Førde", "Vestland",
   form="screening", layout="klassisk", ld="full", published=3, deadline=18,
   type="full-time", contract="permanent", extent="100 % fast, turnus med arbeid tredje kvar helg",
   seniority=None, years=None,
   must=["norsk autorisasjon som sjukepleiar", "gode norskkunnskapar", "god IKT-forståing"],
   nice=["erfaring frå akuttmedisin", "vidareutdanning i hjartesjukepleie"],
   contact=("Solveig Tveitalid", "seksjonsleiar", "68 05 14 20", None),
   intro=["Sengeposten vår har 18 plassar og tek imot pasientar med hjarte-, lunge- og infeksjonssjukdomar. "
          "No treng vi ein kollega til som trivst når dagen ikkje blir heilt som planlagt.",
          "Nyutdanna er velkomne til å søkje. Du får ein fast rettleiar det første halvåret."],
   sections=[
       ("Arbeidsoppgåver", ["Observasjon, behandling og pleie av akutt sjuke pasientar",
                            "Legemiddelhandtering og dokumentasjon i elektronisk journal",
                            "Rettleiing av studentar og nye kollegaer",
                            "Samarbeid med legar, fysioterapeutar og heimesjukepleia"]),
       ("Kvalifikasjonar", ["Norsk autorisasjon som sjukepleiar",
                            "Gode norskkunnskapar, skriftleg og munnleg",
                            "God IKT-forståing"]),
       ("Det er ein fordel med", ["Erfaring frå akuttmedisin", "Vidareutdanning i hjartesjukepleie"]),
       ("Slik er du", "Du er roleg når det hastar, seier ifrå når noko er uklart, og hugsar å spørje pårørande korleis dei har det."),
       ("Vi tilbyr", ["Løn etter tariff, med tillegg for kveld, natt og helg",
                      "Dekning av flyttekostnader inntil 40 000 kroner",
                      "Bedriftsidrettslag med eigen kajakkgruppe"]),
   ],
   outro=["Gyldig politiattest må leggjast fram før du tek til i stillinga."],
   questions=[
       dict(name="autorisasjon", key="question_yesno", kind="radio", req=True, src="cv",
            label="Har du norsk autorisasjon som sjukepleiar?",
            opts=[("ja", "Ja"), ("nei", "Nei"), ("under", "Eg har søkt og ventar på svar")]),
       dict(name="norsk_niva", key="languages", kind="radio", req=True, src="cv",
            label="Kor godt snakkar og skriv du norsk?",
            opts=[("morsmal", "Morsmål"), ("c", "Flytande (C1–C2)"), ("b", "Godt (B1–B2)"), ("a", "Litt (A1–A2)")]),
       dict(name="vakter", key="question_choice", kind="checkbox", req=True, src="person", ask=True,
            label="Kva vakter kan du ta fast? Kryss av for alt som passar.",
            opts=[("dag", "Dag"), ("kveld", "Kveld"), ("natt", "Natt"), ("helg", "Kvar tredje helg"), ("langvakt", "Langvakter (12,5 timar)")]),
       dict(name="erfaring_fra", key="question_choice", kind="checkbox", req=False, src="cv",
            label="Kva har du arbeidd med tidlegare?",
            opts=[("medisin", "Medisinsk avdeling"), ("kirurgi", "Kirurgisk avdeling"), ("legevakt", "Legevakt eller akuttmottak"),
                  ("sjukeheim", "Sjukeheim"), ("heim", "Heimesjukepleie")]),
   ])

ad(41010, "nb", "Helsefagarbeider, nattstilling 75 %", "Skogrand Omsorgsboliger", "Drammen", "Buskerud",
   form="onepage", layout="offentlig", ld=None, published=6, deadline=11,
   type="part-time", contract="permanent", extent="75 % fast, natt",
   seniority=None, years=None,
   must=["fagbrev som helsefagarbeider", "førerkort klasse B", "norsk på minst nivå B2"],
   nice=["erfaring fra demensomsorg", "kurs i legemiddelhåndtering"],
   contact=("Rune Skarnholt", "avdelingsleder", "68 05 22 17", "rune.skarnholt@skogrand.example"),
   intro=["Vi har 14 beboere, to nattevakter og en kaffetrakter som aldri slås av. Nå slutter en av nattevaktene for å bli pensjonist, "
          "og vi trenger en ny som liker rolige netter og beholder roen når natten blir noe annet."],
   sections=[
       ("Arbeidsoppgaver", ["Tilsyn og stell gjennom natten", "Medisinutdeling etter delegering",
                            "Skriftlig rapport til dagvakten", "Lettere kjøkkenarbeid før frokost"]),
       ("Krav til stillingen", ["Fagbrev som helsefagarbeider, omsorgsarbeider eller hjelpepleier",
                                "Førerkort klasse B, fordi vi av og til bytter vakt med hjemmetjenesten",
                                "Norsk på minst nivå B2"]),
       ("Ønskelig", ["Erfaring fra demensomsorg", "Kurs i legemiddelhåndtering"]),
       ("Lønn og vilkår", "Lønn etter tariff med nattillegg. Prøvetid seks måneder. Medlemskap i pensjonsordning."),
   ],
   outro=["Den som ansettes må legge fram politiattest som ikke er eldre enn tre måneder."])

ad(41022, "nb", "Lagermedarbeider", "Brattfonn Logistikk", "Vestby", "Akershus",
   form="shadow", layout="kort", ld="full", published=1, deadline=None, deadline_text="Snarest",
   type="full-time", contract="permanent", extent="Heltid, to skift",
   seniority="entry", years=1,
   must=["truckførerbevis T1 og T4", "minst ett års erfaring fra lager", "forstår norsk eller engelsk"],
   nice=["erfaring med lagerstyringssystem", "førerkort klasse B"],
   contact=None,
   intro=["2 400 pallplasser, 60 kolleger og én regel: ingen løfter alene. Vi flytter hagemøbler, dekk og kaffe for butikker over hele Østlandet."],
   sections=[
       ("Dette skal du gjøre", ["Plukke og pakke ordrer med håndterminal", "Losse containere og sette varer på plass med truck",
                                "Telle varer den siste fredagen i måneden"]),
       ("Dette må du ha", ["Truckførerbevis T1 og T4", "Minst ett års erfaring fra lager", "Du forstår norsk eller engelsk godt nok til å følge HMS-regler"]),
       ("Fint å ha", ["Erfaring med lagerstyringssystem", "Førerkort klasse B – bussen går ikke så tidlig som vi begynner"]),
       ("Dette får du", ["Fast lønn og skifttillegg", "Vernesko og arbeidstøy", "Gratis lunsj på torsdager"]),
   ],
   outro=["Vi ansetter fortløpende og venter ikke til en bestemt frist."])

ad(41035, "nb", "Kontaktlærer 1.–4. trinn", "Nordlysbakken skole", "Alta", "Finnmark",
   form="wizard", layout="offentlig", ld="sparse", published=9, deadline=20,
   type="full-time", contract="permanent", extent="100 % fast fra 1. august",
   seniority=None, years=None,
   must=["godkjent undervisningskompetanse for 1.–7. trinn", "norsk, matematikk og engelsk i fagkretsen"],
   nice=["erfaring med begynneropplæring", "kompetanse i samisk språk"],
   contact=("Berit Holmvassli", "rektor", "68 05 78 40", "berit.holmvassli@nordlysbakken.example"),
   intro=["Nordlysbakken er en fådelt skole med 96 elever, akebakke i skolegården og en veldig engasjert elevrådsleder på åtte år."],
   sections=[
       ("Om stillingen", "Du blir kontaktlærer for en sammenslått første- og andreklasse med 17 elever, sammen med en barne- og ungdomsarbeider. "
                         "Skolen satser på uteskole én dag i uka hele året."),
       ("Kompetansekrav", ["Godkjent undervisningskompetanse for 1.–7. trinn", "Norsk, matematikk og engelsk i fagkretsen (minst 30 studiepoeng i hvert fag)"]),
       ("Vi legger også vekt på", ["Erfaring med begynneropplæring", "Kompetanse i samisk språk", "At du kan samarbeide tett med hjemmene"]),
       ("Kommunen kan tilby", ["Tre års nedskriving av studielån for bosatte i tiltakssonen", "Hjelp til å finne bolig", "Barnehageplass"]),
   ],
   outro=["Vitnemål og karakterutskrifter lastes opp sammen med søknaden. Politiattest kreves."])

ad(41041, "nb", "Butikkmedarbeider 40 %", "Sprettball & Søstre Leker", "Hamar", "Innlandet",
   form="modal", layout="tekst", ld=None, published=2, deadline=7,
   type="part-time", contract="permanent", extent="40 %, to ettermiddager og annenhver lørdag",
   seniority="entry", years=None,
   must=["erfaring fra butikk eller annen servicejobb", "kan jobbe annenhver lørdag", "fylt 18 år"],
   nice=["kassaerfaring", "interesse for brettspill"],
   contact=("Tuva Grindalshaug", "butikkeier", None, "tuva@sprettballogsostre.example"),
   intro=["Vi selger tretog, puslespill og sprettballer, og vi pakker inn gratis hele året."],
   sections=[
       ("Jobben", "Du ekspederer kunder, fyller på hyllene, tar imot varer på onsdager og hjelper besteforeldre som aldri husker hva barnebarnet ønsket seg."),
       ("Du må ha", ["erfaring fra butikk eller annen servicejobb", "tålmodighet også klokka fem på julaften", "fylt 18 år", "tid: du kan jobbe annenhver lørdag"]),
       ("Pluss i margen", ["kassaerfaring", "interesse for brettspill"]),
       ("Lønn", "Etter landsoverenskomsten, og 30 prosent rabatt i butikken."),
   ],
   outro=[])

ad(41058, "nb", "Renholdsoperatør", "Blankpuss Eiendomsservice", "Bodø", "Nordland",
   form="pastecv", layout="tekst", ld=None, published=12, deadline=None, deadline_text="Fortløpende",
   type="full-time", contract="permanent", extent="Heltid, men deltid kan avtales",
   seniority="entry", years=None,
   must=["førerkort klasse B", "snakker norsk eller engelsk"],
   nice=["fagbrev i renhold", "erfaring fra hotell eller sykehus"],
   contact=("Omar Lillevikås", "driftsleder", "68 05 31 08", None),
   intro=["Blankpuss vasker kontorer, trapper og to svømmehaller i Bodø. Vi er 34 ansatte fra 12 land."],
   sections=[
       ("Arbeidsoppgaver", ["daglig renhold av kontorbygg", "periodisk gulvvask og boning", "bestilling av rengjøringsmidler"]),
       ("Krav", ["førerkort klasse B, du kjører firmabil mellom byggene", "du snakker norsk eller engelsk", "nøyaktig og til å stole på med nøkler"]),
       ("Ikke et krav, men en fordel", ["fagbrev i renhold", "erfaring fra hotell eller sykehus"]),
       ("Arbeidstid", "Mandag til fredag fra kl. 05.30 til 13.00."),
   ],
   outro=["Vi ringer aktuelle søkere etter hvert som søknadene kommer inn."])

ad(41064, "nb", "Rørlegger", "Halvorsby Rør & Varme", "Haugesund", "Rogaland",
   form="email", layout="prosa", ld=None, published=4, deadline=14,
   type="full-time", contract="permanent", extent="Heltid, dagtid",
   seniority="mid", years=2,
   must=["fagbrev som rørlegger", "førerkort klasse B", "to års praksis etter fagbrevet"],
   nice=["våtromssertifikat", "erfaring med varmepumper"],
   contact=("Kjetil Halvorsby", "daglig leder", "68 05 40 66", "jobb@halvorsby-ror.example"),
   intro=["Vi er åtte rørleggere, to lærlinger og en hund på verkstedet. Mest rehabilitering av bad og fyrrom i eldre hus, litt nybygg."],
   sections=[
       (None, "Du har fagbrev som rørlegger og førerkort klasse B, og gjerne minst to års praksis etter fagbrevet. Du planlegger dagen din selv, "
              "holder det ryddig hos kunden og fører timer samme dag, ikke fredag klokka tre."),
       (None, "Har du i tillegg våtromssertifikat eller erfaring med varmepumper, blir vi ekstra glade. Mangler du det, spanderer vi kurset."),
       ("Hva vi kan by på", "Egen servicebil, timelønn over tariff etter dyktighet, og ingen helgevakter mellom jul og nyttår."),
   ],
   outro=["Send noen ord om deg selv og en CV på e-post. Ring gjerne først, Kjetil tar telefonen når han ikke ligger under en vask."])

ad(41077, "nb", "Regnskapsfører", "Halvtime & Krone Regnskap", "Sandefjord", "Vestfold",
   form="iframe", layout="side", ld="html", published=5, deadline=16,
   type="full-time", contract="permanent", extent="100 % fast",
   seniority="mid", years=3,
   must=["bachelor i regnskap eller økonomi", "tre års erfaring fra regnskapsbyrå", "lønnskjøring"],
   nice=["statsautorisert regnskapsfører", "erfaring med landbruksregnskap"],
   contact=("Hege Stubberudmo", "fagansvarlig", "68 05 52 91", "hege@halvtimeogkrone.example"),
   intro=["Kundene våre er bakerier, rørleggere, to museer og en alpakkagård. Du får en portefølje på rundt 35 kunder og bestemmer selv hvilken ende du begynner i."],
   sections=[
       ("Ansvarsområder", ["Løpende bokføring og avstemming", "Lønnskjøring og a-melding", "Årsoppgjør og skattemelding for små selskaper",
                           "Rådgivning når kunden lurer på om det lønner seg"]),
       ("Hva vi ser etter", ["Bachelor i regnskap eller økonomi", "Minst tre års erfaring fra regnskapsbyrå", "Du kan forklare tall til folk som ikke liker tall"]),
       ("Vi blir ekstra glade hvis du er eller har", ["Statsautorisert regnskapsfører, eller på vei til å bli det", "Erfaring med landbruksregnskap"]),
       ("Betingelser", ["Konkurransedyktig lønn og kvartalsvis bonus", "Fleksitid og to dager hjemmekontor i uka utenom årsoppgjøret"]),
   ],
   outro=[])

ad(41083, "nb", "Kokk", "Sjøbua Kjelvika", "Ålesund", "Møre og Romsdal",
   form="phonecode", layout="klassisk", ld=None, published=8, deadline=10,
   type="full-time", contract="permanent", extent="Heltid, kveld og helg i turnus",
   seniority="mid", years=2,
   must=["fagbrev som kokk", "to års erfaring fra à la carte-kjøkken", "næringsmiddelhygiene"],
   nice=["fisk og skalldyr", "erfaring med menyplanlegging"],
   contact=("Ida Vassendrud", "kjøkkensjef", "68 05 60 13", None),
   intro=["Sjøbua har 70 plasser, utsikt mot innseilingen og en meny som skrives om når fiskebåten har vært innom."],
   sections=[
       ("Arbeidsoppgaver", ["Ansvar for varmtparti på kveldstid", "Mottak og kontroll av råvarer", "Opplæring av lærling", "Internkontroll og næringsmiddelhygiene"]),
       ("Vi søker deg som", ["har fagbrev som kokk", "har minst to års erfaring fra à la carte-kjøkken", "kan snakke rolig når bongene står i kø"]),
       ("Gjerne også", ["trygg på fisk og skalldyr", "erfaring med menyplanlegging"]),
       ("Du får", ["Tarifflønn og tips", "To sammenhengende fridager hver uke", "Personalmat som ikke er rester"]),
   ],
   outro=["Oppstart etter avtale. Vi hjelper med å skaffe hybel om du kommer langveisfra."])

ad(41096, "nb", "Grafisk designer", "Studio Kveldsgul", "Bergen", "Vestland",
   form="newtab", layout="korporat", ld="full", published=7, deadline=22,
   type="full-time", contract="permanent", extent="100 %",
   seniority="mid", years=3,
   must=["portefølje med arbeider for både trykk og skjerm", "typografi", "flytende norsk"],
   nice=["animasjon", "illustrasjon"],
   contact=("Nora Fjellbirkeland", "kreativ leder", None, "nora@kveldsgul.example"),
   intro=["Vi er ni personer i en gammel seilmakerbod på Nøstet. Kundene er forlag, festivaler, et par kommuner og en produsent av ullsokker."],
   sections=[
       ("Hverdagen din", "Du tegner visuelle profiler, bokomslag og nettsider fra første skisse til ferdig fil, og presenterer dem selv for kunden."),
       ("Din bakgrunn", ["Minst tre års erfaring som designer", "Portefølje med arbeider for både trykk og skjerm", "Sterk på typografi", "Flytende norsk, skriftlig og muntlig"]),
       ("Bonus", ["Animasjon", "Illustrasjon", "Du har laget noe rart ingen ba om"]),
       ("Dette byr vi på", ["Fire dagers uke i juli", "Eget budsjett for kurs og bøker", "Kontorplass ved vinduet"]),
   ],
   outro=["Send med lenke til porteføljen. Uten den kan vi ikke vurdere deg."])

ad(41102, "nb", "Systemutvikler (Kotlin)", "Tallgrøt AS", "Oslo", "Oslo",
   form="locked", form_lang="en", layout="kort", ld="full", published=1, deadline=25,
   type="full-time", contract="permanent", extent="Heltid", workplace="hybrid",
   seniority="mid", years=3,
   must=["Kotlin eller Java", "SQL", "Git"],
   nice=["Kubernetes", "hendelsesdrevet arkitektur"],
   contact=("Amund Røsslyngmo", "teknisk leder", None, "amund@tallgrot.example"),
   intro=["Tallgrøt lager systemet som gjør at 900 borettslag slipper å sende ut giro på papir. Vi er 26 utviklere fordelt på fire team."],
   sections=[
       ("Hva du skal jobbe med", ["Tjenester som håndterer to millioner fakturaer i måneden", "Integrasjoner mot banker og regnskapssystemer",
                                  "Kodegjennomgang og parprogrammering"]),
       ("Du kan", ["Kotlin eller Java, og du har brukt det i minst 3 år", "SQL, også når spørringen blir stygg", "Git og automatiske tester"]),
       ("Kjekt å kunne", ["Kubernetes", "Hendelsesdrevet arkitektur"]),
       ("Praktisk", "Kontoret ligger på Tøyen. De fleste er der to–tre dager i uka. Lønnsspenn 720 000–890 000 kroner."),
   ],
   outro=["Arbeidsspråket er norsk, men søknadsskjemaet er på engelsk fordi vi deler det med søsterselskapet vårt."])

ad(41115, "nb", "Frontendutvikler", "Pikselverket Nidelv", "Trondheim", "Trøndelag",
   form="shadow", layout="faner", ld=None, published=3, deadline=15,
   type="full-time", contract="permanent", extent="100 %", workplace="hybrid",
   seniority="mid", years=2,
   must=["TypeScript", "React", "universell utforming"],
   nice=["designsystemer", "automatiserte tester"],
   contact=("Sivert Kløfthaugen", "teamleder", "68 05 11 74", None),
   intro=["Vi lager selvbetjening for sykehus og fylkeskommuner. Når løsningene våre er vanskelige å bruke, får noen ikke time hos legen."],
   sections=[
       ("Om jobben", ["Du bygger skjemaer og timebestilling som tåler dårlig nett", "Du sitter i team med to designere og fire utviklere", "Du er med på brukertester annenhver uke"]),
       ("Kvalifikasjoner", ["To års erfaring med TypeScript og React", "God forståelse av universell utforming (WCAG)", "Du skriver norsk godt nok til å skrive tekst i et skjema"]),
       ("En fordel om du har", ["Arbeidet med designsystemer", "Skrevet automatiserte tester for grensesnitt"]),
       ("Praktisk", "Heltid, kontor ved Nidelva og mulighet for hjemmekontor inntil tre dager i uka."),
   ],
   outro=[])

ad(41121, "nb", "Barnehagelærer (vikariat)", "Huldrelia friluftsbarnehage", "Kongsberg", "Buskerud",
   form="dates", layout="trekk", ld=None, published=10, deadline=9,
   type="full-time", contract="temporary", extent="100 % vikariat til 31. juli",
   seniority=None, years=None,
   must=["godkjent barnehagelærerutdanning", "gode norskkunnskaper"],
   nice=["livredningskurs", "erfaring med de yngste barna"],
   contact=("Marte Elvebakkhaug", "styrer", "68 05 83 02", "styrer@huldrelia.example"),
   intro=["36 barn, to lavvoer, en geit som heter Statsråden. Vi er ute minst fire timer hver dag, også i februar."],
   sections=[
       ("Hva går jobben ut på?", ["Pedagogisk ansvar for en gruppe på 12 barn mellom tre og fem år", "Planlegging og dokumentasjon", "Foreldresamtaler høst og vår"]),
       ("Hvem ser vi etter?", ["Du har godkjent barnehagelærerutdanning", "Du har gode norskkunnskaper", "Du har klær til all slags vær, og humør til det samme"]),
       ("Hva er en fordel?", ["Livredningskurs", "Erfaring med de yngste barna"]),
       ("Hva tilbyr vi?", "Lønn etter tariff, turtøy og fri mellom jul og nyttår."),
   ],
   outro=["Politiattest av ny dato må vises før oppstart."])

ad(41134, "nb", "Elektriker gruppe L", "Gnistregn Elektro", "Mo i Rana", "Nordland",
   form="screening", layout="side", ld=None, published=2, deadline=13,
   type="full-time", contract="permanent", extent="100 % fast",
   seniority="mid", years=2,
   must=["fagbrev som elektriker gruppe L", "førerkort klasse B", "to års erfaring"],
   nice=["erfaring fra industri", "solcelleanlegg"],
   contact=("Trine Storforsli", "installatør", "68 05 27 55", None),
   intro=["Industriparken går døgnet rundt, og det gjør av og til vi også. Vi er 22 montører som deler på service, nybygg og vedlikehold for smelteverkene."],
   sections=[
       ("Dine oppgaver", ["Installasjon og feilsøking i industri og næringsbygg", "Dokumentasjon og sluttkontroll", "Vakt hver sjette uke etter avtale"]),
       ("Krav", ["Fagbrev som elektriker gruppe L", "Førerkort klasse B", "Minst to års erfaring etter læretiden"]),
       ("Ønsket erfaring", ["Erfaring fra industri", "Prosjektering eller montering av solcelleanlegg"]),
       ("Goder", ["Servicebil med hjemmeparkering", "Årslønn fra 560 000 kroner pluss vakttillegg", "Hytte på Helgelandskysten til utlån"]),
   ],
   outro=[],
   questions=[
       dict(name="fagbrev", key="question_yesno", kind="radio", req=True, src="cv",
            label="Har du bestått fagprøve som elektriker gruppe L?",
            opts=[("ja", "Ja"), ("nei", "Nei"), ("snart", "Skal opp til prøven i år")]),
       dict(name="forerkort_b", key="drivers_license", kind="radio", req=True, src="cv",
            label="Har du førerkort klasse B?", opts=[("ja", "Ja"), ("nei", "Nei")]),
       dict(name="vaktordning", key="question_choice", kind="radio", req=True, src="person", ask=True,
            label="Kan du gå inn i vaktordningen hver sjette uke?",
            opts=[("ja", "Ja, fra første dag"), ("senere", "Ja, men ikke det første halvåret"), ("nei", "Nei")]),
       dict(name="omrader", key="skills", kind="checkbox", req=False, src="cv",
            label="Hva har du jobbet mest med?",
            opts=[("bolig", "Bolig"), ("naering", "Næringsbygg"), ("industri", "Industri og prosess"), ("skip", "Skip og offshore"),
                  ("sol", "Solceller"), ("tele", "Svakstrøm og nettverk")]),
   ])

ad(41140, "nb", "Sjåfør klasse CE", "Tungvekt Transport", "Elverum", "Innlandet",
   form="dates", layout="tekst", ld=None, published=6, deadline=None, deadline_text="Snarest",
   type="full-time", contract="permanent", extent="Heltid, hjemme hver kveld",
   seniority="entry", years=1,
   must=["førerkort klasse CE", "yrkessjåførkompetanse", "sjåførkort til digital fartsskriver", "ett års erfaring"],
   nice=["ADR-bevis", "kjøring med tømmerkran"],
   contact=("Asbjørn Nordskogås", "transportleder", "68 05 09 33", "transport@tungvekt.example"),
   intro=["Vi kjører trelast fra sagbruk i Østerdalen til byggevarehus på Østlandet. Du får fast bil, og ingen andre rører setet ditt."],
   sections=[
       ("Du trenger", ["førerkort klasse CE", "yrkessjåførkompetanse (YSK) for gods", "sjåførkort til digital fartsskriver", "minst ett års erfaring med vogntog, også på vinterføre"]),
       ("Det teller positivt med", ["ADR-bevis", "kjøring med tømmerkran"]),
       ("Lønn", "Timelønn etter tariff, betalt pause og matpenger."),
   ],
   outro=["Politiattest er ikke nødvendig, men vi ber om å få se gyldig førerkort på intervju."])

ad(41153, "nb", "Prosjektleder bygg", "Murstein & Plan Entreprenør", "Stavanger", "Rogaland",
   form="review", layout="korporat", ld="graph", published=11, deadline=17,
   type="full-time", contract="permanent", extent="100 % fast",
   seniority="senior", years=5,
   must=["ingeniør- eller fagskoleutdanning innen bygg", "fem års erfaring fra byggeprosjekter", "økonomistyring"],
   nice=["totalentrepriser", "BIM"],
   contact=("Geir Risabergsli", "avdelingsleder prosjekt", "68 05 71 48", "geir.risabergsli@mursteinogplan.example"),
   intro=["Skoler, svømmehaller og omsorgsboliger: vi bygger det folk faktisk trenger. Porteføljen vår de neste tre årene er på 1,4 milliarder kroner."],
   sections=[
       ("Rollen", "Som prosjektleder har du totalansvaret for ett til to prosjekter i størrelsesorden 60–200 millioner, fra kontrakt til overlevering."),
       ("Ansvar", ["Framdrift, kvalitet, HMS og økonomistyring", "Kontakt med byggherre og kommune", "Ledelse av anleggsleder og prosjekteringsgruppe"]),
       ("Utdanning og erfaring", ["Ingeniør- eller fagskoleutdanning innen bygg", "Minst fem års erfaring fra byggeprosjekter, hvorav to som leder"]),
       ("Ønskede kvalifikasjoner", ["Du har gjennomført totalentrepriser", "Du er vant til å bruke BIM på byggeplassen"]),
       ("Vi tilbyr", ["Fastlønn, overskuddsdeling og bilordning", "Et fagmiljø med 14 prosjektledere"]),
   ],
   outro=[])

ad(41166, "nb", "Vernepleier 80 %", "Lauvnes kommune, bolig og aktivitet", "Harstad", "Troms",
   form="account", layout="offentlig", ld="full", published=13, deadline=8,
   type="part-time", contract="permanent", extent="80 % fast, turnus",
   seniority=None, years=None,
   must=["norsk autorisasjon som vernepleier", "førerkort klasse B"],
   nice=["erfaring med målrettet miljøarbeid", "kjennskap til helse- og omsorgstjenesteloven kapittel 9"],
   contact=("Linn Trondenesvåg", "enhetsleder", "68 05 90 27", None),
   intro=["Enheten gir tjenester til 11 voksne med utviklingshemming som bor i egne leiligheter. Målet er at de skal bestemme mest mulig selv."],
   sections=[
       ("Arbeidsoppgaver", ["Miljøterapeutisk arbeid og oppfølging av tiltaksplaner", "Primærkontakt for én til to beboere", "Legemiddelhåndtering",
                            "Samarbeid med pårørende, verger og dagsenter"]),
       ("Kvalifikasjonskrav", ["Bachelorgrad og norsk autorisasjon som vernepleier", "Førerkort klasse B"]),
       ("Ønskede kvalifikasjoner", ["Erfaring med målrettet miljøarbeid", "Kjennskap til helse- og omsorgstjenesteloven kapittel 9"]),
       ("Personlig egnethet", "Vi vektlegger at du er trygg i deg selv og ser muligheter der andre ser rutiner."),
   ],
   outro=["Kommunen fører offentlig søkerliste. Vil du unntas fra listen, må du begrunne det i søknaden.",
          "Søknad sendes elektronisk. Du må opprette en bruker i søkerportalen."])

ad(41172, "nb", "HR-rådgiver", "Fellesnevner Konsern", "Lillestrøm", "Akershus",
   form="wizard", layout="side", ld="full", published=4, deadline=19,
   type="full-time", contract="permanent", extent="100 %", workplace="hybrid",
   seniority="mid", years=3,
   must=["bachelor innen HR, organisasjon eller ledelse", "3–5 års erfaring med personalarbeid", "arbeidsmiljøloven"],
   nice=["lønnsforhandlinger", "dataanalyse i regneark"],
   contact=("Yasmin Bråtelund", "HR-sjef", "68 05 35 19", "yasmin.bratelund@fellesnevner.example"),
   intro=["Fellesnevner eier sju selskaper som lager alt fra ventilasjonsanlegg til skolemelk. De har til sammen 1 100 ansatte og én felles HR-avdeling på seks."],
   sections=[
       ("Oppgavene", ["Rådgivning til ledere i personalsaker", "Rekruttering fra behovsanalyse til kontrakt", "Oppfølging av sykefravær", "Utvikling av onboarding"]),
       ("For å lykkes må du ha", ["Bachelor innen HR, organisasjon eller ledelse", "3–5 års erfaring med personalarbeid", "God kjennskap til arbeidsmiljøloven"]),
       ("Ekstra bra er det om du kan", ["Lønnsforhandlinger med tillitsvalgte", "Dataanalyse i regneark"]),
       ("Hos oss får du", ["Lønn mellom 610 000 og 690 000 kroner", "Hybridkontor", "Bedriftshelsetjeneste og treningsrom i kjelleren"]),
   ],
   outro=[])

ad(41188, "nb", "Kunderådgiver skadeforsikring", "Paraply & Søn Forsikring", "Gjøvik", "Innlandet",
   form="combobox", layout="klassisk", ld="escaped", published=5, deadline=12,
   type="full-time", contract="permanent", extent="100 %",
   seniority="entry", years=None,
   must=["fullført videregående skole", "god norsk, skriftlig og muntlig", "trives med å snakke i telefon"],
   nice=["autorisasjon i skadeforsikring", "erfaring fra salg eller kundesenter"],
   contact=("Magne Hunnselvli", "teamleder", "68 05 66 82", None),
   intro=["Når kjelleren flommer over, er det oss folk ringer. Vi søker to nye rådgivere til kundesenteret på Gjøvik."],
   sections=[
       ("Hva du skal gjøre", ["Svare kunder på telefon, chat og e-post", "Gi råd om forsikring for hus, bil og hytte", "Registrere skader og hjelpe kunden videre"]),
       ("Vi ønsker oss en person som", ["har fullført videregående skole", "har god norsk, skriftlig og muntlig", "trives med å snakke i telefon store deler av dagen"]),
       ("Det trekker opp om du har", ["autorisasjon i skadeforsikring (vi betaler den om du mangler den)", "erfaring fra salg eller kundesenter"]),
       ("Betingelser", ["Startlønn 465 000 kroner", "Seks ukers opplæring", "Personalforsikring med gode rabatter"]),
   ],
   outro=["Oppstart i puljer den første mandagen i mars og i april."])

ad(41195, "nb", "Frisør", "Salong Krøllete", "Molde", "Møre og Romsdal",
   form="modal", layout="prosa", ld=None, published=9, deadline=None, deadline_text="Fortløpende vurdering",
   type="part-time", contract="permanent", extent="60–100 % etter ønske",
   seniority="mid", years=None,
   must=["svennebrev som frisør", "farging"],
   nice=["barbering", "brudeoppsett"],
   contact=("Ronja Haukebøen", "salongeier", "68 05 18 44", None),
   intro=["Fem stoler, god kaffe og kunder som har gått hit siden 1994. Nå har vi en ledig stol."],
   sections=[
       (None, "Vi trenger deg som har svennebrev som frisør og er trygg på klipp og farging. Vi har ingen salgsmål på hårprodukter og ingen fast sminkeregel, "
              "men vi har en regel om at ingen kunde går herfra misfornøyd uten at vi vet om det."),
       (None, "Kan du barbering eller brudeoppsett, fyller vi timeboka di raskt. Du får fastlønn og provisjon, og du velger selv om du vil jobbe tre, fire eller fem dager i uka."),
   ],
   outro=["Stikk gjerne innom og si hei, eller trykk på knappen under."])

ad(41207, "nb", "Bussjåfør", "Polarruta Buss", "Tromsø", "Troms",
   form="combobox", layout="offentlig", ld=None, published=7, deadline=21,
   type="full-time", contract="permanent", extent="Hel- og deltid, delt dagsverk forekommer",
   seniority=None, years=None,
   must=["førerkort klasse D", "yrkessjåførkompetanse for persontransport", "norsk på nivå B1"],
   nice=["kjøreseddel", "erfaring med vinterkjøring"],
   contact=("Stein Kvaløyvågen", "driftssjef", "68 05 44 61", "sjafor@polarruta.example"),
   intro=["Vi kjører 23 linjer på Tromsøya, Kvaløya og fastlandet, gjennom mørketid, midnattssol og rushtida på Stakkevollan."],
   sections=[
       ("Stillingens innhold", ["Rutekjøring med by- og regionbuss", "Billettsalg og hjelp til passasjerer", "Daglig kontroll av bussen"]),
       ("Formelle krav", ["Førerkort klasse D", "Yrkessjåførkompetanse for persontransport", "Norsk på nivå B1 eller bedre"]),
       ("Fordel, men ikke krav", ["Gyldig kjøreseddel (vi hjelper deg å søke)", "Erfaring med vinterkjøring"]),
       ("Lønn", "Etter bussbransjeavtalen. Ansiennitet fra andre selskaper godskrives."),
   ],
   outro=["Det er mangel på sjåfører, og kvalifiserte søkere blir innkalt til prøvekjøring underveis."])

ad(41213, "nn", "Tømrar", "Stavspranget Tømrarverkstad", "Voss", "Vestland",
   form="email", layout="tekst", ld=None, published=14, deadline=5,
   type="full-time", contract="permanent", extent="Heiltid",
   seniority="mid", years=None,
   must=["fagbrev som tømrar", "førarkort klasse B"],
   nice=["lafting", "restaurering av gamle hus"],
   contact=("Olav Skjervheimsli", "dagleg leiar", "68 05 57 70", "olav@stavspranget.example"),
   intro=["Vi set i stand stabbur, løer og våningshus frå før 1900. Det går seint, og det er meininga."],
   sections=[
       ("Arbeidet", "Du reparerer råteskadde stokkar, byggjer opp att tak og lagar vindauge i verkstaden når det regnar. Det regnar ofte."),
       ("Du må ha", ["fagbrev som tømrar", "førarkort klasse B"]),
       ("Det er fint om du kan noko om", ["lafting", "restaurering av gamle hus", "handverktøy som ikkje har batteri"]),
       ("Løn", "Etter avtale. Vi betaler reisetid og har fri kvar fredag klokka tolv."),
   ],
   outro=["Send ein kort søknad på e-post, gjerne med bilete av noko du har laga."])

ad(41226, "nb", "Driftstekniker IT", "Oppetid Sør", "Kristiansand", "Agder",
   form="partner", layout="klassisk", ld="list", published=3, deadline=24,
   type="full-time", contract="permanent", extent="100 %, vakt hver femte uke",
   seniority="mid", years=2,
   must=["fagbrev i IKT-drift", "Linux", "nettverk"],
   nice=["skripting i Python eller Bash", "erfaring med overvåking av servere"],
   contact=("Jarle Flekkerøyholm", "driftsleder", None, "jarle@oppetidsor.example"),
   intro=["Vi drifter servere og nettverk for 80 bedrifter mellom Mandal og Risør. Når alt virker, merker ingen at vi finnes."],
   sections=[
       ("Arbeidsoppgaver", ["Drift og oppdatering av servere", "Feilsøking i nettverk hos kunder", "Dokumentasjon som andre faktisk kan bruke"]),
       ("Ditt utgangspunkt", ["Fagbrev i IKT-drift eller tilsvarende utdanning", "Minst to års erfaring med drift av Linux", "God forståelse av nettverk (rutere, brannmur, DNS)"]),
       ("Gode tilleggskunnskaper", ["Skripting i Python eller Bash", "Erfaring med overvåking av servere"]),
       ("Vi gir deg", ["Vakttillegg og avspasering", "Sertifiseringer på arbeidstid", "Ny laptop du velger selv"]),
   ],
   outro=["Søknader tas imot på rekrutteringssidene våre."])

ad(41231, "nb", "Dataanalytiker", "Innsikt & Omtanke", "Oslo", "Oslo",
   form="cvfirst", layout="korporat", ld="multi", published=2, deadline=27,
   type="full-time", contract="permanent", extent="100 %", workplace="hybrid", place_note="Oslo eller Lillehammer, delvis hjemmekontor",
   seniority="mid", years=2,
   must=["SQL", "Python eller R", "datavisualisering"],
   nice=["erfaring med helsedata", "master i statistikk"],
   contact=("Astrid Ullernbråten", "analysesjef", "68 05 08 95", "astrid@innsiktogomtanke.example"),
   intro=["Hvor lenge venter folk på time hos psykolog, og hvorfor er det forskjell på bydelene? Vi hjelper kommuner og sykehus å finne svar i egne tall."],
   sections=[
       ("Om rollen", "Du henter, renser og analyserer data, og du presenterer funnene for folk som skal ta beslutninger samme uke."),
       ("Hva du bør kunne", ["SQL og enten Python eller R, med minst to års erfaring fra arbeid", "Datavisualisering som ikke trenger bruksanvisning", "Personvern i praksis"]),
       ("Ikke nødvendig, men nyttig", ["Erfaring med helsedata", "Master i statistikk, økonomi eller samfunnsfag"]),
       ("Vi byr på", ["Lønn 650 000–760 000 kroner", "Hjemmekontor inntil tre dager i uka", "Fagdag den siste fredagen i måneden"]),
   ],
   outro=[])

ad(41249, "nb", "Økonomiansvarlig 80 %", "Havregrynet Mølle", "Larvik", "Vestfold",
   form="iframe", layout="prosa", ld=None, published=8, deadline=15,
   type="part-time", contract="permanent", extent="80 %, med mulighet for 100 %",
   seniority="senior", years=5,
   must=["høyere økonomisk utdanning", "fem års erfaring", "årsoppgjør"],
   nice=["erfaring fra produksjonsbedrift", "eksport"],
   contact=("Ellen Farriskog", "daglig leder", "68 05 62 39", "ellen@havregrynet.example"),
   intro=["Mølla har malt korn siden 1921 og har i dag 28 ansatte. Den forrige økonomiansvarlige var her i 31 år. Vi krever ikke det samme av deg."],
   sections=[
       (None, "Du får ansvar for regnskap, budsjett, likviditet og rapportering til styret, og du er den som eier årsoppgjøret sammen med revisor. "
              "Lønn og fakturering har du hjelp til fra en medarbeider i halv stilling."),
       (None, "Vi tror du har høyere økonomisk utdanning og minst fem års erfaring med hele regnskapet i en bedrift, helst en som lager noe man kan ta på. "
              "Erfaring fra produksjonsbedrift veier tungt, og det er en fordel om du har vært borti eksport til Sverige og Danmark."),
       ("Vi kan friste med", "Fleksibel arbeidstid, pensjon med åtte prosent innskudd og så mye havregrøt du orker."),
   ],
   outro=["Skjemaet ligger nederst på denne siden."])

ad(41254, "nb", "Resepsjonist, vintersesong", "Hotell Snøfokktunet", "Lillehammer", "Innlandet",
   form="stepchat", layout="kort", ld=None, published=1, deadline=6,
   type="full-time", contract="seasonal", extent="Heltid fra januar til og med påske",
   seniority="entry", years=None,
   must=["engelsk og norsk, svensk eller dansk", "serviceinnstilt"],
   nice=["tysk", "erfaring med bookingsystem"],
   contact=("Jonas Mesnalihaug", "resepsjonssjef", None, "jobb@snofokktunet.example"),
   intro=["84 rom, en peis og en stadig voksende haug med gjenglemte votter. Vi trenger to personer i resepsjonen denne vinteren."],
   sections=[
       ("En vanlig vakt", ["Inn- og utsjekk", "Svare på e-post og telefon", "Fortelle hvor skibussen går, omtrent 40 ganger"]),
       ("Du er", ["serviceinnstilt og smiler også til gjester som mangler reservasjon", "god i engelsk og norsk, svensk eller dansk"]),
       ("Lurt å ha med", ["Du snakker tysk", "Du har erfaring med bookingsystem"]),
       ("Vi ordner", ["Rom i personalboligen for 2 900 kroner i måneden", "Sesongkort i alpinbakken"]),
   ],
   outro=["Du svarer på noen korte spørsmål, det tar rundt tre minutter."])

ad(41268, "nb", "Kjøkkenassistent", "Spiseriet Tørrfisk & Tjære", "Svolvær", "Nordland",
   form="pastecv", layout="klassisk", ld=None, published=5, deadline=None, deadline_text="Snarest mulig",
   type="full-time", contract="temporary", extent="Heltid fram til 30. september",
   seniority="entry", years=None,
   must=["tåler et høyt tempo", "norsk eller engelsk"],
   nice=["kurs i næringsmiddelhygiene", "erfaring fra storkjøkken"],
   contact=("Vetle Kabelvågnes", "kjøkkensjef", "68 05 39 12", None),
   intro=["Midt på kaia, 110 plasser og skoleklasser på torsdager. Vi trenger ekstra hender på kjøkkenet."],
   sections=[
       ("Oppgaver", ["Forberede grønnsaker og sauser", "Oppvask og renhold", "Ta imot varer"]),
       ("Vi krever ikke mye, men dette", ["Du tåler et høyt tempo", "Du kan norsk eller engelsk", "Du møter når du skal"]),
       ("Fint om du har", ["Kurs i næringsmiddelhygiene", "Erfaring fra storkjøkken"]),
   ],
   outro=["Ingen krav om utdanning. Vi lærer deg opp."])

ad(41273, "nb", "Fysioterapeut", "Klinikk Stødig", "Skien", "Telemark",
   form="partner", layout="side", ld="full", published=6, deadline=18,
   type="full-time", contract="permanent", extent="100 %, 50 % driftstilskudd og 50 % privat",
   seniority=None, years=None,
   must=["norsk autorisasjon som fysioterapeut", "gjennomført turnustjeneste"],
   nice=["manuellterapi", "erfaring med idrettsskader"],
   contact=("Kari-Mette Gjerpenås", "klinikkleder", "68 05 20 68", "klinikk@stodig.example"),
   intro=["Klinikken har sju behandlere, en stor treningssal og et samarbeid med to håndballag som stadig skader de samme knærne."],
   sections=[
       ("Arbeidsoppgaver", ["Undersøkelse og behandling av muskel- og skjelettplager", "Gruppetrening for eldre", "Journalføring og samarbeid med fastleger"]),
       ("Krav til deg", ["Norsk autorisasjon som fysioterapeut", "Gjennomført turnustjeneste", "Du snakker et skandinavisk språk"]),
       ("Vi verdsetter", ["Videreutdanning i manuellterapi", "Erfaring med idrettsskader"]),
       ("Økonomi", "Provisjonsbasert lønn med garantert minstelønn det første året."),
   ],
   outro=["Du blir sendt videre til søknadsportalen vår når du trykker på knappen."])

ad(41285, "nb", "Vekter", "Nattugla Vakthold", "Gardermoen", "Akershus",
   form="humancheck", layout="kort", ld=None, published=4, deadline=9,
   type="full-time", contract="permanent", extent="Heltid, turnus",
   seniority="entry", years=None,
   must=["godkjent vekterkurs", "plettfri vandel", "førerkort klasse B"],
   nice=["erfaring fra flyplass", "brannvernkurs"],
   contact=None,
   intro=["Vi passer på hangarer, parkeringshus og hoteller rundt flyplassen. Det meste av tiden skjer det ingenting, og da har du gjort jobben riktig."],
   sections=[
       ("Oppgavene dine", ["Runder til fots og med bil", "Adgangskontroll", "Rapportskriving etter hendelser"]),
       ("Må ha", ["Godkjent vekterkurs (trinn 1 og 2)", "Plettfri vandel", "Førerkort klasse B", "Norsk som du kan skrive rapporter på"]),
       ("Bør ha", ["Erfaring fra flyplass", "Brannvernkurs"]),
       ("Dette får du", ["Timelønn etter vekteroverenskomsten", "Uniform og vask av den"]),
   ],
   outro=["Du må samtykke til bakgrunnssjekk før ansettelse."])

ad(41292, "nb", "Markedskoordinator", "Eplehagen Most & Brygg", "Fredrikstad", "Østfold",
   form="dropzone", layout="trekk", ld="html", published=3, deadline=20,
   type="full-time", contract="permanent", extent="100 %",
   seniority="mid", years=2,
   must=["bachelor i markedsføring eller kommunikasjon", "erfaring med sosiale medier", "to års erfaring"],
   nice=["videoredigering", "erfaring fra matbransjen"],
   contact=("Peder Kråkerøysund", "markedssjef", None, "peder@eplehagen.example"),
   intro=["I fjor presset vi 410 tonn epler. I år vil vi at flere skal vite om det."],
   sections=[
       ("Hva skal du gjøre?", ["Lage innhold til nettside, nyhetsbrev og sosiale medier", "Planlegge smakinger og messer", "Holde orden på budsjett og byråer"]),
       ("Hva må du kunne?", ["Bachelor i markedsføring eller kommunikasjon", "Minst to års erfaring fra tilsvarende arbeid", "Erfaring med sosiale medier for en bedrift, ikke bare for hunden din"]),
       ("Hva er et pluss?", ["Videoredigering", "Erfaring fra matbransjen"]),
       ("Hva får du?", "Lønn 520 000–580 000 kroner, eplemost på kontoret og sommerfest i hagen."),
   ],
   outro=["Legg ved en tekst eller et bilde du er stolt av."])

ad(41306, "nb", "Avdelingsleder sko og tekstil", "Sportsloftet Skare", "Arendal", "Agder",
   form="review", layout="tekst", ld=None, published=10, deadline=11,
   type="full-time", contract="permanent", extent="100 %",
   seniority="lead", years=2,
   must=["to års ledererfaring fra butikk", "budsjettansvar"],
   nice=["varepresentasjon", "interesse for friluftsliv"],
   contact=("Henning Tromøyvik", "varehussjef", "68 05 73 26", None),
   intro=["Du får ansvar for en avdeling med ni ansatte og butikkens største utvalg av joggesko."],
   sections=[
       ("Hovedoppgaver", ["bemanningsplan og opplæring", "salg og kundeservice på gulvet", "kampanjer og varebestilling"]),
       ("Vi ser etter deg med", ["minst to års ledererfaring fra butikk", "erfaring med budsjettansvar", "lyst til å stå på gulvet, ikke bare på bakrommet"]),
       ("Fordel", ["teft for varepresentasjon", "interesse for friluftsliv"]),
       ("Lønn og goder", "Fastlønn, bonus på avdelingens resultat og 40 prosent personalrabatt."),
   ],
   outro=[])

ad(41319, "nb", "Driftstekniker havbruk", "Skjellvær Havbruk", "Frøya", "Trøndelag",
   form="phonecode", layout="side", ld="sparse", published=7, deadline=14,
   type="full-time", contract="permanent", extent="Rotasjon 8 dager på, 6 dager av",
   seniority="entry", years=None,
   must=["fagbrev i akvakultur eller erfaring fra sjøen", "båtførerbevis", "kranførerbevis G8"],
   nice=["kurs i varme arbeider", "mekanisk erfaring"],
   contact=("Roar Titranvik", "lokalitetsleder", "68 05 88 50", "drift@skjellvaer.example"),
   intro=["Lokaliteten ligger 20 minutter med båt fra Titran. På klare dager ser du Halten fyr. På andre dager ser du ingenting."],
   sections=[
       ("Hverdagen", ["Fôring og helsekontroll av fisk", "Vedlikehold av merder, båter og utstyr", "Registrering av lus og miljødata"]),
       ("Dette må være på plass", ["Fagbrev i akvakultur eller erfaring fra sjøen", "Båtførerbevis", "Kranførerbevis G8", "Du svømmer godt"]),
       ("Dette er et pluss", ["Kurs i varme arbeider", "Mekanisk erfaring"]),
       ("Betingelser", ["Tilleggsbetaling for helg", "Kost og losji på flåten", "Dekning av reise fra fastlandet"]),
   ],
   outro=["Vi har kolleger fra seks land. Oppgi telefonnummer med riktig landkode."])

ad(41327, "nb", "Butikksjef", "Nærkroken Dagligvare", "Tønsberg", "Vestfold",
   form="onepage", layout="klassisk", ld="full", published=2, deadline=16,
   type="full-time", contract="permanent", extent="100 % fast",
   seniority="lead", years=3,
   must=["tre års erfaring fra dagligvare", "personalansvar", "varebestilling og svinnkontroll"],
   nice=["fagbrev i salgsfaget", "erfaring med ferskvare"],
   contact=("Synnøve Slagentangen", "distriktssjef", "68 05 47 03", "synnove@naerkroken.example"),
   intro=["Butikken på Teie omsetter for 62 millioner kroner i året og har 19 ansatte, de fleste på deltid. Den er kjent for å ha byens beste fiskekaker."],
   sections=[
       ("Som butikksjef skal du", ["lede og utvikle medarbeiderne", "ha ansvar for drift, varebestilling og svinnkontroll", "følge opp budsjett og internkontroll"]),
       ("Kvalifikasjoner", ["Minst tre års erfaring fra dagligvare", "Du har hatt personalansvar", "Du liker å være tidlig oppe"]),
       ("Ønskelig, men ikke nødvendig", ["Fagbrev i salgsfaget", "Erfaring med ferskvare"]),
       ("Vi kan tilby", ["Årslønn 590 000–650 000 kroner og bonus", "Lederprogram over ett år", "Annenhver fredag fri"]),
   ],
   outro=[])

ad(41338, "nb", "Testleder", "Nesten Feilfri Programvare", "Fjernarbeid", None,
   form="account", layout="faner", ld="remote", published=5, deadline=23,
   type="full-time", contract="permanent", extent="100 %", workplace="remote",
   seniority="senior", years=4,
   must=["fire års erfaring med test", "testautomatisering", "smidige metoder"],
   nice=["sertifisering i programvaretest", "testing av tilgjengelighet"],
   contact=("Mona Lyngsaker", "leverandøransvarlig", None, "mona@nestenfeilfri.example"),
   intro=["Vi har ikke kontor. Vi har 31 kolleger fra Lindesnes til Vardø, en felles kalender og en fysisk samling hvert kvartal."],
   sections=[
       ("Hva du gjør", ["Leder testarbeidet i to produktteam", "Bygger opp testautomatisering sammen med utviklerne", "Rapporterer risiko så ledelsen forstår den"]),
       ("Hvem du er", ["Du har minst fire års erfaring med test av programvare", "Du har jobbet etter smidige metoder", "Du skriver tydelig norsk og engelsk"]),
       ("Ekstra", ["Sertifisering i programvaretest", "Testing av tilgjengelighet"]),
       ("Praktisk", "Du kan bo hvor som helst i Norge. Vi dekker bredbånd, skrivebord og stol. Hver tredje måned møtes vi fysisk i to dager."),
   ],
   outro=["For å søke må du logge inn i kandidatportalen."])

ad(41340, "nb", "Byggesaksbehandler", "Gaulmo kommune", "Steinkjer", "Trøndelag",
   form="onepage", layout="offentlig", ld="full", published=9, deadline=13,
   type="full-time", contract="permanent", extent="100 % fast",
   seniority="mid", years=2,
   must=["høyere utdanning innen byggfag, arkitektur eller jus", "plan- og bygningsloven", "god skriftlig framstillingsevne"],
   nice=["erfaring fra offentlig forvaltning", "kunnskap om GIS"],
   contact=("Håvard Bynaheim", "enhetsleder plan og bygg", "68 05 29 84", "havard.bynaheim@gaulmo.example"),
   intro=["Enhet for plan og bygg behandler rundt 480 saker i året, fra garasjer til vindkraft. Vi er ni ansatte og sitter i rådhuset med utsikt til elva."],
   sections=[
       ("Arbeidsoppgaver", ["Behandle byggesøknader og dispensasjoner", "Veilede innbyggere og firmaer på telefon og i skranken", "Skrive saksframlegg til politisk utvalg", "Tilsyn på byggeplass"]),
       ("Kvalifikasjonskrav", ["Høyere utdanning innen byggfag, arkitektur eller jus (lang erfaring kan erstatte utdanning)", "To års relevant erfaring",
                               "God kjennskap til plan- og bygningsloven", "God skriftlig framstillingsevne"]),
       ("Ønskede kvalifikasjoner", ["Erfaring fra offentlig forvaltning", "Kunnskap om GIS"]),
       ("Lønn og arbeidsvilkår", "Stillingen lønnes som saksbehandler etter hovedtariffavtalen. Kommunen har fleksitid og god pensjonsordning."),
   ],
   outro=["Etter offentleglova kan opplysninger om søkere bli offentliggjort, også når søkeren har bedt om å ikke stå på søkerlisten."])

ad(41351, "nb", "Tannhelsesekretær", "Tannklinikken Hvitrand", "Narvik", "Nordland",
   form="closed", closed="banner", layout="klassisk", ld="full", published=38, deadline=-6,
   type="full-time", contract="permanent", extent="100 %",
   seniority=None, years=None,
   must=["autorisasjon som tannhelsesekretær", "gode norskkunnskaper"],
   nice=["erfaring fra kirurgi", "kjennskap til journalsystem"],
   contact=("Randi Beisfjordnes", "klinikkansvarlig", "68 05 13 79", None),
   intro=["Klinikken har tre tannleger, to tannpleiere og en venteromsbok fra 1987 som ingen får kaste."],
   sections=[
       ("Arbeidsoppgaver", ["Assistere ved behandling", "Sterilisering av utstyr", "Timebestilling og oppgjør"]),
       ("Kvalifikasjoner", ["Autorisasjon som tannhelsesekretær", "Gode norskkunnskaper"]),
       ("En fordel", ["Erfaring fra kirurgi", "Kjennskap til journalsystem"]),
   ],
   outro=[])

ad(41369, "nb", "Kranfører", "Løft & Lodd Kranservice", "Kristiansund", "Møre og Romsdal",
   form="humancheck", layout="tekst", ld=None, published=6, deadline=12,
   type="full-time", contract="permanent", extent="Heltid, noe reising",
   seniority="mid", years=2,
   must=["kranførerbevis G1", "førerkort klasse C", "to års erfaring med mobilkran"],
   nice=["stroppekurs", "oppdrag på vindparker"],
   contact=("Bjarte Nordlandetvåg", "operativ leder", "68 05 95 18", None),
   intro=["Vi har elleve mobilkraner fra 40 til 350 tonn, og de står sjelden stille."],
   sections=[
       ("Du må kunne dokumentere", ["kranførerbevis G1", "førerkort klasse C, helst CE", "minst to års erfaring med mobilkran"]),
       ("Dette gjør deg ekstra interessant", ["stroppekurs (G11)", "erfaring fra oppdrag på vindparker"]),
       ("Vilkår", "God timelønn, diett og hotell når du er borte. Du er hjemme de fleste helgene."),
   ],
   outro=[])

ad(41374, "nb", "Journalist (vikariat)", "Avisa Polarkveld", "Kirkenes", "Finnmark",
   form="dropzone", layout="prosa", ld=None, published=3, deadline=10,
   type="full-time", contract="temporary", extent="100 % vikariat i 12 måneder",
   seniority=None, years=None,
   must=["erfaring fra redaksjonelt arbeid", "ta bilder og video", "førerkort klasse B"],
   nice=["russisk eller finsk", "datajournalistikk"],
   contact=("Vilde Bugøynesli", "redaktør", "68 05 34 42", "redaktor@polarkveld.example"),
   intro=["Vi er fem i redaksjonen og dekker et område på størrelse med Slovenia. Avstandene er lange, sakene er mange, og kaffen er sterk."],
   sections=[
       (None, "Du har erfaring fra redaksjonelt arbeid, for eksempel fra studentavis, lokalavis eller radio. Du finner saker selv, skriver raskt og kan ta bilder og video på veien. "
              "Du må ha førerkort klasse B, for kollektivtilbudet består av én buss."),
       (None, "Kan du russisk eller finsk, er det svært nyttig her nord. Vi lærer også gjerne av noen som behersker datajournalistikk."),
       ("Praktisk om vikariatet", "Vikariatet varer i tolv måneder med oppstart så snart som mulig. Lønn etter tariff, og vi hjelper til med å finne bolig."),
   ],
   outro=["Last opp tre arbeidsprøver sammen med CV-en."])

ad(41383, "nb", "Ingeniør vann og avløp", "Dråpe Rådgivende Ingeniører", "Moss", "Østfold",
   form="closed", closed="late", layout="korporat", ld=None, published=45, deadline=-3,
   type="full-time", contract="permanent", extent="100 %",
   seniority="mid", years=3,
   must=["utdanning innen VA-teknikk", "tre års erfaring med prosjektering", "hydraulisk modellering"],
   nice=["prosjektledelse", "erfaring med overvann"],
   contact=("Tor-Inge Jeløyås", "fagleder", "68 05 04 97", "tor-inge@draape.example"),
   intro=["Det meste vi tegner, ligger under bakken. Det er litt synd, for det er fine rør."],
   sections=[
       ("Oppgaver", ["Prosjektere ledningsnett og pumpestasjoner", "Hydraulisk modellering", "Følge opp entreprenører i felt"]),
       ("Profil", ["Bachelor eller master med utdanning innen VA-teknikk", "Minst tre års erfaring med prosjektering"]),
       ("Fortrinn", ["Prosjektledelse", "Erfaring med overvann"]),
   ],
   outro=[])

ad(41397, "nb", "Servitør, vintersesong", "Fjellstova Tindeblikk", "Geilo", "Buskerud",
   form="newtab", layout="kort", ld=None, published=2, deadline=None, deadline_text="Snarest",
   type="full-time", contract="seasonal", extent="Heltid ut april",
   seniority="entry", years=None,
   must=["erfaring med servering", "snakker godt engelsk"],
   nice=["vinkunnskap", "norsk"],
   contact=("Mikkel Ustedalshaug", "restaurantsjef", None, "mikkel@tindeblikk.example"),
   intro=["Frokost med utsikt til Hallingskarvet, middag til 150 gjester og fri midt på dagen når løypene er best."],
   sections=[
       ("Dette gjør du", ["Dekker og serverer til frokost og middag", "Tar imot bestillinger og betaling", "Hjelper til i baren"]),
       ("Dette ser vi etter", ["Du har erfaring med servering", "Du snakker godt engelsk", "Du er over 20 år"]),
       ("Dette er bonus", ["Vinkunnskap", "Du kan norsk"]),
       ("Dette får du", ["Hybel og mat til redusert pris", "Skipass", "Tariffestet lønn og tips"]),
   ],
   outro=[])

ad(41402, "nn", "Avløysar på mjølkebruk", "Heimste Avløysarlag", "Sogndal", "Vestland",
   form="stepchat", layout="tekst", ld=None, published=8, deadline=17,
   type="part-time", contract="permanent", extent="50 % fast, meir i ferietida",
   seniority="entry", years=None,
   must=["erfaring med mjølkekyr", "førarkort klasse B"],
   nice=["agronomutdanning", "mjølkerobot"],
   contact=("Gunnvor Kaupangsåsen", "dagleg leiar", "68 05 76 11", "gunnvor@heimsteavloysar.example"),
   intro=["Seks gardar rundt fjorden deler på deg. Bøndene får fri annakvar helg, og kyrne får stell av nokon dei kjenner."],
   sections=[
       ("Arbeidet", ["mjølking og fôring morgon og kveld", "tilsyn med kalvar og kviger", "enkelt vedlikehald av fjøs og gjerde"]),
       ("Krav", ["erfaring med mjølkekyr", "førarkort klasse B", "du står opp klokka fem utan å bli sur"]),
       ("Ynskjeleg", ["agronomutdanning", "du har brukt mjølkerobot"]),
       ("Vi gjev", "Timeløn etter tariff, kilometergodtgjersle og arbeidsklede."),
   ],
   outro=["Du treng ikkje skrive lang søknad. Svar på spørsmåla, så ringjer vi deg."])

ad(41418, "nb", "Miljøterapeut", "Ungdomshuset Kvartnote", "Notodden", "Telemark",
   form="locked", layout="trekk", ld="full", published=1, deadline=14,
   type="full-time", contract="permanent", extent="100 %, medleverturnus",
   seniority=None, years=None,
   must=["bachelor som barnevernspedagog, sosionom eller vernepleier", "førerkort klasse B"],
   nice=["traumebevisst omsorg", "musikk eller idrett"],
   contact=("Eirin Heddalsmo", "enhetsleder", "68 05 58 36", "eirin@kvartnote.example"),
   intro=["Hos oss bor det fem ungdommer mellom 13 og 18 år. Vi har øvingsrom, fotballbane og en regel om at middagen spises sammen."],
   sections=[
       ("Hva innebærer jobben?", ["Miljøarbeid og hverdag sammen med ungdommene", "Samarbeid med skole, barnevern og familie", "Skriving av rapporter og tiltaksplaner"]),
       ("Hva krever vi?", ["Bachelor som barnevernspedagog, sosionom eller vernepleier", "Førerkort klasse B", "Politiattest uten merknader"]),
       ("Hva ønsker vi oss i tillegg?", ["Kunnskap om traumebevisst omsorg", "Du driver med musikk eller idrett"]),
       ("Hva gir vi deg?", "Medleverturnus med lange friperioder, fast veiledning og et stabilt team."),
   ],
   outro=[])
