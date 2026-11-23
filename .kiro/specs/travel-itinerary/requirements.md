# Requirements Document

## Introduction

The first Collarbone app: a travel advisor and the Itinerary_Agent write one itinerary together. The advisor drops
in a supplier's PDF quote, the agent streams a day-by-day itinerary into the document, and the advisor fixes any
block while the agent keeps writing. The app is a config file, a theme and nine block files in `apps/travel`; it
changes nothing in `skeleton/`. Its blocks are checked by the `block-contract` properties and the `pdf-pagination`
properties; this spec adds no properties of its own (`docs/architecture.md`, section 12).

## Glossary

- **Travel_App**: The Next.js app in `apps/travel` (package `@collarbone/travel`).
- **Itinerary**: The Document the advisor and the agent write together.
- **Itinerary_Agent**: The agent run configured by `apps/travel/collarbone.config.ts` (`agent.role`, `agent.instructions`).
- **Advisor**: The travel advisor using the Travel_App.
- **Supplier_PDF**: A PDF quote or confirmation from a hotel, tour operator or transport company, attached in the chat composer.
- **Travel_Blocks**: The nine block definitions in `apps/travel/blocks/`: `cover`, `statStrip`, `dayHeader`, `activity`, `stay`, `transport`, `gallery`, `priceTable`, `note`.
- **Block_Registry**: The registry built from the Travel_Blocks and the skeleton's text blocks.
- **Mock_Script**: The scripted agent run `AGENT_MODEL=mock:travel-demo` used by tests and the demo.
- **Money**: An amount as a number plus an ISO 4217 currency code, formatted only in the render.

## Requirements

### Requirement 1

**User Story:** As an Advisor, I want the itinerary to open with a cover, so that my client sees the trip, the dates and who it is for at a glance.

#### Acceptance Criteria

1. THE `cover` block SHALL hold a required trip title and destination, a required start and end date, and optional subtitle, "prepared for" name, traveller count and hero image (URL and alt text).
2. THE Itinerary_Agent SHALL use the `cover` block once, as the first block of the Itinerary.
3. WHEN the `cover` block renders in `read` or `print` mode with no hero image, THE `cover` block SHALL render a typographic cover with no image box.

### Requirement 2

**User Story:** As an Advisor, I want a strip of key numbers under the cover, so that my client sees the shape of the trip (days, nights, stays, activities).

#### Acceptance Criteria

1. THE `statStrip` block SHALL hold an optional title and 2 to 6 stats, each with a required value and label.
2. WHEN the `statStrip` block renders at a `doc` container width under 560 px, THE `statStrip` block SHALL wrap its stats onto more rows without truncating a value or a label.

### Requirement 3

**User Story:** As an Advisor, I want each day to start with a clear day header, so that the itinerary reads day by day.

#### Acceptance Criteria

1. THE `dayHeader` block SHALL hold a required day number (integer, at least 1) and title, and an optional date, location and kicker.
2. THE `dayHeader` block SHALL set `pdf.keepWithNext`, so that a day header is never the last line of a page.
3. THE Itinerary_Agent SHALL write one `dayHeader` block before the content of each day, in day order.

### Requirement 4

**User Story:** As an Advisor, I want activities, stays and transport as distinct cards, so that each part of the day has its own designed look.

#### Acceptance Criteria

1. THE `activity` block SHALL hold a required title and an optional time, duration, location, description, link and image.
2. THE `stay` block SHALL hold a required name and number of nights (integer, at least 1) and an optional check-in date, check-out date, room type, description, image, up to 12 amenities and a price as Money.
3. THE `transport` block SHALL hold a required mode (`flight`, `train`, `car`, `ferry`, `bus` or `transfer`), a required departure place and arrival place, and an optional departure time, arrival time, carrier, booking reference, duration and note.
4. THE `activity`, `stay` and `transport` blocks SHALL set `pdf.keepTogether`.

### Requirement 5

**User Story:** As an Advisor, I want photo galleries and notes, so that I can show places and add practical advice.

#### Acceptance Criteria

1. THE `gallery` block SHALL hold 1 to 12 images, each with a required URL and alt text and an optional caption, and an optional gallery caption.
2. WHERE a `gallery` block is taller than one page, THE `gallery` block SHALL declare its rows as the only split points (`pdf.splitAt`).
3. THE `note` block SHALL hold a required text, an optional title and an optional tone (`info` or `important`), and SHALL set `pdf.keepTogether`.

### Requirement 6

**User Story:** As an Advisor, I want a price table with the supplier's prices, so that my client sees what the trip costs and what is included.

#### Acceptance Criteria

1. THE `priceTable` block SHALL hold an optional title, a required currency, 1 to 40 rows each with a required label and amount and an optional note, and optional lists of what is included and excluded.
2. THE `priceTable` block SHALL compute the total from its rows in the render and store no total.
3. WHERE a `priceTable` block is taller than one page, THE `priceTable` block SHALL declare its rows as the only split points (`pdf.splitAt`).

### Requirement 7

**User Story:** As an Advisor, I want to drop in a supplier's PDF and have the agent build the itinerary from it, so that I do not retype the supplier's dates and prices.

#### Acceptance Criteria

1. WHEN the Advisor attaches a PDF of at most 10 MB in the chat composer, THE Travel_App SHALL store it in the `files` table and show it as an attachment tile on the user message.
2. IF the Advisor attaches a file larger than 10 MB or of a type other than PDF or image, THEN THE Travel_App SHALL refuse the file and show the reason under the composer.
3. WHEN a Turn has a Supplier_PDF attached, THE Itinerary_Agent SHALL receive the PDF's content as a file part of the user message.
4. WHEN the Supplier_PDF states a date, a price or a booking reference, THE Itinerary_Agent SHALL use that value in the matching block.
5. IF the Supplier_PDF does not state a value for an optional field, THEN THE Itinerary_Agent SHALL leave that field empty and not invent a value.

### Requirement 8

**User Story:** As an Advisor, I want the agent to write in a fixed order and respect my edits, so that the itinerary is predictable and my corrections stay.

#### Acceptance Criteria

1. THE Itinerary_Agent SHALL write the Itinerary in this order: `cover`, `statStrip`, then for each day a `dayHeader` followed by that day's `transport`, `stay`, `activity`, `gallery` and `note` blocks, then a `priceTable`.
2. WHEN the Itinerary_Agent's change to a block is rejected because the Advisor edited that block, THE Itinerary_Agent SHALL keep the Advisor's version and say so in one short line in the chat (for example "Kept your price: € 520").
3. THE Itinerary_Agent SHALL write at most 4 blocks per `write_blocks` call.

### Requirement 9

**User Story:** As a developer, I want the travel app to be only config, theme and blocks, so that it proves a new profession needs nothing else.

#### Acceptance Criteria

1. THE Travel_App SHALL register exactly the nine Travel_Blocks in `apps/travel/collarbone.config.ts`.
2. THE Travel_App SHALL contain route files that are one-line re-exports of skeleton handlers and pages.
3. THE Travel_App theme (`apps/travel/theme.css`) SHALL override document roles and fonts only and leave every `--color-work-*` token unchanged.
4. THE Travel_App SHALL pass the `block-contract` and `pdf-pagination` properties for every Travel_Block and Fixture.

### Requirement 10

**User Story:** As a developer recording the demo, I want a scripted run of the whole flow, so that tests and the demo need no API key and always look the same.

#### Acceptance Criteria

1. WHERE `AGENT_MODEL` is `mock:travel-demo`, THE Itinerary_Agent SHALL play the Mock_Script: read the attached Supplier_PDF fixture and write a three-day itinerary that uses every Travel_Block.
2. WHEN the end-to-end tests run, THE Travel_App SHALL pass these scenarios with the Mock_Script: reload mid-stream with no lost or duplicated block; close the tab mid-turn and reopen to the finished itinerary; edit a price on day two while the agent writes and keep the edited price; go offline for 10 seconds and see the blocks written meanwhile after reconnecting; switch Desktop, Mobile and PDF and see the same text.
