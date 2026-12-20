import { render, screen } from '@testing-library/react';

import type { UsageRow } from '@proton/lumo-usage/apiUsage';

import type { TokenUsageState } from '../../hooks/usePersonalAccessTokenUsage';
import { ApiKeyUsageExpanded } from './ApiKeyUsageCharts';

vi.mock('@proton/lumo-usage/ApiTokenUsageChart', () => ({
    ApiTokenUsageChart: ({ days, series }: { days: unknown[]; series: { getLabel: () => string }[] }) => (
        <div data-testid="token-usage-chart" data-series={series.map(({ getLabel }) => getLabel()).join()}>
            {JSON.stringify(days)}
        </div>
    ),
}));

const row = (overrides: Partial<UsageRow>): UsageRow => ({
    Date: '2026-11-09',
    ClientType: 'api',
    Model: 'lumo-lite',
    InputTokens: 0,
    OutputTokens: 0,
    Calls: 1,
    CostMicros: 0,
    ...overrides,
});

const rows = [
    row({ Model: 'lumo-max', InputTokens: 1, CachedInputTokens: 2, OutputTokens: 1, CostMicros: 10_000 }),
    row({ InputTokens: 3, OutputTokens: 1 }),
];

const usage: TokenUsageState = {
    days: [
        { Date: '2026-11-08', TokenCount: 0, ApiCalls: 0 },
        { Date: '2026-11-09', TokenCount: 8, ApiCalls: 2 },
    ],
    rows,
    totalTokenCount: 8,
    totalApiCalls: 2,
    isLoading: false,
    error: false,
};

const getMetric = (label: string) => screen.getByText(label).parentElement?.textContent;

describe('ApiKeyUsageExpanded', () => {
    it('splits the key’s input into uncached and cached tokens', () => {
        render(<ApiKeyUsageExpanded usage={usage} />);

        expect(getMetric('Input tokens')).toBe('Input tokens4uncached2cachedLast 30 days');
        expect(getMetric('Output tokens')).toBe('Output tokens2Last 30 days');
    });

    it('charts the key’s uncached, cached and output tokens on every day', () => {
        render(<ApiKeyUsageExpanded usage={usage} />);

        expect(JSON.parse(screen.getByTestId('token-usage-chart').textContent ?? '')).toMatchObject([
            { date: '2026-11-08', apiUncachedInputTokens: 0, apiCachedInputTokens: 0, apiOutputTokens: 0 },
            { date: '2026-11-09', apiUncachedInputTokens: 4, apiCachedInputTokens: 2, apiOutputTokens: 2 },
        ]);
        expect(screen.getByTestId('token-usage-chart')).toHaveAttribute(
            'data-series',
            'Uncached input,Cached input,Output'
        );
        expect(screen.getByText('API').parentElement).toHaveTextContent('APIUncached inputCached inputOutput');
    });

    it('shows the usage of each model the key used, in order', () => {
        render(<ApiKeyUsageExpanded usage={usage} />);

        const models = screen.getAllByRole('group');
        expect(models.map((model) => model.getAttribute('aria-label'))).toEqual(['lumo-lite', 'lumo-max']);
        expect(models[1]).toHaveTextContent('lumo-maxUncached input1Cached input2Output1Balance used0.01 credits');
    });
});
