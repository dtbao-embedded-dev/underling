// Error kinds the installer maps to exit codes.

/** A wrong option or answer: exit 1, with the usage text. */
export class UsageError extends Error {}

/** A step that would overwrite something it does not own: exit 2. */
export class Refusal extends Error {}

/** A prerequisite or external command failed: exit 1. */
export class Fatal extends Error {}
