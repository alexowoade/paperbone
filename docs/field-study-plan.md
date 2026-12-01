# Paperbone Field Study Plan

A plan for testing SnapShop and SnapFlyer with real shops, real events, and the people who buy from and attend them.

## 1. Questions the study answers

1. **Paper to store:** can a shop owner turn their own printed or handwritten price list into a correct SnapShop price list on their own phone, and how long does it take?
2. **Tap-to-Fix:** how much correcting does a real scan need, and can owners do it without help?
3. **Buyer ordering:** do buyers send orders through the WhatsApp or SMS link, and does the price-lock check catch wrong prices without blocking honest orders?
4. **QR on WhatsApp Status:** does a storefront QR posted as a Status scan on buyers' phones? This checks the simulated result in `evidence/whatsapp-status-test.md` on real phones.
5. **Paper to event:** can an organiser turn a flyer into an event page that guests open, add to their calendar and find on a map?
6. **Gate:** does Gate Mode keep a door moving at a real event?
7. **Value:** would owners and organisers keep using it, and what would stop them?

## 2. Readiness before going out

Some features the study needs are not built yet. Decide for each one whether to build it first or leave it out:

| Needed for | Current state | Before the study |
| --- | --- | --- |
| Storefront QR and buyer view (questions 3 and 4) | SnapShop has no storefront QR, and the viewer does not read a `#s=` link | Build it using the format and size from the Status test, or test question 4 with the sample card only |
| Status card | `renderStatusCard` in core draws a placeholder pattern, not a real QR | Draw the card in the app with a real QR: level M, at least 4 px per module |
| Gate Mode (question 6) | "Simulate Gate Scan" makes up a pass. There is no camera scanning | Build camera scanning of real passes, or drop question 6 |
| RSVP | Uses a placeholder phone number and a demo key | Use the organiser's number and a real gate key |
| Measurement | The apps are zero-backend and record nothing | Measure by observation and with optional screen recording (section 6). Add no tracking |

Run the whole study on a frozen build: note the commit hash, and do not deploy changes mid-study except for blocking bugs. Record any hotfix with its date.

## 3. Where and when

- **Main site:** Lagos, Nigeria. The demos, the naira handling (`₦`, `#2.5k`), the plus-code venue pins and the WhatsApp-first checkout were designed for this market.
- **Comparison site:** one city with a different currency and print culture, for example Nairobi (KES) or a diaspora community in London (GBP). This tests currency detection and the diaspora timezone banner.
- **Pilot:** 1 week with 3 shops and 1 event, to fix the protocol and the forms.
- **Main study:** 4 weeks. Each shop is visited 3 times: setup in week 1, then check-ins in week 2 and week 4. Usage in between is reported by the shop (section 6).

These sites are a suggestion. Change them to wherever the team has local partners and speakers of the local languages.

## 4. Who takes part

### Shops (target 20: 14 at the main site, 6 at the comparison site)

Choose shops for the variety of their price lists, not for convenience.

| Kind of shop | Why it matters | Target |
| --- | --- | --- |
| Food stall or buka with a painted or chalk board | Handwriting, glare, no prices for some items, frequent price changes | 4 |
| Small restaurant with a printed menu | Long lists, sections, items with several sizes | 3 |
| Provision shop or kiosk with handwritten price cards | Many separate cards and shorthand like `#2.5k` and `/-` | 3 |
| Market clothing or shoe stall | Few items, prices often negotiated | 3 |
| Pharmacy or phone-accessories shop with a printed list | Small print, long item names, model numbers | 3 |
| Salon or barber price board | Services instead of goods, "from" prices | 2 |
| Shop already selling on WhatsApp Status | Compares Paperbone to how they sell now | 2 |

Include owners of different ages, different phone types (at least 6 budget Android phones under 3 GB RAM, plus some iPhones), and at least 4 owners who are not confident readers of English.

### Buyers (target 60 to 100)

Up to 5 regular buyers per shop, recruited through the owner. Include buyers who use WhatsApp without mobile data at times, so the SMS path gets used.

### Events (target 6)

| Kind of event | Why it matters | Target |
| --- | --- | --- |
| Owambe or family party | Printed or WhatsApp flyer, large guest list, busy gate | 1 |
| Church, mosque or community programme | Repeating dates ("every Friday"), venue named by landmark | 1 |
| Concert or club night | Dark, stylised flyer that is hard to read, paid entry, fast door | 1 |
| Tech meetup or workshop | RSVPs, calendar adds, guests from other time zones | 1 |
| Market day, fair or pop-up | Outdoor venue with no street address | 1 |
| Event with an online or diaspora audience | Tests the timezone banner and .ics across time zones | 1 |

### Exclusions

Do not use shops that sell age-restricted or regulated goods, or events where photographing guests could cause them harm.

## 5. What to observe

Observers watch and take notes. They do not help unless the participant asks or is stuck for 2 minutes; record each time they help.

### Shop setup session (about 45 minutes)

1. **Photo:** the owner photographs their own price list with their own phone, in their normal light. Record the number of retakes and why.
2. **Scan:** time from the photo to the Tap-to-Fix screen. Note any failure message and whether the owner understood it.
3. **Tap-to-Fix:** what the owner corrects (names, prices, added lines, deleted lines). Note what they miss: wrong prices left in, duplicate lines, headings kept as items.
4. **Currency:** whether the app picked the right currency and whether the owner noticed when it did not.
5. **Key Card:** whether the owner understands what the key is for, and where they keep the printed card.
6. **Test order:** the observer sends one honest order and one with a changed price. Record whether the owner sees the "price lock broken" result and what they would do next.
7. **Status:** the owner posts the storefront QR as a WhatsApp Status. Note whether they crop it, add stickers or text over it, or forward it. All of these change what buyers receive.

### Buyer use

- How the buyer found the store: Status, forwarded image, printed QR or link.
- How they scanned it: the camera app, the in-app scanner, a screenshot, or not at all.
- Whether they finished an order, by WhatsApp or SMS, and where they gave up.

### Event use

- **Organiser setup:** the same as the shop setup, with title, date and venue instead of prices. Note dates the app kept as text.
- **Guests:** whether they opened the page, added it to their calendar (on which calendar app) and opened the map pin.
- **Gate:** queue length every 15 minutes, seconds per guest at the door, denied passes and why, and whether staff turned the sound off.

## 6. What to measure

### Measures and targets

The targets for scan accuracy come from the vision eval in `evidence/vision-eval.md`. The current baseline on 9 labelled photos is item precision 80.2%, item recall 74.3% and price-edit rate 19.8%.

| Measure | How it is measured | Target |
| --- | --- | --- |
| Scan answered (not a failure) | Count of scans that reached Tap-to-Fix with lines vs. scans that failed | ≥ 90% |
| Item precision on real lists | Scanned lines that are real items ÷ all scanned lines. Compare against a hand count of the paper | ≥ 85% |
| Item recall | Real items scanned ÷ real items on the paper | ≥ 70% |
| Price-edit rate | Scanned prices the owner had to change ÷ scanned prices | ≤ 10% |
| Errors left after Tap-to-Fix | Wrong names or prices still in the saved list, from the hand count | 0 per list; report the count |
| Time to a saved price list | Stopwatch from the first photo to Save | Median ≤ 5 minutes for ≤ 20 items |
| Unaided completion | Owners who saved a correct list without observer help | ≥ 80% |
| Status QR scan success | Buyers who scanned the Status QR within 2 tries ÷ buyers who tried | ≥ 90% |
| Scan route | Share of camera app, in-app scanner, screenshot, typed link | Report only |
| Orders completed | Orders received by the shop ÷ buyers who opened the store | Report only |
| SMS share | SMS orders ÷ all orders | Report only |
| Price-lock false alarms | Honest orders marked as broken | 0 |
| Price-lock catches | Changed prices detected in the planted test orders | 100% |
| Event dates on the calendar | Events whose date became a calendar date (not kept as text) | Report only; check against the flyer |
| .ics opens | Guests who added the event ÷ guests who tried, by calendar app | ≥ 90% per app |
| Map pin correct | Pins within 50 m of the real entrance, checked on site | ≥ 90% |
| Gate time per guest | Stopwatch at the door, median and p95 | Median ≤ 5 s |
| Retention | Shops still using it at the week 4 visit | Report; target ≥ 50% |

### Device and network log

For every session, record:

- The phone model, OS version, browser, and WhatsApp version.
- The network (2G, 3G, 4G or Wi-Fi) and a speed test result.
- The light: outdoor sun, shade, indoor, night.

Failures need these to be explained.

### Status QR check on real phones

At each shop visit, repeat the check from `evidence/whatsapp-status-test.md`:

1. Post the storefront Status card.
2. On a second phone, scan it from a screenshot and scan it off the screen with the camera.
3. Save the Status image that WhatsApp delivers.

Collect these saved images. Their JPEG quantisation tables show whether the simulated compression (q30 to q65, 1,600 px cap) matches what WhatsApp Status really does.

### Collecting data without a backend

The apps send nothing besides the photo to the vision worker, and the study adds no tracking.

- **Observers** fill a paper or offline form per session: times, steps, help given, errors.
- **Screen recording** is used only with written consent, on the participant's phone. The participant can stop it at any time, and recordings are deleted after coding.
- **Price list photos and saved lists** are copied by the observer for the accuracy count, with consent.
- **Usage between visits:** each owner gets a short WhatsApp check-in from the study number twice a week ("How many orders came through the link this week?"). Owners can answer by voice note.
- **Worker logs** show only which Gemini tier answered and when. Use them to count failovers and failures. They contain no images or personal data.

## 7. Feedback

### From shop owners and organisers

- **End of setup session (10 minutes):** five questions answered on a 1 to 5 scale, read aloud in the participant's language:
  1. It was easy to get my price list into the app.
  2. I trust the prices it shows my buyers.
  3. Fixing mistakes was easy.
  4. I understand what the key card is for.
  5. I would use this instead of how I sell now.
- **Week 4 interview (20 to 30 minutes):** semi-structured.
  - What did you use it for?
  - When did you not use it, and why?
  - What did buyers say?
  - Did a price lock ever stop an order? What happened?
  - What would you change first?
  - Would you pay for it, and how much?
- **Ongoing:** owners can send a voice note to the study number at any time. Log each one with the date and topic.

### From buyers

- **Short message after an order:** three questions by WhatsApp or SMS, answerable with one number or a voice note:
  1. How easy was it to find what you wanted, from 1 to 5?
  2. Did anything go wrong?
  3. Would you order this way again?
- **Intercepts at the shop:** 5 minutes with buyers who did not use the link. Ask why: no data, did not see the Status, could not scan, prefers to talk.
- **Event guests:** a QR on a card at the exit leads to a 3-question form: did you add the date to your calendar, did the map pin take you to the right place, and how was the door?

### Pay and language

- Pay owners and organisers for their time at each session. Give buyers airtime for completed messages.
- Run every session in the participant's preferred language, with a local facilitator.

## 8. Consent, privacy and safety

- Get written or recorded verbal consent before any photo, recording or data copy. Explain that the photo of the price list is sent to Google's Gemini service to be read.
- Price lists and flyers can show personal phone numbers or faces. Crop or blur these before the images are stored or shared.
- Store study data encrypted, with participant codes (S01, B014, E03) instead of names, and delete raw recordings after coding.
- Do not handle real payments in the study. The planted test orders use a price lock only; no money moves.
- Participants can withdraw at any time and have their data deleted.
- Check whether the partner institution or local rules require ethics review before recruiting.

## 9. Analysis and reporting

- **Accuracy:** compute precision, recall and price-edit rate per photo, then median and range by kind of shop, light, and phone class. Compare with the lab eval.
- **Errors:** sort every scan error and every mistake left in a saved list into causes: handwriting, glare, layout, currency, model error, UI misunderstanding.
- **Status QR:** report the scan success rate by route and phone. Compare the saved WhatsApp images with the simulation settings.
- **Interviews:** code the notes by theme (trust, effort, cost, buyer reaction, missing features). Report how many participants raised each theme.
- **Report:** write `evidence/field-study-report.md` with the measures table, what failed and why, and a ranked list of changes. Do not judge success on averages alone: report every shop that could not get a correct list, and why.

## 10. Team and materials

- **Team:** 2 observers per site, 1 local facilitator per language, and 1 coordinator who runs the check-ins and the study phone.
- **Phones:** 2 study phones (one budget Android, one iPhone) for the second-phone QR scans and planted orders.
- **Printed materials:** consent forms, observation forms, a stopwatch app, printed sample Status cards and price lists for practice, and spare key-card paper.
- **Preparation:** a 1-hour briefing with observers on the protocol, the help rule and the forms, practised on the pilot shop.
