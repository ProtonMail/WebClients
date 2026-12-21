import { fireEvent, render, screen } from '@testing-library/react';

import { useOrganization } from '@proton/account/organization/hooks';
import { useUser } from '@proton/account/user/hooks';
import { getIsLumoOrganizationAdmin } from '@proton/lumo-plans/lumoPlanState';
import { useApiUsageSummary } from '@proton/lumo-usage/useApiUsageSummary';
import { APPS } from '@proton/shared/lib/constants';

import ApiUsageSection from './ApiUsageSection';
import { useApiUsagePageData } from './ApiUsageSettings';
import type { ApiUsageApp } from './apiUsageApp';

vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: vi.fn() }));
vi.mock('@proton/lumo-usage/useApiUsageSummary', () => ({ useApiUsageSummary: vi.fn() }));
vi.mock('@proton/lumo-plans/lumoPlanState', () => ({ getIsLumoOrganizationAdmin: vi.fn() }));
// Only the usage section is rendered here
vi.mock('./ApiBalanceSection', () => ({ default: () => null }));
vi.mock('./ApiKeysSection', () => ({ default: () => null }));
vi.mock('./ApiMembersSection', () => ({ default: () => null }));

/** The usage section with the page's data, as the page gives it */
const UsageSection = ({ app }: { app: ApiUsageApp }) => {
    const { isOrganizationAdmin, summary } = useApiUsagePageData();
    return <ApiUsageSection app={app} summary={summary} isOrganizationAdmin={isOrganizationAdmin} />;
};
vi.mock('@proton/lumo-usage/ApiTokenUsageChart', () => ({
    ApiTokenUsageChart: ({ days }: { days: { date: string; apiOutputTokens?: number }[] }) => (
        <div data-testid="chart">
            <span data-testid="chart-days">{days.length}</span>
            <span data-testid="chart-api-output">{days.reduce((sum, day) => sum + (day.apiOutputTokens ?? 0), 0)}</span>
        </div>
    ),
}));

// 90 days, the newest last, as the summary returns them
const dates = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10));
const lastDate = dates[dates.length - 1];

const entry = (ClientType: string, Model: string, Date: string, OutputTokens: number) => ({
    ClientType,
    Model,
    Date,
    InputTokens: 1_000,
    CachedInputTokens: 0,
    OutputTokens,
    Calls: 1,
    CostMicros: 2_000_000,
});

const mockSummary = (rows: ReturnType<typeof entry>[]) =>
    vi.mocked(useApiUsageSummary).mockReturnValue({
        dates,
        rows,
        billedClientTypes: [],
        isLoading: false,
        error: false,
    });

describe('ApiUsageSection', () => {
    beforeEach(() => {
        vi.mocked(useUser).mockReturnValue([{ Role: 1 }] as any);
        vi.mocked(useOrganization).mockReturnValue([undefined] as any);
        vi.mocked(getIsLumoOrganizationAdmin).mockReturnValue(false);
    });

    it("shows only the Translate API's usage, not Lumo's", () => {
        mockSummary([
            entry('api', 'translate', lastDate, 3_000),
            entry('api_translate', 'lumo-lite', lastDate, 2_000),
            entry('api', 'lumo-max', lastDate, 50_000),
            entry('frontend', 'lumo-lite', lastDate, 70_000),
        ]);

        render(<UsageSection app={APPS.PROTONTRANSLATE} />);

        // Two Translate calls of 1,000 input tokens and 3,000 and 2,000 output tokens, shown as characters at 3 a
        // token; the Lumo calls are left out
        expect(screen.getByText('Characters out')).toBeInTheDocument();
        expect(screen.getByText('15.0k')).toBeInTheDocument();
        expect(screen.getByText('6.0k')).toBeInTheDocument();
        expect(screen.queryByText('Output tokens')).not.toBeInTheDocument();
        expect(screen.getByText(/Characters are estimated from the tokens billed/)).toBeInTheDocument();
        expect(useApiUsageSummary).toHaveBeenCalledWith('self');
        // Both are drawn as API usage, though one has the Translate API's own client type
        expect(screen.getByTestId('chart-api-output')).toHaveTextContent('15000');
        // Translate's price: input characters only, 5 credits ($5) per 1M
        const pricing = screen.getByRole('region', { name: 'Pay as you go' });
        expect(pricing).toHaveTextContent('Input5 credits');
        expect(pricing).not.toHaveTextContent('Output');
        expect(pricing).not.toHaveTextContent('Cached');
    });

    it("shows only the Lumo API's own usage on Lumo's page", () => {
        mockSummary([
            entry('api', 'translate', lastDate, 3_000),
            entry('api', 'lumo-max', lastDate, 50_000),
            entry('frontend', 'lumo-lite', lastDate, 70_000),
        ]);

        render(<UsageSection app={APPS.PROTONLUMO} />);

        // Lumo's page keeps tokens
        expect(screen.getByText('Output tokens')).toBeInTheDocument();
        expect(screen.getByText('50.0k')).toBeInTheDocument();
        expect(screen.queryByText('3.0k')).not.toBeInTheDocument();
        expect(screen.queryByText(/Characters are estimated/)).not.toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Pay as you go' })).not.toBeInTheDocument();
    });

    it('keeps to the chosen period', () => {
        mockSummary([entry('api', 'translate', dates[0], 3_000)]);

        render(<UsageSection app={APPS.PROTONTRANSLATE} />);
        expect(screen.getByText('No API calls in this period.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Last 90 days' }));
        expect(screen.getByText('9.0k')).toBeInTheDocument();
        expect(screen.getByTestId('chart-days')).toHaveTextContent('90');
    });

    it("shows an organization admin the organization's usage, as Lumo does", () => {
        const user = { Role: 2 };
        const organization = { ID: 'organization' };
        vi.mocked(useUser).mockReturnValue([user] as any);
        vi.mocked(useOrganization).mockReturnValue([organization] as any);
        vi.mocked(getIsLumoOrganizationAdmin).mockReturnValue(true);
        mockSummary([]);

        render(<UsageSection app={APPS.PROTONTRANSLATE} />);

        expect(getIsLumoOrganizationAdmin).toHaveBeenCalledWith(user, organization);
        expect(useApiUsageSummary).toHaveBeenCalledWith('organization');
    });
});
