import { useRef, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import type { PopperPlacement } from '@proton/atoms/Popper/interface';
import { allPopperPlacements } from '@proton/atoms/Popper/utils';
import { RadioGroup } from '@proton/atoms/RadioGroup/RadioGroup';
import { Spotlight } from '@proton/atoms/Spotlight/Spotlight';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';

type BorderRadius = 'xl' | 'lg' | 'md' | 'sm';

const sizeOptions = [
    { value: '2px', label: '2px' },
    { value: '8px', label: '8px' },
    { value: '14px', label: '14px' },
];

const borderRadiusOptions: { value: BorderRadius; label: string }[] = [
    { value: 'xl', label: 'xl' },
    { value: 'lg', label: 'lg' },
    { value: 'md', label: 'md (default)' },
    { value: 'sm', label: 'sm' },
];

const placementOptions = allPopperPlacements.map((placement) => ({
    value: placement,
    label: placement,
}));

const meta: Meta<typeof Spotlight> = {
    title: 'Atoms/Spotlight',
    component: Spotlight,
    args: {
        content: 'Content of the spotlight',
        show: true,
        children: <button type="button">Spotlight target</button>,
    },
    decorators: [
        (Story) => (
            <div className="py-8 flex justify-center">
                <Story />
            </div>
        ),
    ],
    argTypes: {
        onDisplayed: { action: 'displayed' },
        onClose: { action: 'closed' },
    },
    parameters: {
        docs: {
            description: {
                component:
                    'Spotlight displays a callout next to its child or an explicit anchor. The caller decides when to show it.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Spotlight>;

export const Default: Story = {
    render: (args) => {
        const [targetSize, setTargetSize] = useState(sizeOptions[1].value);
        const [placement, setPlacement] = useState<PopperPlacement>(allPopperPlacements[0]);
        const [borderRadius, setBorderRadius] = useState<BorderRadius>('md');
        const [show, setShow] = useState(true);

        const handleChangeSize = (size: string) => {
            setShow(false);
            setTargetSize(size);
            setTimeout(() => setShow(true), 100);
        };

        const handleChangePlacement = (p: PopperPlacement) => {
            setShow(false);
            setPlacement(p);
            setTimeout(() => setShow(true), 100);
        };

        const handleChangeBorderRadius = (br: BorderRadius) => {
            setShow(false);
            setBorderRadius(br);
            setTimeout(() => setShow(true), 100);
        };

        const style = {
            width: '8em',
            height: '8em',
            margin: '15em',
            padding: '1em',
            fontSize: targetSize,
        };

        return (
            <div className="p-7">
                <div className="mb-8 flex gap-4">
                    <div className="mr-8">
                        <strong className="block mb-4">Target size</strong>
                        <RadioGroup
                            name="target-size"
                            onChange={handleChangeSize}
                            value={targetSize}
                            options={sizeOptions}
                        />
                    </div>
                    <div className="mr-8">
                        <strong className="block mb-4">Placement</strong>
                        <RadioGroup
                            name="placement"
                            onChange={handleChangePlacement}
                            value={placement}
                            options={placementOptions}
                        />
                    </div>
                    <div className="mr-8">
                        <strong className="block mb-4">Border radius</strong>
                        <RadioGroup
                            name="border-radius"
                            value={borderRadius}
                            options={borderRadiusOptions}
                            onChange={handleChangeBorderRadius}
                        />
                    </div>
                </div>
                <div className="flex flex-1 items-center justify-center border">
                    <Spotlight
                        {...args}
                        show={args.show && show}
                        originalPlacement={placement}
                        borderRadius={borderRadius}
                        key={placement}
                    >
                        <div className="border rounded flex items-center justify-center" style={style}>
                            Something to put spotlight on
                        </div>
                    </Spotlight>
                </div>
            </div>
        );
    },
};

export const Discover: Story = {
    args: {
        type: 'discover',
        originalPlacement: 'bottom',
    },
};

export const New: Story = {
    args: {
        type: 'new',
        originalPlacement: 'bottom',
        size: 'large',
        footer: 'Learn more in Settings.',
        closeIcon: <IcCheckmark />,
    },
};

export const WithoutCloseButton: Story = {
    args: {
        hasClose: false,
        originalPlacement: 'bottom',
    },
};

export const SeparateAnchor: Story = {
    args: {
        originalPlacement: 'bottom',
        availablePlacements: ['bottom', 'right', 'top'],
        isAboveModal: true,
        style: { minInlineSize: '12em' },
        className: 'border-none',
        innerClassName: 'p-6',
    },
    render: (args) => {
        const anchorRef = useRef<HTMLSpanElement>(null);

        return (
            <div className="flex gap-8 items-center">
                <Spotlight {...args} anchorRef={anchorRef} />
                <span ref={anchorRef}>Separate anchor</span>
            </div>
        );
    },
};
