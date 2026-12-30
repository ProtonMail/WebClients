import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { TextArea } from '@proton/atoms/TextArea/TextArea';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { useNativeComposerVisibilityApi } from '../../../components/Composer/hooks/useNativeComposerVisibilityApi';
import { useUncontrolledField } from '../../../hooks/useUncontrolledField';
import { IconPicker } from '../components/IconPicker';
import { DEFAULT_PROJECT_ICON, getIconFromProjectName } from '../constants';
import { useProjectActions } from '../hooks/useProjectActions';

import './NewProjectModal.scss';

interface NewProjectModalProps extends ModalStateProps {
    onProjectCreated?: (projectId: string) => void;
    initialName?: string;
    initialInstructions?: string;
    initialIcon?: string;
}

export const NewProjectModal = ({
    onProjectCreated,
    initialName,
    initialInstructions,
    initialIcon,
    ...modalProps
}: NewProjectModalProps) => {
    const projectName = useUncontrolledField<HTMLInputElement>(initialName || '');
    const projectInstructions = useUncontrolledField<HTMLTextAreaElement>(initialInstructions || '');
    const [selectedIcon, setSelectedIcon] = useState<string>(initialIcon || DEFAULT_PROJECT_ICON);
    const [userSelectedIcon, setUserSelectedIcon] = useState(!!initialIcon);
    const { createProject } = useProjectActions();
    useNativeComposerVisibilityApi({ hideComposer: Boolean(modalProps.open) });

    // Auto-suggest icon based on project name (only if user hasn't manually selected)
    useEffect(() => {
        if (!userSelectedIcon && projectName.value.trim()) {
            const suggestedIcon = getIconFromProjectName(projectName.value);
            setSelectedIcon(suggestedIcon);
        }
    }, [projectName.value, userSelectedIcon]);

    const handleIconSelect = (icon: string) => {
        setSelectedIcon(icon);
        setUserSelectedIcon(true);
    };

    const handleCancel = () => {
        modalProps.onClose?.();
    };

    const handleCreateProject = async () => {
        try {
            const { spaceId } = await createProject(
                projectName.getValue(),
                projectInstructions.getValue(),
                [],
                selectedIcon
            );

            // Close modal and call callback
            handleCancel();
            onProjectCreated?.(spaceId);
        } catch (error) {
            console.error('Error creating project:', error);
            // TODO: Show error notification
        }
    };

    const isCreateDisabled = !projectName.value.trim();

    return (
        <>
            <Modal {...modalProps} onClose={handleCancel} size="large" enableCloseWhenClickOutside>
                <ModalHeader
                    title={c('collider_2025:Title').t`Create new project`}
                    subline={c('collider_2025:Subline')
                        .t`Projects help you keep related chats, files, and instructions in one place. They make it easy to stay organized and reuse context across chats.`}
                />

                <ModalContent>
                    <div className="flex flex-column gap-4">
                        {/* Project name with icon picker */}
                        <InputField
                            dir="auto"
                            {...projectName.bind}
                            id="project-name"
                            placeholder={c('collider_2025:Placeholder').t`Holiday planner`}
                            autoFocus={false}
                            maxLength={100}
                            prefix={<IconPicker selectedIcon={selectedIcon} onSelectIcon={handleIconSelect} />}
                            dense
                        />

                        <div>
                            <label
                                htmlFor="project-instructions"
                                className="block mb-2 lumo-title-small lumo-color-glyph"
                            >
                                {c('collider_2025:Label').t`Project Instructions (optional)`}
                            </label>
                            <TextArea
                                dir="auto"
                                {...projectInstructions.bind}
                                id="project-instructions"
                                placeholder={c('collider_2025:Placeholder')
                                    .t`Add instructions about the tone, style, and persona you want ${LUMO_SHORT_APP_NAME} to adopt.`}
                                rows={5}
                            />
                        </div>
                    </div>
                </ModalContent>
                <ModalFooter>
                    <Button onClick={handleCancel} color="weak">
                        {c('collider_2025:Button').t`Cancel`}
                    </Button>
                    <Button onClick={handleCreateProject} color="norm" disabled={isCreateDisabled}>
                        {c('collider_2025:Button').t`Create project`}
                    </Button>
                </ModalFooter>
            </Modal>
        </>
    );
};
