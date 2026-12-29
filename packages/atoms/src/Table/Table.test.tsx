// @vitest-environment jsdom

import { render, screen, within } from '@testing-library/react';

import { Cell } from './Cell';
import { Table } from './Table';
import { TableBody } from './TableBody';
import { TableHeader } from './TableHeader';
import { TableRow } from './TableRow';

it('keeps a caption, column headers and spanning cells in the responsive layout', () => {
    render(
        <Table caption="Members" responsive="stacked" responsiveBreakpoint="wide">
            <TableHeader cells={['Name', 'Role']} />
            <TableBody>
                <TableRow cells={[new Cell('No members yet', 2)]} />
            </TableBody>
        </Table>
    );

    const table = screen.getByRole('table', { name: 'Members' });
    expect(table).toHaveClass('simple-table--responsive-stacked', 'simple-table--responsive-wide');
    expect(within(table).getByRole('columnheader', { name: 'Role' })).toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: 'No members yet' })).toHaveAttribute('colspan', '2');
});

it('replaces the content with a busy row while loading', () => {
    render(
        <Table caption="Members">
            <TableBody colSpan={2} loading>
                <TableRow cells={['Member']} />
            </TableBody>
        </Table>
    );

    const table = screen.getByRole('table', { name: 'Members' });
    expect(within(table).getByRole('row', { busy: true })).toBeInTheDocument();
    expect(within(table).getByRole('cell')).toHaveAttribute('colspan', '2');
    expect(within(table).queryByText('Member')).not.toBeInTheDocument();
});
