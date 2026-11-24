// The pure document core: types, ops, replay, diff, outline, ids and text blocks. No React, no I/O.
export type * from "./types"
export * from "./ids"
export * from "./text"
export { jsonEqual, sameContent } from "./equal"
export { storableProblem, toStorableJson } from "./storable"
export {
  MAX_OPS_PER_SUBMISSION,
  opSchema,
  submissionSchema,
  applyOps,
  applyResolvedOp,
  applyEntry,
  commitSubmission,
  resultOf,
  changedFields,
  personChangedFields,
} from "./ops"
export type { LogState } from "./ops"
export { replay, entriesAfterGap } from "./replay"
export { seeDocument, seeBlocks, seeResult, expectedVFor, changesSinceSeen } from "./seen"
export type { SeenRevisions, ChangesSinceSeen } from "./seen"
export { diffDocs } from "./diff"
export { outline, documentOutline, documentTitle, outlineLine, blockText } from "./outline"
export {
  createClientSync,
  editLocal,
  sentView,
  takeFlush,
  inFlightSubmissions,
  dirtyIds,
  receive,
  missingSince,
  rebase,
} from "./client-sync"
export type { ClientSync, InFlight } from "./client-sync"
