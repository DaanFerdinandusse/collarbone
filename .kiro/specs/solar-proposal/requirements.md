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
Shows the homeowner, the address, the proposal date and the system size in kW.
Required: `homeowner`, `address`, `date` (YYYY-MM-DD), `systemKw`. Optional: `title`, `installer`.
PDF: `keepTogether`. The agent writes exactly one, first.

### 2. Roof layout (`roofLayout`)
A drawn roof plan in SVG, no photo. One to four planes, each with `label`, `panels`, `columns`, `orientation` (eight compass points)
and `tilt`; the panels are drawn in rows and columns, a compass arrow shows the facing and a side profile the tilt. The total panel
count (and with optional `panelWatts` the kW) is derived in the render. Optional: `title`, `panelWatts`, `note`. PDF: `keepTogether`.

### 3. Equipment (`equipment`)
One to six items (panel, inverter, battery), each with `kind`, `model`, `quantity`, `warrantyYears` and optional `spec`.
Optional: `title`, `note`. PDF: `keepTogether`. The panel quantity equals the roof layout's total panel count.

### 4. Yearly production (`production`)
A bar chart in CSS of exactly 12 monthly kWh values; the yearly total is added up in the render, never stored. Optional: `usageKwh`
(shows the share of the home's use the system covers), `title`, `note`. PDF: `keepTogether`.

### 5. Payback (`payback`)
Required `currency`, `cost`, `yearlySaving`. Optional `priceRise` (percent per year), `title`, `note`. An SVG curve of the cumulative
position over 25 years, with a marker where it crosses zero; the payback year and the 25-year gain are computed in the render. PDF: `keepTogether`.

### 6. Financing (`financing`)
One to three options side by side (cash, loan, lease), each with `kind` and optional `upfront`, `monthly`, `termYears`, `ratePercent`, `note`;
required `currency`. Optional `title`, `note`. PDF: `keepTogether`.

### 7. The agent
Role: assistant to a solar installer. Block order: cover, an introduction paragraph, roofLayout, equipment, production, payback, financing, a closing paragraph.
**The numbers agree**: panel count (roof planes = equipment quantity), kW = panels x watts / 1000 (cover, roof), yearly kWh (production), saving and cost (payback),
cash upfront (financing). When the installer changes one figure the agent updates every block it drives in the same turn and says what changed.
Blocks 1 to 4 per `write_blocks` call; the installer's edits win and the agent says so.

### 8. Attachments
None in this version.

### 9. Look
Warm amber accent inside the document (theme `--color-accent*`), never blue; the `--color-work-*` tokens are untouched.
Fonts: Fraunces, Source Serif 4, Figtree, IBM Plex Mono.
