import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';

import { passFamilyPlan2024YearlyConfig } from './configuration';
import { getIsEligible } from './eligibility';

const protonConfig = { APP_NAME: APPS.PROTONACCOUNT } as ProtonConfig;
const paidUser = { canPay: true, isDelinquent: false, isFree: false } as UserModel;
const freeUser = { canPay: true, isDelinquent: false, isFree: true } as UserModel;

const passPlus = buildSubscription(PLANS.PASS, { ID: 'pass', Cycle: CYCLE.YEARLY });
const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail', Cycle: CYCLE.YEARLY });
const lumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.YEARLY });

const isEligibleWith = (user: UserModel, subscriptions: Subscription[], lumoMultiSubscriptions = true) =>
    getIsEligible({
        user,
        protonConfig,
        offerConfig: passFamilyPlan2024YearlyConfig,
        multiSubscriptionContext: buildMultiSubscriptionContext(subscriptions, lumoMultiSubscriptions),
    });

describe('pass family plan 2024 yearly eligibility', () => {
    beforeEach(() => {
        window.history.pushState({}, '', '/pass/dashboard');
    });

    it.each([true, false])('is eligible for a free user, LumoMultiSubscriptions %s', (lumoMultiSubscriptions) => {
        expect(isEligibleWith(freeUser, [], lumoMultiSubscriptions)).toBe(true);
    });

    it.each([true, false])('is eligible for a Pass Plus user, LumoMultiSubscriptions %s', (lumoMultiSubscriptions) => {
        expect(isEligibleWith(paidUser, [passPlus], lumoMultiSubscriptions)).toBe(true);
    });

    it('is not eligible for a Mail Plus user', () => {
        expect(isEligibleWith(paidUser, [mailPlus])).toBe(false);
    });

    it('is not eligible outside the Pass pages of the account app', () => {
        window.history.pushState({}, '', '/mail/dashboard');

        expect(isEligibleWith(paidUser, [passPlus])).toBe(false);
    });

    it('is not eligible for a delinquent user', () => {
        expect(isEligibleWith({ ...paidUser, isDelinquent: true } as UserModel, [passPlus])).toBe(false);
    });

    it('is not eligible when Pass Family cannot be bought next to Lumo Plus', () => {
        expect(isEligibleWith(paidUser, [lumoPlus, passPlus])).toBe(false);
        expect(isEligibleWith(paidUser, [passPlus, lumoPlus])).toBe(false);
    });

    it('is not eligible when Pass Family cannot replace Pass Plus and Mail Plus', () => {
        expect(isEligibleWith(paidUser, [mailPlus, passPlus])).toBe(false);
    });
});
