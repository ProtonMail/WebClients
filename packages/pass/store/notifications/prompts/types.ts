/** Identifier of a client-side prompt definition. Extensible as
 * sibling prompts land (default-manager, password-reminder, ...) */
export type PromptId = 'offline-banner' | 'offline-onpage';

/** Prompts sharing one dismissal state and one cadence: dismissing
 * any prompt of a group dismisses the whole group */
export type PromptGroup = 'offline-setup';

export type PromptDismissal = {
    /** How many times the prompt group was dismissed */
    count: number;
    /** Epoch timestamp (in seconds) of the last dismissal */
    lastDismissedAt: number;
};

/** The prompt ledger: the only genuinely stateful part of the prompt
 * decision layer. Definitions & cadences live in code and resolve
 * against this ledger in the projection. `shownAt` holds the epoch
 * timestamp (in seconds) of the last display of a prompt. */
export type PromptsState = {
    dismissals: Partial<Record<PromptGroup, PromptDismissal>>;
    shownAt: Partial<Record<PromptId, number>>;
};

/** Ledger shape cached by v1.45.x: one entry per prompt id */
export type LegacyPromptsState = Partial<Record<PromptId, PromptDismissal>>;
