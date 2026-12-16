import { COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';

import {
    getIsUpgradePageMailPlusMonthlyFirst,
    getUpgradePageMailPlusMonthlyCheckoutCoupon,
    getUpgradePageMailPlusMonthlyConfig,
    getUpgradePageMailPlusMonthlyCycleForAudience,
} from './getUpgradePageMailPlusMonthly';

const mailPlusMonthlyFirstArgs = {
    isEnabled: true,
    variantName: 'MailPlusMonthlyFirst',
    app: APPS.PROTONMAIL,
    isFree: true,
    isDesktopApp: false,
} as const;

const configArgs = {
    isMailPlusMonthlyFirst: true,
    hasHadSubscription: false,
    linkPlan: undefined,
    linkCycle: undefined,
    initialAudience: Audience.B2C,
};

describe('getIsUpgradePageMailPlusMonthlyFirst', () => {
    it.each([APPS.PROTONMAIL, APPS.PROTONCALENDAR])(
        'is true for a free web user in the MailPlusMonthlyFirst variant on %s',
        (app) => {
            expect(getIsUpgradePageMailPlusMonthlyFirst({ ...mailPlusMonthlyFirstArgs, app })).toBe(true);
        }
    );

    it.each([
        { name: 'the flag is off', args: { isEnabled: false } },
        { name: 'the variant is Control', args: { variantName: 'Control' } },
        { name: 'the variant is disabled', args: { variantName: 'disabled' } },
        { name: 'the variant is unknown', args: { variantName: 'mailplusmonthlyfirst' } },
        { name: 'there is no variant', args: { variantName: undefined } },
        { name: 'the user is paid', args: { isFree: false } },
        { name: 'it runs in a desktop app', args: { isDesktopApp: true } },
        { name: 'the dashboard is Drive', args: { app: APPS.PROTONDRIVE } },
        { name: 'the dashboard is Pass', args: { app: APPS.PROTONPASS } },
        { name: 'the dashboard is VPN', args: { app: APPS.PROTONVPN_SETTINGS } },
        { name: 'the dashboard is Account', args: { app: APPS.PROTONACCOUNT } },
    ])('is false when $name', ({ args }) => {
        expect(getIsUpgradePageMailPlusMonthlyFirst({ ...mailPlusMonthlyFirstArgs, ...args })).toBe(false);
    });
});

describe('getUpgradePageMailPlusMonthlyConfig', () => {
    it('returns no config outside the MailPlusMonthlyFirst variant', () => {
        expect(getUpgradePageMailPlusMonthlyConfig({ ...configArgs, isMailPlusMonthlyFirst: false })).toBeUndefined();
    });

    it('recommends Mail Plus monthly with the promo coupon for a user who never subscribed', () => {
        expect(getUpgradePageMailPlusMonthlyConfig(configArgs)).toEqual({
            recommendMailPlusMonthly: true,
            promoCoupon: COUPON_CODES.TRYMAILPLUS0724,
            initialCycle: CYCLE.MONTHLY,
        });
    });

    it('gives no promo coupon to a user who had a subscription before, but still returns a MailPlusMonthlyFirst config', () => {
        expect(getUpgradePageMailPlusMonthlyConfig({ ...configArgs, hasHadSubscription: true })).toEqual({
            recommendMailPlusMonthly: true,
            promoCoupon: undefined,
            initialCycle: CYCLE.MONTHLY,
        });
    });

    it("doesn't recommend Mail Plus monthly when the link picks a plan", () => {
        expect(getUpgradePageMailPlusMonthlyConfig({ ...configArgs, linkPlan: PLANS.BUNDLE })).toMatchObject({
            recommendMailPlusMonthly: false,
            initialCycle: undefined,
        });
    });

    it("doesn't recommend Mail Plus monthly or set a starting cycle when the link picks a cycle", () => {
        expect(getUpgradePageMailPlusMonthlyConfig({ ...configArgs, linkCycle: CYCLE.MONTHLY })).toMatchObject({
            recommendMailPlusMonthly: false,
            initialCycle: undefined,
        });
    });

    it('keeps the default cycle when the page opens on Families or Business', () => {
        expect(
            getUpgradePageMailPlusMonthlyConfig({ ...configArgs, initialAudience: Audience.FAMILY })?.initialCycle
        ).toBeUndefined();
        expect(
            getUpgradePageMailPlusMonthlyConfig({ ...configArgs, initialAudience: Audience.B2B })?.initialCycle
        ).toBeUndefined();
    });
});

describe('getUpgradePageMailPlusMonthlyCycleForAudience', () => {
    const config = getUpgradePageMailPlusMonthlyConfig(configArgs);

    it('selects 1 month on Individual and 12 months on Families and Business until the user picks a cycle', () => {
        expect(
            getUpgradePageMailPlusMonthlyCycleForAudience({ config, audience: Audience.B2C, hasPickedCycle: false })
        ).toBe(CYCLE.MONTHLY);
        expect(
            getUpgradePageMailPlusMonthlyCycleForAudience({ config, audience: Audience.FAMILY, hasPickedCycle: false })
        ).toBe(CYCLE.YEARLY);
        expect(
            getUpgradePageMailPlusMonthlyCycleForAudience({ config, audience: Audience.B2B, hasPickedCycle: false })
        ).toBe(CYCLE.YEARLY);
    });

    it('keeps the cycle once the user picked one, when the link picked one, or outside the MailPlusMonthlyFirst variant', () => {
        expect(
            getUpgradePageMailPlusMonthlyCycleForAudience({ config, audience: Audience.FAMILY, hasPickedCycle: true })
        ).toBeUndefined();
        expect(
            getUpgradePageMailPlusMonthlyCycleForAudience({
                config: getUpgradePageMailPlusMonthlyConfig({ ...configArgs, linkCycle: CYCLE.YEARLY }),
                audience: Audience.B2C,
                hasPickedCycle: false,
            })
        ).toBeUndefined();
        expect(
            getUpgradePageMailPlusMonthlyCycleForAudience({
                config: undefined,
                audience: Audience.B2C,
                hasPickedCycle: false,
            })
        ).toBeUndefined();
    });
});

describe('getUpgradePageMailPlusMonthlyCheckoutCoupon', () => {
    const config = getUpgradePageMailPlusMonthlyConfig(configArgs);

    it('returns the checkout coupon only for Mail Plus monthly with a promo coupon', () => {
        expect(
            getUpgradePageMailPlusMonthlyCheckoutCoupon({ config, planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY })
        ).toBe(COUPON_CODES.TRYMAILPLUS0724);
        expect(
            getUpgradePageMailPlusMonthlyCheckoutCoupon({ config, planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY })
        ).toBeUndefined();
        expect(
            getUpgradePageMailPlusMonthlyCheckoutCoupon({
                config,
                planIDs: { [PLANS.BUNDLE]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBeUndefined();
        expect(
            getUpgradePageMailPlusMonthlyCheckoutCoupon({
                config: getUpgradePageMailPlusMonthlyConfig({ ...configArgs, hasHadSubscription: true }),
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBeUndefined();
        expect(
            getUpgradePageMailPlusMonthlyCheckoutCoupon({
                config: undefined,
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBeUndefined();
    });
});
