import type { Maybe } from '../../../types/utils';
import type { PromptDismissal, PromptGroup } from './types';

/** Graduated snooze policy for a prompt definition: `cadence[i]` (in
 * seconds) is the snooze applied after the (i+1)-th dismissal. Once
 * the ledger count exhausts the list, prompting stops. An empty list
 * makes the prompt one-shot: dismissed once, never re-prompted. */
export type PromptCadence = number[];

/** Product decision (IDTEAM-7001): one dismissal stops the offline
 * setup prompts on the device */
export const PROMPT_GROUP_CADENCE: Record<PromptGroup, PromptCadence> = { 'offline-setup': [] };

/** Resolves whether a prompt with the given dismissal ledger entry
 * should be re-prompted, according to its cadence policy. A prompt
 * with no ledger entry was never dismissed: always eligible. */
export const shouldPrompt = (dismissal: Maybe<PromptDismissal>, cadence: PromptCadence, now: number): boolean => {
    if (!dismissal || dismissal.count === 0) return true;
    if (dismissal.count > cadence.length) return false;
    return now - dismissal.lastDismissedAt > cadence[dismissal.count - 1];
};
