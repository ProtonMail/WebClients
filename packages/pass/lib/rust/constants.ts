export const WASM_PROCEDURE_BATCH_SIZE = 250;

/** Generous on purpose: it only detects a dead worker, and must stay
 * above the slowest legitimate call (a full Monitor batch) */
export const WASM_PROCEDURE_TIMEOUT = 10_000;
