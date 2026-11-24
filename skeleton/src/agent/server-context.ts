// The stores every route and step works with, built once per process from the installed app.

import type { AppConfig } from "../blocks/define-app"
import { createChatStore, type ChatStore } from "../db/chat-store"
import { getDb, type DB } from "../db/client"
import { createDocStore, type DocStore } from "../db/store"
import { installedRuntime } from "./runtime-global"

export interface Stores {
  app: AppConfig
  db: DB
  docs: DocStore
  chats: ChatStore
}

const KEY = Symbol.for("collarbone.stores")
type Holder = { [KEY]?: Promise<Stores> }

export function stores(): Promise<Stores> {
  const holder = globalThis as Holder
  holder[KEY] ??= (async () => {
    const { app } = installedRuntime()
    const db = await getDb()
    return { app, db, docs: createDocStore({ db, registry: app.registry }), chats: createChatStore({ db }) }
  })().catch((error: unknown) => {
    delete holder[KEY]
    throw error
  })
  return holder[KEY]
}
