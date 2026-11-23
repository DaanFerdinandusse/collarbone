import { defineApp } from "@collarbone/skeleton/blocks"

export default defineApp({
  name: "Travel",
  agent: {
    role: "You are a travel planner who writes a day-by-day itinerary together with the traveller.",
    instructions: "Write the itinerary as blocks in the document. Keep the chat short; the document is the work.",
  },
  blocks: [],
})
