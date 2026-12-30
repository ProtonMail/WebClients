import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { DynamicProgress } from '@proton/atoms/DynamicProgress/DynamicProgress';

const meta: Meta<typeof DynamicProgress> = {
    title: 'Atoms/DynamicProgress',
    component: DynamicProgress,
    args: { loading: false, value: 100 },
    parameters: {
        docs: {
            description: {
                component: 'A progress bar with a status indicator and an optional live announcement.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof DynamicProgress>;

export const Loading: Story = {
    args: { id: 'loading-progress', loading: true, value: 3, max: 10, display: 'Processing 3 of 10 items' },
};
export const Success: Story = { args: { id: 'successful-progress', display: 'All items processed' } };
export const PartialSuccess: Story = {
    args: {
        id: 'partially-successful-progress',
        success: false,
        partialSuccess: true,
        display: 'Some items could not be processed',
    },
};
export const Failure: Story = {
    args: { id: 'failed-progress', success: false, display: 'No items could be processed' },
};
export const WithoutAnnouncement: Story = { args: { id: 'unannounced-progress' } };
