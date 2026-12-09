import { render, screen } from '@testing-library/react';

import { ApiPayAsYouGoCard } from './ApiPayAsYouGoCard';
import { ApiUsageModelStats } from './ApiUsageModelStats';

describe('pay-as-you-go prices and model usage', () => {
    it('lists the pay-as-you-go prices in credits', () => {
        render(<ApiPayAsYouGoCard />);

        expect(
            screen.getByText('Pay only for the tokens you use. Prices in credits per 1M tokens.')
        ).toBeInTheDocument();
        expect(screen.getByText('0.03 credits')).toBeInTheDocument();
        expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
    });

    it('shows a model’s uncached input, cached input, output and balance used, without rates', () => {
        render(
            <ApiUsageModelStats
                usage={{
                    model: 'lumo-max',
                    uncachedInputTokens: 2_600,
                    cachedInputTokens: 9_000,
                    outputTokens: 3,
                    cost: 0.01,
                }}
            />
        );

        expect(screen.getByRole('group', { name: 'lumo-max' })).toHaveTextContent(
            'lumo-maxUncached input2.6kCached input9.0kOutput3Balance used0.01 credits'
        );
        expect(screen.queryByText(/per 1M tokens/)).not.toBeInTheDocument();
    });

    it('shows the cached input of a model without a known price', () => {
        render(
            <ApiUsageModelStats
                usage={{
                    model: 'lumo-next',
                    uncachedInputTokens: 4,
                    cachedInputTokens: 20,
                    outputTokens: 1,
                    cost: null,
                }}
            />
        );

        expect(screen.getByRole('group', { name: 'lumo-next' })).toHaveTextContent(
            'Uncached input4Cached input20Output1Balance usedNot priced yet'
        );
    });
});
