import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Info } from '@proton/atoms/Info/Info';

const meta: Meta<typeof Info> = {
    title: 'Atoms/Info',
    component: Info,
    args: { title: 'Use this setting to control who can join.' },
    parameters: {
        docs: { description: { component: 'An info or question icon with a tooltip, a link, or both.' } },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Info>;

export const Default: Story = {};

export const IconVariants: Story = {
    render: (args) => (
        <div className="flex gap-4">
            <Info {...args} />
            <Info {...args} filled />
            <Info {...args} questionMark />
            <Info {...args} questionMark filled />
        </div>
    ),
};

export const Link: Story = {
    args: { title: undefined, url: 'https://proton.me/support' },
};

export const LinkWithTooltip: Story = {
    args: { url: 'https://proton.me/support', title: <strong>Read more in Proton Support</strong> },
};

export const CustomTooltip: Story = {
    args: {
        originalPlacement: 'right',
        openDelay: 300,
        tooltipClassName: 'text-semibold',
        tooltipStyle: { maxInlineSize: '12rem' },
    },
};

export const StyledIcon: Story = {
    args: { buttonClass: 'p-1', className: 'color-weak', colorPrimary: false, size: 5 },
};

export const WithoutHoverHighlight: Story = {
    args: { fakeDisabled: true, buttonTabIndex: 0 },
};
