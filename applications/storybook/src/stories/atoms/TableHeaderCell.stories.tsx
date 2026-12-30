import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Table } from '@proton/atoms/Table/Table';
import { TableHeaderCell } from '@proton/atoms/Table/TableHeaderCell';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

const meta: Meta<typeof TableHeaderCell> = {
    title: 'Atoms/TableHeaderCell',
    component: TableHeaderCell,
    decorators: [
        (Story) => (
            <Table>
                <thead>
                    <tr>
                        <Story />
                    </tr>
                </thead>
            </Table>
        ),
    ],
    parameters: {
        docs: {
            description: {
                component: 'A column header. Pass onSort to make it a button and direction to mark the active sort.',
            },
        },
    },
    args: { children: 'Name' },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof TableHeaderCell>;

export const Unsortable: Story = {};

export const Sortable: Story = {
    render: function SortableHeader(args) {
        const [direction, setDirection] = useState<SORT_DIRECTION>();

        return (
            <TableHeaderCell
                {...args}
                direction={direction}
                onSort={() => setDirection(direction === SORT_DIRECTION.ASC ? SORT_DIRECTION.DESC : SORT_DIRECTION.ASC)}
            />
        );
    },
};

export const Ascending: Story = {
    args: { direction: SORT_DIRECTION.ASC, onSort: noop },
};

export const Descending: Story = {
    args: { direction: SORT_DIRECTION.DESC, onSort: noop },
};

export const CompactLink: Story = {
    args: { ...Ascending.args, sortButtonAppearance: 'link' },
};

export const Loading: Story = {
    args: { ...Ascending.args, isLoading: true },
};
