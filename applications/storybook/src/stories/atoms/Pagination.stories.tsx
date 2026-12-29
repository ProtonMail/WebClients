import type { ComponentProps } from 'react';
import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Pagination } from '@proton/atoms/Pagination/Pagination';

const PaginationExample = (args: ComponentProps<typeof Pagination>) => {
    const [page, setPage] = useState(args.page ?? 1);

    return (
        <Pagination
            {...args}
            page={page}
            onSelect={(nextPage) => {
                args.onSelect?.(nextPage);
                setPage(nextPage);
            }}
            onNext={() => {
                args.onNext?.();
                setPage(page + 1);
            }}
            onPrevious={() => {
                args.onPrevious?.();
                setPage(page - 1);
            }}
        />
    );
};

const meta: Meta<typeof Pagination> = {
    title: 'Atoms/Pagination',
    component: Pagination,
    tags: ['autodocs'],
    args: {
        total: 95,
        limit: 10,
        page: 2,
    },
    argTypes: {
        onSelect: { action: 'select page' },
        onNext: { action: 'next page' },
        onPrevious: { action: 'previous page' },
    },
    parameters: {
        docs: {
            description: {
                component: 'Navigate a finite list by choosing a page or using the previous and next buttons.',
            },
        },
    },
    render: (args) => <PaginationExample key={`${args.page}:${args.total}:${args.limit}`} {...args} />,
};

export default meta;

type Story = StoryObj<typeof Pagination>;

export const Default: Story = {};
export const FirstPage: Story = { args: { page: 1 } };
export const LastPage: Story = { args: { page: 10 } };
export const WithoutPreviousButton: Story = { args: { hasPrevious: false } };
export const WithoutNextButton: Story = { args: { hasNext: false } };
export const PagePickerOnly: Story = { args: { hasPrevious: false, hasNext: false } };
export const Disabled: Story = { args: { disabled: true } };
export const SinglePage: Story = { args: { total: 10 } };
