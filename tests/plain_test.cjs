// node tests/plain_test.cjs [-w] : what people say, as a plain order (extension/core/plain.js). -w prints what it makes of each line.
const path = require('path'), C = path.join(__dirname, '..', 'extension', 'core'); for (const f of ['world_words', 'world', 'reldays', 'wants', 'things', 'plain']) require(path.join(C, f + '.js'));
const SEEN = 'Contacts | Shop | Calendar | Settings | New contact | Add to favourites | Edit | Delete', NOW = new Date(2026, 11, 25, 20);
const T = `Save Tom Hale as a contact with the number 5559876 => Create a new contact “Tom Hale”, phone 5559876
New contact: Tom Hale, 5559876, tom@example.com => Create a new contact “Tom Hale”, phone 5559876, email tom@example.com
Put Tom Hale in my address book, his phone is 5559876 => Create a new contact “Tom Hale”, phone 5559876
Can you add Tom Hale, tom@example.com, to the contacts? => Create a new contact “Tom Hale”, email tom@example.com
add contact tom hale 5559876 => Create a new contact “tom hale”, phone 5559876
Add a new customer: Birch AS, birch@example.com => Create a new customer “Birch AS”, email birch@example.com
Maria Silva has a new phone number: 5557777 => Change Maria Silva's phone number to 5557777
The phone number of Anna Keller should be 5557777 => Change the phone number of Anna Keller to 5557777
Emma's email is now emma@berg.example => Change Emma's email to emma@berg.example
My name should be shown as Ada Lund => Change my display name to Ada Lund
I don't need Maria Silva in my contacts anymore => Remove Maria Silva from my contacts
Please erase Peter Novak from the list => Delete Peter Novak
Drop Lucas Meyer from my contacts => Remove Lucas Meyer from my contacts
Make Peter Novak a favorite => Add Peter Novak to favourites
I need a wool blanket, put it in my cart => put a wool blanket in my cart
Add a table lamp and a wool blanket to my cart => Add a table lamp to my cart and then add a wool blanket to my cart
Add dentist on 14 March at 15:30 to my calendar => Create an event “Dentist” on 14 March at 15:30
Schedule a meeting with Anna on 3 April at 9:00 => Create an event “Meeting with Anna” on 3 April at 9:00
Put 'Yoga' in the calendar for 12 June at 18:00 => Create an event 'Yoga' on 12 June at 18:00
New event: Team lunch, 20 March, 12:00, place Cafe Nord => Create an event “Team lunch” on 20 March at 12:00, place “Cafe Nord”
Create an event called Budget review on March 22 at 2pm in room 4 => Create an event “Budget review” on March 22 at 2pm, place “room 4”
Put lunch with Omar in my calendar on Friday at 12 => Create an event “Lunch with Omar” on Friday at 12:00
Meeting with Tom tomorrow at 3 pm => Create an event “Meeting with Tom” tomorrow at 3 pm
No more push notifications please => Turn off push notifications
Delete Peter Novak and add Ada Berg with the phone number 5551111 => Delete Peter Novak and create a new contact “Ada Berg”, phone number 5551111
For each product, add it to the cart => Add every product to the cart
For every unread mail, archive it => Archive every unread mail
With all my open invoices: mark them as paid => Mark all open invoices as paid
For each mail from Groupon, star it and archive it => Star every mail from Groupon and archive every mail from Groupon
For each lamp, press Add to cart =>
For each day, enter 8 hours =>
Create a new contact label named 'Investors' =>
Schedule a virtual appointment for Andrew McIntyre with Dr. Torres on March 20, 2026 at 3:00 PM for a GI follow-up. =>
Create a calendar event titled 'Team Lunch' on March 13 from 12pm to 1pm at 'Café Roma'. =>
Remind me to call mum tomorrow at 9 =>
Change the time of the meeting with Anna to 15:00 =>
Move the meeting with Anna to Friday =>
Add 'buy milk' to my to-do list =>
Can you please delete the message from Tom? =>
Add the phone number 5551234 to Tom's contact =>
Add the title and the description to the page =>
Delete the first and the last row =>
Tell Anna that I need a new phone =>
I need the report by Friday =>`.split('\n');
let bad = 0; for (const line of T) { const [say, want] = line.split(/\s*=>\s*/), got = gbxMeant(say, {seen: SEEN, now: NOW}), r = got.rules.length ? got.text : ''; if (process.argv.includes('-w')) console.log(say + '\n   => ' + (r || '(stays)')); if (r !== want) { bad++; console.log('NO  ' + say + '\n    want ' + (want || '(stays)') + '\n    got  ' + (r || '(stays)')); } }
console.log(bad ? bad + ' of ' + T.length + ' wrong' : 'all ' + T.length + ' passed'); process.exit(bad ? 1 : 0);
