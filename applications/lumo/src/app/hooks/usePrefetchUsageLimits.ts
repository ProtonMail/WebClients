import { useEffect } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { fetchUsageLimits } from '@proton/lumo-api-client/core/network';

import { useLumoPlan } from '../providers/LumoPlanProvider';
import { getRemainingLimitsRevision, setRemainingLimits } from '../services/usageLimitsStore';

/**
 * Loads remaining usage limits when the app starts and when the resolved Lumo tier changes.
 * SSE usage chunks and 429 handling keep the store up to date between fetches.
 */
export const usePrefetchUsageLimits = () => {
    const api = useApi();
    const { isLumoPlanLoading, lumoTier } = useLumoPlan();
    const resolvedTier = isLumoPlanLoading ? undefined : lumoTier;

    useEffect(() => {
        if (!resolvedTier) {
            return;
        }

        let cancelled = false;
        const revision = getRemainingLimitsRevision();

        void fetchUsageLimits(api)
            .then((limits) => {
                if (!cancelled && revision === getRemainingLimitsRevision()) {
                    setRemainingLimits(limits);
                }
            })
            .catch(() => {
                // Fail open — SSE usage and 429 rejection will populate limits later.
            });

        return () => {
            cancelled = true;
        };
    }, [api, resolvedTier]);
};
