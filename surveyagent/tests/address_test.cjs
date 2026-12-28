// node tests/address_test.cjs [-w] : an address in an order goes whole into the one field for it, or part by part into the fields for street, town and postcode (extension/core/deed.js). -w prints every line.
const fs = require('fs'), vm = require('vm'), path = require('path'), X = path.join(__dirname, '..', 'extension'); globalThis.crypto = globalThis.crypto || require('crypto').webcrypto;
const files = [...fs.readFileSync(path.join(X, 'background.js'), 'utf8').matchAll(/'(core\/[^']+|limits\.js)'/g)].map(m => m[1]).filter(f => !/nn_model|settle|apc|core\/sites/.test(f)); for (const f of files) vm.runInThisContext(fs.readFileSync(path.join(X, f), 'utf8') + ';', {filename: f});
const t = (label, o = {}) => ({label, kind: 'text', type: 'text', key: label, value: '', ...o}), states = ['Select a state', 'Alabama', 'Alaska', 'Arizona', 'California', 'New York', 'Texas'];
const FORMS = {
  one: () => [t('Location name *'), t('Code *'), t('Address *', {kind: 'area'})], plain: () => [t('Name'), t('Delivery address', {kind: 'area'}), t('Phone')], two: () => [t('Billing address'), t('Shipping address'), t('Note')],
  us: () => [t('Full name'), t('Address line 1'), t('Address line 2 (optional)'), t('City'), t('State', {kind: 'select', options: states}), t('ZIP code'), t('Phone')], us2: () => [t('First name'), t('Last name'), t('Street address'), t('City'), t('State'), t('Zip')],
  eu: () => [t('Name'), t('Street and house number'), t('Postal code'), t('City'), t('Country')], no: () => [t('Navn'), t('Adresse'), t('Postnummer'), t('Poststed')], sep: () => [t('Street'), t('House number'), t('Postcode'), t('Town')]};
// form | order | what has to stand in the fields; "!" before a field: it stays empty
const T = `one | Add a new location called 'South Bay Clinic' at 789 Stevens Creek Blvd, San Jose, CA 95128 with code 11 | Address * = 789 Stevens Creek Blvd, San Jose, CA 95128
us | Send it to Anna Berg, 789 Stevens Creek Blvd, San Jose, CA 95128, phone 408 555 0142 | Full name = Anna Berg ; Address line 1 = 789 Stevens Creek Blvd ; City = San Jose ; State = California ; ZIP code = 95128 ; Phone = 408 555 0142
us2 | Ship to Anna Berg, 12 Oak Street Apt 4, Austin, TX 78701 | First name = Anna ; Last name = Berg ; Street address = 12 Oak Street, Apt 4 ; City = Austin ; State = TX ; Zip = 78701
us | Deliver to Anna Berg, 350 5th Ave, New York, NY 10118 | Full name = Anna Berg ; Address line 1 = 350 5th Ave ; City = New York ; State = New York ; ZIP code = 10118
us | My address is 4 Mill Lane, San Diego, California 92101 | Address line 1 = 4 Mill Lane ; City = San Diego ; State = California ; ZIP code = 92101
us2 | Name Anna Berg, street 5 Weir Lane, city Saltby, state TX, zip 78701 | First name = Anna ; Last name = Berg ; Street address = 5 Weir Lane ; City = Saltby ; State = TX ; Zip = 78701
eu | Deliver to Anna Berg, Hauptstra\u00dfe 12, 10115 Berlin, Germany | Name = Anna Berg ; Street and house number = Hauptstra\u00dfe 12 ; Postal code = 10115 ; City = Berlin ; Country = Germany
no | Send den til Anna Berg, Storgata 5B, 7030 Trondheim | Navn = Anna Berg ; Adresse = Storgata 5B ; Postnummer = 7030 ; Poststed = Trondheim
sep | Deliver to Kerkstraat 45, 1017 GC Amsterdam | Street = Kerkstraat ; House number = 45 ; Postcode = 1017 GC ; Town = Amsterdam
plain | Deliver to Anna Berg, 12 Oak Road, Leeds LS1 4AB, phone 0113 496 0000 | Name = Anna Berg ; Delivery address = 12 Oak Road, Leeds LS1 4AB ; Phone = 0113 496 0000
plain | Order it for Anna Berg at Storgata 5, 7030 Trondheim | Name = Anna Berg ; Delivery address = Storgata 5, 7030 Trondheim
plain | My name is Anna Berg and I live at 12 Oak Road, Leeds | Name = Anna Berg ; Delivery address = 12 Oak Road, Leeds
two | Billing address 12 Oak Road, Leeds LS1 4AB and shipping address 4 Mill Lane, York YO1 7HH | Billing address = 12 Oak Road, Leeds LS1 4AB ; Shipping address = 4 Mill Lane, York YO1 7HH
plain | Order 12 Red Roses, London style, for Anna Berg | !Delivery address
plain | Add an event Team Lunch, Room 5, Friday 12:00 | !Delivery address
plain | Buy 2 Pizza Margherita, 1 Cola and deliver to Oslo | !Delivery address
plain | Move Meeting 4, 2026 Budget to Friday | !Delivery address`.split('\n').map(l => l.split(' | '));
let ok = 0, n = 0; for (const [form, order, want] of T) { const P = gbxFill(order, FORMS[form](), {langs: ['en'], now: new Date(2026, 11, 28)}), got = Object.fromEntries(P.map(p => [p.f.label, p.v])), bad = want.split(' ; ').filter(w => { if (w[0] === '!') return got[w.slice(1)] !== undefined; const i = w.indexOf(' = '); return got[w.slice(0, i)] !== w.slice(i + 3); }); n++; if (!bad.length) ok++; if (bad.length || process.argv.includes('-w')) console.log((bad.length ? 'NO  ' : 'OK  ') + order + '\n      ' + Object.entries(got).map(x => x.join(' = ')).join(' ; ') + (bad.length ? '\n      expected ' + bad.join(' ; ') : '')); }
console.log(ok === n ? 'all ' + n + ' passed' : ok + ' of ' + n + ' passed'); process.exitCode = ok === n ? 0 : 1;
