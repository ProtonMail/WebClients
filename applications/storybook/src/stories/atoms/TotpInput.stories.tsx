import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { Input } from '@proton/atoms/Input/Input';
import { Toggle } from '@proton/atoms/Toggle/Toggle';
import { TotpInput } from '@proton/atoms/TotpInput/TotpInput';

const meta: Meta<typeof TotpInput> = {
    title: 'Atoms/TotpInput',
    component: TotpInput,
    parameters: {
        docs: {
            description: {
                component:
                    'A one-time code input with individual character cells. Supports numeric and alphabetic types, configurable length, center divider, and auto-focus.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof TotpInput>;

export const Default: Story = {
    args: { length: 6, type: 'number' },
    render: (
        { length, type, inputType, disableChange, autoFocus, autoComplete, error, centerDivider },
        { viewMode }
    ) => {
        const [value, setValue] = useState('');

        return (
            <TotpInput
                value={value}
                length={length}
                onValue={setValue}
                type={type}
                inputType={inputType}
                disableChange={disableChange}
                // Focusing an inline example scrolls the entire docs page.
                autoFocus={viewMode === 'story' && autoFocus}
                autoComplete={autoComplete}
                error={error}
                centerDivider={centerDivider}
            />
        );
    },
};

export const WithAutofill: Story = {
    ...Default,
    args: { ...Default.args, autoComplete: 'one-time-code', autoFocus: true },
};

export const WithError: Story = {
    ...Default,
    args: { ...Default.args, error: true },
};

export const Masked: Story = {
    ...Default,
    args: { ...Default.args, inputType: 'password', centerDivider: false },
};

export const WithoutKeyboardChanges: Story = {
    ...Default,
    args: { ...Default.args, disableChange: true },
};

export const DynamicLength: Story = {
    render: () => {
        const [value, setValue] = useState('1a2b');
        const [centerDivider, setCenterDivider] = useState(true);
        const [length, setLength] = useState(4);

        return (
            <div>
                <div className="mb-4 flex items-center gap-4">
                    <label htmlFor="length" className="text-sm">
                        Change length
                    </label>
                    <Input
                        id="length"
                        type="number"
                        min={1}
                        value={length}
                        onValue={(value) => setLength(Number(value))}
                    />
                </div>
                <div className="mb-4">
                    <div className="flex justify-center">
                        <div className="w-2/3">
                            <TotpInput
                                value={value}
                                length={length}
                                onValue={setValue}
                                type="alphabet"
                                centerDivider={centerDivider}
                            />
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-4">
                    <Toggle
                        id="center-divider"
                        checked={centerDivider}
                        onChange={(e) => setCenterDivider(e.target.checked)}
                    />
                    <label htmlFor="center-divider" className="flex-1 text-sm">
                        Enable center divider
                    </label>
                </div>
            </div>
        );
    },
};

export const SwitchableType: Story = {
    render: () => {
        const [value, setValue] = useState('');
        const [type, setType] = useState<'number' | 'alphabet'>('alphabet');

        return (
            <>
                <TotpInput value={value} length={type === 'alphabet' ? 8 : 6} onValue={setValue} type={type} />
                <InlineLinkButton className="mt-4" onClick={() => setType(type === 'alphabet' ? 'number' : 'alphabet')}>
                    {type === 'alphabet' ? 'Use type `number`' : 'Use type `alphabet`'}
                </InlineLinkButton>
            </>
        );
    },
};
