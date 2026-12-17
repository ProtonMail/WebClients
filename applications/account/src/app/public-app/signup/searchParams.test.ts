import { ADDON_NAMES, PLANS, TRIAL_MAX_USERS } from '@proton/payments/core/constants';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import { getTestPlans } from '@proton/payments/testing/data-plans';

import { SERVICES, getPlanIDsFromParams, getProductParams, getSignupSearchParams } from './searchParams';

describe('search params helper', () => {
    const values = [
        {
            params: 'product=mail',
            pathname: '/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=calendar',
            pathname: '/signup',
            expectation: { product: SERVICES.calendar, productParam: SERVICES.calendar },
        },
        {
            params: 'product=business',
            pathname: '/signup',
            expectation: { product: undefined, productParam: 'business' },
        },
        {
            params: 'plan=bundlebiz2025',
            pathname: '/business/signup',
            expectation: { product: undefined, productParam: 'business' },
        },
        {
            params: 'plan=bundlebiz2025',
            pathname: '/signup/business',
            expectation: { product: undefined, productParam: 'business' },
        },
        {
            params: 'plan=bundlepro2024',
            pathname: '/business/signup',
            expectation: { product: undefined, productParam: 'business' },
        },
        {
            params: 'plan=mailbiz2024',
            pathname: '/business/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'plan=mailpro2022',
            pathname: '/business/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=generic',
            pathname: '/signup',
            expectation: { product: undefined, productParam: 'generic' },
        },
        {
            params: '',
            pathname: '/mail/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'plan=vpn2022',
            pathname: '/mail/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=calendar',
            pathname: '/mail/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=foo',
            pathname: '/foo/signup',
            expectation: { product: undefined, productParam: 'generic' },
        },
        {
            params: 'product=foo',
            pathname: '/mail/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=generic',
            pathname: '/mail/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=mail',
            pathname: '/foo/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=foo',
            pathname: '/mail/signup',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
        {
            params: 'product=foo',
            pathname: '/foo/signup',
            expectation: { product: undefined, productParam: 'generic' },
        },
        {
            params: 'app=proton-pass-extension',
            pathname: '/authorize',
            expectation: { product: SERVICES.pass, productParam: SERVICES.pass },
        },
        {
            params: 'app=proton-mail',
            pathname: '/authorize',
            expectation: { product: SERVICES.mail, productParam: SERVICES.mail },
        },
    ];
    it.each(values)('$pathname?$params should be $expectation', ({ params, pathname, expectation }) => {
        expect(getProductParams(pathname, new URLSearchParams(params))).toEqual(expectation);
    });
});

describe('getSignupSearchParams offer', () => {
    it('returns the offer and the uppercased coupon as given', () => {
        const result = getSignupSearchParams('/signup', new URLSearchParams('coupon=coupon1&offer=SUMMITDEAL'));

        expect(result.offer).toBe('SUMMITDEAL');
        expect(result.coupon).toBe('COUPON1');
    });
});

describe('getPlanIDsFromParams users', () => {
    const plans = getTestPlans('CHF');
    const passBusinessDefaults = { plan: PLANS.PASS_BUSINESS, addons: { [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 2 } };

    it('sizes the default plan when the link sets users without a plan', () => {
        const result = getPlanIDsFromParams(plans, 'CHF', { users: 50 }, passBusinessDefaults);

        expect(result.defined).toBe(false);
        expect(result.planIDs).toEqual({ [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 49 });
    });

    it('keeps the default addons when the link sets no users', () => {
        const result = getPlanIDsFromParams(plans, 'CHF', {}, passBusinessDefaults);

        expect(result.planIDs).toEqual({ [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 2 });
    });

    it('keeps the default addons when users is below them, as for a selected plan', () => {
        const result = getPlanIDsFromParams(plans, 'CHF', { users: 1 }, passBusinessDefaults);

        expect(result.planIDs).toEqual({ [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 2 });
    });

    it('ignores users on a free default plan', () => {
        const result = getPlanIDsFromParams(plans, 'CHF', { users: 50 }, { plan: FREE_PLAN.Name });

        expect(result.planIDs).toEqual({});
    });

    it('sizes the default plan when the selected plan does not exist', () => {
        const result = getPlanIDsFromParams(
            plans,
            'CHF',
            { preSelectedPlan: 'unknown-plan', users: 50 },
            passBusinessDefaults
        );

        expect(result.planIDs).toEqual({ [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 49 });
    });

    it('still sizes a plan selected by the link', () => {
        const result = getPlanIDsFromParams(
            plans,
            'CHF',
            { preSelectedPlan: PLANS.PASS_BUSINESS, users: 50 },
            passBusinessDefaults
        );

        expect(result.defined).toBe(true);
        expect(result.planIDs).toEqual({ [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 49 });
    });

    describe('on a trial', () => {
        it('caps the default plan at the trial maximum of users', () => {
            const result = getPlanIDsFromParams(plans, 'CHF', { users: 50, trial: true }, passBusinessDefaults);

            // Pass Professional includes 1 user, the addons add the other 9
            expect(result.planIDs).toEqual({
                [PLANS.PASS_BUSINESS]: 1,
                [ADDON_NAMES.MEMBER_PASS_BUSINESS]: TRIAL_MAX_USERS - 1,
            });
        });

        it('caps a plan selected by the link at the trial maximum of users', () => {
            const result = getPlanIDsFromParams(
                plans,
                'CHF',
                { preSelectedPlan: PLANS.PASS_BUSINESS, users: 50, trial: true },
                passBusinessDefaults
            );

            expect(result.planIDs).toEqual({
                [PLANS.PASS_BUSINESS]: 1,
                [ADDON_NAMES.MEMBER_PASS_BUSINESS]: TRIAL_MAX_USERS - 1,
            });
        });

        it('keeps users within the trial maximum', () => {
            const result = getPlanIDsFromParams(plans, 'CHF', { users: 5, trial: true }, passBusinessDefaults);

            expect(result.planIDs).toEqual({ [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 4 });
        });
    });
});
