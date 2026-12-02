import { PLANS } from '@proton/payments/core/constants';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';

import { getIsB2CUserAbleToRunScribe } from './ComposerAssistantUpsellModal.helpers';

const buildOrganization = (PlanName: PLANS) => ({ PlanName }) as Organization;
const buildMember = (Subscriber: MEMBER_SUBSCRIBER) => ({ Self: 1, Subscriber }) as Member;

const payer = buildMember(MEMBER_SUBSCRIBER.PAYER);
const nonPayer = buildMember(MEMBER_SUBSCRIBER.NON_PAYER);

describe('getIsB2CUserAbleToRunScribe', () => {
    it('is true for a free user', () => {
        expect(getIsB2CUserAbleToRunScribe([], buildOrganization(PLANS.FREE), payer)).toBe(true);
    });

    it.each([PLANS.MAIL, PLANS.BUNDLE, PLANS.DRIVE, PLANS.VPN2024, PLANS.PASS, PLANS.VPN_PASS_BUNDLE] as const)(
        'is true for a %s subscriber',
        (plan) => {
            expect(getIsB2CUserAbleToRunScribe([buildSubscription(plan)], buildOrganization(plan), payer)).toBe(true);
        }
    );

    it.each([PLANS.LUMO, PLANS.DRIVE_1TB, PLANS.MEET] as const)('is false for a %s subscriber', (plan) => {
        expect(getIsB2CUserAbleToRunScribe([buildSubscription(plan)], buildOrganization(plan), payer)).toBe(false);
    });

    it('is true for a Lumo Plus and Mail Plus subscriber whatever the order of the subscriptions', () => {
        const lumoPlus = buildSubscription(PLANS.LUMO);
        const mailPlus = buildSubscription(PLANS.MAIL);

        expect(getIsB2CUserAbleToRunScribe([lumoPlus, mailPlus], buildOrganization(PLANS.MAIL), payer)).toBe(true);
        expect(getIsB2CUserAbleToRunScribe([mailPlus, lumoPlus], buildOrganization(PLANS.MAIL), payer)).toBe(true);
    });

    it('is false for a Lumo Plus and Drive Plus 1 TB subscriber', () => {
        const subscriptions = [buildSubscription(PLANS.LUMO), buildSubscription(PLANS.DRIVE_1TB)];

        expect(getIsB2CUserAbleToRunScribe(subscriptions, buildOrganization(PLANS.DRIVE_1TB), payer)).toBe(false);
    });

    it.each([PLANS.MAIL_PRO, PLANS.BUNDLE_PRO_2024, PLANS.DUO, PLANS.VISIONARY] as const)(
        'is false for the payer of a %s organization',
        (plan) => {
            expect(getIsB2CUserAbleToRunScribe([buildSubscription(plan)], buildOrganization(plan), payer)).toBe(false);
        }
    );

    it.each([PLANS.MAIL_PRO, PLANS.DUO, PLANS.FAMILY] as const)(
        'is false for a member of a %s organization, who reads no subscription',
        (plan) => {
            expect(getIsB2CUserAbleToRunScribe([], buildOrganization(plan), nonPayer)).toBe(false);
        }
    );
});
