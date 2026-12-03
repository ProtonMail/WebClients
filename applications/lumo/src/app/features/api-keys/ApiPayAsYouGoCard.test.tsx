import { render, screen } from '@testing-library/react';

import { ApiPayAsYouGoCard } from './ApiPayAsYouGoCard';
import { ApiUsageModelStats } from './ApiUsageModelStats';

describe('token prices', () => {
    it('lists the pay-as-you-go prices in credits', () => {
        render(<ApiPayAsYouGoCard />);

        expect(
            screen.getByText('Pay only for the tokens you use. Prices in credits per 1M tokens.')
        ).toBeInTheDocument();
        expect(screen.getByText('0.03 credits')).toBeInTheDocument();
        expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
    });

    it('shows input, cached input and output each with its rate in credits', () => {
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

        expect(screen.getByRole('group', { name: 'lumo-max' }).textContent).toMatch(
            /Input2\.6k1\.5 credits per 1M tokens.*Cached input9\.0k0\.3 credits per 1M tokens.*Output35 credits per 1M tokens.*Balance used0\.01 credits/
        );
    });

    it('shows the cached input of a model without a known price, without rates', () => {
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
            'Input4Cached input20Output1Balance usedNot priced yet'
        );
        expect(screen.queryByText(/per 1M tokens/)).not.toBeInTheDocument();
    });
});
