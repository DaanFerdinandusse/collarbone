# Implementation Plan: solar-proposal

## Tasks

- [x] 1. Scaffold with `pnpm new:app solar`; fonts in `app/layout.tsx`; `theme.css` with the amber accent
- [x] 2. Helpers `blocks/fields.ts` and `blocks/parts.tsx`
- [x] 3. Blocks: `cover`, `roofLayout`, `equipment`, `production`, `payback`, `financing`
- [x] 4. `collarbone.config.ts` with the agent's role, instructions (the numbers agree) and starters
- [x] 5. Mock script `mock/solar-demo.ts`: a 16-panel draft, then "Make it 20 panels instead of 16."
- [x] 6. Verify: typecheck, lint, test, test:blocks, test:pdf; look at the app
