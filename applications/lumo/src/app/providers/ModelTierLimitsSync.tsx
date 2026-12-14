import { useLayoutEffect } from 'react';

import { useLumoFlags } from '../hooks/useLumoFlags';
import { useMaxModelAvailability } from '../hooks/useMaxModelAvailability';
import { resolveAvailableModelTier, useRemainingLimits } from '../services/usageLimitsStore';
import { getSelectedModelTier } from './modelTierConstants';
import { useModelTier } from './modelTierContext';

/**
 * Keeps the selected model tier on a pool that still has quota when limits are known.
 */
export const ModelTierLimitsSync = () => {
    const { modelTier, setModelTierWithoutPersist } = useModelTier();
    const remainingLimits = useRemainingLimits();
    const { isMaxAvailableByFlag } = useMaxModelAvailability();
    const { apertusModelAvailable, previewModelAvailable } = useLumoFlags();

    // Runs for every plan: a pool without a limit (`null`) is always selectable, so unlimited users keep their model.
    useLayoutEffect(() => {
        const availableTier = resolveAvailableModelTier(modelTier, remainingLimits, {
            isMaxAvailable: isMaxAvailableByFlag,
            isApertusEnabled: apertusModelAvailable,
            isPreviewEnabled: previewModelAvailable,
        });

        if (availableTier !== getSelectedModelTier(modelTier)) {
            setModelTierWithoutPersist(availableTier);
        }
    }, [
        apertusModelAvailable,
        previewModelAvailable,
        isMaxAvailableByFlag,
        modelTier,
        remainingLimits,
        setModelTierWithoutPersist,
    ]);

    return null;
};
