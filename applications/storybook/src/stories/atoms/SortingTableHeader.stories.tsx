import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { SortingTableHeader } from '@proton/atoms/Table/SortingTableHeader';
import { Table } from '@proton/atoms/Table/Table';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

type Column = 'name' | 'date';
type Row = Record<Column, string>;

const meta = {
    title: 'Atoms/SortingTableHeader',
    component: SortingTableHeader<Row>,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Renders configured sortable and plain columns using TableHeaderCell.',
            },
        },
    },
    args: {
        cells: [
            { key: 'name', content: 'Name', sorting: true },
            { key: 'date', content: 'Date', sorting: true },
            { content: 'Status' },
        ],
        config: { key: 'name', direction: SORT_DIRECTION.ASC },
        onToggleSort: (_key: Column) => {},
    },
} satisfies Meta<typeof SortingTableHeader<Row>>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SortableColumns: Story = {
    render: function SortableColumns({ config, onToggleSort, ...args }) {
        const [sort, setSort] = useState<{ key: Column; direction: SORT_DIRECTION }>(config);

        return (
            <Table>
                <SortingTableHeader<Row>
                    {...args}
                    config={sort}
                    onToggleSort={(key) => {
                        setSort((current) => ({
                            key,
                            direction:
                                current.key === key && current.direction === SORT_DIRECTION.ASC
                                    ? SORT_DIRECTION.DESC
                                    : SORT_DIRECTION.ASC,
                        }));
                        onToggleSort(key);
                    }}
                />
            </Table>
        );
    },
};
