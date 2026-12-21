import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Mark } from '@proton/atoms/Mark/Mark';

const meta = {
    title: 'Atoms/Mark',
    component: Mark,
    tags: ['autodocs'],
    args: {
        children: 'Créer un nouveau dossier',
        value: 'creer',
    },
    parameters: {
        docs: {
            description: {
                component: 'Highlights matching text without regard to case or accents.',
            },
        },
    },
} satisfies Meta<typeof Mark>;

export default meta;

type Story = StoryObj<typeof meta>;

export const MatchingText: Story = {};
export const NoMatch: Story = { args: { value: 'archive' } };
export const WithoutSearch: Story = { args: { value: undefined } };
export const NonTextChildren: Story = { args: { children: <strong>Créer un nouveau dossier</strong> } };
