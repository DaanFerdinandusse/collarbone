# Requirements Document

## Introduction

The first Collarbone app, Tidewell: a travel advisor and the Itinerary_Agent write one itinerary together. The
advisor describes the trip (or drops in a supplier's PDF quote), the agent streams a day-by-day itinerary into the
document, and the advisor fixes any block while the agent keeps writing. The app is a config file, a theme, nine
block files with two helper modules, and the thin scaffold every app carries, in `apps/travel`; it changes nothing
in `skeleton/`. Its blocks are checked by the `block-contract` properties and the `pdf-pagination` properties; this
spec adds no properties of its own (`docs/architecture.md`, section 12).

## Glossary

- **Travel_App**: The Next.js app in `apps/travel` (package `travel`, app name "Tidewell").
- **Itinerary**: The Document the advisor and the agent write together.
- **Itinerary_Agent**: The agent run configured by `apps/travel/collarbone.config.ts` (`agent.role`, `agent.instructions`, `agent.starters`).
- **Advisor**: The travel advisor using the Travel_App.
- **Supplier_PDF**: A PDF quote or confirmation from a hotel, tour operator or transport company, attached in the chat composer.
- **Travel_Blocks**: The nine block definitions in `apps/travel/blocks/`: `cover`, `statStrip`, `dayHeader`, `activity`, `stay`, `transport`, `gallery`, `priceTable`, `note`.
- **Photo_Library**: The 16 photos in `apps/travel/public/photos/` with their manifest in `apps/travel/blocks/photos.ts`; a photo field holds a library id or an https URL.
- **Block_Registry**: The registry built from the Travel_Blocks and the skeleton's text blocks.
- **Mock_Script**: The scripted agent run `AGENT_MODEL=mock:travel-demo` in `apps/travel/mock/travel-demo.ts`, used by tests and the demo.
- **Money**: An amount as a number plus an ISO 4217 currency code, formatted only in the render.

## Requirements

### Requirement 1

**User Story:** As an Advisor, I want the itinerary to open with a cover, so that my client sees the trip, the dates and who it is for at a glance.

#### Acceptance Criteria

1. THE `cover` block SHALL hold a required trip title, destination, start date and end date (the end date not before the start date), and an optional subtitle, "prepared for" name, traveller count (1 to 60), advisor name and hero photo from the Photo_Library.
2. THE Itinerary_Agent SHALL use the `cover` block once, as the first block of the Itinerary.
3. WHEN the `cover` block renders with no hero photo, THE `cover` block SHALL render a typographic cover with no image box.

### Requirement 2

**User Story:** As an Advisor, I want a strip of key numbers under the cover, so that my client sees the shape of the trip (nights, cities, train rides, total price).

#### Acceptance Criteria

1. THE `statStrip` block SHALL hold an optional title and 2 to 6 stats, each with a required value (text, at most 24 characters) and label.
2. WHEN the `doc` container is too narrow for every stat on one row, THE `statStrip` block SHALL wrap its stats onto more rows without truncating a value or a label.

### Requirement 3

**User Story:** As an Advisor, I want each day to start with a clear day header, so that the itinerary reads day by day.

#### Acceptance Criteria

1. THE `dayHeader` block SHALL hold a required day number (integer, 1 to 366) and title, and an optional date, location and one-sentence summary.
2. THE `dayHeader` block SHALL set `pdf.keepTogether` and `pdf.keepWithNext`, so that a day header is never split and never the last line of a page.
3. THE Itinerary_Agent SHALL write one `dayHeader` block before the content of each day, in day order.

### Requirement 4

**User Story:** As an Advisor, I want activities, stays and transport as distinct cards, so that each part of the day has its own designed look.

#### Acceptance Criteria

1. THE `activity` block SHALL hold a required title and an optional start time (HH:MM), duration in minutes, location, description, price per person as Money, photo and link.
2. THE `stay` block SHALL hold a required name and number of nights (integer, 1 to 90) and an optional location, check-in date, check-out date (after the check-in date), room type, board (`Room only`, `Breakfast included`, `Half board`, `Full board` or `All inclusive`), price per night as Money, description, up to 12 amenities and photo.
3. THE `transport` block SHALL hold a required mode (`flight`, `train`, `car`, `ferry`, `bus` or `transfer`), a required departure place and arrival place as plain text, and an optional departure and arrival code, departure and arrival time (HH:MM), duration in minutes, carrier, service number, travel class, booking reference and note.
4. THE `activity`, `stay` and `transport` blocks SHALL set `pdf.keepTogether`.

### Requirement 5

**User Story:** As an Advisor, I want photo galleries and notes, so that I can show places and add practical advice.

#### Acceptance Criteria

1. THE `gallery` block SHALL hold 2 to 5 images, each with a required photo and an optional caption, and an optional gallery caption.
2. THE `gallery` block SHALL set `pdf.keepTogether`, so that a gallery is printed on one page.
3. THE `note` block SHALL hold a required text, an optional title and an optional tone (`info`, labelled "Advisor's tip", or `important`), and SHALL set `pdf.keepTogether`.

### Requirement 6

**User Story:** As an Advisor, I want a price table with the supplier's prices, so that my client sees what the trip costs and what is included.

#### Acceptance Criteria

1. THE `priceTable` block SHALL hold an optional title, a required currency, 1 to 40 rows each with a required label and amount (negative for a discount) and an optional note, an optional traveller count (2 to 60), and optional lists of what is included and excluded (up to 12 items each).
2. THE `priceTable` block SHALL compute the total, and the total per person when a traveller count is set, from its rows in the render and store no total.
3. THE `priceTable` block SHALL declare its rows as its split points (`pdf.splitAt: '[data-row]'`), so that a table taller than a page breaks only between rows.

### Requirement 7

**User Story:** As an Advisor, I want to drop in a supplier's PDF and have the agent build the itinerary from it, so that I do not retype the supplier's dates and prices.

#### Acceptance Criteria

1. WHEN the Advisor attaches a PDF or an image of at most 10 MB in the chat composer, THE Travel_App SHALL store it in the `files` table and show it as an attachment tile on the user message.
2. IF the Advisor attaches a file larger than 10 MB or of a type other than PDF or image, THEN THE Travel_App SHALL refuse the file and show the reason under the composer.
3. WHEN a Turn has a Supplier_PDF attached, THE Itinerary_Agent SHALL receive the PDF's content as a file part of the user message.
4. WHEN the Supplier_PDF states a date, a price or a booking reference, THE Itinerary_Agent SHALL use that value in the matching block.
5. IF the Supplier_PDF does not state a value for an optional field, THEN THE Itinerary_Agent SHALL leave that field empty and not invent a value.

### Requirement 8

**User Story:** As an Advisor, I want the agent to write in a predictable order and respect my edits, so that the itinerary reads well and my corrections stay.

#### Acceptance Criteria

1. THE Itinerary_Agent SHALL write the Itinerary in this order: one `cover`, a `statStrip`, then for each day in day order a `dayHeader` followed by that day's blocks in the order they happen (`transport`, `stay` on the day of check-in, `activity`, at most one `gallery`, and a `note` when there is a tip), then one `priceTable` whose total matches the `statStrip`, then closing notes or a short paragraph signed by the advisor.
2. WHEN the Itinerary_Agent's change to a block is rejected because the Advisor edited that block, THE Itinerary_Agent SHALL keep the Advisor's version and say so in one short line in the chat (for example "Kept your price: € 520").
3. THE Itinerary_Agent SHALL write at most 4 blocks per `write_blocks` call.

### Requirement 9

**User Story:** As a developer, I want the travel app to be config, theme and blocks plus the shared scaffold, so that it proves a new profession needs nothing else.

#### Acceptance Criteria

1. THE Travel_App SHALL register exactly the nine Travel_Blocks in `apps/travel/collarbone.config.ts`.
2. THE Travel_App SHALL keep its route and page files thin: each API route file re-exports one handler from `collarbone.server.ts` or from `createPrintApi(app)`, and the pages hold only the wiring Next.js needs (the `create` server action on the home page, the client wrapper `app/w/[docId]/app-workspace.tsx`).
3. THE Travel_App theme (`apps/travel/theme.css`) SHALL override document roles and fonts only and leave every `--color-work-*` token unchanged.
4. THE Travel_App SHALL pass the `block-contract` and `pdf-pagination` properties for every Travel_Block and Fixture.

### Requirement 10

**User Story:** As a developer recording the demo, I want a scripted run of the whole flow, so that tests and the demo need no API key and always look the same.

#### Acceptance Criteria

1. WHERE `AGENT_MODEL` is `mock:travel-demo`, THE Itinerary_Agent SHALL play the Mock_Script: turn 1 writes a five-day Lisbon to Porto itinerary (14 to 18 May 2027, for Anna and Tom Whitfield) that uses every Travel_Block, in batches of 1 to 4 blocks with a chat line between batches, in about 40 seconds; turn 2 reads the document, updates the day 3 header and the Pena Palace activity and removes the Quinta da Regaleira activity; turn 3 answers in text only.
2. WHEN the end-to-end tests run, THE Travel_App SHALL pass these scenarios with the Mock_Script: the demo turn streams ghosts that become real blocks and only real blocks are saved; a reload mid-stream ends in the same document with no duplicate block or reply text; the Advisor's edits to a paragraph and a card field while the agent writes both persist; the agent's update of a block the Advisor just edited is rejected and the Advisor's version stays; a locked block rejects typing; fast typing across saves loses no character and keeps the caret; offline mid-turn, the edit and the agent's blocks all arrive once back online; closing the tab mid-run and reopening shows the finished document; two tabs follow one run and a stop in one stops both; offline for 10 seconds, the tab catches up; a double submit starts one run and a second prompt gets 409; stop saves the partial reply once; a tool error is shown in the chat and leaves the document untouched; a finished turn id sent again replays the saved reply; a reconnecting tab resets to a turn another tab started; the PDF of the demo document is a valid PDF holding its texts with no card split across pages.
3. WHEN the end-to-end tests run, THE Travel_App SHALL show the same text in Desktop, Mobile and PDF view, and SHALL refuse an attachment over 10 MB.
