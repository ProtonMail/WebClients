import { useEffect } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { fetchUsageLimits } from '@proton/lumo-api-client/core/network';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { useLumoPlan } from '../providers/LumoPlanProvider';
import { getRemainingLimitsRevision, setRemainingLimits } from '../services/usageLimitsStore';

let latestRequestId = 0;

/**
 * Loads the remaining limits and stores them. The answer is stored only if this is still the latest call (the
 * plan-change reload and a checkout can both ask) and nothing updated the limits while it was on its way, such as a
 * chat response. Fails open: chat responses and 429 handling report limits too.
 */
export const reloadUsageLimits = (api: Api) => {
    const requestId = ++latestRequestId;
    const revision = getRemainingLimitsRevision();
    return fetchUsageLimits(api)
        .then((limits) => {
            if (requestId === latestRequestId && revision === getRemainingLimitsRevision()) {
                setRemainingLimits(limits);
            }
        })
        .catch(() => {
            // Fail open — SSE usage and 429 rejection will populate limits later.
        });
};

/**
 * Loads remaining usage limits once the plan is known, so limit-aware UI works before the first chat request, and
 * again whenever the plan changes (an upgrade from any checkout, or a change made elsewhere): the composer blocks
 * sends from these limits, so a user who just upgraded must not keep the old plan's zeros until a reload.
 * Runs for every user: the backend answers `null` for pools without a limit, so the plan doesn't decide here.
 * SSE usage chunks and 429 handling keep the store up to date between plan changes.
 */
export const usePrefetchUsageLimits = () => {
    const api = useApi();
    const { lumoTier, hasLumoPlus, isLumoPlanLoading } = useLumoPlan();
    const resolvedPlan = isLumoPlanLoading || !lumoTier ? undefined : `${lumoTier}:${hasLumoPlus}`;

    useEffect(() => {
        if (!resolvedPlan) {
            return;
        }

        void reloadUsageLimits(api);
    }, [api, resolvedPlan]);
};
