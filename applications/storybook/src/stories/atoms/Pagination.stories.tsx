import type { ComponentProps } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Pagination } from '@proton/atoms/Pagination/Pagination';
import { usePagination } from '@proton/atoms/Pagination/usePagination';
import { usePaginationAsync } from '@proton/atoms/Pagination/usePaginationAsync';

const PaginationExample = (args: ComponentProps<typeof Pagination>) => {
    const { page, onSelect, onNext, onPrevious } = usePaginationAsync(args.page);

    return (
        <Pagination
            {...args}
            page={page}
            onSelect={(nextPage) => {
                args.onSelect?.(nextPage);
                onSelect(nextPage);
            }}
            onNext={() => {
                args.onNext?.();
                onNext();
            }}
            onPrevious={() => {
                args.onPrevious?.();
                onPrevious();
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
                component:
                    'Use usePagination to page through an in-memory list, or usePaginationAsync to track the page when data is loaded by the caller.',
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

const items = Array.from({ length: 12 }, (_, index) => `Item ${index + 1}`);

const InMemoryListExample = ({ limit, page: initialPage }: ComponentProps<typeof Pagination>) => {
    const { list, page, onSelect, onNext, onPrevious } = usePagination(items, initialPage, limit);

    return (
        <>
            <ul>
                {list.map((item) => (
                    <li key={item}>{item}</li>
                ))}
            </ul>
            <Pagination total={items.length} limit={limit} {...{ page, onSelect, onNext, onPrevious }} />
        </>
    );
};

export const InMemoryList: Story = {
    args: { total: items.length, limit: 4, page: 1 },
    render: (args) => <InMemoryListExample key={`${args.page}:${args.limit}`} {...args} />,
};
