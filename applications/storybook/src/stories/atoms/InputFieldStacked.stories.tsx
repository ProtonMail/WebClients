import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { InputField } from '@proton/atoms/InputField/InputField';
import { InputFieldStacked } from '@proton/atoms/InputFieldStacked/InputFieldStacked';
import { InputFieldStackedGroup } from '@proton/atoms/InputFieldStacked/InputFieldStackedGroup';
import { TextArea } from '@proton/atoms/TextArea/TextArea';
import Option from '@proton/components/components/option/Option';
import SelectTwo from '@proton/components/components/selectTwo/SelectTwo';
import { IcAlias } from '@proton/icons/icons/IcAlias';
import { IcArrowUpAndRightBig } from '@proton/icons/icons/IcArrowUpAndRightBig';
import { IcNote } from '@proton/icons/icons/IcNote';

const meta: Meta<typeof InputFieldStacked> = {
    title: 'Atoms/Input Field Stacked',
    component: InputFieldStacked,
    parameters: {
        docs: {
            description: {
                component:
                    'A field wrapper with optional icons and suffixes. Use the group to stack fields with shared borders.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof InputFieldStacked>;

export const Default: Story = {
    render: () => (
        <InputFieldStacked icon={<IcAlias />} classname="mb-2">
            <InputField
                type="text"
                label="Title"
                inputClassName="rounded-none"
                placeholder="e.g., Amazon, eBay, Etsy"
                unstyled
            />
        </InputFieldStacked>
    ),
};

export const Bigger: Story = {
    render: () => (
        <InputFieldStacked isBigger classname="mb-2">
            <InputField
                type="text"
                label="Title"
                inputClassName="text-bold rounded-none"
                placeholder="e.g., Amazon, eBay, Etsy"
                unstyled
            />
        </InputFieldStacked>
    ),
};

export const WithErrorAndSuffix: Story = {
    render: () => (
        <InputFieldStacked hasError suffix={<span className="color-weak">.example.com</span>}>
            <InputField label="Domain prefix" unstyled error="Enter a domain prefix" />
        </InputFieldStacked>
    ),
};

export const Group: Story = {
    render: () => (
        <InputFieldStackedGroup classname="mb-4">
            <InputFieldStacked isGroupElement icon={<IcAlias />}>
                <InputField label="Your alias" type="text" unstyled inputClassName="rounded-none" value="Test" />
            </InputFieldStacked>
            <InputFieldStacked isGroupElement icon={<IcArrowUpAndRightBig />}>
                <InputField label="Forwards to" as={SelectTwo} unstyled className="rounded-none" placeholder="one">
                    <Option title="one" value="one" />
                    <Option title="two" value="two" />
                    <Option title="three" value="three" />
                </InputField>
            </InputFieldStacked>
            <InputFieldStacked isGroupElement icon={<IcNote />}>
                <InputField
                    label="Note"
                    as={TextArea}
                    autoGrow
                    unstyled
                    className="rounded-none p-0 resize-none"
                    placeholder="Textarea can autogrow."
                />
            </InputFieldStacked>
        </InputFieldStackedGroup>
    ),
};
