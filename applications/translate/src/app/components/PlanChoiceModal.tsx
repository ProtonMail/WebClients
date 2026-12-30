import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { PlanChoiceProps } from './PlanChoice';
import { PlanChoice } from './PlanChoice';

interface Props extends PlanChoiceProps {
    open: boolean;
    onClose: () => void;
    onExit?: () => void;
    title: string;
    /** Why the plans are offered, and what they bring. One paragraph each. */
    messages: readonly string[];
}

/** A dialog that offers plans under the reason they are offered. */
export const PlanChoiceModal = ({ open, onClose, onExit, title, messages, ...choice }: Props) => (
    <Modal open={open} onClose={onClose} onExit={onExit} size={choice.onChooseFree ? 'xlarge' : 'large'}>
        <ModalHeader title={title} />
        <ModalContent className="pb-6">
            {messages.map((message) => (
                <p key={message} className="mt-0 mb-2 lumo-body-medium lumo-color-glyph-mid">
                    {message}
                </p>
            ))}
            <PlanChoice {...choice} />
        </ModalContent>
    </Modal>
);
