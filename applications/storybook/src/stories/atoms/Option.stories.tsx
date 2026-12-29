import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Option } from '@proton/atoms/Option/Option';

const meta: Meta<typeof Option<string>> = {
    title: 'Atoms/Option',
    component: Option<string>,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'A dropdown list item that reports its value when activated and can be selected or active.',
            },
        },
    },
    args: {
        title: 'First option',
        value: 'first',
    },
    decorators: [
        (Story) => (
            <div className="dropdown rounded" style={{ position: 'relative', maxInlineSize: '14rem' }}>
                <ul className="unstyled m-0">
                    <Story />
                </ul>
            </div>
        ),
    ],
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Selected: Story = {
    args: { selected: true },
};

export const Active: Story = {
    args: { active: true, disableFocusOnActive: true },
};

export const ActiveWithFocus: Story = {
    args: { active: true, preventScroll: true },
    tags: ['!autodocs'],
};

export const Truncated: Story = {
    args: { title: 'An option with a label that is wider than the menu', truncate: true },
};

export const Disabled: Story = {
    args: { disabled: true },
};

export const CustomContent: Story = {
    args: {
        children: <strong>Custom label</strong>,
        className: 'color-weak',
        optionWrapperClassName: 'p-1',
    },
};
