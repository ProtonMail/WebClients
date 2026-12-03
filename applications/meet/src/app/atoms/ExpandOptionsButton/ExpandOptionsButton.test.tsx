import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ExpandOptionsButton } from './ExpandOptionsButton';

describe('ExpandOptionsButton', () => {
    it('runs its action on click', async () => {
        const onClick = vi.fn();
        render(<ExpandOptionsButton onClick={onClick}>More options</ExpandOptionsButton>);

        await userEvent.setup().click(screen.getByRole('button', { name: 'More options' }));

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('shows the new pill only when asked to', () => {
        const { rerender } = render(<ExpandOptionsButton onClick={vi.fn()}>More options</ExpandOptionsButton>);

        expect(screen.queryByText('New')).not.toBeInTheDocument();

        rerender(
            <ExpandOptionsButton onClick={vi.fn()} newPill>
                More options
            </ExpandOptionsButton>
        );

        expect(screen.getByText('New')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'More options' })).toBeInTheDocument();
    });
});
