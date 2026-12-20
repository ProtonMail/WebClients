import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { usePaymentStatus } from '@proton/account/paymentStatus/hooks';
import { useApi } from '@proton/app-context/useApi';
import { MOCK_LUMO_CREDIT_RESPONSE } from '@proton/payments/testing/lumo-credit';

import { setDebugApiCreditBalance } from '../../services/apiUsageDebugStore';
import { ApiUsageDashboard } from './ApiUsageDashboard';

vi.mock('@proton/account/paymentStatus/hooks');
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/lumo-usage/useApiUsageSummary', () => {
    const dates = Array.from({ length: 90 }, (_, index) => `day-${index}`);
    const fiveCreditsPerDay = dates.slice(-30).map((date) => ({
        Date: date,
        Model: 'lumo-lite',
        ClientType: 'api',
        InputTokens: 0,
        OutputTokens: 0,
        Calls: 0,
        CostMicros: 5_000_000,
    }));
    return { useApiUsageSummary: () => ({ dates, rows: fiveCreditsPerDay, isLoading: false, error: false }) };
});
vi.mock('@proton/account/bootstrap', () => ({
    coreEventManagerV6: () => ({ subscribe: () => () => {}, start: () => {}, reset: () => {} }),
}));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-lumo' }) }));
vi.mock('@proton/lumo-usage/ApiTokenUsageChart', () => ({ ApiTokenUsageChart: () => null }));
vi.mock('@proton/payments-ui/ui/containers/LumoCreditsModal', () => ({
    LumoCreditsModal: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
        open ? <button onClick={onClose}>Close top-up</button> : null,
}));

const withBalance = (Balance: string) => () => Promise.resolve({ ...MOCK_LUMO_CREDIT_RESPONSE, Balance });

const setup = (
    response: () => Promise<unknown>,
    { showBalance = true, canTopUp = true }: { showBalance?: boolean; canTopUp?: boolean } = {}
) => {
    const api = vi.fn().mockImplementation(response);
    (useApi as Mock).mockReturnValue(api);
    (usePaymentStatus as Mock).mockReturnValue([{ CountryCode: 'DE', VendorStates: {} }, false]);
    render(<ApiUsageDashboard isOrgAdmin={false} showBalance={showBalance} canTopUp={canTopUp} />);
    return api;
};

const getBalanceAmount = () => document.querySelector('.api-usage-balance-amount')?.textContent;

const lowBalanceMessage = 'Your API balance is running low. Top up your balance to avoid interruptions.';
const emptyBalanceMessage = 'API requests are paused. Top up your balance to resume requests.';

describe('ApiUsageDashboard balance card', () => {
    afterEach(() => {
        setDebugApiCreditBalance(null);
    });

    it('shows the Lumo credit balance in credits', async () => {
        setup(withBalance('15.0000000000'));

        await waitFor(() => expect(getBalanceAmount()).toBe('15 credits'));
        expect(screen.queryByText(lowBalanceMessage)).not.toBeInTheDocument();
        expect(screen.queryByText(emptyBalanceMessage)).not.toBeInTheDocument();
    });

    it('estimates the runway from whole credits', async () => {
        setup(withBalance('15.0000000000'));

        expect(await screen.findByText('About 3 days left at current usage')).toBeInTheDocument();
    });

    it('shows a fractional balance with at most two decimals', async () => {
        setup(withBalance('5.5580000000'));

        await waitFor(() => expect(getBalanceAmount()).toBe('5.56 credits'));
    });

    it('warns when the balance is below 5 credits', async () => {
        setup(withBalance('4.9900000000'));

        expect(await screen.findByText(lowBalanceMessage)).toBeInTheDocument();
        expect(getBalanceAmount()).toBe('4.99 credits');
    });

    it('does not warn at exactly 5 credits', async () => {
        setup(withBalance('5.0000000000'));

        await waitFor(() => expect(getBalanceAmount()).toBe('5 credits'));
        expect(screen.queryByText(lowBalanceMessage)).not.toBeInTheDocument();
    });

    it('pauses requests when the balance is empty', async () => {
        setup(withBalance('0.0000000000'));

        expect(await screen.findByText(emptyBalanceMessage)).toBeInTheDocument();
        expect(getBalanceAmount()).toBe('0 credits');
    });

    it.each([
        ['4.9900000000', 'Your API balance is running low.'],
        ['0.0000000000', 'API requests are paused.'],
    ])(
        'warns about a balance of %s without asking to top up when topping up is not possible',
        async (balance, message) => {
            setup(withBalance(balance), { canTopUp: false });

            expect(await screen.findByText(message)).toBeInTheDocument();
            expect(screen.queryByText(/Top up/)).not.toBeInTheDocument();
        }
    );

    it('shows the balance as unavailable when the request fails', async () => {
        setup(() => Promise.reject(new Error('You do not have an active subscription')));

        expect(await screen.findByText('Balance unavailable')).toBeInTheDocument();
        expect(getBalanceAmount()).toBeUndefined();
        expect(screen.queryByText(emptyBalanceMessage)).not.toBeInTheDocument();
    });

    it('shows a loading state until the balance arrives', () => {
        setup(() => new Promise(() => {}));

        expect(screen.getByText('Loading balance…')).toBeInTheDocument();
        expect(getBalanceAmount()).toBeUndefined();
    });

    it('keeps the Lumo balance when the account credits modal closes', async () => {
        const api = setup(withBalance('15.0000000000'));
        await waitFor(() => expect(getBalanceAmount()).toBe('15 credits'));

        fireEvent.click(screen.getByRole('button', { name: 'Top up balance' }));
        fireEvent.click(screen.getByRole('button', { name: 'Close top-up' }));

        expect(screen.queryByRole('button', { name: 'Close top-up' })).not.toBeInTheDocument();
        expect(getBalanceAmount()).toBe('15 credits');
        expect(api).toHaveBeenCalledTimes(1);
    });

    it('shows the debug balance override over the fetched balance', async () => {
        setDebugApiCreditBalance(4);
        const api = setup(withBalance('15.0000000000'));

        await waitFor(() => expect(api).toHaveBeenCalled());
        expect(getBalanceAmount()).toBe('4 credits');
        expect(screen.getByText(lowBalanceMessage)).toBeInTheDocument();
    });

    it('shows the prices next to the balance', async () => {
        setup(withBalance('15.0000000000'));

        expect(await screen.findByText('Pay as you go')).toBeInTheDocument();
    });

    it('does not show or ask for the balance, nor show the prices, to a user who does not pay for it', async () => {
        const api = setup(withBalance('15.0000000000'), { showBalance: false });

        expect(await screen.findByRole('heading', { name: 'API usage' })).toBeInTheDocument();
        expect(screen.queryByText('Pay as you go')).not.toBeInTheDocument();
        expect(api).not.toHaveBeenCalled();
        expect(getBalanceAmount()).toBeUndefined();
        expect(screen.queryByText('Balance unavailable')).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'API usage' })).toBeInTheDocument();
        expect(screen.getByText('Monitor your API token usage.')).toBeInTheDocument();
    });
});
