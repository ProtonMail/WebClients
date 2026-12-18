import { useEffect } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { fetchUsageLimits } from '@proton/lumo-api-client/core/network';
import { MINUTE } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { useLumoPlan } from '../providers/LumoPlanProvider';
import {
    getRemainingLimitsRevision,
    isAnyModelLimitExhausted,
    setRemainingLimits,
    useRemainingLimits,
} from '../services/usageLimitsStore';

const QUOTA_RECHECK_INTERVAL = 10 * MINUTE;

let pendingRequest: ReturnType<typeof fetchUsageLimits> | undefined;

/**
 * Loads the remaining limits and stores them. The answer is stored only if this is still the latest call (the
 * plan-change reload and a checkout can both ask) and nothing updated the limits while it was on its way, such as a
 * chat response. Fails open: chat responses and 429 handling report limits too.
 */
export const reloadUsageLimits = (api: Api) => {
    const revision = getRemainingLimitsRevision();
    const request = fetchUsageLimits(api);
    pendingRequest = request;
    return request
        .then((limits) => {
            if (request === pendingRequest && revision === getRemainingLimitsRevision()) {
                setRemainingLimits(limits);
            }
        })
        .catch(() => {
            // Fail open — SSE usage and 429 rejection will populate limits later.
        })
        .finally(() => {
            if (request === pendingRequest) {
                pendingRequest = undefined;
            }
        });
};

/**
 * Loads remaining usage limits once the plan is known, so limit-aware UI works before the first chat request, and
 * again whenever the plan changes (an upgrade from any checkout, or a change made elsewhere): the composer blocks
 * sends from these limits, so a user who just upgraded must not keep the old plan's zeros until a reload.
 * Runs for every user: the backend answers `null` for pools without a limit, so the plan doesn't decide here.
 */
export const usePrefetchUsageLimits = () => {
    const api = useApi();
    const { lumoTier, hasLumoPlus, isLumoPlanLoading } = useLumoPlan();
    const resolvedPlan = isLumoPlanLoading || !lumoTier ? undefined : `${lumoTier}:${hasLumoPlus}`;
    const isExhausted = isAnyModelLimitExhausted(useRemainingLimits());

    useEffect(() => {
        if (!resolvedPlan) {
            return;
        }

        void reloadUsageLimits(api);
    }, [api, resolvedPlan]);

    useEffect(() => {
        if (!resolvedPlan || !isExhausted) {
            return;
        }

        let timer: number | undefined;
        const refresh = () => {
            window.clearTimeout(timer);
            if (document.visibilityState !== 'visible') {
                return;
            }
            if (!pendingRequest) {
                void reloadUsageLimits(api);
            }
            timer = window.setTimeout(refresh, QUOTA_RECHECK_INTERVAL);
        };

        if (document.visibilityState === 'visible') {
            timer = window.setTimeout(refresh, QUOTA_RECHECK_INTERVAL);
        }
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [api, isExhausted, resolvedPlan]);
};
