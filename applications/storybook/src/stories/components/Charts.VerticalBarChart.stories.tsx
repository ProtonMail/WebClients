import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { VerticalBarChart } from '@proton/charts/VerticalBarChart';
import type { ColumnSeries, VerticalBarChartProps } from '@proton/charts/VerticalBarChart.types';

const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 10, 3 + index));
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
});

const received = [
    2900, 3100, 2700, 1200, 1100, 3300, 3000, 3200, 2800, 3400, 1000, 900, 3100, 3300, 3000, 3500, 2900, 1300, 1000,
    3200, 3400, 3100, 2800, 3000, 1100, 1200, 3300, 3100, 3600, 3000,
];

const sent = [
    600, 650, 580, 200, 180, 700, 640, 690, 610, 720, 170, 160, 650, 700, 630, 750, 620, 210, 190, 680, 720, 660, 600,
    640, 180, 200, 700, 670, 9200, 640,
];

const mailVolume: ColumnSeries[] = [
    { name: 'Received', values: received, fill: 'info' },
    { name: 'Sent', values: sent, fill: 'primary' },
];

const SPIKE = sent.indexOf(Math.max(...sent));

const everySeventhDay = (label: string, index: number) => (index % 7 === 0 ? label : '');

const formatEmails = (value: number) => `${value.toLocaleString('en-US')} emails`;

const LoadingToggle = (args: VerticalBarChartProps) => {
    const [hasArrived, setHasArrived] = useState(false);

    return (
        <div className="flex flex-column flex-nowrap gap-3 h-full">
            <div className="shrink-0">
                <Button size="small" onClick={() => setHasArrived(!hasArrived)}>
                    {hasArrived ? 'Load again' : 'Data has arrived'}
                </Button>
            </div>
            <div className="flex-auto min-h-0">
                <VerticalBarChart {...args} mode={hasArrived ? 'view' : 'load'} />
            </div>
        </div>
    );
};

const FRAME = { height: '16rem', maxWidth: '44rem' };

const meta: Meta<typeof VerticalBarChart> = {
    title: 'Charts/VerticalBarChart',
    args: {
        labels: days,
        series: mailVolume,
        transformXAxisValue: everySeventhDay,
        transformTooltipValue: formatEmails,
    },
    argTypes: {
        highlightFill: { control: 'select', options: ['primary', 'danger', 'warning', 'success', 'info'] },
    },
    component: VerticalBarChart,
    decorators: [
        (Story) => (
            <div
                className="h-custom max-w-custom"
                style={{ '--h-custom': FRAME.height, '--max-w-custom': FRAME.maxWidth }}
            >
                <Story />
            </div>
        ),
    ],
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof VerticalBarChart>;

export const Default: Story = {
    parameters: {
        docs: {
            description: {
                story: 'One column per day, the series stacked from the bottom up in the order given: received mail under sent mail. The tooltip names the series of every reading in the column.',
            },
        },
    },
};

export const HighlightedColumn: Story = {
    args: {
        highlightedIndexes: [SPIKE],
    },
    parameters: {
        docs: {
            description: {
                story: 'A column the card calls out, here an unusual day of sent mail, is drawn whole in `highlightFill` (warning by default), every series alike, so the eye lands on the day before it reads the split.',
            },
        },
    },
};

export const HighlightInAnotherColour: Story = {
    args: {
        highlightedIndexes: [SPIKE],
        highlightFill: 'danger',
    },
    parameters: {
        docs: {
            description: {
                story: 'The same call-out in danger, for a card whose outlier is a fault rather than something to look at.',
            },
        },
    },
};

export const SingleSeries: Story = {
    args: {
        series: [{ name: 'Received', values: received, fill: 'info' }],
    },
    parameters: {
        docs: {
            description: {
                story: 'With one series the columns stand alone: nothing is stacked.',
            },
        },
    },
};

export const Empty: Story = {
    args: {
        labels: [],
        series: [],
    },
    parameters: {
        docs: {
            description: {
                story: 'No columns: the plot is left empty rather than drawing a placeholder.',
            },
        },
    },
};

export const Loading: Story = {
    args: {
        mode: 'load',
    },
    parameters: {
        docs: {
            description: {
                story: 'Placeholder columns in the border colour under a shimmer, with no labels and no tooltip, holding the plot where the readings will land.',
            },
        },
    },
    render: (args) => <LoadingToggle {...args} />,
};
