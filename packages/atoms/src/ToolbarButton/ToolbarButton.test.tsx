import { createRef } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ToolbarButton } from './ToolbarButton';

describe('ToolbarButton', () => {
    it('forwards its ref and opens its tooltip on keyboard focus', async () => {
        const user = userEvent.setup();
        const ref = createRef<HTMLButtonElement>();
        const onClick = vi.fn();
        render(
            <ToolbarButton ref={ref} onClick={onClick} title="Open the next item">
                Next
            </ToolbarButton>
        );

        const button = screen.getByRole('button', { name: 'Next' });
        expect(ref.current).toBe(button);

        await user.tab();
        expect(button).toHaveFocus();
        expect(screen.getByRole('tooltip')).toHaveTextContent('Open the next item');

        await user.keyboard('{Enter}');
        expect(onClick).toHaveBeenCalledOnce();
    });

    it.each([
        { disabled: true, loading: false },
        { disabled: false, loading: true },
    ])('cannot be focused or activated when disabled=$disabled and loading=$loading', async ({ disabled, loading }) => {
        const user = userEvent.setup();
        const onClick = vi.fn();
        render(
            <ToolbarButton disabled={disabled} loading={loading} onClick={onClick}>
                Next
            </ToolbarButton>
        );

        const button = screen.getByRole('button', { name: loading ? 'Next Loading' : 'Next' });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute('aria-busy', String(loading));

        await user.tab();
        expect(button).not.toHaveFocus();
        await user.click(button);
        expect(onClick).not.toHaveBeenCalled();
    });
});
