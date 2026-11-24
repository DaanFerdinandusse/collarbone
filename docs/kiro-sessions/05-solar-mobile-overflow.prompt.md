`pnpm test:smoke solar` fails:

    FAIL solar: the Mobile view does not scroll sideways -- [{"scrollsBy":8,"blocks":{"production":8}}]

In the editor's Mobile view (a 390 px phone frame, edit mode) the `production` block is 8 px wider than the
document, so the whole document scrolls sideways. The block contract passes, so read and print are fine; it is the
edit render.

Fix it in the block. `pnpm test:smoke solar` must pass, and so must `APP=solar pnpm test:blocks` and
`APP=solar pnpm test:pdf`. Do not edit anything under skeleton/. Do not commit. Finish with what was wrong, what
you changed, and each command with its result.
