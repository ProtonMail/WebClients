import { fireEvent, screen } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import { userDefault } from '@proton/components/hooks/helpers/tests/useUser';
import { applyHOCs } from '@proton/components/testing/hocs/helpers';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { withApi } from '@proton/components/testing/with-api';
import { withCache } from '@proton/components/testing/with-cache';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getSubscriptionState } from '@proton/payments/testing/redux-state';
import { APPS } from '@proton/shared/lib/constants';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import CreditsSection from './CreditsSection';

let subscription: Subscription;
let upcoming: Subscription | null = null;
let user: typeof userDefault;

vi.mock('@proton/atoms/Portal/Portal');
vi.mock('../../ui/containers/CreditsModal', () => ({
    CreditsModal: () => <div data-testid="credits-modal" />,
}));

const ContextCreditsSection = applyHOCs(withApi(), withCache())(CreditsSection);

beforeEach(() => {
    subscription = buildSubscription({
        planName: PLANS.BUNDLE,
        currency: 'CHF',
        cycle: CYCLE.MONTHLY,
    });

    upcoming = buildSubscription({
        planName: PLANS.BUNDLE,
        currency: 'CHF',
        cycle: CYCLE.YEARLY,
    });

    vi.clearAllMocks();

    user = {
        ...userDefault,
    };
    user.Credit = 11988; // credit to buy the upcoming subscription
});

it('should render', () => {
    const { container } = renderWithProviders(<ContextCreditsSection app={APPS.PROTONMAIL} />, {
        preloadedState: {
            user: getModelState(user),
            subscription: getSubscriptionState(subscription),
        },
    });
    expect(container).not.toBeEmptyDOMElement();
});

it('should display the number of available credits', () => {
    const { getByTestId } = renderWithProviders(<ContextCreditsSection app={APPS.PROTONMAIL} />, {
        preloadedState: {
            user: getModelState(user),
            subscription: getSubscriptionState(subscription),
        },
    });
    expect(getByTestId('available-credits')).toHaveTextContent('119.88');
});

it('should render positive amount of credits if there are more credits than upcoming subscription price', () => {
    user.Credit = 12988;
    subscription.UpcomingSubscription = upcoming;
    const { getByTestId } = renderWithProviders(<ContextCreditsSection app={APPS.PROTONMAIL} />, {
        preloadedState: {
            user: getModelState(user),
            subscription: getSubscriptionState(subscription),
        },
    });
    expect(getByTestId('available-credits')).toHaveTextContent('129.88');
});

it('should render credits as-is if subscription is managed by Chargebee', () => {
    subscription.UpcomingSubscription = upcoming;
    user.Credit = 12988;

    const { getByTestId } = renderWithProviders(<ContextCreditsSection app={APPS.PROTONMAIL} />, {
        preloadedState: {
            user: getModelState(user),
            subscription: getSubscriptionState(subscription),
        },
    });
    expect(getByTestId('available-credits')).toHaveTextContent('129.88');
});

it('should display loader if subscription is not available', () => {
    const { getByTestId } = renderWithProviders(<ContextCreditsSection app={APPS.PROTONMAIL} />, {
        preloadedState: {
            user: getModelState(user),
            subscription: { ...getSubscriptionState(), value: undefined },
        },
    });
    expect(getByTestId('circle-loader')).toBeInTheDocument();
});

it('should take into account discount', () => {
    subscription.UpcomingSubscription = upcoming;
    subscription.UpcomingSubscription!.Discount = 1988;
    const { getByTestId } = renderWithProviders(<ContextCreditsSection app={APPS.PROTONMAIL} />, {
        preloadedState: {
            user: getModelState(user),
            subscription: getSubscriptionState(subscription as any),
        },
    });
    expect(getByTestId('available-credits')).toHaveTextContent('19.88');
});

describe('Add credits for store subscribers', () => {
    const androidMail = buildSubscription(PLANS.MAIL, { ID: 'android-mail', External: SubscriptionPlatform.Android });
    const iosLumo = buildSubscription(PLANS.LUMO, { ID: 'ios-lumo', External: SubscriptionPlatform.iOS });
    const webMail = buildSubscription(PLANS.MAIL, { ID: 'web-mail', External: SubscriptionPlatform.Default });

    const clickAddCredits = (subscriptionState: Subscription) => {
        renderWithProviders(<ContextCreditsSection app={APPS.PROTONMAIL} />, {
            preloadedState: {
                user: getModelState(user),
                subscription: getSubscriptionState(subscriptionState),
            },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Add credits' }));
    };

    const getStoreTexts = () => screen.getAllByTestId('InAppPurchaseModal/text').map((element) => element.textContent);

    it('names both stores when the subscriptions come from Google Play and the Apple App Store', async () => {
        clickAddCredits({ ...androidMail, SecondarySubscriptions: [iosLumo] });

        expect(
            await screen.findByText('Manage your subscriptions on Google Play and Apple App Store')
        ).toBeInTheDocument();
        expect(getStoreTexts()).toEqual([expect.stringContaining('go to the store you used for each plan')]);
    });

    it('names the store of the only subscription', async () => {
        clickAddCredits(androidMail);

        expect(await screen.findByText('Manage your subscription on Google Play')).toBeInTheDocument();
        expect(getStoreTexts()).toEqual([expect.stringContaining('go to the Google Play Store')]);
    });

    it('opens the credits modal when a web subscription sits next to a store subscription', () => {
        clickAddCredits({ ...iosLumo, SecondarySubscriptions: [webMail] });

        expect(screen.getByTestId('credits-modal')).toBeInTheDocument();
        expect(screen.queryByTestId('InAppPurchaseModal/text')).not.toBeInTheDocument();
    });
});
