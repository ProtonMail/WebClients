import type { LegacyPromptsState, PromptsState } from './types';

/** v1.46.0 migration: the v1.45.x ledger counted dismissals per prompt.
 * Every legacy prompt belongs to the `offline-setup` group, so any past
 * dismissal becomes a group dismissal: users who already declined are
 * not prompted again. */
export const migratePromptsLedger = (prompts: PromptsState | LegacyPromptsState): PromptsState => {
    if ('dismissals' in prompts) return prompts;

    const legacy = Object.values(prompts).filter((dismissal) => dismissal && dismissal.count > 0);
    if (legacy.length === 0) return { dismissals: {}, shownAt: {} };

    const count = legacy.reduce((total, { count }) => total + count, 0);
    const lastDismissedAt = Math.max(...legacy.map(({ lastDismissedAt }) => lastDismissedAt));

    return { dismissals: { 'offline-setup': { count, lastDismissedAt } }, shownAt: {} };
};
