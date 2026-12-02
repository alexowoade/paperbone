# SnapDose - Requirements

**App Version:** 0.5.0
**Core Version:** Frozen after Dec 1, 2026 (no core changes)

SnapDose turns a photo of a printed prescription into a medication schedule page: each medicine, its dose, and the times to take it.

SnapDose is a reading aid, not medical advice. The user must check every medicine against the label and with a pharmacist or doctor before following the schedule.

## 1. Functional Requirements

### 1.1 Capture
- **FR-1.1:** The user photographs a prescription, or picks the built-in SAMPLE prescription.
- **FR-1.2:** The photo is re-encoded on the device (JPEG, max 2,000 px edge, under 400 KB) and sent once to the vision worker with `kind=prescription`.
- **FR-1.3:** The demo uses only the SAMPLE prescription in `public/sample-prescription.jpg`. It is fictional, marked SAMPLE on its face, and is never a real patient's document.

### 1.2 Reading
- **FR-1.4:** The worker returns, per medicine, the name, strength, dose, frequency, instructions and duration exactly as printed. It does not expand abbreviations, correct doses or add medicines.
- **FR-1.5:** The worker returns no patient or prescriber names, addresses, dates of birth or other personal details.
- **FR-1.6:** A field that cannot be read is null, never a guess.

### 1.3 Check the medicines (Tap-to-Fix)
- **FR-1.7:** Every medicine read is a tap-to-edit card. The user can change any field, add a missing medicine and delete a wrong one.
- **FR-1.8:** Each card shows how the app read the frequency and duration (for example "3 times a day: 8:00 AM, 2:00 PM, 8:00 PM, for 7 days").
- **FR-1.9:** A frequency the app cannot read is flagged "Check with your pharmacist" and is not put on the timed schedule.
- **FR-1.10:** When the worker fails, the screen opens empty so the medicines can be typed in.
- **FR-1.11:** The schedule is shown only after the user confirms they have checked each medicine against the label.

### 1.4 Schedule
- **FR-1.12:** Frequencies are read from plain words and common abbreviations: once/twice/three/four times a day, OD, QD, BD, BID, TDS, TID, QDS, QID, mane, nocte, at night, every N hours, qNh, N-hourly, morning-noon-night patterns such as 1-0-1, and as needed (PRN, when required).
- **FR-1.13:** Default times: once a day 8:00 AM (9:00 PM when the prescription says night or bedtime), twice 8:00 AM and 8:00 PM, three times 8:00 AM, 2:00 PM and 8:00 PM, four times 8:00 AM, 12:00 PM, 4:00 PM and 8:00 PM, every N hours from 8:00 AM. A dose taken before a meal is 30 minutes earlier, so it is apart from after-food doses: "before breakfast" moves the 8:00 AM dose to 7:30 AM; "before food", "before meals" or "before eating" moves every dose (TDS 7:30 AM, 1:30 PM, 7:30 PM). The card says "before breakfast" or "before food" in its reading when a time moved.
- **FR-1.14:** As-needed medicines are listed separately with their minimum interval and daily maximum when printed, never on the timed schedule.
- **FR-1.15:** Durations ("x 7 days", "for 2 weeks", "7/7") give a last day from the start date, which the user can change.
- **FR-1.16:** The schedule groups doses by time of day and shows each dose and instruction (for example "after food").

### 1.5 Saved schedule and share link
- **FR-1.17:** After confirmation, the studio saves the medicines as printed and the first day in localStorage (`snapdose.schedule`), so a reload reopens the schedule. Nothing else is stored: no photo, no dose times, no patient or prescriber details.
- **FR-1.17a:** Before confirmation, the medicines as the worker read them are kept in localStorage as a draft (`snapdose.draft`, the same six fields, no first day). With no saved schedule, a reload reopens the check screen from the draft and says the scan was restored; the photo is not. Confirming, Start again and "Remove this schedule from this device" delete the draft. Picking a new photo (or the SAMPLE) deletes it before the worker is called, and the new results become the draft; a failed scan leaves none. A damaged draft is dropped whole.
- **FR-1.18:** "Remove this schedule from this device" deletes the saved schedule.
- **FR-1.19:** The studio offers a share link `https://snapdose-view.pages.dev/#d=<lz-string data>` with Copy and Share on WhatsApp. The link holds the same fields as the saved schedule. It says that anyone with the link can see the medicines.
- **FR-1.20:** The viewer origin (`snapdose-view.pages.dev`) is read-only. It validates the link, works out the times again with the same rules, shows the disclaimer, stores nothing and never calls the vision worker. The studio origin never renders a schedule link.

### 1.6 Dose reminders
- **FR-1.21:** When the schedule is shown after "Show my schedule", the studio asks for notification permission (from that click, as Firefox and Safari require), unless notifications are blocked, unsupported, already on, or the user turned reminders off earlier. After a reload, a "Turn on dose reminders" button asks instead.
- **FR-1.22:** A reminder is a browser notification titled "Time for <medicine> <strength>", with the dose, the instructions, the dose time and "Check the label before you take it."
- **FR-1.23:** Reminders come only from the saved schedule, at the times buildSchedule gives (the schedule page's rules), from the first day to each course's last day. As-needed medicines and unreadable frequencies never get reminders.
- **FR-1.24:** Each dose is announced once. A dose that fell due while the page was closed is announced only if it is under 10 minutes late; older missed doses are not announced, to avoid a late "take it now" leading to a double dose.
- **FR-1.25:** The card says reminders only appear while SnapDose is open in this browser and are not an alarm. A service worker (`public/sw.js`, no caching, no data) lets Android Chrome show notifications. The viewer has no reminders.
- **FR-1.25a:** While reminders are on, a "Test reminder" button beside "Turn off reminders" shows a notification at once ("Test reminder from SnapDose"), through the same path and options as a dose reminder, with its own tag each time so it alerts again. The card then says what to check if it did not appear, sound or vibrate. It does not change which doses have been announced.

### 1.7 Calendar export
- **FR-1.26:** "Download calendar" on the studio's schedule page saves `snapdose-schedule-<first day>.ics` with one VEVENT per medicine and dose time, repeating daily for the course (`RRULE:FREQ=DAILY;COUNT=<course days>`): SUMMARY "<medicine> <strength>: <dose>", a 15-minute DURATION and a DISPLAY VALARM at the dose time (TRIGGER:PT0S). The sample gives five series: Amoxicillin at 8:00 AM, 2:00 PM and 8:00 PM, COUNT=7 each; Omeprazole COUNT=14; Cetirizine COUNT=5.
- **FR-1.27:** The series come from buildSchedule's times, from the first day to each course's last day; expanded, they are exactly the doses the in-app reminders announce. A small-hours dose starts on the morning after the first day. A medicine with no printed duration is covered for 30 days (COUNT=30), and the page says so. As-needed and unreadable medicines never become events, and the page lists them as left out.
- **FR-1.28:** DTSTART is a floating local date-time (no Z, no TZID). Lines are folded at 75 octets with CRLF, never splitting a multi-byte character. Text is escaped per RFC 5545. UIDs are stable for the same series. The file holds only medicine fields and the disclaimer.

## 2. Non-Functional Requirements
- **NFR-2.1:** Zero backend beyond the shared vision worker. No accounts. Only a confirmed schedule and the unconfirmed scan draft are stored (see 1.5); the photo is never stored.
- **NFR-2.2:** Touch targets at least 44 px, text at least 14 px, WCAG AA contrast.
- **NFR-2.3:** Every screen says the schedule is a reading aid and must be checked with a pharmacist or doctor.
- **NFR-2.4:** The UI says plainly that the photo is sent to the vision service (Google Gemini) to be read.

## 3. Out of scope
- In-app reminders while the page is closed (no push server; the calendar export covers this), multiple prescriptions, drug interaction checks, and any dosing advice.
