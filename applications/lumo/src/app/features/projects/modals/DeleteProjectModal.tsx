import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';

import type { Project } from '../types';

import './DeleteProjectModal.scss';

interface DeleteProjectModalProps extends ModalStateProps {
    project: Project;
    onConfirmDelete: () => void;
}

export const DeleteProjectModal = ({ project, onConfirmDelete, ...modalProps }: DeleteProjectModalProps) => {
    const handleDelete = () => {
        onConfirmDelete();
        modalProps.onClose?.();
    };

    const taskName = project.name;
    const fileCount = project.fileCount ?? 0;

    return (
        <Modal {...modalProps} size="small">
            <ModalHeader title={c('collider_2025:Title').t`Delete project?`} />
            <ModalContent>
                <div className="delete-project-modal-content">
                    <p className="mb-4">
                        {
                            // translator: Warning before deleting an item. ${taskName} is the project or scheduled task name.
                            c('collider_2025:Info')
                                .t`Are you sure you want to delete "${taskName}"? This action cannot be undone.`
                        }
                    </p>
                    {project.conversationCount !== undefined && project.conversationCount > 0 && (
                        <div className="delete-project-modal-warning">
                            <p className="lumo-title-small mb-2">
                                {c('collider_2025:Warning').t`This will also permanently delete:`}
                            </p>
                            <ul className="ml-4">
                                <li>
                                    {project.conversationCount === 1
                                        ? c('collider_2025:Info').t`${project.conversationCount} conversation`
                                        : c('collider_2025:Info').t`${project.conversationCount} conversations`}
                                </li>
                                {fileCount > 0 && (
                                    <li>
                                        {c('collider_2025:Info').ngettext(
                                            msgid`${fileCount} file`,
                                            `${fileCount} files`,
                                            fileCount
                                        )}
                                    </li>
                                )}
                                <li>{c('collider_2025:Info').t`All messages and chat history`}</li>
                            </ul>
                        </div>
                    )}
                </div>
            </ModalContent>
            <ModalFooter>
                <Button onClick={modalProps.onClose}>{c('collider_2025:Action').t`Cancel`}</Button>
                <Button color="danger" onClick={handleDelete}>
                    {c('collider_2025:Action').t`Delete project`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
