// The scripted demo (AGENT_MODEL=mock:travel-demo): what the automated tests and the first demo
// recording play. Turn 1 builds a five-day Lisbon to Porto itinerary in small batches; turn 2 answers
// "make day 3 slower" with two updates and a removal; turn 3 answers a question in text only.
// Every batch is its own model call (text between them), so each anchors after what is already there.

import { defineMockScript, type MockContext, type MockStep, type MockTurn } from "@collarbone/skeleton/testing"

type Item = { type: string } & Record<string, unknown>

/** Tool input chunks are paced so the whole first turn plays in about 40 seconds. */
const WRITE_MS = 60
const SAY_MS = 60

const say = (text: string): MockStep => ({ say: text, chunkMs: SAY_MS })

const lastId = ({ outline }: MockContext): string | null => outline.at(-1)?.id ?? null

const write = (...blocks: Item[]): MockStep => ({
  tool: "write_blocks",
  input: (ctx: MockContext) => ({ after: lastId(ctx), blocks }),
  chunkMs: WRITE_MS,
})

const paragraph = (text: string): Item => ({ type: "paragraph", text })

// Day 3 is written in turn 1 and changed in turn 2, so its blocks are named.
const day3 = {
  header: {
    type: "dayHeader",
    day: 3,
    title: "Into the hills of Sintra",
    date: "2027-05-16",
    location: "Sintra",
    summary: "A palace in the clouds, lunch by the sea at Colares and an afternoon in a garden full of riddles.",
  },
  pena: {
    type: "activity",
    title: "Pena Palace with a private guide",
    time: "09:30",
    durationMinutes: 150,
    location: "Sintra",
    description:
      "Ana meets you at the gate before the coaches arrive and takes you through the royal apartments and out onto the terraces, where on a clear morning you can see the sea.",
    price: { amount: 95, currency: "EUR" },
    photo: "sintra-palace",
  },
  regaleira: {
    type: "activity",
    title: "Quinta da Regaleira and the initiation well",
    time: "15:30",
    durationMinutes: 120,
    location: "Sintra",
    description:
      "A romantic estate of grottoes, towers and tunnels. Walk down the spiral well and out through the tunnel to the lake.",
    price: { amount: 15, currency: "EUR" },
    photo: "sintra-forest-path",
  },
} satisfies Record<string, Item>

/** The blocks after the day 3 header, up to the next day: the activities turn 2 changes. */
function dayThree({ outline }: MockContext) {
  const start = outline.findIndex((item) => item.type === "dayHeader" && (item.data as { day?: unknown }).day === 3)
  if (start < 0) throw new Error("travel-demo: the document has no day 3.")
  const next = outline.findIndex((item, index) => index > start && item.type === "dayHeader")
  const blocks = outline.slice(start + 1, next < 0 ? undefined : next)
  const titled = (title: string) => {
    const found = blocks.find((item) => (item.data as { title?: unknown }).title === title)
    if (!found) throw new Error(`travel-demo: day 3 has no "${title}".`)
    return found.id
  }
  return { header: outline[start].id, pena: titled(day3.pena.title), regaleira: titled(day3.regaleira.title) }
}

const buildItinerary: MockTurn = [
  say(
    "Here is a first draft: five days from Lisbon to Porto, at an easy pace. I'll start with the cover and the key figures.",
  ),
  write(
    {
      type: "cover",
      title: "Lisbon to Porto, slowly",
      destination: "Portugal",
      startDate: "2027-05-14",
      endDate: "2027-05-18",
      subtitle: "Five days of tiled streets, a palace in the clouds and a river lined with vines.",
      preparedFor: "Anna & Tom Whitfield",
      travellers: 2,
      advisor: "Marta Reis",
      photo: "lisbon-alfama-rooftops",
    },
    {
      type: "statStrip",
      stats: [
        { value: "5", label: "Days" },
        { value: "4", label: "Nights" },
        { value: "2", label: "Hotels" },
        { value: "€2,446", label: "Total for two" },
      ],
    },
    paragraph(
      "Anna and Tom, this is the trip we talked about: three slow days in Lisbon with a morning in Sintra, the train north along the coast, and a last day among the vineyards of the Douro. Nothing starts before half past nine.",
    ),
  ),
  say("Day 1: arrival, the hotel and a first evening in the Alfama."),
  write(
    {
      type: "dayHeader",
      day: 1,
      title: "Arrival in Lisbon",
      date: "2027-05-14",
      location: "Lisbon",
      summary: "A driver at the gate, a balcony over the rooftops and a first dinner within earshot of fado.",
    },
    {
      type: "transport",
      mode: "transfer",
      from: "Lisbon Airport",
      fromCode: "LIS",
      to: "Casa do Largo, Chiado",
      durationMinutes: 30,
      carrier: "Private driver",
      note: "Your driver waits in the arrivals hall with a sign in your name and tracks your flight, so a delay costs you nothing.",
    },
    {
      type: "stay",
      name: "Casa do Largo",
      nights: 3,
      location: "Chiado, Lisbon",
      checkIn: "2027-05-14",
      checkOut: "2027-05-17",
      roomType: "Deluxe room with balcony",
      board: "Breakfast included",
      pricePerNight: { amount: 240, currency: "EUR" },
      description:
        "A restored townhouse on a quiet square, five minutes' walk from the river. I asked for the top floor: the balcony looks over the rooftops to the water.",
      amenities: ["Balcony", "Rooftop bar", "Late checkout"],
      photo: "lisbon-hotel-room",
    },
    {
      type: "activity",
      title: "Sunset walk through the Alfama, then dinner with fado",
      time: "18:30",
      durationMinutes: 210,
      location: "Alfama, Lisbon",
      description:
        "An easy walk up through the oldest quarter to the viewpoint at Santa Luzia for the last light, then a small family tasca where the singers sit between the tables.",
      price: { amount: 90, currency: "EUR" },
      photo: "lisbon-miradouro",
    },
  ),
  say("Day 2 is for wandering: the tram, the tiles and the best custard tarts in town."),
  write(
    {
      type: "dayHeader",
      day: 2,
      title: "Trams, tiles and custard tarts",
      date: "2027-05-15",
      location: "Lisbon",
      summary: "A free day with a few good ideas and no alarm clock.",
    },
    paragraph(
      "Take the old tram up through Graça in the morning, before it fills. Get off at the top, wander back down through the Mouraria and its tiled facades, and stop wherever the coffee smells good.",
    ),
    {
      type: "activity",
      title: "Custard tarts in Belém, still warm",
      time: "15:00",
      durationMinutes: 90,
      location: "Belém, Lisbon",
      description:
        "Take the riverside tram west for the original recipe, eaten warm with cinnamon at the marble counter.",
      price: { amount: 20, currency: "EUR" },
      photo: "lisbon-custard-tarts",
    },
    {
      type: "gallery",
      images: [
        { photo: "lisbon-tram-street", caption: "The tram up to Graça" },
        { photo: "lisbon-azulejo-facade", caption: "Tiles in the Mouraria" },
        { photo: "lisbon-alfama-rooftops", caption: "Rooftops from Santa Luzia" },
      ],
    },
  ),
  say("Day 3 goes up into the hills of Sintra, with a guide for the palace."),
  write(
    day3.header,
    day3.pena,
    {
      type: "activity",
      title: "Long lunch by the sea at Colares",
      time: "13:00",
      durationMinutes: 120,
      location: "Azenhas do Mar",
      description:
        "Grilled fish on a terrace above the ocean pool, with the white village tumbling down the cliff beside you.",
    },
    day3.regaleira,
  ),
  say("A practical note for Sintra, then on to Porto."),
  write({
    type: "note",
    tone: "important",
    title: "Timed tickets for Sintra",
    text: "Pena Palace only lets visitors in at the time on their ticket. I have booked 09:30; if you are running late, call Ana, not the ticket office.",
  }),
  say("Day 4: the train north and an evening on the Porto riverfront."),
  write(
    {
      type: "dayHeader",
      day: 4,
      title: "North by train to Porto",
      date: "2027-05-17",
      location: "Porto",
      summary: "Three hours along the coast, then the river, the bridges and grilled sardines.",
    },
    {
      type: "transport",
      mode: "train",
      from: "Lisbon Santa Apolónia",
      to: "Porto Campanhã",
      departs: "09:39",
      arrives: "12:28",
      durationMinutes: 169,
      carrier: "National rail",
      service: "Alfa Pendular 125",
      travelClass: "Comfort class",
      note: "Coach 2, seats 41 and 42. Sit on the left for the sea after Coimbra.",
    },
    {
      type: "stay",
      name: "Casa da Ribeira",
      nights: 1,
      location: "Ribeira, Porto",
      checkIn: "2027-05-17",
      checkOut: "2027-05-18",
      roomType: "River-view room",
      board: "Breakfast included",
      pricePerNight: { amount: 210, currency: "EUR" },
      description: "Eight rooms in a merchant's house on the river, with a lounge that feels like a friend's library.",
      photo: "porto-hotel-lounge",
    },
    {
      type: "activity",
      title: "Sardines and vinho verde on the riverfront",
      time: "20:00",
      durationMinutes: 120,
      location: "Ribeira, Porto",
      description: "A table outside at a tasca two doors from the hotel. Order whatever came in that morning.",
      price: { amount: 45, currency: "EUR" },
      photo: "porto-grilled-sardines",
    },
  ),
  say("Day 5: the Douro valley, and the drive to the airport in the evening."),
  write(
    {
      type: "dayHeader",
      day: 5,
      title: "A day in the Douro valley",
      date: "2027-05-18",
      location: "Douro valley",
      summary: "Terraced vineyards, a long lunch at a wine estate and the slow way back.",
    },
    {
      type: "transport",
      mode: "car",
      from: "Casa da Ribeira, Porto",
      to: "Pinhão",
      departs: "09:30",
      arrives: "11:15",
      durationMinutes: 105,
      carrier: "Private driver",
    },
    {
      type: "activity",
      title: "Lunch and a tasting at a family wine estate",
      time: "12:00",
      durationMinutes: 180,
      location: "Pinhão",
      description:
        "A walk through the terraces with the winemaker, then lunch on the stone terrace above the river and a tasting of the estate's old tawnies.",
      price: { amount: 120, currency: "EUR" },
      photo: "douro-quinta-terrace",
    },
    {
      type: "gallery",
      images: [
        { photo: "douro-terraces", caption: "Terraces above Pinhão" },
        { photo: "douro-train", caption: "The river line" },
      ],
      caption: "The Douro in May: green vines, warm stone and almost nobody else.",
    },
  ),
  say("The way home, then the prices."),
  write({
    type: "transport",
    mode: "transfer",
    from: "Pinhão",
    to: "Porto Airport",
    toCode: "OPO",
    departs: "17:00",
    arrives: "18:45",
    durationMinutes: 105,
    carrier: "Private driver",
    note: "Your driver brings your luggage from the hotel, so you can go straight from lunch to the airport.",
  }),
  say("Last, the price table and a closing note."),
  write(
    {
      type: "priceTable",
      title: "Your trip at a glance",
      currency: "EUR",
      travellers: 2,
      rows: [
        { label: "Casa do Largo, Lisbon", amount: 720, note: "3 nights, deluxe room with balcony, breakfast" },
        { label: "Casa da Ribeira, Porto", amount: 210, note: "1 night, river-view room, breakfast" },
        { label: "Private transfers and drivers", amount: 640, note: "Airport, Sintra, Douro and Porto airport" },
        { label: "Pena Palace with a private guide", amount: 190, note: "2 people" },
        { label: "Train Lisbon to Porto, comfort class", amount: 76 },
        { label: "Alfama walk and fado dinner", amount: 180 },
        { label: "Wine estate lunch and tasting", amount: 240 },
        { label: "Planning and bookings", amount: 190 },
      ],
      included: ["Breakfast every day", "All transfers and drivers", "Guided visit of Pena Palace", "Train tickets"],
      excluded: ["Flights to Lisbon and from Porto", "Most lunches and dinners", "Travel insurance"],
    },
    {
      type: "note",
      text: "Pack one warm layer: May evenings by the river in Porto can turn cool, even after a hot day in the Douro.",
    },
    paragraph(
      "Have a wonderful trip. Everything is booked except your flights; send me your flight numbers and I'll pass them on to your drivers. Marta",
    ),
  ),
  say("The draft is ready: 5 days, 2 hotels, €2,446 for two. Change anything you like, or ask me to adjust a day."),
]

const slowDayThree: MockTurn = [
  say("I'll give day 3 more air: a later start at Pena, and no second visit in the afternoon."),
  { tool: "read_document", input: {}, chunkMs: WRITE_MS },
  say("Moving the palace to 10:30 and dropping Quinta da Regaleira."),
  {
    tool: "update_block",
    input: (ctx: MockContext) => ({
      id: dayThree(ctx).header,
      data: {
        ...day3.header,
        summary: "A late start, one palace with a guide and a long lunch by the sea. The afternoon is yours.",
      },
    }),
    chunkMs: WRITE_MS,
  },
  {
    tool: "update_block",
    input: (ctx: MockContext) => ({
      id: dayThree(ctx).pena,
      data: {
        ...day3.pena,
        time: "10:30",
        description:
          "Ana meets you at the gate at half past ten, after a slow breakfast. There is no rush inside: the terraces are yours for as long as you like.",
      },
    }),
    chunkMs: WRITE_MS,
  },
  { tool: "remove_block", input: (ctx: MockContext) => ({ id: dayThree(ctx).regaleira }), chunkMs: WRITE_MS },
  say("Done. Day 3 now starts at 10:30 and the afternoon after lunch is free."),
]

const answerQuestion: MockTurn = [
  say(
    "Yes, the train is the better choice. It takes under three hours from the centre of Lisbon to the centre of Porto, the comfort class seats are wide, and there is no airport security or transfer at either end. Flying looks quicker but takes longer door to door.",
  ),
]

/** A message the reliability tests send to get a tool call the tool refuses (the demo never sends it). */
export const TOOL_ERROR_MESSAGE = "Test: a write the tool refuses"

const toolError: MockTurn = [
  say("Trying a write with no blocks in it."),
  // write_blocks takes 1 to 4 blocks: this input fails the tool's schema, so the tool errors.
  { tool: "write_blocks", input: { after: null, blocks: [] }, chunkMs: WRITE_MS },
  say("That write was refused, so nothing changed in the document."),
]

export default defineMockScript("travel-demo", [buildItinerary, slowDayThree, answerQuestion], {
  byMessage: { [TOOL_ERROR_MESSAGE]: toolError },
})
