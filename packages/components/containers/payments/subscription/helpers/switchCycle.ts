import type { Currency, Cycle, PlanIDs } from '@proton/payments/core/interface';
import { getAllowedCycles } from '@proton/payments/core/subscription/allowed-cycles';
import type { FullPlansMap, Subscription } from '@proton/payments/core/subscription/interface';

export const switchCycle = ({
    preferredCycle,
    selectedPlanIDs,
    currency,
    subscription,
    plansMap,
}: {
    preferredCycle: Cycle;
    selectedPlanIDs: PlanIDs;
    currency: Currency;
    subscription: Subscription | undefined;
    plansMap: FullPlansMap;
}) => {
    const allowedCycles = getAllowedCycles({
        subscription,
        planIDs: selectedPlanIDs,
        plansMap: plansMap,
        currency,
    });

    return allowedCycles.includes(preferredCycle) ? preferredCycle : allowedCycles[0];
};
