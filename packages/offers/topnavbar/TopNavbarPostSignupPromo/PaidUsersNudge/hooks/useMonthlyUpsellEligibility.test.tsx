import { subDays } from 'date-fns';
import type { Mock } from 'vitest';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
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

vi.mock('@proton/account/allSubscriptions/hooks');
const mockUseAllSubscriptions = useAllSubscriptions as Mock;
const mockSubscriptions = (subscriptions: object[]) => mockUseAllSubscriptions.mockReturnValue([subscriptions, false]);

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
        mockUseAllSubscriptions.mockClear();
        mockUseFeature.mockClear();
        mockUseConfig.mockClear();
        mockUseFlag.mockClear();
    });

    describe('Short return tests', () => {
        it('Should return false if the user hid the offer', () => {
            mockSubscriptions([defaultSubscription]);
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
            mockSubscriptions([defaultSubscription]);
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
            mockSubscriptions([]);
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
            mockSubscriptions([]);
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
            mockSubscriptions([defaultSubscription]);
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
            mockSubscriptions([defaultSubscription]);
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
            mockSubscriptions([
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
            mockSubscriptions([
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
            mockSubscriptions([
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
            mockSubscriptions([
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
            mockSubscriptions([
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
            mockSubscriptions([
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
            mockSubscriptions([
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
                mockSubscriptions([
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
            mockSubscriptions([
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

    describe('Several subscriptions', () => {
        const mailProps = {
            allowedApps: paidConfig[PLANS.MAIL].allowedApps,
            offerTimestampFlag: paidConfig[PLANS.MAIL].offerTimestampFlag,
            offerDisabledFlag: paidConfig[PLANS.MAIL].offerDisabledFlag,
            eligiblePlan: paidConfig[PLANS.MAIL].currentPlan,
        };

        const monthlySubscription = (
            plan: PLANS,
            daysAgo: number,
            External = SubscriptionPlatform.Default
        ): Partial<Subscription> => ({
            CreateTime: subDays(today.getTime(), daysAgo).getTime() / 1000,
            Cycle: CYCLE.MONTHLY,
            Plans: [{ Name: plan }] as Subscription['Plans'],
            External,
        });

        beforeEach(() => {
            mockUseFeature.mockReturnValue(featureEnabled);
            mockUseConfig.mockReturnValue(defaultConfigMail);
            mockUseFlag.mockReturnValue(false);
        });

        it('Should read the Mail Plus subscription when Lumo Plus is listed first', () => {
            mockSubscriptions([monthlySubscription(PLANS.LUMO, 20), monthlySubscription(PLANS.MAIL, 6)]);

            expect(useMonthlyUpsellEligibility(mailProps)).toBe(true);
        });

        it('Should take the window from the Mail Plus subscription, not from Lumo Plus', () => {
            mockSubscriptions([monthlySubscription(PLANS.LUMO, 6), monthlySubscription(PLANS.MAIL, 20)]);

            expect(useMonthlyUpsellEligibility(mailProps)).toBe(false);
        });

        it('Should return false for an iOS Mail Plus subscription next to a web Lumo Plus subscription', () => {
            mockSubscriptions([
                monthlySubscription(PLANS.MAIL, 6, SubscriptionPlatform.iOS),
                monthlySubscription(PLANS.LUMO, 6),
            ]);

            expect(useMonthlyUpsellEligibility(mailProps)).toBe(false);
        });
    });
});
