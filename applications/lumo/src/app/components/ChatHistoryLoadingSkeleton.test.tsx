import { render, screen } from '@testing-library/react';

import { ChatHistoryLoadingSkeleton } from './ChatHistoryLoadingSkeleton';

describe('ChatHistoryLoadingSkeleton', () => {
    it('renders one shared skeleton loader per row', () => {
        render(<ChatHistoryLoadingSkeleton rows={3} />);

        const loaders = screen.getAllByTestId('skeleton-loader');
        expect(loaders).toHaveLength(3);
        loaders.forEach((loader) => {
            expect(loader).toHaveClass('skeleton-loader');
            expect(loader).not.toHaveClass('skeleton');
        });
    });

    it('defaults to eight rows', () => {
        render(<ChatHistoryLoadingSkeleton />);

        expect(screen.getAllByTestId('skeleton-loader')).toHaveLength(8);
    });
});
