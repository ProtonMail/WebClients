import { screen } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import { FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getSubscriptionState } from '@proton/payments/testing/redux-state';
import { buildUser } from '@proton/shared/testing/buildUser';

import { renderWithProviders } from '../../../../testing/renderWithProviders';
import CancelSubscriptionViaSupportSection from './CancelSubscriptionViaSupportSection';

const renderSection = (subscription: Subscription) =>
    renderWithProviders(<CancelSubscriptionViaSupportSection />, {
        preloadedState: {
            user: getModelState(buildUser()),
            subscription: getSubscriptionState(subscription),
        },
    });

const supportText = 'To cancel your subscription, please reach out to us.';

describe('CancelSubscriptionViaSupportSection', () => {
    it.each([PLANS.VPN_PRO, PLANS.VPN_BUSINESS, PLANS.PASS_BASIC] as const)(
        'asks %s subscribers to contact support',
        (plan) => {
            renderSection(buildSubscription(plan));

            expect(screen.getByText(supportText)).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Contact us' })).toBeEnabled();
        }
    );

    it('renders nothing when every subscription can be cancelled on the web', () => {
        renderSection({ ...buildSubscription(PLANS.MAIL), SecondarySubscriptions: [buildSubscription(PLANS.LUMO)] });

        expect(screen.queryByText(supportText)).not.toBeInTheDocument();
    });

    it('renders nothing without a subscription', () => {
        renderSection(FREE_SUBSCRIPTION as unknown as Subscription);

        expect(screen.queryByText(supportText)).not.toBeInTheDocument();
    });
});
