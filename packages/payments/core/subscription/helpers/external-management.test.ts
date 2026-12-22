import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { buildSubscription } from '../../../testing/buildSubscription';
import { FREE_SUBSCRIPTION, PLANS } from '../../constants';
import { hasNoExternallyManagedLumoSubscription } from './external-management';

describe('hasNoExternallyManagedLumoSubscription', () => {
    it('returns false for an externally managed primary or secondary Lumo subscription', () => {
        expect(
            hasNoExternallyManagedLumoSubscription(
                buildSubscription(PLANS.LUMO, { External: SubscriptionPlatform.Android })
            )
        ).toBe(false);
        expect(
            hasNoExternallyManagedLumoSubscription(
                buildSubscription(PLANS.MAIL, {
                    SecondarySubscriptions: [buildSubscription(PLANS.LUMO, { External: SubscriptionPlatform.iOS })],
                })
            )
        ).toBe(false);
    });

    it('returns true for free and web-managed subscriptions', () => {
        expect(hasNoExternallyManagedLumoSubscription(FREE_SUBSCRIPTION)).toBe(true);
        expect(
            hasNoExternallyManagedLumoSubscription(
                buildSubscription(PLANS.LUMO, { External: SubscriptionPlatform.Default })
            )
        ).toBe(true);
    });
});
