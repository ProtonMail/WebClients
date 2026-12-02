import { render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useUser } from '@proton/account/user/hooks';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import AssistantUpdateSubscriptionButton from './AssistantUpdateSubscriptionButton';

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

const renderButton = (subscriptions: Subscription[]) => {
    vi.mocked(useUser).mockReturnValue([buildUser(), false]);
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
    return render(<AssistantUpdateSubscriptionButton />);
};

const renderCheckoutParams = (plans: PLANS[]) => {
    renderButton(plans.map((plan) => buildSubscription(plan)));

    const href = screen.getByRole('link', { name: 'Add to your subscription' }).getAttribute('href') ?? '';
    const [pathname, search] = href.split('?');
    const params = new URLSearchParams(search);
    return { pathname, plan: params.get('plan'), target: params.get('target') };
};

describe('AssistantUpdateSubscriptionButton', () => {
    it('opens checkout on the plan of the only subscription', () => {
        expect(renderCheckoutParams([PLANS.MAIL_PRO])).toEqual({
            pathname: '/dashboard',
            plan: 'mailpro2022',
            target: 'checkout',
        });
    });

    it('opens checkout on the subscription that supports the addon when it is not the first one', () => {
        expect(renderCheckoutParams([PLANS.PASS_PRO, PLANS.MAIL_PRO])).toEqual({
            pathname: '/dashboard',
            plan: 'mailpro2022',
            target: 'checkout',
        });
    });

    it.each([
        ['Pass Professional', [buildSubscription(PLANS.PASS_PRO)]],
        ['Workspace Premium, which has no writing assistant add-on', [buildSubscription(PLANS.BUNDLE_BIZ_2025)]],
        [
            'Mail Professional bought in the App Store',
            [buildSubscription(PLANS.MAIL_PRO, { External: SubscriptionPlatform.iOS })],
        ],
        ['no readable subscription', []],
    ])('renders nothing for %s', (_, subscriptions) => {
        const { container } = renderButton(subscriptions);

        expect(container).toBeEmptyDOMElement();
    });
});
