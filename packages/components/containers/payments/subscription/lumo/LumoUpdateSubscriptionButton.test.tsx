import { render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useUser } from '@proton/account/user/hooks';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import LumoUpdateSubscriptionButton from './LumoUpdateSubscriptionButton';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/account/user/hooks', () => ({
    useUser: vi.fn(),
}));

vi.mock('@proton/account/userPermissions/hooks', async () => ({
    ...(await vi.importActual('@proton/account/userPermissions/hooks')),
    useCanUpdateBilling: () => [true, false],
}));

vi.mock('../../../../components/link/SettingsLink', () => ({
    __esModule: true,
    default: ({ path, children }: { path: string; children: string }) => <a href={path}>{children}</a>,
}));

const renderButton = (subscriptions: Subscription[], user: UserModel = buildUser()) => {
    vi.mocked(useUser).mockReturnValue([user, false]);
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
    return render(<LumoUpdateSubscriptionButton />);
};

const renderCheckoutParams = (plans: (PLANS | Subscription)[], user?: UserModel) => {
    renderButton(
        plans.map((plan) => (typeof plan === 'string' ? buildSubscription(plan) : plan)),
        user
    );

    const href = screen.getByRole('link', { name: 'Add to your subscription' }).getAttribute('href') ?? '';
    const [pathname, search] = href.split('?');
    const params = new URLSearchParams(search);
    return { pathname, plan: params.get('plan'), target: params.get('target') };
};

describe('LumoUpdateSubscriptionButton', () => {
    it('opens checkout on the plan of the only subscription', () => {
        expect(renderCheckoutParams([PLANS.VPN_PRO])).toEqual({
            pathname: '/checkout/vpnpro2023',
            plan: null,
            target: 'checkout',
        });
    });

    it('opens checkout on the subscription that supports the addon when it is not the first one', () => {
        expect(renderCheckoutParams([PLANS.VISIONARY, PLANS.VPN_PRO])).toEqual({
            pathname: '/checkout/vpnpro2023',
            plan: null,
            target: 'checkout',
        });
    });

    it('opens checkout on the web subscription, not on a store one that supports the addon', () => {
        const iosMailPlus = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.iOS });

        expect(renderCheckoutParams([iosMailPlus, PLANS.PASS])).toEqual({
            pathname: '/checkout/pass2023',
            plan: null,
            target: 'checkout',
        });
    });

    it('opens the plan selection for a free organization', () => {
        expect(renderCheckoutParams([], buildUser({ isFree: true, Subscribed: 0 }))).toEqual({
            pathname: '/upgrade',
            plan: null,
            target: null,
        });
    });

    it.each([
        ['Visionary, which has no Lumo add-on', [buildSubscription(PLANS.VISIONARY)]],
        ['Workspace Premium, which has no Lumo add-on', [buildSubscription(PLANS.BUNDLE_BIZ_2025)]],
        [
            'Mail Professional bought in the App Store',
            [buildSubscription(PLANS.MAIL_PRO, { External: SubscriptionPlatform.iOS })],
        ],
        ['no readable subscription', []],
    ])('renders nothing for a paid organization with %s', (_, subscriptions) => {
        const { container } = renderButton(subscriptions);

        expect(container).toBeEmptyDOMElement();
    });
});
