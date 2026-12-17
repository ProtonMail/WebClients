import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { StepDot } from '@proton/atoms/StepDot/StepDot';
import { StepDots } from '@proton/atoms/StepDots/StepDots';

const meta: Meta<typeof StepDots> = {
    title: 'Atoms/StepDots',
    component: StepDots,
    parameters: {
        docs: {
            description: {
                component:
                    'A row of dots used to show and change the current panel of a carousel or onboarding. Compose `StepDots` with one `StepDot` per panel and mark the current one with `active`.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof StepDots>;

const dots = (activeIndex: number, interactive: boolean) =>
    [0, 1, 2, 3].map((index) => (
        <StepDot
            key={index}
            index={index + 1}
            active={index === activeIndex}
            onClick={interactive ? () => {} : undefined}
        />
    ));

export const Default: Story = {
    render: () => <StepDots>{dots(0, true)}</StepDots>,
};

export const MiddleStepActive: Story = {
    render: () => <StepDots>{dots(2, true)}</StepDots>,
};

export const NonInteractive: Story = {
    render: () => <StepDots>{dots(1, false)}</StepDots>,
};

export const CustomClassNames: Story = {
    render: () => (
        <StepDots className="text-center" ulClassName="mt-4 mb-0">
            {dots(1, true)}
        </StepDots>
    ),
};
