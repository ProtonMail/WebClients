import { useEffect, useState } from 'react';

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

const SEATS = [8, 8, 9, 9, 9, 11, 11, 12, 12, 12, 12, 14, 14, 13, 13, 15, 15, 15, 16, 16, 18, 18, 17, 17, 19];

/** A month of allocated seats, the readings stopping five days before its end, with their running average. */
const seats = days.map((_label, index) => SEATS[index] ?? 0);
const averageSeats = days.map((_label, index) =>
    index < SEATS.length ? SEATS.slice(0, index + 1).reduce((sum, value) => sum + value, 0) / (index + 1) : null
);

const apiTokens = [
    4200, 3900, 5100, 4800, 1200, 900, 5600, 6100, 5900, 6400, 6000, 1500, 1100, 6800, 7200, 6900, 7500, 7100, 1800,
    1300, 7800, 8100, 7700, 8400, 8000, 2000, 1600, 8600, 9100, 8800,
];

/** Input and output tokens per source: each source in its own colour, its output in the lighter shade. */
const tokenUsage: ColumnSeries[] = [
    { name: 'API input', values: apiTokens, fill: 'primary' },
    { name: 'API output', values: apiTokens.map((value) => Math.round(value * 0.4)), fill: 'primary', light: true },
    { name: 'Chat input', values: apiTokens.map((value) => Math.round(value * 0.3)), fill: 'warning' },
    {
        name: 'Chat output',
        values: apiTokens.map((value) => Math.round(value * 0.15)),
        fill: 'warning',
        light: true,
    },
];

/** Uncached input, cached input and output per source: cached input striped over its source's full colour. */
const cachedTokenUsage: ColumnSeries[] = [
    { name: 'API uncached input', values: apiTokens, fill: 'primary' },
    {
        name: 'API cached input',
        values: apiTokens.map((value) => Math.round(value * 0.35)),
        fill: 'primary',
        hatched: true,
    },
    { name: 'API output', values: apiTokens.map((value) => Math.round(value * 0.4)), fill: 'primary', light: true },
    { name: 'Chat uncached input', values: apiTokens.map((value) => Math.round(value * 0.3)), fill: 'warning' },
    {
        name: 'Chat cached input',
        values: apiTokens.map((value) => Math.round(value * 0.1)),
        fill: 'warning',
        hatched: true,
    },
    {
        name: 'Chat output',
        values: apiTokens.map((value) => Math.round(value * 0.15)),
        fill: 'warning',
        light: true,
    },
];

const price = [
    182.1, 183.4, 182.9, 184.2, 185.6, 185.1, 186.8, 186.2, 187.9, 189.3, 188.7, 190.2, 191.8, 191.1, 192.6, 194.1,
    193.4, 195.2, 196.8, 196.1, 197.5, 199.2, 198.4, 200.1, 201.7, 201.2, 202.9, 204.4, 203.8, 205.6,
];

const volume = [
    52, 48, 61, 45, 70, 39, 58, 44, 66, 73, 41, 55, 80, 47, 62, 68, 43, 71, 76, 49, 57, 83, 46, 64, 79, 51, 60, 85, 53,
    72,
].map((millions) => millions * 1_000_000);

const formatDollars = (value: number) => `${value.toFixed(0)}`;

const TooltipCard = ({ title, rows }: { title: string; rows: { name: string; value: string }[] }) => (
    <div className="bg-norm border border-weak rounded-lg shadow-norm px-3 py-2 text-sm">
        <p className="m-0 mb-1 text-semibold">{title}</p>
        {rows.map(({ name, value }) => (
            <p key={name} className="m-0 color-weak">
                {name}: <span className="color-norm">{value}</span>
            </p>
        ))}
    </div>
);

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

const TEXT_SIZES = ['16px', '20px', '12px'];

/** Changes the root font size, as the user’s text size setting does, and puts it back on leaving the story. */
const TextSizeToggle = (args: VerticalBarChartProps) => {
    const [sizeIndex, setSizeIndex] = useState(0);
    const size = TEXT_SIZES[sizeIndex];

    useEffect(() => {
        if (sizeIndex === 0) {
            return;
        }
        const root = document.documentElement;
        const previous = root.style.fontSize;
        root.style.fontSize = size;

        return () => {
            root.style.fontSize = previous;
        };
    }, [sizeIndex, size]);

    return (
        <div className="flex flex-column flex-nowrap gap-3 h-full">
            <div className="shrink-0">
                <Button size="small" onClick={() => setSizeIndex((sizeIndex + 1) % TEXT_SIZES.length)}>
                    Root font size: {size}
                </Button>
            </div>
            <div className="flex-auto min-h-0">
                <VerticalBarChart {...args} />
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
        highlightFill: { control: 'select', options: ['primary', 'danger', 'warning', 'success', 'info', 'neutral'] },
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

export const WithLine: Story = {
    args: {
        series: [{ name: 'Allocated licenses', values: seats, fill: 'info' }],
        line: { name: 'Billed average', values: averageSeats, fill: 'primary', showLatestPoint: true },
        highlightOnHover: true,
        wideColumns: true,
        valueRange: { min: 0, max: 25 },
        valueTicks: [0, 5, 10, 15, 20, 25],
        wholeValues: true,
        transformXAxisValue: (label: string, index: number) => (index % 5 === 0 ? label : ''),
        transformTooltipValue: (value, kind) => (kind === 'line' ? value.toFixed(1) : String(value)),
    },
    parameters: {
        docs: {
            description: {
                story: 'A `line` drawn over the columns against the value axis, broken where its readings stop and marked at the latest one with `showLatestPoint`. `highlightOnHover` rests the columns in a tint and paints them whole while hovered, `wideColumns` lets them fill their slots, and `valueRange`, `valueTicks` and `wholeValues` pin the axis. The tooltip is told which kind of series a reading is, so the average is written to one decimal.',
            },
        },
    },
};

export const LightShades: Story = {
    args: {
        series: tokenUsage,
        transformTooltipValue: (value) => value.toLocaleString('en-US'),
    },
    parameters: {
        docs: {
            description: {
                story: '`light` draws a series in a lighter shade of its fill, pairing it with the one in the full colour: here input and output tokens of each source.',
            },
        },
    },
};

export const HatchedSeries: Story = {
    args: {
        series: cachedTokenUsage,
        wideColumns: true,
        transformTooltipValue: (value) => value.toLocaleString('en-US'),
    },
    parameters: {
        docs: {
            description: {
                story: '`hatched` cuts see-through stripes out of a series, telling it apart from another series in the same colour: here cached input, beside uncached input and the lighter output of each source.',
            },
        },
    },
};

export const ColumnsOnTheirOwnScale: Story = {
    args: {
        series: [{ name: 'Volume', values: volume, fill: 'neutral' }],
        line: { name: 'Price', values: price, fill: 'success', area: true, smooth: true },
        columnsScale: { max: Math.max(...volume) * 5 },
        highlightOnHover: true,
        wideColumns: true,
        valueRange: { min: 170, max: 210 },
        valueTicks: [170, 180, 190, 200, 210],
        transformYAxisValue: formatDollars,
        transformTooltipValue: (value, kind) =>
            kind === 'line' ? `${value.toFixed(2)}` : `${(value / 1_000_000).toFixed(0)}M`,
    },
    parameters: {
        docs: {
            description: {
                story: '`columnsScale` moves the columns onto a hidden scale of their own, so a reading in another unit, here trading volume, sits low behind a price line rather than on its axis. The line shades its `area` and curves with `smooth`; `neutral` is the fill for columns that are context rather than signal.',
            },
        },
    },
};

export const HtmlTooltip: Story = {
    args: {
        series: tokenUsage,
        renderTooltip: ({ index, label }) => (
            <TooltipCard
                title={label}
                rows={tokenUsage.map(({ name, values }) => ({
                    name,
                    value: (values[index] ?? 0).toLocaleString('en-US'),
                }))}
            />
        ),
    },
    parameters: {
        docs: {
            description: {
                story: '`renderTooltip` replaces chart.js’s canvas tooltip with markup the caller writes: the chart hands over the hovered label and places what comes back beside it, flipped left past the middle. Hover a column to see it.',
            },
        },
    },
};

export const FollowsTextSize: Story = {
    parameters: {
        docs: {
            description: {
                story: 'Every chart writes its axes and tooltip at chart.js’s 12px scaled with the root font size, so the text grows and shrinks with the user’s text size setting like the page around it. Press the button to change the root font size.',
            },
        },
    },
    render: (args) => <TextSizeToggle {...args} />,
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
