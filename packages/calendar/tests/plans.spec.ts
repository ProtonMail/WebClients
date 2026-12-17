import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { CALENDAR_TYPE } from '@proton/shared/lib/calendar/constants';
import type { CalendarWithOwnMembers } from '@proton/shared/lib/interfaces/calendar/Calendar';
import { PLANS } from '@proton/shared/lib/payments/constants';
import { buildUser } from '@proton/shared/testing/buildUser';
import noop from '@proton/utils/noop';

import { getShouldCalendarPreventSubscripitionChange, planHasPaidMail } from '../plans';

const webMailPlus = buildSubscription(PLANS.MAIL);
const webUnlimited = buildSubscription(PLANS.BUNDLE);
const webLumoPlus = buildLumoSubscription(PLANS.LUMO);

const getFourPersonalCalendars = () =>
    Promise.resolve(
        ['1', '2', '3', '4'].map((ID) => ({
            ID,
            Type: CALENDAR_TYPE.PERSONAL,
            Owner: { Email: 'example@proton.me' },
            Members: [{ Email: 'example@proton.me' }],
        })) as unknown as CalendarWithOwnMembers[]
    );

const shouldPreventPurchaseWithFourCalendars = ({
    hasPaidMail,
    subscriptions,
    newPlanName,
    lumoMultiSubscriptions = true,
}: {
    hasPaidMail: boolean;
    subscriptions: Subscription[];
    newPlanName: PLANS;
    lumoMultiSubscriptions?: boolean;
}) =>
    getShouldCalendarPreventSubscripitionChange({
        user: buildUser({ hasPaidMail }),
        api: noop as any,
        getCalendars: getFourPersonalCalendars,
        newPlan: { [newPlanName]: 1 },
        plans: getLongTestPlans(),
        multiSubscriptionContext: buildMultiSubscriptionContext(subscriptions, lumoMultiSubscriptions),
    });

describe('calendar/plans', () => {
    describe('planHasPaidMail', () => {
        it('should return true if the new plan has paid mail', () => {
            const newPlan = { [PLANS.MAIL]: 1 };
            expect(planHasPaidMail(newPlan, getLongTestPlans())).toBe(true);
        });
    });

    describe('getShouldCalendarPreventSubscripitionChange', () => {
        it('should return false if the user has paid mail and buys pass lifetime', async () => {
            expect(
                await shouldPreventPurchaseWithFourCalendars({
                    hasPaidMail: true,
                    subscriptions: [webMailPlus],
                    newPlanName: PLANS.PASS_LIFETIME,
                })
            ).toBe(false);
        });

        it('should return false if the user buys paid mail', async () => {
            expect(
                await shouldPreventPurchaseWithFourCalendars({
                    hasPaidMail: false,
                    subscriptions: [],
                    newPlanName: PLANS.MAIL,
                })
            ).toBe(false);
        });

        it('should return true if user has too many calendars and replaces their mail plan', async () => {
            expect(
                await shouldPreventPurchaseWithFourCalendars({
                    hasPaidMail: true,
                    subscriptions: [webMailPlus],
                    newPlanName: PLANS.DRIVE,
                })
            ).toBe(true);
        });

        it('should return false if the new plan runs next to the mail plan', async () => {
            expect(
                await shouldPreventPurchaseWithFourCalendars({
                    hasPaidMail: true,
                    subscriptions: [webUnlimited],
                    newPlanName: PLANS.LUMO_BASIC,
                })
            ).toBe(false);
        });

        it('should return false if the new plan replaces a subscription without mail', async () => {
            expect(
                await shouldPreventPurchaseWithFourCalendars({
                    hasPaidMail: true,
                    subscriptions: [webMailPlus, webLumoPlus],
                    newPlanName: PLANS.LUMO_ULTRA,
                })
            ).toBe(false);
        });

        it('should return true if the new plan replaces the mail plan because it cannot run next to it', async () => {
            expect(
                await shouldPreventPurchaseWithFourCalendars({
                    hasPaidMail: true,
                    subscriptions: [webUnlimited],
                    newPlanName: PLANS.LUMO,
                    lumoMultiSubscriptions: false,
                })
            ).toBe(true);
        });
    });
});
