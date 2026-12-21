import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Meter } from '@proton/atoms/Meter/Meter';

const meta: Meta<typeof Meter> = {
    title: 'Atoms/Meter',
    args: {
        min: 0,
        low: 50,
        high: 80,
        max: 100,
        optimum: 0,
        value: 50,
        label: 'Storage used',
    },
    component: Meter,
    parameters: {
        docs: {
            description: {
                component:
                    "A meter component that visually represents a scalar value within a known range. Supports thin variant and squared style. Every meter needs a name for screen readers, which announce it with its value: a `label`, `aria-label` or `aria-labelledby`, unless it's `aria-hidden` because the value is shown as text next to it.",
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Meter>;

export const Default: Story = {};

export const DifferentValues: Story = {
    render: () => (
        <>
            <Meter className="my-4" value={20} label="Mail storage used" />
            <Meter className="my-4" value={75} label="Drive storage used" />
            <Meter className="my-4" value={100} label="Pass storage used" />
        </>
    ),
};

export const Thin: Story = {
    args: {
        thin: true,
        value: 40,
    },
};

export const Squared: Story = {
    args: {
        squared: true,
        value: 60,
    },
};

export const ThinAndSquared: Story = {
    args: {
        thin: true,
        squared: true,
    },
};

export const CustomRange: Story = {
    args: {
        min: 10,
        max: 200,
        value: 50,
    },
};

export const WithLabel: Story = {
    args: {
        label: 'Your current storage: 50 GB / 100 GB',
        value: 50,
    },
};
