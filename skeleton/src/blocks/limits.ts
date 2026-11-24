// Limits of the agent's write_blocks tool. No imports: the workflow sandbox reads this file too.

/** How many blocks the agent is asked to write per write_blocks call, so the document fills in steps. */
export const WRITE_BLOCKS_ASKED = 4
/** How many blocks one write_blocks call may hold before it is refused: a small overshoot is taken. */
export const WRITE_BLOCKS_ACCEPTED = 8
