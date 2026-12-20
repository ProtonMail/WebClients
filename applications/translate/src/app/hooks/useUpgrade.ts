import type { UpsellReason } from '../components/UpsellPrompt';
import { useAccount } from '../providers/AccountProvider';
import { useTier } from '../providers/TierProvider';

/**
 * The action of an Upgrade button: a signed-in user goes straight to the plans that lift the limit (paid plans, or
 * those with the Lumo API for a paid plan); anyone else, or where the plans can't open here, gets the upgrade prompt.
 */
export const useUpgrade = (onUpsell: (reason: UpsellReason) => void) => {
    const { tier } = useTier();
    const { openPlans } = useAccount();
    return (reason: UpsellReason) => {
        if (openPlans && tier !== 'free') {
            openPlans(tier === 'paid' ? 'api' : 'paid');
            return;
        }
        onUpsell(reason);
    };
};
