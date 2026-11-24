Build a new app on this template for solar installers who send a proposal to a homeowner.

Name the app folder `solar`; choose the display name yourself.

The document is a solar proposal. It needs blocks for:
- a cover: the homeowner, the address, the proposal date and the system size in kW;
- the roof layout: a drawn roof plan with the panels placed on it (rows and columns of panels, their number,
  orientation and tilt), not a photo;
- equipment: the panels, the inverter and the battery if there is one, each with model, quantity and warranty;
- yearly production: a bar chart of the expected production per month in kWh, with the yearly total;
- payback: the cost, the yearly saving and a curve that shows the year the system has paid for itself;
- financing: one to three ways to pay (cash, loan, lease) side by side, with the monthly amount.
Use the skeleton's text blocks for the introduction and other prose.

The numbers must agree with each other: when the installer asks for 20 panels instead of 16, the agent updates the
roof layout, the equipment, the production chart and the payback so they match. Say so in the agent's instructions.

Draw charts and the roof plan with SVG or CSS inside the block. Do not add a chart library.

Follow the new-profession-app skill and the steering files. Use a warm amber accent, not blue. Do not edit anything
under skeleton/. Do not commit.

You are done when every command in the skill's Verify step passes for this app. Finish with a short report: what
you built, each command you ran with its result, anything that still fails, and anything in the template or its
instructions that was wrong, missing or got in your way.
