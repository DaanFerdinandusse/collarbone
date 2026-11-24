Three things in the quote app (`apps/quote`) need fixing. I tried it with a real model and looked at the PDF.

1. The subtotal was wrong. I asked the agent to change the tiling from 18.5 to 22 square metres. It updated the row,
   but typed 3940 as the subtotal; the rows add up to 3625. A quote must never show a total that does not match its
   rows. The template now lets a block read the whole document (`doc` in `Render`, see the blocks steering): make the
   totals block compute its subtotal from every line-item block in the document, and take `subtotal` out of its
   schema, the agent's instructions and the mock script. The total must also follow when I edit a row by hand.
2. In the PDF the "Section total" row of a line-items table can land alone at the top of the next page. It must stay
   with the last row of its table.
3. With all details given, the agent asked me three questions before writing anything, because its instructions tell
   it to ask for what is missing. Change the instructions: draft with what is known, leave unknown optional fields
   out, and name what is missing in the closing line. It must still never invent a price.

Also: in the editor the schedule's phase titles are cut off ("First fix plumbing and ele"). Let them wrap.

Do not edit anything under skeleton/. Do not commit. Run the Verify step of the new-profession-app skill for this app
when you are done, and finish with a short report: what you changed, each command with its result, and anything in
the template or its instructions that was wrong or missing.
