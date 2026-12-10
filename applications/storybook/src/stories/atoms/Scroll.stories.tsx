import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Scroll } from '@proton/atoms/Scroll/Scroll';

const meta: Meta<typeof Scroll> = {
    title: 'Atoms/Scroll',
    args: {
        children: (
            <div className="px-4 text-justify">
                <p style={{ maxWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
                <p style={{ maxWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
                <p style={{ maxWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
                <p style={{ maxWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
            </div>
        ),
        className: 'border',
        horizontal: false,
        scrollLabel: 'Example text',
        style: { height: 160 },
    },

    component: Scroll,
    parameters: {
        docs: {
            description: {
                component:
                    'The `Scroll` component is a utility component which makes an area scrollable should its content overflow the maximum dimensions of its parent. It also adds some styling in the form of shadows to indicate to the user that an area is scrollable/has off-screen parts. While its content overflows, the area is focusable so it can be scrolled with the keyboard: give it a `scrollLabel` so screen readers announce what it is.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Scroll>;

export const Default: Story = {};

/** Without a label the area is still focusable while it overflows, and is a group. */
export const WithoutLabel: Story = {
    args: {
        scrollLabel: undefined,
    },
};

export const Horizontal: Story = {
    args: {
        children: (
            <div className="p-4 flex flex-nowrap">
                <p className="pr-7" style={{ minWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
                <p className="pr-7" style={{ minWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
                <p className="pr-7" style={{ minWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
                <p style={{ minWidth: 400 }}>
                    Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus
                    obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero,
                    blanditiis quos?
                </p>
            </div>
        ),
        horizontal: true,
    },
};
