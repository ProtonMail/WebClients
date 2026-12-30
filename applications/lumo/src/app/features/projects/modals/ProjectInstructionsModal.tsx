import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { TextArea } from '@proton/atoms/TextArea/TextArea';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { useNativeComposerVisibilityApi } from '../../../components/Composer/hooks/useNativeComposerVisibilityApi';
import { useUncontrolledField } from '../../../hooks/useUncontrolledField';
import { useLumoDispatch } from '../../../redux/hooks';
import { addSpace, pushSpaceRequest } from '../../../redux/slices/core/spaces';
import type { Space } from '../../../types';

interface ProjectInstructionsModalProps extends ModalStateProps {
    projectId: string;
    currentInstructions?: string;
    space: Space;
}

export const ProjectInstructionsModal = ({
    projectId,
    currentInstructions,
    space,
    ...modalProps
}: ProjectInstructionsModalProps) => {
    const instructions = useUncontrolledField<HTMLTextAreaElement>(currentInstructions || '');
    const dispatch = useLumoDispatch();
    useNativeComposerVisibilityApi({ hideComposer: Boolean(modalProps.open) });

    const handleSave = () => {
        // Update the space with new instructions, preserving all other data
        const updatedSpace = {
            ...space,
            projectInstructions: instructions.getValue() || undefined,
        };

        dispatch(addSpace(updatedSpace));
        dispatch(pushSpaceRequest({ id: projectId }));
        modalProps.onClose?.();
    };

    const handleCancel = () => {
        modalProps.onClose?.();
    };

    return (
        <Modal {...modalProps} onClose={handleCancel} size="large">
            <ModalHeader title={c('collider_2025:Title').t`Edit Instructions`} />
            <ModalContent>
                <TextArea
                    dir="auto"
                    {...instructions.bind}
                    id="project-instructions"
                    placeholder={c('collider_2025:Placeholder')
                        .t`Add instructions about the tone, style, and persona you want ${LUMO_SHORT_APP_NAME} to adopt. These instructions will apply to all chats in this project.`}
                    rows={10}
                    autoFocus
                />
            </ModalContent>
            <ModalFooter>
                <Button onClick={handleCancel} color="weak">
                    {c('collider_2025:Button').t`Cancel`}
                </Button>
                <Button onClick={handleSave} color="norm">
                    {c('collider_2025:Button').t`Save`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
