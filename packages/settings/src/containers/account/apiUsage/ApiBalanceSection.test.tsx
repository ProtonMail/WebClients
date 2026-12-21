import { render, screen } from '@testing-library/react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { usePaymentStatus } from '@proton/account/paymentStatus/hooks';
import { useUser } from '@proton/account/user/hooks';
import { isLumoNativeMobileApp } from '@proton/lumo-usage/nativeMobileApp';
import { useLumoCredits } from '@proton/lumo-usage/useLumoCredits';
import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import ApiBalanceSection from './ApiBalanceSection';

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementChecksForOrgAndUser: vi.fn() }));
vi.mock('@proton/account/member/hook', () => ({ useMember: vi.fn() }));
vi.mock('@proton/account/paymentMethods/hooks', () => ({ usePaymentMethods: vi.fn() }));
vi.mock('@proton/account/paymentStatus/hooks', () => ({ usePaymentStatus: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-account' }) }));
vi.mock('@proton/lumo-usage/nativeMobileApp', () => ({ isLumoNativeMobileApp: vi.fn() }));
vi.mock('@proton/lumo-usage/useLumoCredits', () => ({ useLumoCredits: vi.fn() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }));
vi.mock('@proton/payments-ui/ui/containers/LumoCreditsModal', () => ({ LumoCreditsModal: () => null }));

const summary = { dates: [], rows: [], billedClientTypes: [], isLoading: false, error: false };

const setup = ({
    subscriber = MEMBER_SUBSCRIBER.PAYER,
    balance = 42,
    isNativeApp = false,
}: {
    subscriber?: number;
    balance?: number;
    isNativeApp?: boolean;
}) => {
    vi.mocked(isLumoNativeMobileApp).mockReturnValue(isNativeApp);
    vi.mocked(useUser).mockReturnValue([{ canPay: true }] as any);
    vi.mocked(useMember).mockReturnValue([{ Subscriber: subscriber }, false] as any);
    vi.mocked(useEntitlementChecksForOrgAndUser).mockReturnValue([{ hasLumoCredits: true }] as any);
    vi.mocked(usePaymentMethods).mockReturnValue([[]] as any);
    vi.mocked(usePaymentStatus).mockReturnValue([{}, false] as any);
    vi.mocked(useFlag).mockReturnValue(true);
    vi.mocked(useLumoCredits).mockReturnValue({
        balance,
        spent: 0,
        settings: {
            autoTopUp: { enabled: false, amount: 50, threshold: 20 },
            spendingLimit: { enabled: false, limit: 250 },
        },
        autoTopUpStatus: undefined,
        autoTopUpReason: undefined,
        loading: false,
        error: undefined,
        saveSettings: vi.fn(),
        waitForBalanceIncrease: vi.fn(),
    });
    render(<ApiBalanceSection summary={summary} />);
};

describe('ApiBalanceSection', () => {
    it('shows the balance, topping it up and managing automatic top-ups to the payer', () => {
        setup({});

        expect(screen.getByText('Remaining balance')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Top up balance' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Manage automatic top-up and spending limit' })).toBeInTheDocument();
    });

    it('shows the balance but no top-up or balance management inside the Lumo mobile app', () => {
        setup({ isNativeApp: true });

        expect(screen.getByText('Remaining balance')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Top up balance' })).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Manage automatic top-up and spending limit' })
        ).not.toBeInTheDocument();
    });

    it('warns when the balance is empty', () => {
        setup({ balance: 0 });

        expect(screen.getByText(/API requests are paused/)).toBeInTheDocument();
    });

    it("tells someone who doesn't pay that they can't see the balance, without asking for it", () => {
        setup({ subscriber: MEMBER_SUBSCRIBER.NON_PAYER });

        expect(screen.getByText(/Only the person who pays/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Top up balance' })).not.toBeInTheDocument();
        expect(useLumoCredits).toHaveBeenCalledWith(false);
    });
});
