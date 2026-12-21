import useBYOEFeatureStatus from '@proton/byoe/src/hooks/useBYOEFeatureStatus';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';

/** The two versions of the offer: the card is asked before the trial starts, or the trial starts without a card. */
type BYOEFreeTrialVersion = 'card' | 'cardless';

/**
 * Whether the "Connect and import" free trial step replaces the regular Add BYOE modal, and which version of it.
 *
 * The `BYOEFreeTrial` flag and the BYOE access decide whether the offer exists. The variant of the same flag picks
 * the version: `Cardless` is the no-card version, anything else is the card version. Who may take the offer (free
 * user, no running subscription, once per user) is decided by the backend, see `useMailImportTrialEligibility`.
 */
export const useBYOEFreeTrial = () => {
    const [hasAccessToBYOE] = useBYOEFeatureStatus();
    const isFlagEnabled = useFlag('BYOEFreeTrial');
    const variant = useVariant('BYOEFreeTrial');

    const isFreeTrialAvailable = hasAccessToBYOE && isFlagEnabled;
    const version: BYOEFreeTrialVersion = variant.name === 'Cardless' ? 'cardless' : 'card';

    return { isFreeTrialAvailable, version };
};
