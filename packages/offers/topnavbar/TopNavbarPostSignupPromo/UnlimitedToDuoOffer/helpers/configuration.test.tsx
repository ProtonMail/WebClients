import { renderHook, waitFor } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import { getStoreWrapper } from '@proton/components/testing/renderWithProviders';
import { PLANS } from '@proton/payments/core/constants';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { multiSubscriptionTestCatalog } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { getSubscriptionState } from '@proton/payments/testing/redux-state';
import { buildUser } from '@proton/shared/testing/buildUser';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { useUnlimitedToDuoConfig } from './configuration';

vi.mock('@proton/features/useFeature', () => ({
    default: () => ({ feature: undefined, update: vi.fn(), loading: false }),
}));

const euroAccountUser = buildUser({ Currency: 'EUR', isFree: false, isPaid: true, Credit: 0 });

const offerPlanInFrancs = buildSubscription(PLANS.BUNDLE, { ID: 'offer-plan', Currency: 'CHF' });
const lumoPlusInFrancs = buildSubscription(PLANS.LUMO, { ID: 'lumo-plus', Currency: 'CHF' });

const renderConfig = (subscription: Subscription) =>
    renderHook(() => useUnlimitedToDuoConfig(), {
        wrapper: getStoreWrapper({
            preloadedState: {
                user: getModelState(euroAccountUser),
                plans: getModelState({ plans: getLongTestPlans(), freePlan: FREE_PLAN }),
                subscription: getSubscriptionState(subscription),
                entitlementCatalog: getModelState(multiSubscriptionTestCatalog),
            },
        }).Wrapper,
    });

describe('useUnlimitedToDuoConfig', () => {
    beforeEach(() => {
        mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
    });

    it('prices the Unlimited to Duo offer in the currency of Unlimited and Lumo Plus, not the account currency', async () => {
        const { result } = renderConfig({ ...offerPlanInFrancs, SecondarySubscriptions: [lumoPlusInFrancs] });

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.currency).toBe('CHF');
        expect(result.current.price).toBe(1499);
    });

    it('prices the Unlimited to Duo offer in the account currency with only Unlimited', async () => {
        const { result } = renderConfig(offerPlanInFrancs);

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.currency).toBe('EUR');
        expect(result.current.price).toBe(1499);
    });
});
