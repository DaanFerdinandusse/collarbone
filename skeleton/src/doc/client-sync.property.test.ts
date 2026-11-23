import fc from "fast-check"
import { expect, test } from "vitest"

import { createClientSync, dirtyIds, editLocal, receive, takeFlush, type ClientSync } from "./client-sync"
import { jsonEqual, sameContent } from "./equal"
import { commitSubmission, resultOf, type LogState } from "./ops"
import { BLOCK_TYPES, dataArbs, docArb, parsed } from "./test-support/arbitraries"
import { testRegistry } from "./test-support/registry"
import { expectedVFor, seeDocument, seeResult, type SeenRevisions } from "./seen"
import type { Applied, Block, BlockContent, BlockId, Doc, Op, Submission, SubmitResult } from "./types"

/**
 * One server document, one client (the person's browser) and an agent, connected by a network
 * that delays, reorders and duplicates: POSTs wait in `requests` (a retry sends one again), and
 * log entries (stream parts and POST responses) wait in `inbox` until delivered.
 */
class World {
  server: LogState
  client: ClientSync
  requests: Submission[] = []
  inbox: Applied[] = []
  /** The revisions the agent has seen, kept with the runtime's helpers. */
  agentSeen: SeenRevisions = {}
  /** Values the person set that the server accepted, until a person or a reading agent changes them. */
  personSet = new Map<BlockId, unknown>()
  counter = 0

  constructor(doc: Doc) {
    this.server = { doc, log: [] }
    this.client = createClientSync(doc)
  }

  commit(submission: Submission): SubmitResult {
    const { state, result } = commitSubmission(this.server, submission, testRegistry)
    this.server = state
    this.inbox.push(result.applied)
    if (result.duplicate) return result
    for (const op of result.applied.ops) {
      const id = op.kind === "insert" ? op.block.id : op.id
      const block = this.server.doc.blocks.find((b) => b.id === id)
      if (submission.actor === "human") {
        if (op.kind === "insert" || op.kind === "update") this.personSet.set(id, block?.data)
        else if (op.kind === "remove") this.personSet.delete(id)
      } else if (op.kind === "update" || op.kind === "remove") {
        this.personSet.delete(id)
      }
    }
    return result
  }

  checkPersonValues(): void {
    for (const [id, data] of this.personSet) {
      const block = this.server.doc.blocks.find((b) => b.id === id)
      expect(block, `person's block ${id} disappeared`).toBeDefined()
      expect(jsonEqual(block?.data, data), `person's value on ${id} was replaced`).toBe(true)
    }
  }
}

/** How often the hard interleavings happen, so the property cannot pass by never meeting them. */
const seen = {
  outOfOrder: 0, // an entry delivered while an earlier seq is still missing
  duplicate: 0, // an entry delivered at or below the client's seq
  retried: 0, // a request the server had already committed, sent again
  replayed: 0, // a replay from the start while the client was behind
  dirtyHit: 0, // an agent entry touching a block that is dirty on the client
  halfTyped: 0, // a flush that held back data that does not validate yet
}

/** Counts agent ops the client just applied to a block that was dirty there. */
function countDirtyHits(w: World, before: ClientSync): void {
  const dirty = dirtyIds(before)
  for (const entry of w.server.log) {
    if (entry.seq <= before.base.seq || entry.seq > w.client.base.seq || entry.actor !== "agent") continue
    if (entry.ops.some((op) => op.kind !== "insert" && dirty.has(op.id))) seen.dirtyHit++
  }
}

type Model = Record<string, never>
type Cmd = fc.Command<Model, World>

const dataPerTypeArb = fc.record(dataArbs) as fc.Arbitrary<Record<string, unknown>>

class HumanEdit implements Cmd {
  constructor(
    readonly kind: "update" | "insert" | "remove" | "move" | "retype" | "halfTyped",
    readonly a: number,
    readonly b: number,
    readonly data: Record<string, unknown>,
  ) {}
  check = () => true
  run(_m: Model, w: World): void {
    const local: BlockContent[] = [...w.client.local]
    const type = BLOCK_TYPES[this.b % BLOCK_TYPES.length]
    if (this.kind === "halfTyped") {
      // A custom block whose required field is still empty: invalid until the person finishes.
      const half = this.b % 2 ? { type: "stay", data: { name: "", nights: 1 } } : { type: "tip", data: { text: "" } }
      const at = local.length ? this.a % local.length : 0
      if (local.length && this.a % 2 && local[at].type === half.type) local[at] = { ...local[at], data: half.data }
      else local.splice(this.a % (local.length + 1), 0, { id: `h${w.counter++}`, ...half })
    } else if (this.kind === "insert" || local.length === 0) {
      local.splice(this.a % (local.length + 1), 0, { id: `h${w.counter++}`, type, data: parsed(type, this.data[type]) })
    } else {
      const i = this.a % local.length
      const block = local[i]
      if (this.kind === "update") local[i] = { ...block, data: parsed(block.type, this.data[block.type]) }
      else if (this.kind === "retype") local[i] = { id: block.id, type, data: parsed(type, this.data[type]) }
      else if (this.kind === "remove") local.splice(i, 1)
      else {
        local.splice(i, 1)
        local.splice(this.b % (local.length + 1), 0, block)
      }
    }
    w.client = editLocal(w.client, local)
  }
  toString = () => `human.${this.kind}(${this.a},${this.b})`
}

class Flush implements Cmd {
  check = () => true
  run(_m: Model, w: World): void {
    const { state, submission } = takeFlush(w.client, `c${w.counter++}`, testRegistry)
    if (state.local.some((block) => !testRegistry.validate(block.type, block.data).ok)) seen.halfTyped++
    w.client = state
    if (submission) w.requests.push(submission)
  }
  toString = () => "flush"
}

class ServerTakesRequest implements Cmd {
  constructor(readonly i: number, readonly retryLater: boolean) {}
  check = () => true
  run(_m: Model, w: World): void {
    if (w.requests.length === 0) return
    const index = this.i % w.requests.length
    if (w.server.log.some((entry) => entry.opId === w.requests[index].opId)) seen.retried++
    w.commit(w.requests[index])
    if (!this.retryLater) w.requests.splice(index, 1)
  }
  toString = () => `server.take(${this.i}${this.retryLater ? ", retry later" : ""})`
}

class AgentRead implements Cmd {
  check = () => true
  run(_m: Model, w: World): void {
    w.agentSeen = seeDocument(w.server.doc)
  }
  toString = () => "agent.read"
}

class AgentWrite implements Cmd {
  constructor(
    readonly kind: "update" | "remove" | "insert" | "move",
    readonly a: number,
    readonly b: number,
    readonly data: Record<string, unknown>,
  ) {}
  check = () => true
  run(_m: Model, w: World): void {
    const blocks = w.server.doc.blocks
    const known = blocks.filter((block) => expectedVFor(w.agentSeen, block.id) !== undefined)
    let op: Op
    if (this.kind === "insert" || known.length === 0) {
      const after = blocks.length && this.b % 3 !== 0 ? blocks[this.b % blocks.length].id : null
      const type = BLOCK_TYPES[this.a % BLOCK_TYPES.length]
      op = { kind: "insert", block: { id: `a${w.counter++}`, type, data: this.data[type] }, after }
    } else {
      // Half the time the agent aims at a block the person is editing: the race promise 4 is about.
      const dirty = dirtyIds(w.client)
      const racing = known.filter((block) => dirty.has(block.id))
      const pool = racing.length > 0 && this.b % 2 === 0 ? racing : known
      const target = pool[this.a % pool.length]
      const expectedV = expectedVFor(w.agentSeen, target.id)
      if (this.kind === "update") op = { kind: "update", id: target.id, data: this.data[target.type], expectedV }
      else if (this.kind === "remove") op = { kind: "remove", id: target.id, expectedV }
      else op = { kind: "move", id: target.id, after: this.b % 2 ? null : blocks[this.b % blocks.length].id }
    }
    const before = w.server.doc
    const result = w.commit({ opId: `a${w.counter++}`, actor: "agent", ops: [op] })
    for (const done of result.applied.ops) {
      if (done.kind === "update" || done.kind === "remove") {
        // Accepted only on the exact revision the agent read, so it saw whatever the person set.
        expect(before.blocks.find((b) => b.id === done.id)?.v).toBe(expectedVFor(w.agentSeen, done.id))
      }
    }
    w.agentSeen = seeResult(w.agentSeen, result)
    // What the agent believes matches the server for every block it wrote. (A move does not show
    // the agent the block, so a revision the person made since stays unseen; prepareStep tells it.)
    for (const done of result.applied.ops) {
      if (done.kind === "move") continue
      const id = done.kind === "insert" ? done.block.id : done.id
      expect(expectedVFor(w.agentSeen, id)).toBe(w.server.doc.blocks.find((b) => b.id === id)?.v)
    }
    w.checkPersonValues()
  }
  toString = () => `agent.${this.kind}(${this.a},${this.b})`
}

class Deliver implements Cmd {
  constructor(readonly i: number, readonly duplicate: boolean) {}
  check = () => true
  run(_m: Model, w: World): void {
    if (w.inbox.length === 0) return
    const index = this.i % w.inbox.length
    const entry = w.inbox[index]
    if (!this.duplicate) w.inbox.splice(index, 1)
    const before = w.client
    if (entry.seq <= before.base.seq) seen.duplicate++
    else if (entry.seq > before.base.seq + 1) seen.outOfOrder++
    w.client = receive(w.client, [entry])
    countDirtyHits(w, before)
    if (w.client.base.seq === before.base.seq + 1) {
      // A dirty block is never overwritten on the client.
      const after = new Map(w.client.local.map((b) => [b.id, b]))
      for (const id of dirtyIds(before)) {
        const mine = before.local.find((b) => b.id === id)
        if (!mine) continue
        const now = after.get(id)
        expect(now, `dirty block ${id} vanished`).toBeDefined()
        expect(now?.type).toBe(mine.type)
        expect(jsonEqual(now?.data, mine.data), `dirty block ${id} was overwritten`).toBe(true)
      }
    }
  }
  toString = () => `deliver(${this.i}${this.duplicate ? ", again later" : ""})`
}

class ReplayFromStart implements Cmd {
  check = () => true
  run(_m: Model, w: World): void {
    const before = w.client
    if (before.base.seq < w.server.doc.seq) seen.replayed++
    w.client = receive(w.client, w.server.log.map((entry) => resultOf(entry).applied))
    countDirtyHits(w, before)
    // The full log only adds what the client had not applied yet; it never applies anything twice.
    expect(w.client.base.seq).toBeGreaterThanOrEqual(before.base.seq)
  }
  toString = () => "replay-from-start"
}

const commandsArb = fc.commands(
  [
    fc
      .tuple(fc.constantFrom("update", "insert", "remove", "move", "retype", "halfTyped" as const), fc.nat(), fc.nat(), dataPerTypeArb)
      .map(([k, a, b, d]) => new HumanEdit(k as HumanEdit["kind"], a, b, d)),
    fc.constant(new Flush()),
    fc.tuple(fc.nat(), fc.boolean()).map(([i, retry]) => new ServerTakesRequest(i, retry)),
    fc.constant(new AgentRead()),
    fc
      .tuple(fc.constantFrom("update", "remove", "insert", "move" as const), fc.nat(), fc.nat(), dataPerTypeArb)
      .map(([k, a, b, d]) => new AgentWrite(k as AgentWrite["kind"], a, b, d)),
    fc.tuple(fc.nat(), fc.boolean()).map(([i, dup]) => new Deliver(i, dup)),
    fc.constant(new ReplayFromStart()),
  ],
  { maxCommands: 80, size: "max" },
)

/** The person finishes typing, then: deliver everything, flush the person's edits, repeat until quiet. */
function settle(w: World): void {
  const finished = w.client.local.map((block) =>
    testRegistry.validate(block.type, block.data).ok ? block : { ...block, data: block.type === "stay" ? { name: "Done", nights: 2 } : { text: "Done" } },
  )
  w.client = editLocal(w.client, finished)
  for (let round = 0; round < 10; round++) {
    for (const request of w.requests.splice(0)) w.commit(request)
    w.client = receive(w.client, w.inbox.splice(0))
    const { state, submission } = takeFlush(w.client, `final${round}`, testRegistry)
    w.client = state
    if (!submission) return
    w.requests.push(submission)
  }
  throw new Error("client and server did not settle in 10 rounds")
}

const content = (blocks: readonly Block[]) => blocks.map(({ id, type, data }) => ({ id, type, data }))

// Feature: editing-together, Property 1: Client and server converge under any interleaving
test("client and server converge under any interleaving", () => {
  fc.assert(
    fc.property(docArb, commandsArb, (doc, commands) => {
      const world = new World(doc)
      fc.modelRun(() => ({ model: {}, real: world }), commands)
      settle(world)

      expect(world.client.inFlight).toEqual([])
      expect(world.client.early).toEqual([])
      expect(world.client.base).toEqual(world.server.doc)
      expect(content(world.client.local)).toEqual(content(world.server.doc.blocks))
      expect(sameContent(world.client.local, world.server.doc.blocks)).toBe(true)
      world.checkPersonValues()
    }),
    { numRuns: 300 },
  )
  // Over 300 runs each hard case must have happened many times.
  for (const [name, count] of Object.entries(seen)) expect(count, `interleaving "${name}" too rare`).toBeGreaterThan(100)
})
