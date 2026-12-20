import { useMemo } from 'react';

import type { UpsellReason } from '../components/UpsellPrompt';
import { useTier } from '../providers/TierProvider';

/**
 * Careful translation, as the settings show it and the translations use it: chosen once for every mode, and used only
 * on a plan that includes it. On another plan, choosing it offers the plan instead, and a choice made on a plan that
 * had it is kept but not used.
 */
export const useCare = (
    isPreferred: boolean,
    onChange: (isCareful: boolean) => void,
    onUpsell: (reason: UpsellReason) => void
) => {
    const { limits } = useTier();
    const isCareful = isPreferred && limits.canUseCareful;
    const care = useMemo(
        () => ({
            isCareful,
            onChange,
            onLocked: limits.canUseCareful ? undefined : () => onUpsell('careful'),
        }),
        [isCareful, onChange, limits.canUseCareful, onUpsell]
    );
    return { isCareful, care };
};
