import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Copy } from '@proton/atoms/Copy/Copy';

const meta: Meta<typeof Copy> = {
    title: 'Atoms/Copy',
    args: {
        value: 'Copied text',
    },
    component: Copy,
    parameters: {
        docs: {
            description: {
                component:
                    'A button that copies a given value to the clipboard. Supports custom tooltip text, different shapes, and an onCopy callback.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Copy>;

export const Default: Story = {};

export const WithCustomTooltip: Story = {
    args: {
        tooltipText: 'Copy secret code',
        value: 'secret-code-123',
    },
};

export const GhostShape: Story = {
    args: {
        shape: 'ghost',
    },
};

export const SolidShape: Story = {
    args: {
        shape: 'solid',
    },
};

export const UnderlineShape: Story = {
    args: { shape: 'underline' },
};

export const WithChildren: Story = {
    args: {
        children: 'Copy me',
        value: 'Custom text to copy',
    },
};

export const WithFeedback: Story = {
    render: (args) => {
        const [copied, setCopied] = useState(false);
        return (
            <>
                <Copy {...args} onCopy={() => setCopied(true)} />
                <output>{copied ? 'Copied' : ''}</output>
            </>
        );
    },
};

export const WithHtml: Story = {
    render: (args) => {
        const [content, setContent] = useState<HTMLParagraphElement | null>(null);
        return (
            <>
                <p ref={setContent}>
                    <strong>Formatted</strong> text
                </p>
                <Copy {...args} value={content ?? ''} disabled={!content}>
                    Copy formatted text
                </Copy>
            </>
        );
    },
};
