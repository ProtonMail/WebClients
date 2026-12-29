import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { FileInput } from '@proton/atoms/FileInput/FileInput';
import { IcArrowUpFromSquare } from '@proton/icons/icons/IcArrowUpFromSquare';

const meta: Meta<typeof FileInput> = {
    title: 'Atoms/FileInput',
    component: FileInput,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Opens the native file picker and clears its selection after notifying the caller.',
            },
        },
    },
    args: {
        children: 'Choose a file',
    },
};

export default meta;

type Story = StoryObj<typeof FileInput>;

export const Default: Story = {
    render: (args) => {
        const [selection, setSelection] = useState({ names: '', count: 0 });

        return (
            <div className="flex flex-column items-start gap-2">
                <FileInput
                    {...args}
                    onChange={(event) => {
                        const names = Array.from(event.currentTarget.files ?? [], (file) => file.name).join(', ');
                        setSelection(({ count }) => ({ names, count: count + 1 }));
                        args.onChange?.(event);
                    }}
                />
                <output>
                    {selection.count ? `Selection ${selection.count}: ${selection.names}` : 'No files selected'}
                </output>
            </div>
        );
    },
};

export const Multiple: Story = {
    ...Default,
    args: { children: 'Choose text files', multiple: true, accept: '.txt' },
};

export const Disabled: Story = {
    args: { disabled: true },
};

export const Loading: Story = {
    args: { loading: true },
};

export const Underlined: Story = {
    args: { shape: 'underline', color: 'norm' },
};

export const Pill: Story = {
    args: { pill: true },
};

export const Icon: Story = {
    args: { icon: true, 'aria-label': 'Upload file', children: <IcArrowUpFromSquare /> },
};
