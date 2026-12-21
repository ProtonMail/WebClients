import { getBaseTelemetryDimensions } from '../../lib/helpers/metrics';
import type { UserModel } from '../../lib/interfaces/User';
import { CYCLE, PLANS, PLAN_TYPES } from '../../lib/payments/constants';
import type { Subscription } from '../../lib/payments/subscription/interface';

const buildSubscription = (planName: PLANS, cycle: CYCLE) =>
    ({
        ID: planName,
        Cycle: cycle,
        Plans: [{ Name: planName, Type: PLAN_TYPES.PLAN }],
    }) as unknown as Subscription;

const paidUser = { isFree: false, CreateTime: 0 } as UserModel;
const freeUser = { isFree: true, CreateTime: 0 } as UserModel;

const mailPlus = buildSubscription(PLANS.MAIL, CYCLE.YEARLY);
const lumoPlus = buildSubscription(PLANS.LUMO, CYCLE.MONTHLY);
const mailBusiness = buildSubscription(PLANS.MAIL_PRO, CYCLE.YEARLY);

describe('getBaseTelemetryDimensions', () => {
    it('describes the given subscription and lists every plan, sorted', () => {
        const dimensions = getBaseTelemetryDimensions({
            user: paidUser,
            appSubscription: mailPlus,
            allSubscriptions: [mailPlus, lumoPlus],
        });

        expect(dimensions).toEqual({
            accountAge: 'more',
            userLocale: 'undefined',
            subscription: 'mail2022',
            audience: 'b2c',
            isFree: 'false',
            cycle: 'yearly',
            plans: 'lumo2024,mail2022',
        });
    });

    it('uses the given subscription for subscription and cycle, not the first of the list', () => {
        const dimensions = getBaseTelemetryDimensions({
            user: paidUser,
            appSubscription: lumoPlus,
            allSubscriptions: [mailPlus, lumoPlus],
        });

        expect(dimensions.subscription).toBe('lumo2024');
        expect(dimensions.cycle).toBe('monthly');
        expect(dimensions.plans).toBe('lumo2024,mail2022');
    });

    it('reports a single subscription in both subscription and plans', () => {
        const dimensions = getBaseTelemetryDimensions({
            user: paidUser,
            appSubscription: mailBusiness,
            allSubscriptions: [mailBusiness],
        });

        expect(dimensions.subscription).toBe('mailpro2022');
        expect(dimensions.plans).toBe('mailpro2022');
        expect(dimensions.audience).toBe('b2b');
    });

    it('reports free when there is no readable subscription', () => {
        const dimensions = getBaseTelemetryDimensions({
            user: freeUser,
            appSubscription: undefined,
            allSubscriptions: [],
        });

        expect(dimensions.subscription).toBe('free');
        expect(dimensions.isFree).toBe('true');
        expect(dimensions.audience).toBe('free');
        expect(dimensions.plans).toBe('free');
    });

    it('reports free for a member of a paid organization, whose subscriptions are unreadable', () => {
        const dimensions = getBaseTelemetryDimensions({
            user: paidUser,
            appSubscription: undefined,
            allSubscriptions: [],
        });

        expect(dimensions.subscription).toBe('free');
        expect(dimensions.audience).toBe('b2c');
        expect(dimensions.plans).toBe('free');
    });
});
