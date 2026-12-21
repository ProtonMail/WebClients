import { subDays } from 'date-fns';

import { CYCLE, PLANS, PLAN_TYPES } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
    buildMultiSubscriptionContextFromSubscription,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { goUnlimited2022Config } from './configuration';
import { getIsEligible as getIsEligibleForContext } from './eligibility';

const getIsEligible = ({
    subscription,
    ...args
}: Omit<Parameters<typeof getIsEligibleForContext>[0], 'multiSubscriptionContext' | 'offerConfig'> & {
    subscription: Subscription;
}) =>
    getIsEligibleForContext({
        ...args,
        offerConfig: goUnlimited2022Config,
        multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(subscription),
    });

const protonConfig = {
    APP_NAME: 'proton-mail',
} as unknown as ProtonConfig;

const defaultUser = {
    canPay: true,
    isDelinquent: false,
} as unknown as UserModel;

describe('go unlimites 2022 tests', () => {
    describe('Mail plus users', () => {
        it('should be eligible because they are yearly users', () => {
            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        External: false,
                        Cycle: CYCLE.YEARLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(true);
        });

        it('should not be eligible because they are monthly users', () => {
            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        External: false,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);
        });
    });

    describe('VPN plus users', () => {
        it('should be eligible because they are yearly users', () => {
            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        External: false,
                        Cycle: CYCLE.YEARLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.VPN2024,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(true);
        });

        it('should be eligible because they are monthly users', () => {
            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        External: false,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.VPN2024,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(true);
        });
    });

    describe('Common conditions tess', () => {
        it('should not be eligible since in trial', () => {
            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        IsTrial: true,
                        External: false,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);

            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        IsTrial: false,
                        External: false,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);
        });

        it('should not be eligible since subscription is 5 days old', () => {
            expect(
                getIsEligible({
                    user: { ...defaultUser, canPay: false },
                    protonConfig,
                    subscription: {
                        External: false,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 5).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);
        });

        it('should not be eligible since cannot pay', () => {
            expect(
                getIsEligible({
                    user: { ...defaultUser, canPay: false },
                    protonConfig,
                    subscription: {
                        External: false,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);
        });

        it('should not be eligible since delinquent pay', () => {
            expect(
                getIsEligible({
                    user: { ...defaultUser, isDelinquent: true },
                    protonConfig,
                    subscription: {
                        External: false,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);
        });

        it('should not be eligible since is external', () => {
            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        External: SubscriptionPlatform.Android,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);

            expect(
                getIsEligible({
                    user: defaultUser,
                    protonConfig,
                    subscription: {
                        External: SubscriptionPlatform.iOS,
                        Cycle: CYCLE.MONTHLY,
                        CreateTime: subDays(Date.now(), 8).getTime() / 1000,
                        Plans: [
                            {
                                Type: PLAN_TYPES.PLAN,
                                Name: PLANS.MAIL,
                            },
                        ],
                    } as unknown as Subscription,
                })
            ).toBe(false);
        });
    });
});

describe('go unlimited 2022 with several subscriptions', () => {
    const eightDaysAgo = Math.floor(subDays(Date.now(), 8).getTime() / 1000);
    const yearlyMailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail', Cycle: CYCLE.YEARLY, CreateTime: eightDaysAgo });
    const monthlyMailPlus = buildSubscription(PLANS.MAIL, {
        ID: 'mail',
        Cycle: CYCLE.MONTHLY,
        CreateTime: eightDaysAgo,
    });
    const lumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.YEARLY, CreateTime: eightDaysAgo });
    const passPlus = buildSubscription(PLANS.PASS, { ID: 'pass', Cycle: CYCLE.YEARLY, CreateTime: eightDaysAgo });

    const isEligibleWith = (subscriptions: Subscription[]) =>
        getIsEligibleForContext({
            user: defaultUser,
            protonConfig,
            offerConfig: goUnlimited2022Config,
            multiSubscriptionContext: buildMultiSubscriptionContext(subscriptions),
        });

    it('offers Unlimited to a yearly Mail Plus user whose first subscription is Lumo Plus', () => {
        expect(isEligibleWith([lumoPlus, yearlyMailPlus])).toBe(true);
    });

    it('offers Unlimited to a yearly Mail Plus user whose first subscription is Mail Plus', () => {
        expect(isEligibleWith([yearlyMailPlus, lumoPlus])).toBe(true);
    });

    it('does not offer Unlimited when the Mail Plus subscription next to Lumo Plus is monthly', () => {
        expect(isEligibleWith([lumoPlus, monthlyMailPlus])).toBe(false);
    });

    it('does not offer Unlimited to a user with Lumo Plus only', () => {
        expect(isEligibleWith([lumoPlus])).toBe(false);
    });

    it('does not offer Unlimited when it cannot replace both Mail Plus and Pass Plus', () => {
        expect(isEligibleWith([yearlyMailPlus, passPlus])).toBe(false);
    });
});
