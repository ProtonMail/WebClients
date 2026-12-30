import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { FileNameDisplay } from '@proton/atoms/FileNameDisplay/FileNameDisplay';

const meta: Meta<typeof FileNameDisplay> = {
    title: 'Atoms/FileNameDisplay',
    args: {
        text: 'a-very-long-file-name-that-will-not-fit-in-the-available-space-quarterly-report-final-version.pdf',
    },
    component: FileNameDisplay,
    decorators: [
        (Story) => (
            <div style={{ maxWidth: '20em' }}>
                <Story />
            </div>
        ),
    ],
    parameters: {
        docs: {
            description: {
                component:
                    'Displays a file name, truncated in the middle so that the extension stays visible. The name is sanitized against text direction overrides.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof FileNameDisplay>;

export const Default: Story = {};

// `charsToDisplayEnd` is used as is only when the extension is at least that long, otherwise the end shows the extension plus 3 characters
export const LongExtension: Story = {
    args: {
        text: 'a-very-long-file-name-that-will-not-fit-in-the-available-space-quarterly-report-final.webmanifest',
        charsToDisplayEnd: 8,
    },
};

export const WithoutTooltip: Story = {
    args: {
        displayTooltip: false,
    },
};

export const WithClassName: Story = {
    args: {
        className: 'text-bold',
    },
};

export const WithTestId: Story = {
    args: {
        testId: 'file-name',
    },
};
