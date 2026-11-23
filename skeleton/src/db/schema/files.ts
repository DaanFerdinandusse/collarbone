import { customType, index, pgTable, text, timestamp } from "drizzle-orm/pg-core"

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array | string }>({
  dataType: () => "bytea",
  fromDriver: (value) =>
    typeof value === "string" ? Uint8Array.from(Buffer.from(value.replace(/^\\x/, ""), "hex")) : new Uint8Array(value),
})

/** Chat attachments, max 10 MB each (enforced by the upload route). */
export const files = pgTable(
  "files",
  {
    id: text("id").primaryKey(),
    // References chats.id; the foreign key is added with the chat schema (schema/chat.ts).
    chatId: text("chat_id").notNull(),
    name: text("name").notNull(),
    mediaType: text("media_type").notNull(),
    bytes: bytea("bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("files_chat_id").on(table.chatId)],
)

export const MAX_FILE_BYTES = 10 * 1024 * 1024
