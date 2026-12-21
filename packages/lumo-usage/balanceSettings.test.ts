import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import { getCanBuyLumoCredits, getCanManageLumoBalance } from './balanceSettings';

const member = (Subscriber: MEMBER_SUBSCRIBER) => ({ Subscriber }) as Member;

describe('getCanBuyLumoCredits', () => {
    it('lets only the payer buy, while purchases are on', () => {
        const payer = member(MEMBER_SUBSCRIBER.PAYER);
        expect(getCanBuyLumoCredits({ allowPurchasingCredits: true, member: payer, hasLumoCredits: true })).toBe(true);
        expect(getCanBuyLumoCredits({ allowPurchasingCredits: false, member: payer, hasLumoCredits: true })).toBe(
            false
        );
        expect(getCanBuyLumoCredits({ allowPurchasingCredits: true, member: payer, hasLumoCredits: false })).toBe(
            false
        );
        expect(
            getCanBuyLumoCredits({
                allowPurchasingCredits: true,
                member: member(MEMBER_SUBSCRIBER.NON_PAYER),
                hasLumoCredits: true,
            })
        ).toBe(false);
        expect(getCanBuyLumoCredits({ allowPurchasingCredits: true, member: undefined, hasLumoCredits: true })).toBe(
            false
        );
    });
});

describe('getCanManageLumoBalance', () => {
    it("lets anyone who can pay manage it, unless they don't pay for the subscription", () => {
        expect(getCanManageLumoBalance({ canPay: true, member: undefined, hasLumoCredits: true })).toBe(true);
        expect(
            getCanManageLumoBalance({ canPay: true, member: member(MEMBER_SUBSCRIBER.NON_PAYER), hasLumoCredits: true })
        ).toBe(false);
        expect(
            getCanManageLumoBalance({ canPay: false, member: member(MEMBER_SUBSCRIBER.PAYER), hasLumoCredits: true })
        ).toBe(false);
        expect(
            getCanManageLumoBalance({ canPay: true, member: member(MEMBER_SUBSCRIBER.PAYER), hasLumoCredits: false })
        ).toBe(false);
    });
});
