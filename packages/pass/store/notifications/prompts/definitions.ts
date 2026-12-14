import { c } from 'ttag';

import { BRAND_NAME, DAY_IN_SECONDS, PASS_APP_NAME, PASS_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import type { Maybe, MaybeNull } from '../../../types/utils';
import { PROMPT_GROUP_CADENCE, shouldPrompt } from './cadence';
import type { PromptGroup, PromptId, PromptsState } from './types';

/** Runtime conditions a surface must resolve and feed into the
 * projection. Deliberately a plain bag of booleans: definitions stay
 * decoupled from services (`authStore`) and react hooks. */
export type PromptClientConditions = {
    /** Keys on the real offline-capability source of truth
     * (`authStore.hasOfflineComponents()`), not the `offlineEnabled`
     * settings mirror — see 6467's convergence. */
    offlineComponents: boolean;
    /** Setting up offline mode requires an online SRP password check:
     * the prompt is pointless while connectivity is degraded. */
    online: boolean;
};

/** Declarative primary action of a prompt: surfaces map the
 * discriminant to their own behavior (popup banner runs the in-place
 * setup flow; the on-page surface routes through the service worker). */
type PromptPrimaryAction = { action: 'enable-offline'; label: string };

/** Fully-resolved, serializable prompt descriptor: the projection
 * output. Plain object — no components, no thunks — so it can cross
 * contexts (snapshot into the on-page iframe, popup `useSelector`). */
export type PromptDescriptor = {
    id: PromptId;
    title: string;
    body: string;
    primary: PromptPrimaryAction;
    /** Optional auto-dismissable hint shown after a dismissal */
    dismissToast?: string;
};

/** A client-side prompt definition: hardcoded, never stored. Copy
 * lives here, the cadence on its group; the group's dismissal ledger
 * entry resolves against it.
 * Copy is resolved lazily via `copy()` — translations load at runtime,
 * so `ttag` strings must always evaluate inside a function. */
export type PromptDefinition = {
    id: PromptId;
    copy: () => Omit<PromptDescriptor, 'id'>;
    group: PromptGroup;
    /** Minimum delay (in seconds) before an ignored prompt is shown again */
    displayInterval?: number;
    eligibility: (client: PromptClientConditions) => boolean;
};

const getOfflineSetupCopy = () => ({
    title: c('Title').t`Set up offline access`,
    body: c('Info').t`Keep access to your ${PASS_SHORT_APP_NAME} data when you're offline or when ${BRAND_NAME} servers can't be reached.`,
    primary: { action: 'enable-offline', label: c('Action').t`Set up offline access` } as const,
});

/** Client-side prompt definitions: the on-page and popup prompts keep
 * their own copy and telemetry key, and share one dismissal group. */
export const PROMPT_DEFINITIONS: Record<PromptId, PromptDefinition> = {
    'offline-banner': {
        id: 'offline-banner',
        copy: getOfflineSetupCopy,
        group: 'offline-setup',
        eligibility: ({ offlineComponents, online }) => !offlineComponents && online,
    },
    'offline-onpage': {
        id: 'offline-onpage',
        copy: () => ({
            ...getOfflineSetupCopy(),
            dismissToast: c('Info').t`You can set up offline access any time in ${PASS_APP_NAME} settings`,
        }),
        group: 'offline-setup',
        displayInterval: DAY_IN_SECONDS,
        eligibility: ({ offlineComponents, online }) => !offlineComponents && online,
    },
};

const recentlyShown = (definition: PromptDefinition, shownAt: Maybe<number>, now: number) =>
    definition.displayInterval !== undefined && shownAt !== undefined && now - shownAt < definition.displayInterval;

/** The projection: resolves a prompt definition against the ledger
 * (its group's dismissal, its last display) and the client conditions
 * into a plain descriptor, or null when the prompt is not eligible.
 * Pure — cadence resolution composes `shouldPrompt` against `now`. */
export const projectPrompt = (
    id: PromptId,
    prompts: PromptsState,
    client: PromptClientConditions,
    now: number
): MaybeNull<PromptDescriptor> => {
    const definition = PROMPT_DEFINITIONS[id];
    if (!definition || !definition.eligibility(client)) return null;
    if (!shouldPrompt(prompts.dismissals[definition.group], PROMPT_GROUP_CADENCE[definition.group], now)) return null;
    if (recentlyShown(definition, prompts.shownAt[id], now)) return null;

    return { id, ...definition.copy() };
};
