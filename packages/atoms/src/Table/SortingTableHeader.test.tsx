import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import type { CellProps } from './SortingTableHeader';
import { SortingTableHeader } from './SortingTableHeader';

interface Row {
    name: string;
    date: string;
}

const cells: CellProps<Row>[] = [
    { key: 'name', content: 'Name', sorting: true },
    { key: 'date', content: 'Date', sorting: true, className: 'text-right' },
    { content: 'Status' },
];

describe('SortingTableHeader', () => {
    it('assigns aria-sort to the active sortable column only', () => {
        const onToggleSort = vi.fn();
        const { rerender } = render(
            <table>
                <SortingTableHeader
                    cells={cells}
                    config={{ key: 'name', direction: SORT_DIRECTION.ASC }}
                    onToggleSort={onToggleSort}
                />
            </table>
        );

        const name = screen.getByRole('columnheader', { name: 'Name' });
        const date = screen.getByRole('columnheader', { name: 'Date' });
        const status = screen.getByRole('columnheader', { name: 'Status' });
        expect(name).toHaveAttribute('aria-sort', 'ascending');
        expect(date).not.toHaveAttribute('aria-sort');
        expect(date).toHaveClass('text-right');
        expect(status).not.toHaveAttribute('aria-sort');
        expect(within(status).queryByRole('button')).not.toBeInTheDocument();

        rerender(
            <table>
                <SortingTableHeader
                    cells={cells}
                    config={{ key: 'date', direction: SORT_DIRECTION.DESC }}
                    onToggleSort={onToggleSort}
                />
            </table>
        );

        expect(name).not.toHaveAttribute('aria-sort');
        expect(date).toHaveAttribute('aria-sort', 'descending');
    });

    it('passes the column key when the compact sort button is used with the keyboard or pointer', async () => {
        const user = userEvent.setup();
        const onToggleSort = vi.fn();
        render(
            <table>
                <SortingTableHeader
                    cells={cells}
                    config={{ key: 'name', direction: SORT_DIRECTION.ASC }}
                    onToggleSort={onToggleSort}
                />
            </table>
        );

        await user.tab();
        const button = screen.getByRole('button', { name: 'Name' });
        expect(button).toHaveFocus();
        expect(button).toHaveClass('link');
        expect(button).toHaveAttribute('type', 'button');
        await user.keyboard('{Enter}');
        await user.click(screen.getByRole('button', { name: 'Date' }));

        expect(onToggleSort.mock.calls).toEqual([['name'], ['date']]);
    });
});
