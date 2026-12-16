import { render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { useUser } from '@proton/account/user/hooks';
import { Autopay, PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import { MEMBER_SUBSCRIBER, USER_ROLES } from '@proton/shared/lib/constants';
import type { User } from '@proton/shared/lib/interfaces/User';
import { formatUser } from '@proton/shared/lib/user/helpers';
import { useFlag } from '@proton/unleash/useFlag';

import { useLumoPlan } from '../../hooks/useLumoPlan';
import { isNativeMobileApp } from '../../util/userAgent';
import { ApiUsageDashboard } from './ApiUsageDashboard';
import { ApiUsagePanel } from './ApiUsagePanel';
import { useCanBuyLumoCredits } from './useCanBuyLumoCredits';

vi.mock('@proton/account/entitlementCatalog/hooks');
vi.mock('@proton/account/member/hook');
vi.mock('@proton/account/paymentMethods/hooks');
vi.mock('@proton/account/user/hooks');
vi.mock('../../hooks/useLumoPlan');
vi.mock('@proton/unleash/useFlag');
vi.mock('./ApiUsageDashboard', () => ({ ApiUsageDashboard: vi.fn(() => null) }));
vi.mock('./useCanBuyLumoCredits');
vi.mock('../../util/userAgent');

const card = { Type: PAYMENT_METHOD_TYPES.CHARGEBEE_CARD, Autopay: Autopay.ENABLE, IsDefault: true };

const renderedProps = ({
    Role = USER_ROLES.ADMIN_ROLE,
    member = { Subscriber: MEMBER_SUBSCRIBER.PAYER },
    paymentMethods = [card],
    autoTopUpFlag = true,
    canBuyLumoCredits = true,
    hasLumoCredits = true,
    isLumoApiB2B = false,
    memberLoading = false,
    isNativeApp = false,
}: {
    Role?: USER_ROLES;
    member?: { Subscriber?: MEMBER_SUBSCRIBER };
    paymentMethods?: object[];
    autoTopUpFlag?: boolean;
    canBuyLumoCredits?: boolean;
    hasLumoCredits?: boolean;
    isLumoApiB2B?: boolean;
    memberLoading?: boolean;
    isNativeApp?: boolean;
} = {}) => {
    (isNativeMobileApp as Mock).mockReturnValue(isNativeApp);
    (useEntitlementChecksForOrgAndUser as Mock).mockReturnValue([{ hasLumoCredits, isLumoApiB2B }, false]);
    (useCanBuyLumoCredits as Mock).mockReturnValue(canBuyLumoCredits);
    (useFlag as Mock).mockImplementation((name: string) => name === 'LumoAllowAutomaticCreditTopUps' && autoTopUpFlag);
    (useLumoPlan as Mock).mockReturnValue({ isOrgAdmin: false, userIsMember: false });
    (useUser as Mock).mockReturnValue([formatUser({ Role } as User)]);
    (useMember as Mock).mockReturnValue([member, memberLoading]);
    (usePaymentMethods as Mock).mockReturnValue([paymentMethods]);
    render(<ApiUsagePanel />);
    return (ApiUsageDashboard as unknown as Mock).mock.calls.at(-1)?.[0];
};

describe('ApiUsagePanel', () => {
    it('lets the primary administrator manage the balance', () => {
        expect(renderedProps()).toMatchObject({ canManageBalance: true, canChargeAutoTopUp: true });
    });

    it.each([true, false])('bills chat when the Lumo API business check is %s', (isLumoApiB2B) => {
        expect(renderedProps({ isLumoApiB2B }).isChatBilled).toBe(isLumoApiB2B);
    });

    it.each([true, false])('shows the automatic top-up when its flag is %p', (autoTopUpFlag) => {
        expect(renderedProps({ autoTopUpFlag }).showAutoTopUp).toBe(autoTopUpFlag);
    });

    it('lets a user without an organization manage the balance', () => {
        expect(renderedProps({ Role: USER_ROLES.FREE_ROLE, member: {} }).canManageBalance).toBe(true);
    });

    it.each([true, false])('lets the dashboard top up when the Lumo credits buyer check is %p', (canBuyLumoCredits) => {
        expect(renderedProps({ canBuyLumoCredits }).canTopUp).toBe(canBuyLumoCredits);
    });

    it('does not let the user top up or manage the balance inside the native mobile app', () => {
        expect(renderedProps({ isNativeApp: true })).toMatchObject({ canTopUp: false, canManageBalance: false });
    });

    it('does not let a non-paying member manage the balance', () => {
        const member = { Subscriber: MEMBER_SUBSCRIBER.NON_PAYER };

        expect(renderedProps({ Role: USER_ROLES.MEMBER_ROLE, member }).canManageBalance).toBe(false);
    });

    it('does not let a secondary administrator manage the balance', () => {
        const member = { Subscriber: MEMBER_SUBSCRIBER.NON_PAYER };

        expect(renderedProps({ Role: USER_ROLES.ADMIN_ROLE, member }).canManageBalance).toBe(false);
    });

    it('shows the balance to the paying administrator and to a user without an organization', () => {
        expect(renderedProps().showBalance).toBe(true);
        expect(renderedProps({ Role: USER_ROLES.FREE_ROLE, member: {} }).showBalance).toBe(true);
    });

    it('waits for the member before deciding whether to show the balance', () => {
        (ApiUsageDashboard as unknown as Mock).mockClear();
        renderedProps({ member: undefined, memberLoading: true });

        expect(ApiUsageDashboard).not.toHaveBeenCalled();
        expect(screen.getByText('Loading…')).toBeInTheDocument();
    });

    it('does not show the balance to a secondary administrator, who does not pay for it', () => {
        const member = { Subscriber: MEMBER_SUBSCRIBER.NON_PAYER };

        expect(renderedProps({ Role: USER_ROLES.ADMIN_ROLE, member }).showBalance).toBe(false);
    });

    it('does not let a user whose plan has no Lumo credits manage the balance', () => {
        expect(renderedProps({ hasLumoCredits: false }).canManageBalance).toBe(false);
    });

    it('does not let a user who cannot pay manage the balance', () => {
        expect(renderedProps({ Role: USER_ROLES.MEMBER_ROLE }).canManageBalance).toBe(false);
    });

    it.each([
        ['no saved payment method', []],
        ['automatic payments turned off', [{ ...card, Autopay: Autopay.DISABLE }]],
        ['a default SEPA mandate', [{ ...card, Type: PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT }]],
        ['a default iDEAL mandate', [{ ...card, Type: PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL }]],
        [
            'automatic payments off on the default card but on for another card',
            [
                { ...card, Autopay: Autopay.DISABLE },
                { ...card, IsDefault: false },
            ],
        ],
    ])('cannot charge an automatic top-up with %s', (_, paymentMethods) => {
        expect(renderedProps({ paymentMethods }).canChargeAutoTopUp).toBe(false);
    });

    it('charges an automatic top-up from a default PayPal account', () => {
        const paypal = { Type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, IsDefault: true };

        expect(renderedProps({ paymentMethods: [paypal] }).canChargeAutoTopUp).toBe(true);
    });

    it('charges an automatic top-up from a default card next to a saved SEPA mandate', () => {
        const sepa = { ...card, Type: PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT, IsDefault: false };

        expect(renderedProps({ paymentMethods: [card, sepa] }).canChargeAutoTopUp).toBe(true);
    });
});
