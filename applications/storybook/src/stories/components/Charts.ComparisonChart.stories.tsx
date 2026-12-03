import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { ComparisonChart } from '@proton/charts/ComparisonChart';
import type { ComparisonSeries } from '@proton/charts/ComparisonChart.types';
import { fillColorVariable, seriesFill } from '@proton/charts/palette';

const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 10, 3 + index));
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
});

/** Closing prices, turned into the change since the first day so stocks of any price compare on one axis. */
const closes: Record<string, number[]> = {
    AAPL: [
        182, 183, 181, 184, 186, 185, 187, 186, 188, 190, 189, 191, 193, 192, 194, 196, 195, 197, 199, 198, 200, 202,
        201, 203, 205, 204, 206, 208, 207, 209,
    ],
    MSFT: [
        410, 412, 409, 405, 407, 403, 400, 404, 401, 398, 402, 399, 396, 400, 397, 401, 404, 402, 406, 409, 407, 411,
        414, 412, 416, 419, 417, 421, 424, 422,
    ],
    NVDA: [
        120, 118, 121, 117, 115, 118, 114, 112, 116, 113, 110, 114, 111, 109, 112, 108, 111, 113, 110, 114, 117, 115,
        119, 122, 120, 124, 127, 125, 129, 132,
    ],
};

const toChange = (values: number[]) => values.map((value) => ((value - values[0]) / values[0]) * 100);

const stocks: ComparisonSeries[] = Object.entries(closes).map(([name, values]) => ({ name, values: toChange(values) }));

const formatChange = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;

const everySeventhDay = (label: string, index: number) => (index % 7 === 0 ? label : '');

const FRAME = { height: '16rem', maxWidth: '44rem' };

const meta: Meta<typeof ComparisonChart> = {
    title: 'Charts/ComparisonChart',
    args: {
        labels: days,
        series: stocks,
        baseline: 0,
        smooth: true,
        transformXAxisValue: everySeventhDay,
        transformYAxisValue: formatChange,
        transformTooltipValue: formatChange,
    },
    component: ComparisonChart,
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
    parameters: {
        docs: {
            description: {
                component:
                    'Several lines on one value axis, read against each other and an optional `baseline`. A series without a `fill` takes the series palette’s colour for its position, so lines next to each other differ. It fills the box it is given, so size the container.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof ComparisonChart>;

export const Default: Story = {
    parameters: {
        docs: {
            description: {
                story: 'Three stocks as their change since the first day, curved with `smooth`, against a solid baseline at zero.',
            },
        },
    },
};

export const WithLegend: Story = {
    parameters: {
        docs: {
            description: {
                story: 'A legend drawn in markup beside the chart matches its lines in every theme: `seriesFill` gives the same `FillColor` the chart picked for each position, and `fillColorVariable` names the CSS variable it resolves to.',
            },
        },
    },
    render: (args) => (
        <div className="h-full flex flex-column flex-nowrap gap-2">
            <ul className="unstyled m-0 shrink-0 flex gap-4 text-sm">
                {stocks.map(({ name }, index) => (
                    <li key={name} className="flex items-center gap-1.5">
                        <span
                            className="rounded-sm w-custom h-custom"
                            style={{
                                '--w-custom': '0.625rem',
                                '--h-custom': '0.625rem',
                                backgroundColor: fillColorVariable(seriesFill(index)),
                            }}
                        />
                        {name}
                    </li>
                ))}
            </ul>
            <div className="flex-auto min-h-0">
                <ComparisonChart {...args} />
            </div>
        </div>
    ),
};

export const OwnColours: Story = {
    args: {
        series: [
            { ...stocks[0], fill: 'info' },
            { ...stocks[1], fill: 'warning' },
        ],
        smooth: false,
        baseline: undefined,
    },
    parameters: {
        docs: {
            description: {
                story: 'A series that means something names its own `fill`. Straight between readings, and with no baseline.',
            },
        },
    },
};

export const HtmlTooltip: Story = {
    args: {
        renderTooltip: ({ index, label }) => (
            <div className="bg-norm border border-weak rounded-lg shadow-norm px-3 py-2 text-sm">
                <p className="m-0 mb-1 text-semibold">{label}</p>
                {stocks.map(({ name, values }) => (
                    <p key={name} className="m-0 color-weak">
                        {name}: <span className="color-norm">{formatChange(values[index] ?? 0)}</span>
                    </p>
                ))}
            </div>
        ),
    },
    parameters: {
        docs: {
            description: {
                story: '`renderTooltip` replaces chart.js’s canvas tooltip with markup the caller writes, placed beside the hovered reading. Hover the chart to see it.',
            },
        },
    },
};
