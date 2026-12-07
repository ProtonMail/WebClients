import { APPS } from '@proton/shared/lib/constants';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { buildLumoSubscription, buildMultiSubscriptionContext } from '../../testing/buildMultiSubscriptionContext';
import { buildSubscription } from '../../testing/buildSubscription';
import { PLANS } from '../constants';
import type { Subscription } from './interface';
import { canOfferPlanForMissingApp, purchaseKeepsEveryProduct } from './missing-app-upsell';

const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'web-lumo' });
const iosLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'ios-lumo', External: SubscriptionPlatform.iOS });
const iosMailPlus = buildSubscription(PLANS.MAIL, { ID: 'ios-mail', External: SubscriptionPlatform.iOS });

const subscriptionsFor = (...plans: (PLANS | Subscription)[]): Subscription[] =>
    plans.map((plan, index) =>
        typeof plan === 'string' ? buildSubscription(plan, { ID: `subscription-${index}` }) : plan
    );

describe('canOfferPlanForMissingApp', () => {
    it.each([
        [APPS.PROTONMAIL, PLANS.MAIL],
        [APPS.PROTONDRIVE, PLANS.BUNDLE],
        [APPS.PROTONDRIVE, PLANS.DRIVE],
        [APPS.PROTONPASS, PLANS.PASS],
        [APPS.PROTONMEET, PLANS.MEET_BUSINESS],
        [APPS.PROTONVPN_SETTINGS, PLANS.VPN2024],
    ] as const)('offers a free user on %s the plan %s', (app, plan) => {
        const context = buildMultiSubscriptionContext([]);

        expect(canOfferPlanForMissingApp({ app, plan, context, isFree: true })).toBe(true);
    });

    it.each([
        ['Mail Plus', [PLANS.MAIL], APPS.PROTONMAIL, PLANS.MAIL, false, false],
        ['Pass Plus, whom Mail Plus would replace', [PLANS.PASS], APPS.PROTONMAIL, PLANS.MAIL, false, false],
        ['Mail Plus, whom Unlimited would replace', [PLANS.MAIL], APPS.PROTONDRIVE, PLANS.BUNDLE, true, true],
        ['Mail Plus, whom Drive Plus would replace', [PLANS.MAIL], APPS.PROTONDRIVE, PLANS.DRIVE, false, false],
        ['Mail Plus, whom Unlimited would replace', [PLANS.MAIL], APPS.PROTONVPN_SETTINGS, PLANS.BUNDLE, true, true],
        ['VPN Plus, whom Pass Plus would replace', [PLANS.VPN2024], APPS.PROTONPASS, PLANS.PASS, false, false],
        ['Duo', [PLANS.DUO], APPS.PROTONMEET, PLANS.MEET_BUSINESS, false, false],
        ['Mail Plus', [PLANS.MAIL], APPS.PROTONMEET, PLANS.MEET_BUSINESS, false, false],
        ['Unlimited', [PLANS.BUNDLE], APPS.PROTONMEET, PLANS.MEET_BUSINESS, false, false],
        ['Visionary', [PLANS.VISIONARY], APPS.PROTONMEET, PLANS.MEET_BUSINESS, false, false],
        [
            'Pass Family, whom Unlimited would replace',
            [PLANS.PASS_FAMILY],
            APPS.PROTONVPN_SETTINGS,
            PLANS.BUNDLE,
            true,
            true,
        ],
        ['Mail Plus and VPN Plus', [PLANS.MAIL, PLANS.VPN2024], APPS.PROTONVPN_SETTINGS, PLANS.BUNDLE, false, false],
        ['Mail Plus and Pass Plus', [PLANS.MAIL, PLANS.PASS], APPS.PROTONDRIVE, PLANS.BUNDLE, false, false],
        ['Mail Plus and Pass Plus', [PLANS.MAIL, PLANS.PASS], APPS.PROTONDRIVE, PLANS.DRIVE, false, false],
        ['Mail Plus and web Lumo Plus', [PLANS.MAIL, webLumoPlus], APPS.PROTONDRIVE, PLANS.BUNDLE, true, false],
        ['Mail Plus and web Lumo Plus', [PLANS.MAIL, webLumoPlus], APPS.PROTONDRIVE, PLANS.DRIVE, false, false],
        ['web Lumo Plus', [webLumoPlus], APPS.PROTONMAIL, PLANS.MAIL, true, false],
        ['web Lumo Plus', [webLumoPlus], APPS.PROTONVPN_SETTINGS, PLANS.BUNDLE, true, false],
        ['web Lumo Plus', [webLumoPlus], APPS.PROTONMEET, PLANS.MEET_BUSINESS, false, false],
        ['iOS Lumo Plus', [iosLumoPlus], APPS.PROTONMAIL, PLANS.MAIL, true, false],
        ['iOS Lumo Plus', [iosLumoPlus], APPS.PROTONMEET, PLANS.MEET_BUSINESS, false, false],
        ['iOS Mail Plus', [iosMailPlus], APPS.PROTONPASS, PLANS.PASS, false, false],
    ] as const)(
        'with %s, on %s, offering %s is %s with LumoMultiSubscriptions on and %s with it off',
        (_label, currentPlans, app, plan, offeredWithFlag, offeredWithoutFlag) => {
            const subscriptions = subscriptionsFor(...currentPlans);

            expect(
                canOfferPlanForMissingApp({
                    app,
                    plan,
                    context: buildMultiSubscriptionContext(subscriptions, true),
                    isFree: false,
                })
            ).toBe(offeredWithFlag);
            expect(
                canOfferPlanForMissingApp({
                    app,
                    plan,
                    context: buildMultiSubscriptionContext(subscriptions, false),
                    isFree: false,
                })
            ).toBe(offeredWithoutFlag);
        }
    );

    it('offers nothing to a paid user whose subscriptions it cannot read', () => {
        const context = buildMultiSubscriptionContext([]);

        expect(canOfferPlanForMissingApp({ app: APPS.PROTONDRIVE, plan: PLANS.DRIVE, context, isFree: false })).toBe(
            false
        );
    });

    it('falls back to isFree while the entitlement catalog is not loaded', () => {
        const context = {
            ...buildMultiSubscriptionContext(subscriptionsFor(PLANS.PASS)),
            entitlementCatalog: undefined,
        };

        expect(canOfferPlanForMissingApp({ app: APPS.PROTONMAIL, plan: PLANS.MAIL, context, isFree: false })).toBe(
            false
        );
    });
});

describe('purchaseKeepsEveryProduct', () => {
    it.each([
        ['no subscription, buying Mail Plus', [], PLANS.MAIL, true],
        ['web Lumo Plus, adding Mail Plus next to it', [webLumoPlus], PLANS.MAIL, true],
        ['Mail Plus, replaced by Unlimited that grants Mail', [PLANS.MAIL], PLANS.BUNDLE, true],
        ['Pass Family, replaced by Unlimited that grants Pass', [PLANS.PASS_FAMILY], PLANS.BUNDLE, true],
        [
            'Unlimited, replaced by Mail Plus that keeps Mail but drops Drive, Pass and VPN',
            [PLANS.BUNDLE],
            PLANS.MAIL,
            false,
        ],
        ['Pass Plus, replaced by Mail Plus that drops Pass', [PLANS.PASS], PLANS.MAIL, false],
        [
            'Unlimited, replaced by Meet Professional that drops Mail, Drive, Pass and VPN',
            [PLANS.BUNDLE],
            PLANS.MEET_BUSINESS,
            false,
        ],
        [
            'Mail Plus and Pass Plus, both sharing a product with Unlimited',
            [PLANS.MAIL, PLANS.PASS],
            PLANS.BUNDLE,
            false,
        ],
    ] as const)('%s', (_label, currentPlans, plan, keeps) => {
        const context = buildMultiSubscriptionContext(subscriptionsFor(...currentPlans));

        expect(purchaseKeepsEveryProduct(context, { [plan]: 1 })).toBe(keeps);
    });
});
