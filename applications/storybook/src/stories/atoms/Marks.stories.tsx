import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Marks } from '@proton/atoms/Marks/Marks';

const meta = {
    title: 'Atoms/Marks',
    component: Marks,
    tags: ['autodocs'],
    args: {
        children: 'Créer un nouveau dossier',
        chunks: [
            { start: 0, end: 5 },
            { start: 17, end: 24 },
        ],
    },
    parameters: {
        docs: {
            description: {
                component: 'Highlights text using the supplied character ranges and merges overlapping ranges.',
            },
        },
    },
} satisfies Meta<typeof Marks>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithChunks: Story = {};
export const OverlappingChunks: Story = {
    args: {
        chunks: [
            { start: 0, end: 5 },
            { start: 3, end: 8 },
        ],
    },
};
export const WithoutChunks: Story = { args: { chunks: [] } };
