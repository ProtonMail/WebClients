import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import type { SideDrawerProps } from '@proton/components/components/sideDrawer/SideDrawer';
import { SideDrawer } from '@proton/components/components/sideDrawer/SideDrawer';

const loremIpsum =
    'Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero, blanditiis quos?';

const meta: Meta<SideDrawerProps> = {
    title: 'Components/SideDrawer',
    component: SideDrawer,
    subcomponents: {
        'SideDrawer.Header': SideDrawer.Header,
        'SideDrawer.Content': SideDrawer.Content,
        'SideDrawer.Footer': SideDrawer.Footer,
    },
    args: {
        slideFrom: 'right',
        fullWidth: false,
        fullHeight: false,
        size: 'medium',
    },
    argTypes: {
        slideFrom: {
            control: 'select',
            options: ['up', 'right', 'down', 'left'],
        },
        size: {
            control: 'select',
            options: ['xsmall', 'small', 'medium', 'large', 'xlarge'],
        },
        rounded: {
            control: 'select',
            options: ['sm', 'md', 'lg', 'xl', 'xxl', 'full'],
        },
    },
    parameters: {
        controls: { include: ['slideFrom', 'fullWidth', 'fullHeight', 'size', 'rounded'] },
        docs: {
            description: {
                component:
                    'A panel that slides in from one edge of the viewport over a backdrop: up, right (default), down or left, set with slideFrom. Compound component built on the Modal: compose SideDrawer with SideDrawer.Header, SideDrawer.Content and SideDrawer.Footer. Clicking the backdrop closes it unless closeOnBackdropClick is false; onBackdropClick is called either way. By default it takes the size of its content, centred on its edge, up to the width of its size (xsmall 360px, small 392px, medium 480px by default, large 600px, xlarge 800px); set fullWidth or fullHeight to stretch it across the viewport. Set rounded to a border radius token (sm, md, lg, xl, xxl or full) to round the corners that do not touch the edge; it is square by default.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<SideDrawerProps>;

export const Default: Story = {
    render: ({ slideFrom, fullWidth, fullHeight, size, rounded }) => {
        const [drawerProps, setOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => setOpen(true)}>Open drawer</Button>
                {render && (
                    <SideDrawer
                        {...drawerProps}
                        slideFrom={slideFrom}
                        fullWidth={fullWidth}
                        fullHeight={fullHeight}
                        size={size}
                        rounded={rounded}
                    >
                        <SideDrawer.Header title="Drawer title" />
                        <SideDrawer.Content>
                            <p className="m-0">{loremIpsum}</p>
                        </SideDrawer.Content>
                        <SideDrawer.Footer>
                            <Button color="weak" onClick={drawerProps.onClose}>
                                Cancel
                            </Button>
                            <Button color="norm">Save</Button>
                        </SideDrawer.Footer>
                    </SideDrawer>
                )}
            </div>
        );
    },
};

export const ScrollingContent: Story = {
    render: ({ slideFrom, fullWidth, fullHeight, size, rounded }) => {
        const [drawerProps, setOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => setOpen(true)}>Open drawer</Button>
                {render && (
                    <SideDrawer
                        {...drawerProps}
                        slideFrom={slideFrom}
                        fullWidth={fullWidth}
                        fullHeight={fullHeight}
                        size={size}
                        rounded={rounded}
                    >
                        <SideDrawer.Header title="Long content" />
                        <SideDrawer.Content>
                            {Array.from({ length: 20 }, (_, index) => (
                                <p key={index}>{loremIpsum}</p>
                            ))}
                        </SideDrawer.Content>
                        <SideDrawer.Footer>
                            <Button color="weak" onClick={drawerProps.onClose}>
                                Cancel
                            </Button>
                            <Button color="norm">Save</Button>
                        </SideDrawer.Footer>
                    </SideDrawer>
                )}
            </div>
        );
    },
};
