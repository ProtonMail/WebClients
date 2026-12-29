import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { SearchInput } from '@proton/atoms/SearchInput/SearchInput';

const meta: Meta<typeof SearchInput> = {
    title: 'Atoms/SearchInput',
    component: SearchInput,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Shows search text as you type and reports the value after a configurable delay.',
            },
        },
    },
    args: {
        'aria-label': 'Search',
        placeholder: 'Search',
        onChange: () => {},
    },
};

export default meta;

type Story = StoryObj<typeof SearchInput>;

export const Default: Story = {};

export const Controlled: Story = {
    render: (args) => {
        const [value, setValue] = useState(args.value ?? '');

        return (
            <div className="flex flex-column gap-2">
                <div>
                    <SearchInput
                        {...args}
                        value={value}
                        onChange={(nextValue) => {
                            setValue(nextValue);
                            args.onChange?.(nextValue);
                        }}
                    />
                </div>
                <output>{value || 'No search term'}</output>
            </div>
        );
    },
};

export const Prefilled: Story = {
    args: { value: 'Invoices' },
};

export const WithoutDebounce: Story = {
    args: { delay: 0 },
};

export const TextType: Story = {
    args: { type: 'text' },
};

export const Disabled: Story = {
    args: { disabled: true },
};
