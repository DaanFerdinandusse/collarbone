import { defineBlock } from "@collarbone/skeleton/blocks"
import { z } from "zod"

import { photo } from "./fields"
import { editOnly, overlay } from "./meta"
import { photoChoices, resolvePhoto } from "./photos"

const caption = "font-(family-name:--font-mono) text-[9.5px] font-medium uppercase leading-[1.4] tracking-[0.12em]"

const image = z.object({
  photo,
  caption: z.string().min(1).max(120).optional(),
})

// Columns (of six) and aspect ratio for each picture, by picture count: a pair, a triptych,
// one wide over three, two over three.
const LAYOUTS: Record<number, readonly { span: string; aspect: string }[]> = {
  2: [
    { span: "col-span-3", aspect: "aspect-[3/2]" },
    { span: "col-span-3", aspect: "aspect-[3/2]" },
  ],
  3: [
    { span: "col-span-2", aspect: "aspect-[4/5]" },
    { span: "col-span-2", aspect: "aspect-[4/5]" },
    { span: "col-span-2", aspect: "aspect-[4/5]" },
  ],
  4: [
    { span: "col-span-6", aspect: "aspect-[21/9]" },
    { span: "col-span-2", aspect: "aspect-square" },
    { span: "col-span-2", aspect: "aspect-square" },
    { span: "col-span-2", aspect: "aspect-square" },
  ],
  5: [
    { span: "col-span-3", aspect: "aspect-[3/2]" },
    { span: "col-span-3", aspect: "aspect-[3/2]" },
    { span: "col-span-2", aspect: "aspect-square" },
    { span: "col-span-2", aspect: "aspect-square" },
    { span: "col-span-2", aspect: "aspect-square" },
  ],
}

export default defineBlock({
  type: "gallery",
  title: "Photo gallery",
  agent: {
    whenToUse:
      "Two to five photos that show what a day or a place feels like, each with a short caption. At most one per day.",
    avoidWhen: "One photo of a hotel or an activity (give that block its own photo) or the trip's hero (use cover).",
  },
  schema: z.object({
    images: z.array(image).min(2).max(5),
    caption: z.string().min(1).max(200).optional().describe("A line under the whole gallery."),
  }),
  fixtures: {
    typical: {
      images: [
        { photo: "lisbon-tram-street", caption: "Rua da Bica" },
        { photo: "lisbon-azulejo-facade", caption: "Tiles in the Mouraria" },
        { photo: "lisbon-custard-tarts", caption: "Breakfast, Lisbon style" },
      ],
      caption: "Day one, on foot through the old town.",
    },
    minimal: { images: [{ photo: "douro-terraces" }, { photo: "douro-quinta-terrace" }] },
    extreme: {
      images: [
        {
          photo: "porto-ribeira",
          caption: "The Ribeira at blue hour, seen from the upper deck of the Dom Luís I bridge",
        },
        { photo: "porto-hotel-lounge", caption: "Lounge" },
        {
          photo: "https://images.example.com/very/long/path/to/a/photo/that/does/not/exist/gallery-image.jpg",
          caption: "Antidisestablishmentarianismandfloccinaucinihilipilificationofthetouristtrapsnearbyandbeyond",
        },
        { photo: "porto-grilled-sardines", caption: "Sardines at a tasca in Matosinhos, with a glass of vinho verde" },
        { photo: "douro-train", caption: "The Linha do Douro, the slow way to Pinhão and on towards Pocinho" },
      ],
      caption:
        "Everything we saw in one long weekend in Porto, the Douro and the little villages along the river that nobody remembers the names of.",
    },
  },
  pdf: { keepTogether: true },
  skeleton: { minHeight: 260 },
  Render({ data, edit }) {
    const layout = LAYOUTS[data.images.length] ?? LAYOUTS[5]
    const setImage = (index: number, patch: Partial<z.output<typeof image>>) =>
      edit?.set({ images: data.images.map((item, i) => (i === index ? { ...item, ...patch } : item)) })

    return (
      <section className="flex flex-col gap-3">
        <div data-assemble="1" className="grid grid-cols-6 gap-2">
          {data.images.map((item, index) => {
            const resolved = resolvePhoto(item.photo)
            const slot = layout[index] ?? layout[layout.length - 1]
            return (
              <figure key={index} className={`m-0 flex min-w-0 flex-col gap-1.5 ${slot.span}`}>
                <div className={`relative overflow-hidden rounded-[4px] bg-(--color-surface) ${slot.aspect}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- one render for editor, read page and PDF */}
                  <img
                    src={resolved.src}
                    alt={resolved.alt ?? item.caption ?? ""}
                    className="absolute inset-0 !size-full !max-h-none !object-cover"
                  />
                  {edit ? (
                    <select
                      {...overlay}
                      aria-label={`Photo ${index + 1}`}
                      value={item.photo}
                      onChange={(event) => setImage(index, { photo: event.currentTarget.value as typeof item.photo })}
                      className={`${caption} absolute bottom-1.5 left-1.5 right-1.5 rounded-[7px] border border-(--color-border) bg-(--color-card) px-1.5 py-1 text-(--color-muted-foreground)`}
                    >
                      {photoChoices(item.photo, { optional: false }).map((choice) => (
                        <option key={choice.value} value={choice.value}>
                          {choice.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                {item.caption || edit ? (
                  <figcaption
                    data-field={`images.${index}.caption`}
                    {...editOnly(item.caption)}
                    className={`${caption} text-(--color-faint) wrap-anywhere`}
                  >
                    {edit ? (
                      // A textarea sized to its content, so a long caption wraps as it does when read.
                      <textarea
                        aria-label={`Caption ${index + 1}`}
                        defaultValue={item.caption}
                        placeholder="Caption"
                        rows={1}
                        onChange={(event) => setImage(index, { caption: event.currentTarget.value || undefined })}
                        className="block w-full resize-none border-0 bg-transparent p-0 uppercase text-inherit [field-sizing:content] [font:inherit] [letter-spacing:inherit]"
                      />
                    ) : (
                      item.caption
                    )}
                  </figcaption>
                ) : null}
              </figure>
            )
          })}
        </div>
        {data.caption || edit ? (
          <p
            data-assemble="2"
            data-field="caption"
            {...editOnly(data.caption)}
            className="m-0 font-(family-name:--font-document) text-[16px] italic leading-[1.45] text-(--color-muted-foreground) wrap-anywhere"
          >
            {edit ? edit.text("caption", { placeholder: "A line under the photos" }) : data.caption}
          </p>
        ) : null}
      </section>
    )
  },
})
