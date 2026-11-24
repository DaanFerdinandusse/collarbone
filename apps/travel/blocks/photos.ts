// The photo library bundled with the travel app (apps/travel/public/photos). Photo fields take one of
// these ids or an absolute URL; the agent's instructions list the library so it can choose.

export interface LibraryPhoto {
  id: string
  /** Served path, relative to the app's origin. */
  src: string
  alt: string
  tags: readonly string[]
  /** Width divided by height of the file. */
  aspect: number
}

const photo = <Id extends string>(id: Id, aspect: number, alt: string, tags: string[]): LibraryPhoto & { id: Id } => ({
  id,
  src: `/photos/${id}.jpg`,
  alt,
  tags,
  aspect,
})

const WIDE = 16 / 9
const CLASSIC = 4 / 3
const PORTRAIT = 3 / 4

export const PHOTOS = [
  photo("lisbon-alfama-rooftops", WIDE, "Terracotta rooftops of the Alfama falling towards the Tagus in late sun", [
    "lisbon",
    "viewpoint",
    "city",
    "hero",
  ]),
  photo("lisbon-tram-street", CLASSIC, "A yellow tram climbing a steep cobbled street in Lisbon", [
    "lisbon",
    "street",
    "tram",
    "transport",
  ]),
  photo("lisbon-miradouro", CLASSIC, "Bougainvillea over a Lisbon viewpoint at sunset, the castle beyond", [
    "lisbon",
    "viewpoint",
    "sunset",
  ]),
  photo("lisbon-hotel-room", CLASSIC, "A calm townhouse hotel room with tall windows and a tiled floor", [
    "lisbon",
    "hotel",
    "room",
  ]),
  photo("lisbon-custard-tarts", CLASSIC, "Custard tarts and an espresso on a marble counter", [
    "lisbon",
    "food",
    "cafe",
  ]),
  photo("lisbon-azulejo-facade", PORTRAIT, "A blue and white tiled facade with iron balconies", [
    "lisbon",
    "street",
    "architecture",
  ]),
  photo("sintra-palace", CLASSIC, "A yellow and red hilltop palace above the Sintra forest in morning mist", [
    "sintra",
    "palace",
    "viewpoint",
    "hero",
  ]),
  photo("sintra-forest-path", CLASSIC, "A mossy forest path among tree ferns and granite boulders", [
    "sintra",
    "nature",
    "walk",
  ]),
  photo("alentejo-coast-cove", WIDE, "A golden sand cove under dark cliffs on the Alentejo coast", [
    "alentejo",
    "coast",
    "beach",
    "hero",
  ]),
  photo("alentejo-coast-road", WIDE, "An empty coast road through dunes and cork oaks at golden hour", [
    "alentejo",
    "coast",
    "road",
    "transport",
  ]),
  photo("douro-terraces", WIDE, "Vineyard terraces curving down to the Douro river", [
    "douro",
    "vineyard",
    "viewpoint",
    "hero",
  ]),
  photo("douro-quinta-terrace", CLASSIC, "Two glasses of red wine on a stone terrace above the vineyards", [
    "douro",
    "wine",
    "food",
    "hotel",
  ]),
  photo("douro-train", WIDE, "A regional train running along the Douro river below the vineyards", [
    "douro",
    "train",
    "transport",
  ]),
  photo("porto-ribeira", WIDE, "Tall coloured houses on the Porto riverfront at blue hour, the iron bridge beyond", [
    "porto",
    "river",
    "city",
    "hero",
  ]),
  photo("porto-hotel-lounge", CLASSIC, "A hotel lounge with a green velvet sofa and a window over the Porto rooftops", [
    "porto",
    "hotel",
    "interior",
  ]),
  photo("porto-grilled-sardines", CLASSIC, "Grilled sardines with potatoes, peppers and a glass of white wine", [
    "porto",
    "food",
    "restaurant",
  ]),
] as const satisfies readonly LibraryPhoto[]

export type PhotoId = (typeof PHOTOS)[number]["id"]

export const PHOTO_IDS = PHOTOS.map((entry) => entry.id) as [PhotoId, ...PhotoId[]]

const byId = new Map<string, LibraryPhoto>(PHOTOS.map((entry) => [entry.id, entry]))

/** A photo field's value (library id or absolute URL) as an image source, with alt text when known. */
export function resolvePhoto(ref: string): { src: string; alt: string | null; aspect: number | null } {
  const entry = byId.get(ref)
  return entry ? { src: entry.src, alt: entry.alt, aspect: entry.aspect } : { src: ref, alt: null, aspect: null }
}

/** One line per photo, for the agent's instructions. */
export function photoCatalog(): string {
  return PHOTOS.map((entry) => `- ${entry.id}: ${entry.alt} (${entry.tags.join(", ")})`).join("\n")
}

/** A photo picker's options: every library photo, the current link when it is one, and "none" when allowed. */
export function photoChoices(
  current: string | undefined,
  { optional }: { optional: boolean },
): { value: string; label: string }[] {
  return [
    ...(optional ? [{ value: "", label: current ? "No photo" : "Add a photo" }] : []),
    ...(current && !byId.has(current) ? [{ value: current, label: "Photo from a link" }] : []),
    ...PHOTOS.map((entry) => ({ value: entry.id, label: entry.alt })),
  ]
}
