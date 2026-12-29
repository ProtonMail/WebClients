// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Option } from './Option';

describe('Option', () => {
    it('renders its title and returns the original value when chosen', async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        const value = { id: 1 };

        render(
            <ul>
                <Option title="First option" value={value} onChange={onChange} />
            </ul>
        );

        const option = screen.getByRole('button', { name: 'First option' });
        await user.tab();
        expect(option).toHaveFocus();
        await user.keyboard('{Enter}');
        expect(onChange).toHaveBeenCalledOnce();
        expect(onChange.mock.calls[0][0]).toBe(value);
    });

    it('focuses a newly active option and keeps selected styling separate', () => {
        const { rerender } = render(
            <ul>
                <Option title="First option" value={1} selected />
                <Option title="Second option" value={2} />
            </ul>
        );

        rerender(
            <ul>
                <Option title="First option" value={1} selected />
                <Option title="Second option" value={2} active preventScroll />
            </ul>
        );

        expect(screen.getByRole('button', { name: 'First option' })).toHaveClass('dropdown-item--is-selected');
        expect(screen.getByRole('button', { name: 'Second option' })).toHaveFocus();
    });

    it('keeps focus on the input when the active option must not take focus', () => {
        const { rerender } = render(
            <>
                <input aria-label="Filter" />
                <ul>
                    <Option title="First option" value={1} disableFocusOnActive />
                </ul>
            </>
        );
        const input = screen.getByRole('textbox', { name: 'Filter' });
        input.focus();

        rerender(
            <>
                <input aria-label="Filter" />
                <ul>
                    <Option title="First option" value={1} active disableFocusOnActive />
                </ul>
            </>
        );

        expect(input).toHaveFocus();
        expect(screen.getByRole('button', { name: 'First option' })).toHaveClass('active');
    });
});
