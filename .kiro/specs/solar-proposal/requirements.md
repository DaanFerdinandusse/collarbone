# Requirements: solar-proposal

## Introduction

Amberline is the second app on the Collarbone skeleton (`apps/solar`). A solar installer and the agent make one
document together: the proposal the installer sends to a homeowner. The app adds six blocks, a theme with a warm amber
accent and a mock script. Prose (introduction, closing) uses the skeleton's text blocks.

## User stories

- As an installer, I describe the house and the system and get a first draft of the proposal I can edit.
- As an installer, when I change a figure (20 panels instead of 16) the agent changes every block that figure drives.
- As a homeowner, I read one clear page with the roof, the equipment, the yearly production, the payback and my ways to pay.

## Requirements

### 1. Cover (`cover`)
Shows the homeowner, the address, the proposal date and the system size in kW. The system size is computed from the roof layout
(panels x `panelWatts` / 1000) and never stored.
Required: `homeowner`, `address`, `date` (YYYY-MM-DD). Optional: `title`, `installer`.
PDF: `keepTogether`. The agent writes exactly one, first.

### 2. Roof layout (`roofLayout`)
A drawn roof plan in SVG, no photo. One to four planes, each with `label`, `panels`, `columns`, `orientation` (eight compass points)
and `tilt`; the panels are drawn in rows and columns, a compass arrow shows the facing and a side profile the tilt. The total panel
count and the kW are derived in the render. Required: `panelWatts`, the one place the panel count and wattage are written. Optional: `title`, `note`. PDF: `keepTogether`.

### 3. Equipment (`equipment`)
One to six items (panel, inverter, battery), each with `kind`, `model`, `warrantyYears` and optional `quantity` (not for panels), `spec`.
Optional: `title`, `note`. PDF: `keepTogether`. The panel quantity is computed from the roof layout's total panel count, never stored.

### 4. Yearly production (`production`)
A bar chart in CSS of 12 monthly kWh values. Required: `kwhPerKw` (yearly kWh per kW at the site). The months and the yearly total are computed
from the roof layout's system size times `kwhPerKw`, spread over the year by a fixed season curve, and never stored. Optional: `usageKwh`
(shows the share of the home's use the system covers), `title`, `note`. PDF: `keepTogether`.

### 5. Payback (`payback`)
Required `currency`, `cost`, `pricePerKwh`. Optional `selfUsePercent`, `priceRise` (percent per year), `title`, `note`. The yearly saving is computed from the production block's yearly total times `pricePerKwh` (times the self-use share) and never stored. An SVG curve of the cumulative
position over 25 years, with a marker where it crosses zero; the payback year and the 25-year gain are computed in the render. PDF: `keepTogether`.

### 6. Financing (`financing`)
One to three options side by side (cash, loan, lease), each with `kind` and optional `upfront`, `monthly`, `termYears`, `ratePercent`, `note`;
required `currency`. Optional `title`, `note`. PDF: `keepTogether`. Cash shows the payback block's cost and a loan's monthly amount is computed from that cost, the down payment, `termYears` and `ratePercent`; neither is stored. A lease's `monthly` is the lessor's quote.

### 7. The agent
Role: assistant to a solar installer. Block order: cover, an introduction paragraph, roofLayout, equipment, production, payback, financing, a closing paragraph.
**The numbers agree because they are computed, not typed**: the agent writes only inputs (roof planes and watts, kWh per kW, cost, price per kWh, loan terms) and never restates
a computed number (kW, panel total, kWh, saving, loan amount) in a note, a paragraph or the chat. When the installer changes the panel count the agent updates the roof layout
(and the price when it changes); every other figure follows. The blocks that read others have a `fixtureDoc`.
Blocks 1 to 4 per `write_blocks` call; the installer's edits win and the agent says so.

### 8. Attachments
None in this version.

### 9. Look
Warm amber accent inside the document (theme `--color-accent*`), never blue; the `--color-work-*` tokens are untouched.
Fonts: Fraunces, Source Serif 4, Figtree, IBM Plex Mono.
