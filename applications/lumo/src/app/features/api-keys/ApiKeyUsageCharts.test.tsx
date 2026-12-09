import { render, screen } from '@testing-library/react';

import { ApiKeyUsageExpanded } from './ApiKeyUsageCharts';

vi.mock('./ApiTokenUsageChart', () => ({
    ApiTokenUsageChart: ({ days, series }: { days: unknown[]; series: { getLabel: () => string }[] }) => (
        <div data-testid="token-usage-chart" data-series={series.map(({ getLabel }) => getLabel()).join()}>
            {JSON.stringify(days)}
        </div>
    ),
}));

describe('ApiKeyUsageExpanded', () => {
    it('charts the key’s input and output tokens as API usage', () => {
        render(
            <ApiKeyUsageExpanded
                usage={{
                    days: [{ Date: '2026-11-09', TokenCount: 4, InputTokenCount: 3, OutputTokenCount: 1, ApiCalls: 1 }],
                    totalTokenCount: 4,
                    totalInputTokenCount: 3,
                    totalOutputTokenCount: 1,
                    totalApiCalls: 1,
                    isLoading: false,
                    error: false,
                }}
            />
        );

        expect(JSON.parse(screen.getByTestId('token-usage-chart').textContent ?? '')).toEqual([
            { date: '2026-11-09', apiInputTokens: 3, apiOutputTokens: 1 },
        ]);
        expect(screen.getByTestId('token-usage-chart')).toHaveAttribute('data-series', 'API input,API output');
        expect(screen.getByText('API input')).toBeInTheDocument();
    });
});
