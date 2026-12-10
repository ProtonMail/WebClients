import useBYOEFeatureStatus from '@proton/byoe/src/hooks/useBYOEFeatureStatus';
import { useFlag } from '@proton/unleash/useFlag';

/**
 * Whether the "Connect and import" free trial step replaces the regular Add BYOE modal.
 *
 * Only the `BYOEFreeTrial` flag and the BYOE access decide it for now. The eligibility rules (no past subscription,
 * once per user, decided from entitlements) and the trial activation come with the activation logic, and the step
 * only promises a trial it does not start yet: keep the flag off until then.
 */
export const useBYOEFreeTrial = () => {
    const [hasAccessToBYOE] = useBYOEFeatureStatus();
    const isFlagEnabled = useFlag('BYOEFreeTrial');

    return { isFreeTrialAvailable: hasAccessToBYOE && isFlagEnabled };
};
