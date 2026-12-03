import type { PropsWithChildren } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import type { FillColor } from '@proton/charts/Sparkline';
import { Sparkline } from '@proton/charts/Sparkline';

const rising = [41.2, 41.9, 41.5, 42.4, 42.1, 43.0, 42.8, 43.9, 44.6, 44.1, 45.3, 45.9, 45.4, 46.8];
const falling = [46.8, 46.1, 46.5, 45.2, 45.6, 44.3, 44.8, 43.5, 42.7, 43.1, 41.9, 41.2, 41.6, 40.4];
const usage = [3, 5, 4, 8, 12, 9, 14, 18, 15, 21, 19, 24, 22, 27];
const withMissedReadings = [12, 14, null, null, 19, 17, 21, null, 24, 22, 26, 25, null, 29];

const FILLS: FillColor[] = ['primary', 'success', 'warning', 'danger', 'info', 'neutral'];

/** The size Wallet gives its price line. A sparkline takes its size from the box around it. */
const Frame = ({
    children,
    height = '3rem',
    width = '8rem',
}: PropsWithChildren<{ height?: string; width?: string }>) => (
    <div className="h-custom w-custom" style={{ '--h-custom': height, '--w-custom': width }}>
        {children}
    </div>
);

const meta: Meta<typeof Sparkline> = {
    title: 'Charts/Sparkline',
    args: {
        data: rising,
    },
    argTypes: {
        fill: { control: 'select', options: FILLS },
        tension: { control: { type: 'range', min: 0, max: 0.5, step: 0.05 } },
        borderWidth: { control: { type: 'range', min: 1, max: 4, step: 0.5 } },
    },
    component: Sparkline,
    parameters: {
        docs: {
            description: {
                component:
                    'A line read for its shape alone: no axes, and nothing to hover unless a caller writes a tooltip with `renderTooltip`. It fills the box it is given, so size the container, and say what the line means with `fill` rather than which colour to paint it.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Sparkline>;

export const Default: Story = {
    parameters: {
        docs: {
            description: {
                story: 'The line as it comes: primary, 2px and straight between readings.',
            },
        },
    },
    render: (args) => (
        <Frame>
            <Sparkline {...args} />
        </Frame>
    ),
};

export const Movement: Story = {
    parameters: {
        docs: {
            description: {
                story: 'A caller that knows which way the readings went says so with `fill`, as Wallet does for the 24h price.',
            },
        },
    },
    render: (args) => (
        <div className="flex gap-8">
            <Frame>
                <Sparkline {...args} data={rising} fill="success" />
            </Frame>
            <Frame>
                <Sparkline {...args} data={falling} fill="danger" />
            </Frame>
        </div>
    ),
};

export const Area: Story = {
    args: {
        data: usage,
        area: true,
        tension: 0.3,
    },
    parameters: {
        docs: {
            description: {
                story: '`area` shades beneath the line in a faint tint of its colour, which reads as volume rather than direction. `tension` rounds the line between readings.',
            },
        },
    },
    render: (args) => (
        <Frame height="4rem" width="16rem">
            <Sparkline {...args} />
        </Frame>
    ),
};

export const Fills: Story = {
    parameters: {
        docs: {
            description: {
                story: 'Every `fill`, each resolved against the active theme.',
            },
        },
    },
    render: (args) => (
        <div className="flex gap-6">
            {FILLS.map((fill) => (
                <div key={fill} className="flex flex-column gap-1">
                    <Frame width="6rem">
                        <Sparkline {...args} fill={fill} area />
                    </Frame>
                    <code className="text-sm color-weak">{fill}</code>
                </div>
            ))}
        </div>
    ),
};

export const MissedReadings: Story = {
    args: {
        data: withMissedReadings,
    },
    parameters: {
        docs: {
            description: {
                story: 'A missed reading is `null`, and the line carries straight across it rather than dropping to zero.',
            },
        },
    },
    render: (args) => (
        <Frame width="12rem">
            <Sparkline {...args} />
        </Frame>
    ),
};

export const Tooltip: Story = {
    args: {
        data: usage,
        area: true,
        tension: 0.3,
        renderTooltip: ({ index }) => (
            <div className="bg-norm border border-weak rounded-lg shadow-norm px-3 py-2 text-sm">
                Day {index + 1}: <span className="text-semibold">{usage[index]} calls</span>
            </div>
        ),
    },
    parameters: {
        docs: {
            description: {
                story: '`renderTooltip` makes the line hoverable: it marks the reading under the pointer with a dot, and places the markup the caller writes for it beside the line. Return `null` to show nothing for a reading. Hover the line to see it.',
            },
        },
    },
    render: (args) => (
        <Frame height="4rem" width="16rem">
            <Sparkline {...args} />
        </Frame>
    ),
};

export const InContext: Story = {
    parameters: {
        docs: {
            description: {
                story: 'Beside the figure it summarises. The canvas is hidden from assistive tech unless `ariaLabel` names it, so the figure next to it has to say what the line shows.',
            },
        },
    },
    render: (args) => (
        <div className="flex items-center gap-6 bg-weak rounded-xl p-4 w-fit-content">
            <div className="flex flex-column text-right">
                <span className="color-hint mb-1">Current price</span>
                <span>€46,812.50</span>
            </div>
            <div className="flex flex-column text-right">
                <span className="color-hint mb-1">24h change</span>
                <span className="color-success">+13.59%</span>
            </div>
            <Frame>
                <Sparkline {...args} data={rising} fill="success" />
            </Frame>
        </div>
    ),
};
