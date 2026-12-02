import { render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useUser } from '@proton/account/user/hooks';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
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

const renderCheckoutParams = (plans: (PLANS | Subscription)[]) => {
    vi.mocked(useUser).mockReturnValue([buildUser(), false]);
    vi.mocked(useAllSubscriptions).mockReturnValue([
        plans.map((plan) => (typeof plan === 'string' ? buildSubscription(plan) : plan)),
        false,
    ]);
    render(<LumoUpdateSubscriptionButton />);

    const href = screen.getByRole('link', { name: 'Add to your subscription' }).getAttribute('href') ?? '';
    const [pathname, search] = href.split('?');
    const params = new URLSearchParams(search);
    return { pathname, plan: params.get('plan'), target: params.get('target') };
};

describe('LumoUpdateSubscriptionButton', () => {
    it('opens checkout on the plan of the only subscription', () => {
        expect(renderCheckoutParams([PLANS.VPN_PRO])).toEqual({
            pathname: '/dashboard',
            plan: 'vpnpro2023',
            target: 'checkout',
        });
    });

    it('opens checkout on the subscription that supports the addon when it is not the first one', () => {
        expect(renderCheckoutParams([PLANS.VISIONARY, PLANS.VPN_PRO])).toEqual({
            pathname: '/dashboard',
            plan: 'vpnpro2023',
            target: 'checkout',
        });
    });

    it('opens checkout on the web subscription, not on a store one that supports the addon', () => {
        const iosMailPlus = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.iOS });

        expect(renderCheckoutParams([iosMailPlus, PLANS.PASS])).toEqual({
            pathname: '/dashboard',
            plan: 'pass2023',
            target: 'checkout',
        });
    });

    it('falls back to the first subscription when none supports the addon', () => {
        expect(renderCheckoutParams([PLANS.VISIONARY])).toEqual({
            pathname: '/dashboard',
            plan: 'visionary2022',
            target: 'checkout',
        });
    });

    it('falls back to Unlimited without readable subscriptions', () => {
        expect(renderCheckoutParams([])).toEqual({
            pathname: '/dashboard',
            plan: PLANS.BUNDLE,
            target: 'checkout',
        });
    });
});
