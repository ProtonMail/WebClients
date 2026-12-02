import { useEffect } from 'react';

import { useLumoAuthAction } from '../../../hooks/useLumoAuthAction';
import { useLumoFlags } from '../../../hooks/useLumoFlags';
import { useMaxModelAvailability } from '../../../hooks/useMaxModelAvailability';
import { useLumoPlan } from '../../../providers/LumoPlanProvider';
import {
    setNativeApertusModelEnabled,
    setNativeComposerIsImageGenEnabled,
    setNativeIsFreeUser,
    setNativeIsGuestUser,
    setNativeIsModelSectionEnabled,
    setNativeMaxModelAvailability,
} from '../../../remote/nativeComposerBridgeHelpers';
import { setNativeIsNativeAccountEnabled } from '../../../remote/nativeFeatureFlagsBridgeHelpers';
import { getMaxModelAvailability, useRemainingLimits } from '../../../services/usageLimitsStore';

export const useNativeComposerFeatureFlagsApi = () => {
    const lumoFlags = useLumoFlags();
    const lumoNativeComposerImageGenEnabled = lumoFlags.nativeComposerImages;
    const lumoNativeComposerModelSelectionEnabled = lumoFlags.nativeComposerModelSelection;
    const lumoApertusModelEnabled = lumoFlags.apertusModelAvailable;
    const { isEnabled: isNativeAuthEnabled } = useLumoAuthAction();
    const { isLumoFree, isGuest, isLumoPlanLoading } = useLumoPlan();
    const { isMaxAvailableByFlag } = useMaxModelAvailability();
    const remainingLimits = useRemainingLimits();

    // Native has no quota signal of its own, so it must receive the same predicate the web
    // picker applies (flag AND remaining quota). Sending the flag alone leaves the Max row
    // tappable after the pool is exhausted; ModelTierLimitsSync then resolves the selection
    // straight back to Lite, and native only ever observes `model: 'lumo-lite'`.
    const maxModelAvailability = getMaxModelAvailability(remainingLimits, {
        isMaxAvailable: isMaxAvailableByFlag,
    });

    useEffect(() => {
        setNativeComposerIsImageGenEnabled(lumoNativeComposerImageGenEnabled);
        setNativeIsModelSectionEnabled(lumoNativeComposerModelSelectionEnabled);
        setNativeApertusModelEnabled(lumoApertusModelEnabled);
        setNativeIsNativeAccountEnabled(isNativeAuthEnabled);
    }, [
        isNativeAuthEnabled,
        lumoApertusModelEnabled,
        lumoNativeComposerImageGenEnabled,
        lumoNativeComposerModelSelectionEnabled,
    ]);

    useEffect(() => {
        // While loading, the plan reads as free; sending that would show paying users the free UI for a moment.
        if (isLumoPlanLoading) {
            return;
        }
        setNativeIsFreeUser(isLumoFree);
    }, [isLumoFree, isLumoPlanLoading]);

    useEffect(() => {
        setNativeIsGuestUser(isGuest);
    }, [isGuest]);

    useEffect(() => {
        setNativeMaxModelAvailability(maxModelAvailability);
    }, [maxModelAvailability]);
};
