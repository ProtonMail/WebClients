import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';

import { getIsEligible, getMailTrialSubscription } from './eligibility';

const mailPlusTrial = buildSubscription(PLANS.MAIL, { ID: 'mail', IsTrial: true, PeriodEnd: 1767225600 });
const paidMailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail', IsTrial: false });
const lumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.YEARLY, PeriodEnd: 1798761600 });
const unlimitedTrial = buildSubscription(PLANS.BUNDLE, { ID: 'unlimited', IsTrial: true });

describe('mail trial 2023 eligibility', () => {
    it('is eligible with a Mail Plus trial', () => {
        expect(getIsEligible({ subscriptions: [mailPlusTrial] })).toBe(true);
    });

    it('is not eligible with a paid Mail Plus subscription', () => {
        expect(getIsEligible({ subscriptions: [paidMailPlus] })).toBe(false);
    });

    it('is not eligible with a trial of another plan', () => {
        expect(getIsEligible({ subscriptions: [unlimitedTrial] })).toBe(false);
    });

    it('is not eligible without subscriptions', () => {
        expect(getIsEligible({ subscriptions: [] })).toBe(false);
    });

    it('is eligible when the Mail Plus trial comes after Lumo Plus', () => {
        expect(getIsEligible({ subscriptions: [lumoPlus, mailPlusTrial] })).toBe(true);
    });

    it('is not eligible with Lumo Plus and a paid Mail Plus subscription', () => {
        expect(getIsEligible({ subscriptions: [lumoPlus, paidMailPlus] })).toBe(false);
    });
});

describe('getMailTrialSubscription', () => {
    it('returns the Mail Plus trial, whose end date the offer shows, not the first subscription', () => {
        expect(getMailTrialSubscription([lumoPlus, mailPlusTrial])?.PeriodEnd).toBe(1767225600);
    });

    it('returns nothing without a Mail Plus trial', () => {
        expect(getMailTrialSubscription([lumoPlus, paidMailPlus])).toBeUndefined();
    });
});
