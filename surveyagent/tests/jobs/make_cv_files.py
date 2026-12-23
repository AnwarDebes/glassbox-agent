"""Makes the Word and PDF files in cvs/ again: three .docx written by hand, three .pdf printed by Chromium.

    python make_cv_files.py

Each has a text file with the same name, and the same truth in cvs_truth.json. If you change the words here,
change them in the text file and in the truth as well; check_jobsite.py --only cvs tells if they differ.
"""
import pathlib
import re
import zipfile
from xml.sax.saxutils import escape

from playwright.sync_api import sync_playwright

CVS = pathlib.Path(__file__).resolve().parent / "cvs"

# ------------------------------------------------------------------ Word

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'


def run(text, bold=False, size=None):
    """One or more runs. A tab, a line break and a | (where Word has split the run) are kept as such."""
    props = ("<w:b/>" if bold else "") + (f'<w:sz w:val="{size}"/>' if size else "")
    props = f"<w:rPr>{props}</w:rPr>" if props else ""
    out = []
    for piece in text.split("|"):
        parts = re.split(r"([\t\n])", piece)
        inner = "".join("<w:tab/>" if p == "\t" else "<w:br/>" if p == "\n" else f'<w:t xml:space="preserve">{escape(p)}</w:t>' for p in parts if p)
        out.append(f"<w:r>{props}{inner}</w:r>")
    return "".join(out)


def par(text="", bold=False, size=None, tabs=(), indent=None):
    stops = "".join(f'<w:tab w:val="left" w:pos="{t}"/>' for t in tabs)
    props = (f"<w:tabs>{stops}</w:tabs>" if tabs else "") + (f'<w:ind w:left="{indent}" w:hanging="{indent}"/>' if indent else "")
    return f"<w:p>{f'<w:pPr>{props}</w:pPr>' if props else ''}{run(text, bold, size) if text else ''}</w:p>"


def table(rows, widths, head=True):
    grid = "".join(f'<w:gridCol w:w="{w}"/>' for w in widths)
    borders = "".join(f'<w:{side} w:val="single" w:sz="4" w:color="A0A0A0"/>' for side in ("top", "bottom", "insideH"))
    out = f"<w:tbl><w:tblPr><w:tblW w:w=\"{sum(widths)}\" w:type=\"dxa\"/><w:tblBorders>{borders}</w:tblBorders></w:tblPr><w:tblGrid>{grid}</w:tblGrid>"
    for n, row in enumerate(rows):
        out += "<w:tr>"
        for text, width in zip(row, widths):
            cell = "".join(par(line, bold=head and n == 0) for line in text.split("\n"))
            out += f'<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/></w:tcPr>{cell}</w:tc>'
        out += "</w:tr>"
    return out + "</w:tbl>"


def docx(name, body):
    document = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document {W}><w:body>{body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>'
    files = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        "word/document.xml": document,
    }
    with zipfile.ZipFile(CVS / name, "w", zipfile.ZIP_DEFLATED) as z:
        for path, text in files.items():
            z.writestr(zipfile.ZipInfo(path, (2026, 11, 2, 9, 30, 0)), text.encode("utf-8"), zipfile.ZIP_DEFLATED)


def kokk():
    """Dates to the left of a tab, no headings with numbers or rules, everything on one page."""
    t = (1700,)
    job = lambda text: par(text, tabs=t, indent=1700)
    docx("no03_kokk.docx", "".join([
        par("Terje Kvern|husvik", bold=True, size=36), par("Kokk"), par(),
        par("Tlf. 68 05 44 10\tkvernhusvik.t@|epost.example", tabs=(3400,)), par("Sjøtangen 41, 8006 Bodø"), par(),
        par("Arbeid", bold=True),
        job("2019–d.d.\tKjøkkensjef, Havskum Spiseri, Bodø\nAnsvar for meny, innkjøp og seks ansatte. Fikk vare|kostnaden ned fra 34 til 28 prosent det første året."),
        job("2014–2019\tKokk, Hotell Brattvær, Bodø\nVarmkjøkken og selskaper på inntil 180 gjester."),
        job("2012–2014\tLærling, Hotell Brattvær, Bodø"),
        job("2010–2011\tOppvaskhjelp (deltid), Kafé Lodden, Fauske"), par(),
        par("Utdanning", bold=True),
        job("2014\tFagbrev som kokk"),
        job("2009–2012\tRestaurant- og matfag, Saltværing videregående skole, Fauske"), par(),
        par("Kan godt", bold=True),
        par("Råvarer fra havet, røyking og graving, menyplanlegging, internkontroll, opplæring av lærlinger"), par(),
        par("Språk", bold=True), par("Norsk, engelsk og litt spansk"), par(),
        par("Annet", bold=True), par("Førerkort klasse B. Hygienekurs fornyet i 2025. Jobber gjerne kveld og helg."),
    ]))


def regnskap():
    """Two tables, one for the jobs and one for the schools."""
    t = (1700,)
    docx("no06_regnskap.docx", "".join([
        par("Gunvor Eikeflåten", bold=True, size=32), par("Regnskapssjef", size=26), par(),
        par("Født\t3. mai 1968", tabs=t), par("Adresse\tKirkesvingen 5, 2615 Lillehammer", tabs=t), par("Mobil\t(+47) 68 05 60 92", tabs=t), par("E-post\tgunvor.eikeflaaten@epost.example", tabs=t), par(),
        par("Sammendrag", bold=True),
        par("Regnskapssjef med over tretti års praksis fra næringsmiddelindustri, byggevarer og regnskapskontor. Har lagt om lønns- og økonomisystemet tre ganger uten at noen har fått lønna for sent."), par(),
        par("Praksis", bold=True),
        table([["Periode", "Arbeidsgiver", "Stilling og oppgaver"],
               ["2008 – nå", "Gudbrandsfryd Meieri SA, Lillehammer", "Regnskapssjef\nÅrsregnskap, merverdiavgift og likviditet for fire selskaper. Leder tre medarbeidere."],
               ["2001 – 2008", "Lågenbredden Byggevarer AS, Lillehammer", "Økonomikonsulent\nFaktura, purring og månedsrapporter til styret."],
               ["1991 – 2001", "Regnskapskontoret Pluss og Minus, Hamar", "Regnskapsmedarbeider\nFørte bøkene for rundt førti småbedrifter."]], (1700, 3500, 4400)), par(),
        par("Utdanning", bold=True),
        table([["1988 – 1991", "Mjøsvangen distriktshøgskole, Hamar", "Økonomi og administrasjon"],
               ["1984 – 1987", "Mjøsvangen videregående skole, Hamar", "Handel og kontor"]], (1700, 3500, 4400), head=False), par(),
        par("Kurs og godkjenninger", bold=True), par("Autorisert regnskapsfører, 1999"), par("Bærekraftsrapportering for mellomstore selskaper, 2025"), par(),
        par("Kompetanse", bold=True), par("Årsoppgjør · Konsolidering · Lønn · Budsjett · Regneark på høyt nivå"), par(),
        par("Språk", bold=True), par("Norsk: morsmål. Engelsk: godt, både skriftlig og muntlig."), par(),
        par("Referanser oppgis på forespørsel."),
    ]))


def sales():
    """Headings with a colon, bullets typed by hand, contact details on one line."""
    dot = lambda text: par("•\t" + text, tabs=(400,), indent=400)
    docx("en03_sales.docx", "".join([
        par("Rosalind Quaverley", bold=True, size=34), par("Regional Sales Manager", size=24),
        par("Mobile: (+44) 7700 900 562  ¦  E-mail: r.quaverley@post.example  ¦  3 Tannery Mews, Norwich NR9 9ZZ"), par(),
        par("Profile:", bold=True),
        par("Sales manager who started behind the counter and still likes to meet the customers. Eighteen years in kitchens, office supplies and lamps, the last eight with a team of my own."), par(),
        par("Career history:", bold=True),
        par("Regional Sales Manager, Dunmoor Kitchens Ltd, Norwich", bold=True), par("April 2018 to date"),
        dot("Leads nine sales people across East Anglia"), dot("Took yearly sales from £3.1m to £5.4m in five years"), dot("Rewrote the bonus scheme so that it also counts returned goods"),
        par("Key Account Manager, Pellworth Office Supplies, Ipswich", bold=True), par("January 2012 to March 2018"),
        dot("Looked after 40 public sector customers"), dot("Won the county council contract twice in a row"),
        par("Sales Assistant, then Assistant Manager, The Lamp Cupboard, Norwich", bold=True), par("Summer 2008 to December 2011"),
        dot("Ran the shop when the owner was away"), par(),
        par("Education:", bold=True),
        par("Higher National Diploma, Business and Marketing, Fenside College, Norwich, 2006 to 2008"),
        par("A-levels in French, History and Economics, Larkmere Sixth Form, 2004 to 2006"), par(),
        par("Key skills:", bold=True),
        par("Negotiation; coaching; tender writing; sales forecasting; customer databases"), par(),
        par("Languages:", bold=True), par("English (native), French (conversational)"), par(),
        par("Also:", bold=True), par("Full, clean UK driving licence. Certificate in Coaching at Work, 2021."), par(),
        par("References:", bold=True),
        par("Harriet Ormsley, Sales Director, Dunmoor Kitchens, 020 7946 0417\nDesmond Pikestaff, former owner of The Lamp Cupboard, 07700 900 118"),
    ]))


# ------------------------------------------------------------------- PDF

UTVIKLER = """<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>CV Ylva Tindeskar</title><style>
@page{size:A4;margin:0}body{margin:0;font:10.5pt/1.45 Calibri,Carlito,Arial,sans-serif;color:#1d2733;display:grid;grid-template-columns:62mm 1fr;min-height:296mm}
aside{background:#22384d;color:#fff;padding:15mm 7mm}main{padding:15mm 14mm 10mm 12mm}h1{font-size:25pt;line-height:1.05;margin:0}h2{font-size:11pt;letter-spacing:1.5px;margin:9mm 0 2mm}main h2:first-child{margin-top:0}
p{margin:0 0 2mm}ul{margin:1mm 0 4mm;padding-left:5mm}.r{display:flex;justify-content:space-between;font-weight:bold}aside div{margin-bottom:1mm}
</style></head><body>
<aside><h1>Ylva<br>Tindeskar</h1><p>Systemutvikler</p>
<h2>KONTAKT</h2><div>Rosenlundhaugen 8</div><div>7046 Trondheim</div><div>+47 680 50 213</div><div>ylva@tindeskar.example</div><div>tindeskar.example</div><div>github.com/ylvatindeskar</div>
<h2>FERDIGHETER</h2><div>Kotlin</div><div>Go</div><div>SQL</div><div>Linux</div><div>Hendelsesdrevne systemer</div><div>Ytelsesmåling</div>
<h2>SPRÅK</h2><div>Norsk – morsmål</div><div>Engelsk – flytende</div><div>Tysk – litt</div>
<h2>FRITID</h2><div>Skiorientering og gamle radioer</div></aside>
<main><h2>PROFIL</h2><p>Backend-utvikler som trives best nær databasen. Jeg har bygget booking og betaling som folk bruker uten å tenke over det, og rydder heller i gammel kode enn å skrive den på nytt.</p>
<h2>ARBEIDSERFARING</h2>
<div class="r"><span>Seniorutvikler</span><span>mars 2021 – nå</span></div><div>Flåtten Reiseteknikk AS, Trondheim</div>
<ul><li>Faglig leder for fire utviklere som drifter bestillingsløsningen til 60 hurtigbåter</li><li>Delte en ti år gammel kodebase i sju tjenester uten nedetid</li><li>Innførte vaktordning og halverte antallet nattlige alarmer</li></ul>
<div class="r"><span>Systemutvikler</span><span>aug. 2016 – feb. 2021</span></div><div>Kvitveisen Betaling AS, Trondheim</div>
<ul><li>Skrev avstemmingen mot tre banker i Kotlin</li><li>Fadder for sommerstudentene tre år på rad</li></ul>
<div class="r"><span>Utvikler, deltid</span><span>2014 – 2016</span></div><div>Studentsamvirket Huldra, Trondheim</div><p>Holdt romreservasjon og medlemsregister i live ved siden av studiene.</p>
<h2>UTDANNING</h2>
<div class="r"><span>Master i datateknologi</span><span>2014 – 2016</span></div><div>Fjellvåk universitet</div><p>Oppgave: Låsing i distribuerte databaser</p>
<div class="r"><span>Bachelor i informatikk</span><span>2011 – 2014</span></div><div>Fjellvåk universitet</div>
<h2>KURS</h2><div>Sikker utvikling i praksis (2023)</div><div>Sertifisert systemarkitekt, nivå 1 (2022)</div>
<h2>REFERANSER</h2><div>Oppgis gjerne når vi har snakket sammen.</div></main></body></html>"""

SJUKEPLEIAR = """<!doctype html><html lang="nn"><head><meta charset="utf-8"><title>Livsløp Anbjørg Røyrvatn</title><style>
body{font:11.5pt/1.5 Cambria,Georgia,serif;color:#111;margin:0}h1{font-size:22pt;margin:0 0 1mm}h2{font-size:13pt;border-bottom:1px solid #888;margin:8mm 0 3mm}
.x{display:grid;grid-template-columns:42mm 1fr;margin-bottom:4mm;break-inside:avoid}p{margin:0 0 2mm}ul{margin:0;padding-left:5mm}
</style></head><body>
<h1>Anbjørg Røyrvatn</h1><p>Sjukepleiar med vidareutdanning i geriatri</p>
<p>Øvre Elvebakken 3, 6800 Førde<br>Tlf.: 680 53 107<br>E-post: anbjorg.royrvatn@epost.example<br>Fødd 17.09.1979</p>
<h2>Samandrag</h2><p>Sjukepleiar med meir enn tjue års erfaring frå sjukehus, sjukeheim og heimeteneste. Eg er roleg når det hastar, og er van med å rettleie både studentar og nytilsette. Likar best arbeid der eg rekk å bli kjend med folk.</p>
<h2>Arbeidserfaring</h2>
<div class="x"><div>08.2019 – d.d.</div><div><b>Avdelingssjukepleiar</b><br>Elveglytt sjukeheim, Førde<br>Fag- og personalansvar for 24 tilsette ved ei avdeling for menneske med demens. Set opp turnus, følgjer opp avvik og har ansvar for medisinrommet.</div></div>
<div class="x"><div>03.2012 – 07.2019</div><div><b>Sjukepleiar</b><br>Sunnanåsen sjukehus, medisinsk sengepost, Førde<br>Tredelt turnus. Kontaktsjukepleiar for pasientar med hjartesvikt. Ansvarleg for opplæringa då posten fekk nytt journalsystem.</div></div>
<div class="x"><div>08.2010 – 02.2012</div><div><b>Sjukepleiar, vikariat 80 %</b><br>Naustvika kommune, heimetenesta<br>Sårstell, medisinering og kreftomsorg i heimen.</div></div>
<div class="x"><div>06.2003 – 05.2008</div><div><b>Sjukepleiar</b><br>Straumsneset bu- og behandlingssenter, Florø<br>Kvelds- og nattevakter. Rettleia studentar i praksis.</div></div>
<h2>Utdanning</h2>
<div class="x"><div>2016 – 2018</div><div>Vidareutdanning i geriatri, Høgskulen Vesterfjorden</div></div>
<div class="x"><div>2000 – 2003</div><div>Bachelor i sjukepleie, Høgskulen Vesterfjorden</div></div>
<div class="x"><div>1995 – 1998</div><div>Allmennfag, Solstranda vidaregåande skule</div></div>
<h2>Kurs og godkjenningar</h2><ul><li>Autorisert sjukepleiar sidan 2003</li><li>Avansert hjarte- og lungeredning, 2025</li><li>Lindrande behandling, grunnkurs, 2021</li><li>Kurs for praksisrettleiarar, 2014</li></ul>
<h2>Anna kompetanse</h2><p>Elektronisk pasientjournal, turnusplanlegging, avvikshandtering, sårstell</p>
<h2>Språk</h2><p>Norsk: morsmål<br>Engelsk: godt<br>Tysk: skulekunnskapar</p>
<h2>Referansar</h2><p>Oddny Kvalshaugen, einingsleiar, Elveglytt sjukeheim, tlf. 680 53 120<br>Leif-Arne Storegjerde, overlege, Sunnanåsen sjukehus, tlf. 680 53 244</p></body></html>"""

DATA = """<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fennimore CV</title><style>
@page{size:A4;margin:16mm 18mm}body{font:10.5pt/1.42 Constantia,Georgia,serif;margin:0;color:#222}h1{font-size:24pt;margin:0;font-weight:400}h2{color:#8c2f39;font-size:12pt;margin:6mm 0 2mm;break-after:avoid}
.j{display:flex;justify-content:space-between;break-after:avoid}.j b{font-weight:600}ul{margin:.5mm 0 3mm;padding-left:5mm}p{margin:0 0 2mm}.top{border-bottom:2px solid #8c2f39;padding-bottom:3mm}.job{break-inside:avoid}
</style></head><body>
<div class="top"><h1>Inês Morgado Fennimore, PhD</h1><p>Data scientist. Lives in Tromsø, works from anywhere.</p>
<div>ines@fennimore.example · +353 89 011 0274 · fennimore.example/ines</div><div>github.com/ines-fennimore-sample · linkedin.com/in/ines-fennimore-sample</div></div>
<h2>Summary</h2><p>Statistician who writes code that other people dare to change. Five years in weather and logistics after a research career in fisheries data. I say so when the data cannot answer the question.</p>
<h2>Experience</h2>
<div class="job"><div class="j"><b>Senior data scientist, Cloudberry Forecasts, Tromsø</b><span>Oct 2024 – present</span></div><ul><li>Owns the models behind a storm warning service with 300,000 users</li><li>Brought the forecast error for wind down by 12 per cent</li><li>Set up the weekly review where models are switched off</li></ul></div>
<div class="job"><div class="j"><b>Data scientist, Ledger &amp; Loom Logistics, Cork</b><span>Mar 2021 – Sep 2024</span></div><ul><li>Predicted parcel volumes for 14 depots, one week ahead</li><li>Ran 40 controlled experiments on delivery times</li></ul></div>
<div class="job"><div class="j"><b>Postdoctoral researcher, Skerrymoor University</b><span>2018 – 2021</span></div><p>Estimated cod stocks from noisy catch reports.</p></div>
<h2>Education</h2>
<div class="j"><b>PhD in applied statistics, Skerrymoor University</b><span>2014 – 2018</span></div><p>Thesis: Counting fish that nobody has seen</p>
<div class="j"><b>MSc in mathematics, Universidade de Marévora</b><span>2012 – 2014</span></div>
<div class="j"><b>BSc in mathematics, Universidade de Marévora</b><span>2009 – 2012</span></div>
<h2>Skills</h2><p>Languages: Python, R, SQL, Julia<br>Methods: Bayesian modelling, time series, experiment design<br>Tools: Git, Linux, workflow schedulers</p>
<h2>Spoken languages</h2><p>Portuguese (native), English (fluent), Norwegian (B1)</p>
<h2>Certificates</h2><p>Reproducible Research, advanced level, 2023</p>
<h2>Selected papers</h2><p>Fennimore, I. M. (2020). Missing hauls, missing fish. Journal of Uncertain Counts, 11(2).<br>Fennimore, I. M. and Aasheimdal, T. (2018). When zero is not zero. Northern Statistics Letters, 4(1).</p>
</body></html>"""


def pdfs():
    small = "font-size:8pt;font-family:Cambria,Georgia,serif;width:100%;margin:0 20mm;display:flex;justify-content:space-between"
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.set_content(UTVIKLER)
        page.pdf(path=str(CVS / "no01_utvikler.pdf"), prefer_css_page_size=True, print_background=True)
        page.set_content(SJUKEPLEIAR)
        page.pdf(path=str(CVS / "no02_sjukepleiar.pdf"), format="A4", margin=dict(top="26mm", bottom="24mm", left="20mm", right="20mm"), display_header_footer=True,
                 header_template=f'<div style="{small}"><span>Livsløp – Anbjørg Røyrvatn</span><span>Oppdatert november 2026</span></div>',
                 footer_template=f'<div style="{small}"><span></span><span>Side <span class="pageNumber"></span> av <span class="totalPages"></span></span></div>')
        page.set_content(DATA)
        page.pdf(path=str(CVS / "en06_data.pdf"), prefer_css_page_size=True)
        browser.close()


if __name__ == "__main__":
    kokk()
    regnskap()
    sales()
    pdfs()
    print("Made", ", ".join(sorted(p.name for p in CVS.iterdir() if p.suffix in (".docx", ".pdf"))))
