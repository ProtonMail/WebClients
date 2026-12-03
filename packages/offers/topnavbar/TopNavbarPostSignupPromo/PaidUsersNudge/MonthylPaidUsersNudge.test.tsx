import { fireEvent, render, screen, within } from '@testing-library/react';
import { subDays } from 'date-fns';
import type { Mock } from 'vitest';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import useUpsellConfig from '@proton/components/components/upsell/config/useUpsellConfig';
import { COUPON_CODES, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { TelemetryPaidUsersNudge } from '@proton/shared/lib/api/telemetry';
import {
    APPS,
    APP_UPSELL_REF_PATH,
    DRIVE_UPSELL_PATHS,
    MAIL_UPSELL_PATHS,
    UPSELL_COMPONENT,
} from '@proton/shared/lib/constants';
import { getUpsellRef } from '@proton/shared/lib/helpers/ref';

import { MonthylPaidUsersNudge } from './MonthylPaidUsersNudge';
import { usePaidUsersNudge } from './hooks/usePaidUsersNudge';
import { usePaidUsersNudgeTelemetry } from './hooks/usePaidUsersNudgeTelemetry';

vi.mock('./hooks/usePaidUsersNudgeTelemetry', () => ({
    usePaidUsersNudgeTelemetry: vi.fn(() => ({
        sendPaidUserNudgeReport: vi.fn(),
    })),
}));

vi.mock('./hooks/useGetPlanPriceWithCoupon', () => ({
    useGetPlanPriceWithCoupon: vi.fn(() => ({
        loading: false,
        prices: {
            yearlyPrice: 1000,
            discountedPrice: 500,
            savedAmount: 500,
        },
    })),
}));

vi.mock('@proton/app-context/useNotifications', () => ({
    __esModule: true,
    useNotifications: vi.fn().mockReturnValue({
        createNotification: vi.fn(),
    }),
}));

vi.mock('@proton/components/components/upsell/config/useUpsellConfig', () => ({
    __esModule: true,
    default: vi.fn(() => ({
        onUpgrade: vi.fn(),
        upgradePath: '/mock-upgrade-path',
    })),
    appsWithInApp: new Set(['proton-mail', 'proton-account', 'proton-calendar']),
}));

vi.mock('@proton/components/components/link/useSettingsLink', () => ({
    __esModule: true,
    default: vi.fn(() => vi.fn()),
}));

vi.mock('@proton/account/user/hooks', () => ({
    __esModule: true,
    useUser: vi.fn().mockReturnValue([]),
}));

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    __esModule: true,
    useAllSubscriptions: vi.fn().mockReturnValue([]),
}));

vi.mock('@proton/features/useFeature', () => ({
    __esModule: true,
    default: vi.fn(() => ({ update: vi.fn() })),
}));

vi.mock('@proton/payments-hooks/client-extensions/useAutomaticCurrency', () => ({
    __esModule: true,
    useAutomaticCurrency: vi.fn().mockReturnValue(['CHF', false]),
}));

vi.mock('./hooks/usePaidUsersNudge');
const mockedPaidUserNudge = usePaidUsersNudge as Mock;

vi.mock('@proton/app-context/useConfig');
const mockUseConfig = useConfig as Mock;

const mockUseUpsellConfig = useUpsellConfig as Mock;
const mockUseAllSubscriptions = useAllSubscriptions as Mock;
const mockUsePaidUsersNudgeTelemetry = usePaidUsersNudgeTelemetry as Mock;
const mockUseSettingsLink = useSettingsLink as Mock;
const mockUseUser = useUser as Mock;

const subscriptionCreated = (plan: PLANS, daysAgo: number, Amount = 499) => ({
    CreateTime: Math.floor(subDays(new Date(), daysAgo).getTime() / 1000),
    Amount,
    Plans: [{ Name: plan }],
});

describe('MonthylPaidUsersNudge', () => {
    beforeEach(() => {
        mockUseAllSubscriptions.mockReturnValue([[subscriptionCreated(PLANS.MAIL, 5)], false]);
    });

    it('Should create appropriate config for Mail', () => {
        mockUseConfig.mockReturnValue({
            APP_NAME: APPS.PROTONMAIL,
        });
        mockedPaidUserNudge.mockReturnValue({
            isEligible: true,
            isLoading: false,
            openSpotlight: true,
        });

        render(<MonthylPaidUsersNudge plan={PLANS.MAIL} />);

        const planCopy = screen.getByTestId('monthly-offer:plan-copy');

        expect(planCopy).toBeInTheDocument();
        expect(planCopy.innerHTML).toContain(PLAN_NAMES.mail2022);

        expect(mockUseUpsellConfig).toHaveBeenCalledWith(
            expect.objectContaining({
                plan: PLANS.MAIL,
                upsellRef: getUpsellRef({
                    app: APP_UPSELL_REF_PATH.MAIL_UPSELL_REF_PATH,
                    component: UPSELL_COMPONENT.MODAL,
                    feature: MAIL_UPSELL_PATHS.PLUS_MONTHLY_SUBSCRIBER_NUDGE_VARIANT_MONEY,
                }),
            })
        );
    });

    it('Should create appropriate config for Drive', () => {
        mockUseConfig.mockReturnValue({
            APP_NAME: APPS.PROTONDRIVE,
        });
        mockedPaidUserNudge.mockReturnValue({
            isEligible: true,
            isLoading: false,
            openSpotlight: true,
        });

        mockUseAllSubscriptions.mockReturnValue([[subscriptionCreated(PLANS.DRIVE, 5)], false]);

        render(<MonthylPaidUsersNudge plan={PLANS.DRIVE} />);

        const planCopy = screen.getByTestId('monthly-offer:plan-copy');

        expect(planCopy).toBeInTheDocument();
        expect(planCopy.innerHTML).toContain(PLAN_NAMES.drive2022);

        expect(mockUseUpsellConfig).toHaveBeenCalledWith(
            expect.objectContaining({
                plan: PLANS.DRIVE,
                upsellRef: getUpsellRef({
                    app: APP_UPSELL_REF_PATH.DRIVE_UPSELL_REF_PATH,
                    component: UPSELL_COMPONENT.MODAL,
                    feature: DRIVE_UPSELL_PATHS.PLUS_MONTHLY_SUBSCRIBER_NUDGE_VARIANT_MONEY,
                }),
            })
        );
    });

    it('Should not show the spotlight while loading', () => {
        mockUseConfig.mockReturnValue({
            APP_NAME: APPS.PROTONMAIL,
        });
        mockedPaidUserNudge.mockReturnValue({
            isEligible: true,
            isLoading: true,
            openSpotlight: true,
        });

        render(<MonthylPaidUsersNudge plan={PLANS.MAIL} />);

        const planCopy = screen.queryByTestId('monthly-offer:plan-copy');
        expect(planCopy).not.toBeInTheDocument();
    });

    it('Should not show the spotlight if spotlight is closed', () => {
        mockUseConfig.mockReturnValue({
            APP_NAME: APPS.PROTONMAIL,
        });
        mockedPaidUserNudge.mockReturnValue({
            isEligible: true,
            isLoading: false,
            openSpotlight: false,
        });

        render(<MonthylPaidUsersNudge plan={PLANS.MAIL} />);

        const planCopy = screen.queryByTestId('monthly-offer:plan-copy');
        expect(planCopy).not.toBeInTheDocument();
    });

    it('Should not show the offer without a subscription to the nudged plan', () => {
        mockUseConfig.mockReturnValue({
            APP_NAME: APPS.PROTONMAIL,
        });
        mockedPaidUserNudge.mockReturnValue({
            isEligible: true,
            isLoading: false,
            openSpotlight: true,
        });
        mockUseAllSubscriptions.mockReturnValue([[subscriptionCreated(PLANS.DRIVE, 5)], false]);

        render(<MonthylPaidUsersNudge plan={PLANS.MAIL} />);

        expect(screen.queryByTestId('monthly-offer:plan-copy')).not.toBeInTheDocument();
    });

    describe('checkout and purchase report', () => {
        const subscriptionAge = 5;

        beforeEach(() => {
            mockUseAllSubscriptions.mockReturnValue([[subscriptionCreated(PLANS.MAIL, subscriptionAge)], false]);
            mockedPaidUserNudge.mockReturnValue({
                isEligible: true,
                isLoading: false,
                openSpotlight: true,
            });
        });

        afterEach(() => {
            mockUseAllSubscriptions.mockReturnValue([]);
            mockUseUser.mockReturnValue([]);
        });

        const clickOfferButton = () => {
            const offer = screen.getByTestId('monthly-offer:plan-copy').closest('section') as HTMLElement;
            fireEvent.click(within(offer).getAllByRole('button')[0]);
        };

        it.each([APPS.PROTONACCOUNT, APPS.PROTONMAIL, APPS.PROTONDRIVE])('opens the checkout in place in %s', (app) => {
            mockUseConfig.mockReturnValue({ APP_NAME: app });
            const onUpgrade = vi.fn();
            mockUseUpsellConfig.mockReturnValue({ onUpgrade, upgradePath: '/mock-upgrade-path' });

            render(<MonthylPaidUsersNudge plan={PLANS.MAIL} />);
            clickOfferButton();

            expect(onUpgrade).toHaveBeenCalledTimes(1);
        });

        it('sends the user to the account checkout in an app without in-app payments', () => {
            mockUseConfig.mockReturnValue({ APP_NAME: APPS.PROTONPASS });
            mockUseUser.mockReturnValue([{ isFree: false }]);
            const onUpgrade = vi.fn();
            mockUseUpsellConfig.mockReturnValue({ onUpgrade, upgradePath: '/mock-upgrade-path' });
            const goToSettings = vi.fn();
            mockUseSettingsLink.mockReturnValue(goToSettings);

            render(<MonthylPaidUsersNudge plan={PLANS.MAIL} />);
            clickOfferButton();

            expect(onUpgrade).not.toHaveBeenCalled();
            expect(goToSettings).toHaveBeenCalledTimes(1);
            const [path] = goToSettings.mock.lastCall!;
            const [pathname, search] = path.split('?');
            const params = new URLSearchParams(search);
            expect(pathname).toBe('/dashboard');
            expect(params.get('plan')).toBe(PLANS.MAIL);
            expect(params.get('target')).toBe('checkout');
            expect(params.get('coupon')).toBe(COUPON_CODES.ANNUALOFFER25);
        });

        it('reports the purchase once, with the plan and the subscription age', () => {
            mockUseConfig.mockReturnValue({ APP_NAME: APPS.PROTONACCOUNT });
            mockUseAllSubscriptions.mockReturnValue([[subscriptionCreated(PLANS.BUNDLE, subscriptionAge)], false]);
            const sendPaidUserNudgeReport = vi.fn();
            mockUsePaidUsersNudgeTelemetry.mockReturnValue({ sendPaidUserNudgeReport });

            render(<MonthylPaidUsersNudge plan={PLANS.BUNDLE} />);
            const { onSubscribed } = mockUseUpsellConfig.mock.lastCall![0];
            onSubscribed();

            expect(mockUsePaidUsersNudgeTelemetry).toHaveBeenLastCalledWith({ plan: PLANS.BUNDLE });
            expect(sendPaidUserNudgeReport).toHaveBeenCalledTimes(1);
            expect(sendPaidUserNudgeReport).toHaveBeenCalledWith({
                event: TelemetryPaidUsersNudge.userSubscribed,
                dimensions: { subscriptionAge },
            });
        });

        it('takes the coupon and the renewal copy from the Mail Plus subscription when Lumo Plus is listed first', () => {
            mockUseConfig.mockReturnValue({ APP_NAME: APPS.PROTONPASS });
            mockUseUser.mockReturnValue([{ isFree: false }]);
            mockUseAllSubscriptions.mockReturnValue([
                [subscriptionCreated(PLANS.LUMO, subscriptionAge, 100), subscriptionCreated(PLANS.MAIL, 36)],
                false,
            ]);
            const goToSettings = vi.fn();
            mockUseSettingsLink.mockReturnValue(goToSettings);

            render(<MonthylPaidUsersNudge plan={PLANS.MAIL} />);

            expect(screen.getByText('Limited-time offer')).toBeInTheDocument();
            expect(screen.queryByText('Your subscription renews soon')).not.toBeInTheDocument();

            clickOfferButton();

            const [path] = goToSettings.mock.lastCall!;
            const params = new URLSearchParams(path.split('?')[1]);
            expect(params.get('coupon')).toBe(COUPON_CODES.ANNUALOFFER33);
        });
    });
});
