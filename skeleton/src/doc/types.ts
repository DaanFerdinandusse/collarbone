// The document contract (docs/architecture.md section 4). Pure types: no React, no I/O.

export type BlockId = string // nanoid; ids starting with "ghost-" are reserved and never stored

export type Actor = "agent" | "human"

export interface Block {
  id: BlockId
  type: string // "paragraph" | "heading" | "bullet" | "numbered" | "quote" | "divider" | a custom type
  data: unknown // text blocks: { text: InlineContent[], level? }; custom blocks: the block's zod output
  v: number // revision, +1 on every accepted change to this block
  by: "agent" | "human" // who made the last accepted change
}

export interface Doc {
  id: string
  title: string
  blocks: Block[]
  seq: number // seq = last applied operation
}

export type Op =
  | { kind: "insert"; block: { id: BlockId; type: string; data: unknown }; after: BlockId | null } // null = at the top
  | {
      kind: "update"
      id: BlockId
      data: unknown
      expectedV?: number
      /**
       * Set by applyOps on a person's update (never read from a submission): the top-level fields
       * whose value the update changed. The agent may not change these for the rest of its turn.
       */
      changed?: string[]
    }
  | { kind: "remove"; id: BlockId; expectedV?: number }
  | { kind: "move"; id: BlockId; after: BlockId | null }

export interface Submission {
  opId: string
  actor: "agent" | "human"
  ops: Op[]
} // opId makes a retry harmless

export interface Applied {
  seq: number
  opId: string
  actor: "agent" | "human"
  ops: Op[]
} // what the log stores and the stream carries

// ---------------------------------------------------------------------------
// Results of applying a submission (not spelled out in the contract; defined here).

export type RejectReason =
  | "invalid-op" // the op is malformed (shape, id format, a block moved after itself)
  | "ghost-id" // the op names a reserved ghost id
  | "unknown-type" // no block of this type is registered
  | "invalid-data" // the block's schema rejected the data
  | "duplicate-id" // insert with an id that already exists
  | "not-found" // update/remove/move of a block that does not exist
  | "conflict" // agent update/remove whose expectedV is not the block's current v
  | "anchor-missing" // agent insert/move after an id that does not exist

export interface Rejected {
  index: number // position of the op in the submission
  op: unknown // the op as submitted (it may be malformed)
  reason: RejectReason
  message: string
  current?: Block // conflict and duplicate-id: the block as it is now
  outline?: string // anchor-missing and agent not-found: the document outline
}

export interface ApplyResult {
  doc: Doc
  // Every submission gets a seq, also when every op was rejected (then `ops` is empty), so the
  // log can answer a retry with the stored result and seq numbers stay dense.
  applied: Applied
  rejected: Rejected[]
}

export interface SubmitResult {
  applied: Applied
  rejected: Rejected[]
  duplicate: boolean // true when the opId was already in the log and the stored result was returned
}

/** A log row: what the store keeps per submission. */
export interface LogEntry extends Applied {
  rejected: Rejected[]
}

export type DataValidation =
  | { ok: true; data: unknown }
  | { ok: false; reason: "unknown-type" | "invalid-data"; message: string }

/** What applyOps needs from the block registry: parse block data by type. */
export interface DataValidator {
  validate(type: string, data: unknown): DataValidation
}

/** A block as the editor or the diff sees it: content only, no revision. */
export type BlockContent = Pick<Block, "id" | "type" | "data">
