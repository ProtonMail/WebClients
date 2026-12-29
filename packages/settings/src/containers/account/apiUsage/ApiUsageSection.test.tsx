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
    const { summary } = useApiUsagePageData();
    return <ApiUsageSection app={app} summary={summary} />;
};
vi.mock('@proton/lumo-usage/ApiTokenUsageChart', () => ({
    ApiTokenUsageChart: ({
        days,
        series,
    }: {
        days: { date: string; apiUncachedInputTokens?: number; cost?: number | null }[];
        series: { getLabel: () => string }[];
    }) => (
        <div data-testid="chart">
            <span data-testid="chart-days">{days.length}</span>
            <span data-testid="chart-api-input">
                {days.reduce((sum, day) => sum + (day.apiUncachedInputTokens ?? 0), 0)}
            </span>
            <span data-testid="chart-cost">{days.reduce((sum, day) => sum + (day.cost ?? 0), 0)}</span>
            <span data-testid="chart-series">{series.map(({ getLabel }) => getLabel()).join(',')}</span>
        </div>
    ),
}));

// 90 days, the newest last, as the summary returns them
const dates = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10));
const lastDate = dates[dates.length - 1];

const entry = (
    ClientType: string,
    Model: string,
    Date: string,
    OutputTokens: number,
    { InputTokens = 1_000, CostMicros = 2_000_000 as number | null } = {}
) => ({
    ClientType,
    Model,
    Date,
    InputTokens,
    CachedInputTokens: 0,
    OutputTokens,
    Calls: 1,
    CostMicros,
});

/** A Translate API call as the backend records it: its characters as input tokens, no output */
const translateEntry = (Date: string, characters: number, CostMicros: number | null = 2_000_000) =>
    entry('api_translate', 'lumo-translate', Date, 0, { InputTokens: characters, CostMicros });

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

    it("shows only the Translate API's usage, not Lumo's, in exact characters", () => {
        mockSummary([
            translateEntry(lastDate, 4_000),
            translateEntry(lastDate, 3_000),
            entry('api', 'lumo-max', lastDate, 50_000),
            entry('frontend', 'lumo-lite', lastDate, 70_000),
        ]);

        render(<UsageSection app={APPS.PROTONTRANSLATE} />);

        // The characters the backend billed, as they are; the Lumo calls are left out
        expect(screen.getByText('7.0k')).toBeInTheDocument();
        // The ledger's cost of two calls at 2 credits each
        expect(screen.getByText('4 credits')).toBeInTheDocument();
        // Nothing Translate never has: tokens, output or cached input
        expect(screen.queryByText(/Characters out|Output|Cached|tokens/)).not.toBeInTheDocument();
        expect(useApiUsageSummary).toHaveBeenCalledWith('self');
        expect(screen.getByTestId('chart-api-input')).toHaveTextContent('7000');
        expect(screen.getByTestId('chart-series')).toHaveTextContent('Characters translated');
        // Translate's price: one rate, 5 credits per 1M characters
        const pricing = screen.getByRole('region', { name: 'Pricing' });
        expect(pricing).toHaveTextContent('5 credits per 1 million characters');
    });

    it("works the cost out from the price when the ledger hasn't priced it", () => {
        mockSummary([translateEntry(lastDate, 2_000_000, null)]);

        render(<UsageSection app={APPS.PROTONTRANSLATE} />);

        // 2M characters at 5 credits per 1M
        expect(screen.getByText('10 credits')).toBeInTheDocument();
        expect(screen.queryByText('Not priced yet')).not.toBeInTheDocument();
        expect(screen.getByTestId('chart-cost')).toHaveTextContent('10');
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
        expect(screen.queryByText('Characters translated')).not.toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Pricing' })).not.toBeInTheDocument();
    });

    it('keeps to the chosen period', () => {
        mockSummary([translateEntry(dates[0], 9_000)]);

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
