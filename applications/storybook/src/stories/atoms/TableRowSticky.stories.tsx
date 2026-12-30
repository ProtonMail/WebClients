import { useRef } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Table } from '@proton/atoms/Table/Table';
import { TableBody } from '@proton/atoms/Table/TableBody';
import { TableCell } from '@proton/atoms/Table/TableCell';
import { TableHeader } from '@proton/atoms/Table/TableHeader';
import { TableHeaderCell } from '@proton/atoms/Table/TableHeaderCell';
import { TableRow } from '@proton/atoms/Table/TableRow';
import { TableRowSticky } from '@proton/atoms/Table/TableRowSticky';

const meta: Meta<typeof TableRowSticky> = {
    title: 'Atoms/TableRowSticky',
    component: TableRowSticky,
    parameters: {
        docs: {
            description: {
                component:
                    'Pins a table row at the top of its scroll area. Pass a ref to the scrolling element; the row gains a shadow once you scroll.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof TableRowSticky>;

const filenames = ['Agenda', 'Budget', 'Checklist', 'Draft', 'Estimates', 'Feedback'];

export const ScrollableTable: Story = {
    render: function ScrollableTable(args) {
        const scrollAreaRef = useRef<HTMLDivElement>(null);

        return (
            <div className="overflow-auto" style={{ maxHeight: '9rem' }} ref={scrollAreaRef}>
                <Table caption="Files">
                    <TableHeader>
                        <TableRowSticky {...args} scrollAreaRef={scrollAreaRef}>
                            <TableHeaderCell>File name</TableHeaderCell>
                        </TableRowSticky>
                    </TableHeader>
                    <TableBody>
                        {filenames.map((name) => (
                            <TableRow key={name}>
                                <TableCell>{name}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>
        );
    },
};
