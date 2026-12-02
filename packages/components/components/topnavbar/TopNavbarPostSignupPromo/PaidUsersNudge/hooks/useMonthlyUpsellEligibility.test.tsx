import { subDays } from 'date-fns';
import type { Mock } from 'vitest';

import { useSubscription } from '@proton/account/subscription/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import useFeature from '@proton/features/useFeature';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { APPS } from '@proton/shared/lib/constants';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { useFlag } from '@proton/unleash/useFlag';

import { HIDE_OFFER } from '../helpers/interface';
import { paidConfig } from '../monthlyPaidUserNudgeConfig';
import { useMonthlyUpsellEligibility } from './useMonthlyUpsellEligibility';

vi.mock('@proton/account/subscription/hooks');
vi.mock('@proton/payments-hooks/react-extensions/useMultiSubscriptionContext', async () => {
    const { buildMultiSubscriptionContextFromSubscription } = await vi.importActual<any>(
        '@proton/payments/testing/buildMultiSubscriptionContext'
    );
    const subscriptionHooks = await import('@proton/account/subscription/hooks');
    return {
        useMultiSubscriptionContext: () =>
            buildMultiSubscriptionContextFromSubscription((subscriptionHooks.useSubscription as Mock)()[0]),
    };
});
const mockUseSubscription = useSubscription as Mock;

vi.mock('@proton/features/useFeature');
const mockUseFeature = useFeature as Mock;

vi.mock('@proton/app-context/useConfig');
const mockUseConfig = useConfig as Mock;

vi.mock('@proton/unleash/useFlag');
const mockUseFlag = useFlag as Mock;

// Fixed date so the tests don't depend on when they run
const today = new Date('2027-01-20T12:00:00Z');
const defaultSubscription = {
    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
    Cycle: CYCLE.MONTHLY,
    Plans: [{ Name: PLANS.MAIL }],
};

const defaultConfigMail = {
    APP_NAME: APPS.PROTONMAIL,
};

const featureEnabled = {
    feature: { Value: 0 },
};

const featureHidden = {
    feature: { Value: HIDE_OFFER },
};

describe('Mail Paid user nudge', () => {
    beforeAll(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(today);
    });

    afterAll(() => {
        vi.useRealTimers();
    });

    afterEach(() => {
        mockUseSubscription.mockClear();
        mockUseFeature.mockClear();
        mockUseConfig.mockClear();
        mockUseFlag.mockClear();
    });

    describe('Short return tests', () => {
        it('Should return false if the user hid the offer', () => {
            mockUseSubscription.mockReturnValue([defaultSubscription]);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseFeature.mockReturnValue(featureHidden);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return false since the kill switch is enabled', () => {
            mockUseSubscription.mockReturnValue([defaultSubscription]);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(true);
            mockUseFeature.mockReturnValue(featureEnabled);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return false since the subscription is empty', () => {
            mockUseSubscription.mockReturnValue([null]);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseFeature.mockReturnValue(featureEnabled);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return false if the app is not in allow list', () => {
            mockUseSubscription.mockReturnValue([null]);
            mockUseConfig.mockReturnValue({
                APP_NAME: APPS.PROTONDRIVE,
            });
            mockUseFlag.mockReturnValue(false);
            mockUseFeature.mockReturnValue(featureEnabled);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });
    });

    describe('Valid app tests', () => {
        it('Should return false because the app is not valid', () => {
            mockUseSubscription.mockReturnValue([defaultSubscription]);
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseFlag.mockReturnValue(false);
            mockUseConfig.mockReturnValue({
                APP_NAME: APPS.PROTONDRIVE,
            });

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return true because the app is valid', () => {
            mockUseSubscription.mockReturnValue([defaultSubscription]);
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseFlag.mockReturnValue(false);
            mockUseConfig.mockReturnValue({
                APP_NAME: APPS.PROTONMAIL,
            });

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(true);
        });
    });

    describe('Subscription tests', () => {
        it('Should return false because user is not monthly', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
                    Cycle: CYCLE.YEARLY,
                    Plans: [{ Name: PLANS.MAIL }],
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return false because user has upcoming yearly subcription', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
                    Cycle: CYCLE.MONTHLY,
                    Plans: [{ Name: PLANS.MAIL }],
                    UpcomingSubscription: { Cycle: CYCLE.YEARLY },
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return false because the user is not in the window', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 2).getTime() / 1000,
                    Cycle: CYCLE.MONTHLY,
                    Plans: [{ Name: PLANS.MAIL }],
                    UpcomingSubscription: { Cycle: CYCLE.MONTHLY },
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return false because the user has a mobile subscription', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
                    Cycle: CYCLE.MONTHLY,
                    Plans: [{ Name: PLANS.MAIL }],
                    UpcomingSubscription: { Cycle: CYCLE.MONTHLY },
                    External: SubscriptionPlatform.Android,
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return false because the user is Drive plus for Mail offer', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
                    Cycle: CYCLE.MONTHLY,
                    Plans: [{ Name: PLANS.DRIVE }],
                    UpcomingSubscription: { Cycle: CYCLE.MONTHLY },
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(false);
        });

        it('Should return true because the user is Mail plus for Mail offer', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
                    Cycle: CYCLE.MONTHLY,
                    Plans: [{ Name: PLANS.MAIL }],
                    UpcomingSubscription: { Cycle: CYCLE.MONTHLY },
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(true);
        });

        it('Should return true because user has upcoming monthly subcription', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
                    Cycle: CYCLE.MONTHLY,
                    Plans: [{ Name: PLANS.MAIL }],
                    UpcomingSubscription: { Cycle: CYCLE.MONTHLY },
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(true);
        });

        describe('Create time', () => {
            const mailProps = {
                allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
            };

            const mockSubscriptionCreatedAt = (createTime: number, periodStart: number) => {
                mockUseFeature.mockReturnValue(featureEnabled);
                mockUseConfig.mockReturnValue(defaultConfigMail);
                mockUseFlag.mockReturnValue(false);
                mockUseSubscription.mockReturnValue([
                    {
                        CreateTime: createTime,
                        PeriodStart: periodStart,
                        Cycle: CYCLE.MONTHLY,
                        Plans: [{ Name: PLANS.MAIL }],
                    } as unknown as Subscription,
                ]);
            };

            it('Should use the create time and not the period start to find the window', () => {
                // Created 36 days ago (second window), but renewed 3 days ago: the monthly renewal resets PeriodStart
                mockSubscriptionCreatedAt(
                    subDays(today.getTime(), 36).getTime() / 1000,
                    subDays(today.getTime(), 3).getTime() / 1000
                );

                expect(useMonthlyUpsellEligibility(mailProps)).toBe(true);
            });

            it('Should return false when the create time is in the window but the period start is not', () => {
                // Created 20 days ago (no window), renewed 6 days ago (would be in the first window)
                mockSubscriptionCreatedAt(
                    subDays(today.getTime(), 20).getTime() / 1000,
                    subDays(today.getTime(), 6).getTime() / 1000
                );

                expect(useMonthlyUpsellEligibility(mailProps)).toBe(false);
            });
        });

        it('Should return true because user has migration coupon', () => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
            mockUseSubscription.mockReturnValue([
                {
                    CreateTime: subDays(today.getTime(), 6).getTime() / 1000,
                    Cycle: CYCLE.MONTHLY,
                    Plans: [{ Name: PLANS.MAIL }],
                    Coupon: { Name: 'MIGRATION' },
                } as unknown as Subscription,
            ]);

            expect(
                useMonthlyUpsellEligibility({
                    allowedApps: paidConfig[PLANS.MAIL].allowedApps,
                    offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
                    offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
                    eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
                })
            ).toBe(true);
        });
    });
});
