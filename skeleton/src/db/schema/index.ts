// The one Drizzle schema for both drivers. After changing a table run `pnpm db:generate`.
export * from "./documents"
export * from "./files"
// The chat engineer adds chats and chat_turns in ./chat.ts and re-exports it here:
// export * from "./chat"
