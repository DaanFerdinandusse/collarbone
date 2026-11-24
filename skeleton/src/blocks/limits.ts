// Limits of the agent's write_blocks tool. No imports: the workflow sandbox reads this file too.

/** How many blocks the agent is asked to write per write_blocks call, so the document fills in steps. */
export const WRITE_BLOCKS_ASKED = 4
/**
 * How many blocks one write_blocks call may hold before it is refused. Far above what is asked: a
 * model that ignores the pacing still gets its work into the document; only a runaway call fails.
 */
export const WRITE_BLOCKS_ACCEPTED = 40
