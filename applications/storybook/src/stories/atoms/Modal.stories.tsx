import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { Checkbox } from '@proton/atoms/Checkbox/Checkbox';
import { Form } from '@proton/atoms/Form/Form';
import { InputField } from '@proton/atoms/InputField/InputField';
import { BasicModal } from '@proton/atoms/Modal/BasicModal';
import type { ModalProps, ModalSize } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { ModalStackProvider } from '@proton/atoms/Modal/ModalStackProvider';
import { useModalState, useModalStateObject } from '@proton/atoms/Modal/useModalState';
import { Prompt } from '@proton/atoms/Prompt/Prompt';
import { RadioGroup } from '@proton/atoms/RadioGroup/RadioGroup';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { IcArrowsRotate } from '@proton/icons/icons/IcArrowsRotate';
import { IcQuestionCircle } from '@proton/icons/icons/IcQuestionCircle';

const loremIpsum =
    'Lorem ipsum dolor sit amet consectetur adipisicing elit. Praesentium unde, blanditiis rem accusamus obcaecati enim amet, voluptatibus nemo facilis illum aut itaque in? Deleniti iure amet qui vero, blanditiis quos?';

const meta: Meta<typeof Modal> = {
    title: 'Atoms/Modal',
    component: Modal,
    subcomponents: {
        ModalHeader: ModalHeader as any,
        ModalContent: ModalContent as any,
        ModalFooter: ModalFooter as any,
        Prompt: Prompt as any,
        BasicModal: BasicModal as any,
    },
    parameters: {
        docs: {
            description: {
                component:
                    'Use Modal with ModalHeader, ModalContent, and ModalFooter. Use ModalStackProvider to share a backdrop and stack dialogs without the Components modal host.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Modal>;

export const Default: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open modal</Button>
                {render && (
                    <Modal {...modalProps}>
                        <ModalHeader title="Example Modal" />
                        <ModalContent>
                            <p>{loremIpsum}</p>
                        </ModalContent>
                        <ModalFooter>
                            <Button>Secondary action</Button>
                            <Button color="norm">Primary action</Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

export const StandaloneStack: Story = {
    parameters: { standaloneModalStack: true },
    render: () => {
        const first = useModalStateObject();
        const second = useModalStateObject();

        return (
            <ModalStackProvider>
                <Button onClick={() => first.openModal(true)}>Open first dialog</Button>
                {first.render && (
                    <Modal {...first.modalProps}>
                        <ModalHeader title="First dialog" />
                        <ModalContent>
                            <Button onClick={() => second.openModal(true)}>Open second dialog</Button>
                        </ModalContent>
                    </Modal>
                )}
                {second.render && (
                    <Modal {...second.modalProps} enableCloseWhenClickOutside>
                        <ModalHeader title="Second dialog" />
                        <ModalContent>Press Escape or click outside to return to the first dialog.</ModalContent>
                    </Modal>
                )}
            </ModalStackProvider>
        );
    },
};

export const Sizes: Story = {
    render: () => {
        const [size, setSize] = useState<ModalSize>('medium');
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open size modal</Button>
                {render && (
                    <Modal size={size} {...modalProps}>
                        <ModalHeader title="Size" />
                        <ModalContent>
                            <p>{loremIpsum}</p>
                            <div className="mr-8">
                                <strong className="block mb-4">Size</strong>
                                <RadioGroup
                                    name="selected-size"
                                    onChange={setSize}
                                    value={size}
                                    options={(['xsmall', 'small', 'medium', 'large', 'xlarge', 'full'] as const).map(
                                        (s) => ({ value: s, label: s })
                                    )}
                                />
                            </div>
                        </ModalContent>
                        <ModalFooter>
                            <Button>Secondary action</Button>
                            <Button color="norm">Primary action</Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

const WrappedFormModal = (props: ModalProps) => {
    const [name, setName] = useState('');
    return (
        <Modal {...props}>
            <ModalHeader title="Title in ModalHeader" subline="Subline in ModalHeader" />
            <ModalContent>
                <p>I will lose any local state of mine after closing.</p>
                <InputField value={name} label="Name" placeholder="e.g. John Fitzgerald..." onValue={setName} />
            </ModalContent>
            <ModalFooter>
                <Button>Secondary action</Button>
                <Button color="norm">Primary action</Button>
            </ModalFooter>
        </Modal>
    );
};

export const UsingUseModalState: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open modal with useModalState</Button>
                {render && <WrappedFormModal {...modalProps} />}
            </div>
        );
    },
};

export const UsingModalStateObject: Story = {
    render: () => {
        const modal = useModalStateObject();

        return (
            <div className="text-center">
                <Button onClick={() => modal.openModal(true)}>Open modal</Button>
                {modal.render && (
                    <Modal {...modal.modalProps}>
                        <ModalHeader title="Example Modal" />
                        <ModalContent>
                            <p>{loremIpsum}</p>
                        </ModalContent>
                        <ModalFooter>
                            <Button>Secondary action</Button>
                            <Button color="norm">Primary action</Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

export const WithHeaderSubline: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open modal with header extras</Button>
                {render && (
                    <Modal {...modalProps}>
                        <ModalHeader title="Title in ModalHeader" subline="Subline in ModalHeader" />
                        <ModalContent>
                            <p className="m-0">{loremIpsum}</p>
                        </ModalContent>
                        <ModalFooter>
                            <Button>Secondary action</Button>
                            <Button color="norm">Primary action</Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

export const WithHeaderActions: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open actions modal</Button>
                {render && (
                    <Modal {...modalProps}>
                        <ModalHeader
                            actions={[
                                <Tooltip title="Get help" key="help">
                                    <Button icon shape="ghost">
                                        <IcQuestionCircle />
                                    </Button>
                                </Tooltip>,
                                <Tooltip title="Refresh" key="refresh">
                                    <Button icon shape="ghost">
                                        <IcArrowsRotate />
                                    </Button>
                                </Tooltip>,
                            ]}
                        />
                        <ModalContent>
                            <p className="m-0">{loremIpsum}</p>
                        </ModalContent>
                        <ModalFooter>
                            <Button>Secondary action</Button>
                            <Button color="norm">Primary action</Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

export const ScrollableContent: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open modal with a lot of content</Button>
                {render && (
                    <Modal {...modalProps}>
                        <ModalHeader title="Title in header" />
                        <ModalContent>
                            {Array.from({ length: 10 }, (_, i) => (
                                <p key={i}>{loremIpsum}</p>
                            ))}
                        </ModalContent>
                        <ModalFooter>
                            <Button>Secondary action</Button>
                            <Button color="norm">Primary action</Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

export const WithFormRoot: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();
        const [value, setValue] = useState('');

        const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            window.alert(`Form submitted, value: ${value}.`);
        };

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open modal with form root</Button>
                {render && (
                    <Modal {...modalProps} as={Form} onSubmit={handleSubmit}>
                        <ModalHeader title="Form Modal" />
                        <ModalContent>
                            <p>{loremIpsum}</p>
                            <div className="mt-4">
                                <InputField
                                    label="Name"
                                    value={value}
                                    onValue={setValue}
                                    placeholder="e.g. John Fitzgerald"
                                />
                            </div>
                        </ModalContent>
                        <ModalFooter>
                            <Button onClick={() => modalProps.onClose()}>Cancel</Button>
                            <Button type="submit" color="norm">
                                Submit
                            </Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

export const FullscreenOnMobile: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open full screen on mobile modal</Button>
                {render && (
                    <Modal fullscreenOnMobile {...modalProps}>
                        <ModalHeader />
                        <ModalContent>
                            <p>
                                If I&apos;m not full screen you&apos;ll have to make your screen&apos;s width smaller.
                            </p>
                            <p>{loremIpsum}</p>
                        </ModalContent>
                        <ModalFooter>
                            <Button>Secondary action</Button>
                            <Button color="norm">Primary action</Button>
                        </ModalFooter>
                    </Modal>
                )}
            </div>
        );
    },
};

export const PromptBasic: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open Prompt</Button>
                {render && (
                    <Prompt
                        title="Title"
                        subline="Subline"
                        buttons={[
                            <Button color="danger" key="continue">
                                Continue
                            </Button>,
                            <Button onClick={() => modalProps.onClose()} key="cancel">
                                Cancel
                            </Button>,
                        ]}
                        actions={[<Checkbox key="accept">Accept me</Checkbox>]}
                        {...modalProps}
                    >
                        <p>{loremIpsum}</p>
                    </Prompt>
                )}
            </div>
        );
    },
};

export const PromptSingleButton: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open Prompt with one button</Button>
                {render && (
                    <Prompt
                        title="Title"
                        subline="Subline"
                        buttons={<Button onClick={() => modalProps.onClose()}>I understand</Button>}
                        {...modalProps}
                    >
                        <p>{loremIpsum}</p>
                    </Prompt>
                )}
            </div>
        );
    },
};

export const PromptWithFootnote: Story = {
    render: () => {
        const [modalProps, handleSetOpen, render] = useModalState();

        return (
            <div className="text-center">
                <Button onClick={() => handleSetOpen(true)}>Open Prompt with footnote</Button>
                {render && (
                    <Prompt
                        title="Title"
                        subline="Subline"
                        buttons={[
                            <Button color="danger" key="continue">
                                Continue
                            </Button>,
                            <Button onClick={() => modalProps.onClose()} key="cancel">
                                Cancel
                            </Button>,
                        ]}
                        actions={[<Checkbox key="accept">Accept me</Checkbox>]}
                        footnote="This is a footnote"
                        {...modalProps}
                    >
                        <p>{loremIpsum}</p>
                    </Prompt>
                )}
            </div>
        );
    },
};

export const BasicModalExample: Story = {
    render: () => {
        const [open, setOpen] = useState(false);

        return (
            <div className="text-center">
                <Button onClick={() => setOpen(true)}>Open Basic Modal</Button>
                <BasicModal
                    title="Title"
                    isOpen={open}
                    onClose={() => setOpen(false)}
                    footer={
                        <>
                            <Button onClick={() => setOpen(false)}>I understand</Button>
                            <Button color="norm" onClick={() => setOpen(false)}>
                                I do not understand
                            </Button>
                        </>
                    }
                >
                    <p>{loremIpsum}</p>
                </BasicModal>
            </div>
        );
    },
};
