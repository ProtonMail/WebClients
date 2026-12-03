import type { PropsWithChildren } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import type { ColumnDataPoint, FillColor } from '@proton/charts/ColumnChart';
import { ColumnChart } from '@proton/charts/ColumnChart';

const FILLS: FillColor[] = ['primary', 'success', 'warning', 'danger', 'info'];

const week: ColumnDataPoint[] = [
    { label: 'Mon', value: 12 },
    { label: 'Tue', value: 18 },
    { label: 'Wed', value: 15 },
    { label: 'Thu', value: 22 },
    { label: 'Fri', value: 19 },
    { label: 'Sat', value: 7 },
    { label: 'Sun', value: 5 },
];

const SEATS = [8, 8, 9, 9, 9, 11, 11, 12, 12, 12, 12, 14, 14, 13, 13, 15, 15, 15, 16, 16, 18, 18, 17, 17, 19];
const DAYS_IN_MONTH = 30;

/** A month of allocated seats with their running average, the readings stopping five days before its end. */
const month: ColumnDataPoint[] = Array.from({ length: DAYS_IN_MONTH }, (_, index) => {
    const seats = SEATS[index];
    const recorded = SEATS.slice(0, index + 1);

    return {
        label: `Jan ${index + 1}`,
        value: seats ?? 0,
        line: seats === undefined ? null : recorded.reduce((sum, value) => sum + value, 0) / recorded.length,
    };
});

const withMissedReadings: ColumnDataPoint[] = week.map((day, index) =>
    index === 2 || index === 3 ? { ...day, value: null } : day
);

const labelEveryFifth = (label: string, index: number) => (index % 5 === 0 ? label : '');

/** A column chart takes its height from the box around it. */
const Frame = ({ children, height = '14rem' }: PropsWithChildren<{ height?: string }>) => (
    <div className="h-custom w-full" style={{ '--h-custom': height }}>
        {children}
    </div>
);

const meta: Meta<typeof ColumnChart> = {
    title: 'Charts/ColumnChart',
    component: ColumnChart,
    args: {
        data: week,
    },
    argTypes: {
        fill: { control: 'select', options: FILLS },
        lineFill: { control: 'select', options: FILLS },
    },
    parameters: {
        docs: {
            description: {
                component:
                    'Vertical columns, one per label, with an optional line drawn over them. A column is a tint of its `fill` at rest and takes the full colour while hovered. It fills the box it is given, so size the container, and name the series with `columnsName` and `lineName` for the tooltip.',
            },
        },
    },
    tags: ['autodocs'],
    render: (args) => (
        <Frame>
            <ColumnChart {...args} />
        </Frame>
    ),
};

export default meta;

type Story = StoryObj<typeof ColumnChart>;

export const Default: Story = {
    parameters: {
        docs: { description: { story: 'Columns on their own, in primary, against the value axis chart.js picks.' } },
    },
};

export const WithLine: Story = {
    args: {
        data: month,
        fill: 'info',
        lineFill: 'primary',
        columnsName: 'Allocated licenses',
        lineName: 'Billed average',
        showLatestPoint: true,
        wholeValues: true,
        transformXAxisValue: labelEveryFifth,
        transformTooltipValue: (value, series) => (series === 'line' ? value.toFixed(1) : String(value)),
    },
    parameters: {
        docs: {
            description: {
                story: 'A line reading over the columns, as Settings draws licenses against their billed average. The line breaks where it has no reading, `showLatestPoint` marks where it stops, and `transformXAxisValue` writes every fifth label.',
            },
        },
    },
};

export const PinnedAxis: Story = {
    args: {
        data: week,
        valueRange: { min: 0, max: 30 },
        valueTicks: [0, 10, 20, 30],
        wholeValues: true,
        transformYAxisValue: (value) => `${value}h`,
    },
    parameters: {
        docs: {
            description: {
                story: '`valueRange` and `valueTicks` pin the value axis and rule a guide at each tick, so charts side by side read on the same scale.',
            },
        },
    },
};

export const Fills: Story = {
    parameters: {
        docs: { description: { story: 'Every `fill`, each resolved against the active theme.' } },
    },
    render: (args) => (
        <div className="flex gap-4">
            {FILLS.map((fill) => (
                <div key={fill} className="flex flex-column flex-1 gap-1">
                    <Frame height="8rem">
                        <ColumnChart {...args} fill={fill} />
                    </Frame>
                    <code className="text-sm color-weak">{fill}</code>
                </div>
            ))}
        </div>
    ),
};

export const MissedReadings: Story = {
    args: { data: withMissedReadings },
    parameters: {
        docs: {
            description: {
                story: 'A missed reading is `null` and leaves its slot empty, rather than drawing a column of zero.',
            },
        },
    },
};
