import { type ComponentProps, useEffect, useRef } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { CountdownRing, type CountdownRingHandle, DEFAULT_COUNTDOWN_RING_COLORS } from '@proton/charts/CountdownRing';

type RingProps = Omit<ComponentProps<typeof CountdownRing>, 'ref'> & {
    /** Seconds left in the period */
    remaining: number;
    /** Length of the period, in seconds */
    period: number;
};

const Ring = ({ remaining, period, ...props }: RingProps) => {
    const ref = useRef<CountdownRingHandle>(null);

    useEffect(() => {
        ref.current?.draw(remaining / period, period);
    }, [remaining, period, props.enabled, props.thickness, props.colors]);

    return <CountdownRing ref={ref} {...props} />;
};

const Labelled = ({ label, ...props }: RingProps & { label: string }) => (
    <div className="flex flex-column items-center gap-1">
        <Ring {...props} />
        <code className="text-sm color-weak">{label}</code>
    </div>
);

const meta: Meta<typeof Ring> = {
    title: 'Charts/CountdownRing',
    component: Ring,
    args: {
        enabled: true,
        remaining: 22,
        period: 30,
        thickness: 3,
    },
    argTypes: {
        remaining: { control: { type: 'range', min: 0, max: 30, step: 1 } },
        period: { control: { type: 'number', min: 1 } },
        thickness: { control: { type: 'range', min: 1, max: 8, step: 1 } },
    },
    parameters: {
        docs: {
            description: {
                component:
                    'The time left before a one-time code changes, as a ring with the seconds written inside. It is drawn through its ref rather than its props: a caller calls `draw(remaining / period, period)` on every frame, so the component holding it never re-renders. These stories wrap it in a small component that draws once with the values in the controls.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Ring>;

export const Default: Story = {
    parameters: {
        docs: { description: { story: 'Plenty of time left: the remaining part of the ring is in `filled`.' } },
    },
};

export const Thresholds: Story = {
    parameters: {
        docs: {
            description: {
                story: 'The ring turns `warning` with 10 seconds left and `danger` with 5, so a code about to change stands out.',
            },
        },
    },
    render: (args) => (
        <div className="flex gap-6">
            {[25, 10, 5, 1].map((remaining) => (
                <Labelled key={remaining} {...args} remaining={remaining} label={`${remaining}s left`} />
            ))}
        </div>
    ),
};

export const Thickness: Story = {
    parameters: {
        docs: { description: { story: '`thickness` sets the stroke width in pixels. The ring stays 36px wide.' } },
    },
    render: (args) => (
        <div className="flex gap-6">
            {[1, 3, 5].map((thickness) => (
                <Labelled key={thickness} {...args} thickness={thickness} label={`thickness ${thickness}`} />
            ))}
        </div>
    ),
};

export const Colors: Story = {
    args: {
        colors: { ...DEFAULT_COUNTDOWN_RING_COLORS, filled: '--primary', empty: '--interaction-weak' },
    },
    parameters: {
        docs: {
            description: {
                story: '`colors` takes CSS variable names, read from the page once. Authenticator swaps `filled` and `empty` for its brand colours and keeps the default warning and danger.',
            },
        },
    },
};

export const Disabled: Story = {
    args: { enabled: false },
    parameters: {
        docs: {
            description: {
                story: 'With `enabled` off there is no canvas, only the empty 36px slot, so the layout holds while a code loads.',
            },
        },
    },
    render: (args) => (
        <div className="inline-flex border border-dashed">
            <Ring {...args} />
        </div>
    ),
};

const LiveRings = ({ period, count, ...props }: Omit<RingProps, 'remaining'> & { count: number }) => {
    const refs = useRef<(CountdownRingHandle | null)[]>([]);

    useEffect(() => {
        let frame: number;

        const tick = () => {
            const remaining = period - ((Date.now() / 1000) % period);
            const [first, ...others] = refs.current;

            first?.draw(remaining / period, period);
            const canvas = first?.getCanvas();
            if (canvas) {
                others.forEach((ring) => ring?.drawFrom(Math.round(remaining), canvas));
            }

            frame = requestAnimationFrame(tick);
        };

        tick();
        return () => cancelAnimationFrame(frame);
    }, [period]);

    return (
        <div className="flex gap-4">
            {Array.from({ length: count }, (_, index) => (
                <CountdownRing
                    key={index}
                    ref={(ring) => {
                        refs.current[index] = ring;
                    }}
                    {...props}
                />
            ))}
        </div>
    );
};

export const Live: Story = {
    parameters: {
        controls: { exclude: ['remaining'] },
        docs: {
            description: {
                story: 'Ticking against the clock, as a list of codes does. Codes sharing a period draw the first ring and copy it into the others with `drawFrom`, so the list paints once per frame.',
            },
        },
    },
    render: ({ remaining: _remaining, ...args }) => <LiveRings {...args} count={3} />,
};
