import type { ReactNode } from 'react';
import { useMemo } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { LumoPlansProvider } from '@proton/lumo-plans/LumoPlansContext';

import { reloadUsageLimits } from '../hooks/usePrefetchUsageLimits';
import { sendSubscriptionModalInitializedEvent, sendSubscriptionModalSubscribedEvent } from '../util/telemetry';
import { isNativeMobileApp } from '../util/userAgent';
import { useLumoPlan } from './LumoPlanProvider';

/** Gives the shared plan screens (`@proton/lumo-plans`) Lumo's plan, its telemetry, and its usage limits. */
export const LumoPlansBridge = ({ children }: { children: ReactNode }) => {
    const { lumoTier, offer, buyableLumoPlans, isLumoPlanLoading } = useLumoPlan();
    const api = useApi();
    const value = useMemo(
        () => ({
            lumoTier,
            offer,
            buyableLumoPlans,
            isLoading: isLumoPlanLoading,
            isNativeMobileApp: isNativeMobileApp(),
            onCheckoutOpened: sendSubscriptionModalInitializedEvent,
            onSubscribed: (upsellRef: string | undefined) => {
                sendSubscriptionModalSubscribedEvent(upsellRef);
                // The new plan has higher chat limits: load them now so a blocked composer opens up straight away.
                // The backend drops its cached plan on a plan change, so this already answers with the new limits.
                void reloadUsageLimits(api);
            },
        }),
        [lumoTier, offer, buyableLumoPlans, isLumoPlanLoading, api]
    );
    return <LumoPlansProvider value={value}>{children}</LumoPlansProvider>;
};
