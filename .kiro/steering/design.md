---
inclusion: fileMatch
fileMatchPattern: ["skeleton/src/ui/**/*", "skeleton/src/editor/**/*", "skeleton/src/print/**/*", "apps/*/blocks/**/*", "apps/*/theme.css", "apps/*/app/**/*.tsx"]
---
# Design rules (contract section 10)

North star: the document is the beautiful object; the tool is the warm, quiet room around it. Chat is a means,
the document is the centrepiece, and the agent's visible craft is the show.

## Tokens

- All tokens live in `skeleton/src/ui/tokens.css`: warm paper, ink, one terracotta accent. Light only.
- An app theme (`apps/<app>/theme.css`) overrides **document roles and fonts only**.
- Agent-work colours `--color-work-*` are fixed and **never themed**, so "the agent is working" looks the same
  in every app.
- No hard-coded colours in blocks or UI. Use `var(--color-*)`, `var(--font-*)`, `var(--radius-*)`.
  The skeleton shell is plain CSS with a `cb-` prefix; blocks may use Tailwind with the tokens as arbitrary values
  (`bg-(--color-card)`, `rounded-(--radius-lg)`).
- Type: a display serif for editorial moments, a sans for UI, a mono for labels (uppercase, tracked, sparing).
  Fixed, compact sizes in the shell; no fluid hero type in chrome.

## The settled layout rule (law)

Nothing jumps. Streamed elements reserve their final space and reveal in place: "arrival is a fill, not a
shove". A component is the same size in every state. Transient UI (menus, toasts, popovers) floats and never
reflows the page. Audit: trigger the surface and watch one fixed point; if anything painted hops, reserve space.

## Streaming look

- A ghost (block still streaming) shows the block's reserved footprint (`skeleton.minHeight`) with the work
  wash, faint bones and a linear 1.4 s shimmer; the real block replaces it in place with a crossfade and fields
  assembling in `data-assemble` order.
- The block the agent is writing wears the active ring and a small "Agent is writing" chip, and is not editable.
  Every other block stays editable.
- Motion is state, not choreography: ease-out-quart, 150 to 220 ms for UI, 260 ms for reveals, 550 ms veil-out.
  Everything honours `prefers-reduced-motion`.

## Blocks

- Every block has a designed appearance; a flat, generic rendering is a defect.
- One render for editor, read page, mobile and PDF. If the PDF differs from the read page beyond pagination,
  that is a bug. Layout responds to the `doc` container, never the viewport.
- Structure through hairlines, not boxes. 7 px button radius, 11 px card radius where boxed.
- In edit mode a block still reads like the document: the seats of empty optional fields (`data-edit-only`) and
  pickers laid over photos (`data-edit-overlay`) appear only where the person works (see the `blocks` steering file).

## Banned

Grey-on-grey; SaaS blue; gradients (except the fixed work shimmer); glass; glow; heavy shadows; nested cards;
spinners where a reveal is possible; a skeleton that does not match the final size; raw JSON on screen;
walls of agent prose; symmetric chat bubbles; candy (stickers, badges, confetti); emoji as icons; jumpy
layout; CSS `color-mix` on user-chosen brand colours.

## Copy

Plain words, no jargon, no product names of other companies. App-specific copy ("Building the itinerary")
comes from the app config, never from the skeleton.
