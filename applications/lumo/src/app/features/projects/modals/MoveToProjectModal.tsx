import { useEffect, useRef } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import { ProjectIcon } from '../../../components/ProjectIcon/ProjectIcon';
import { useMoveConversationToProject } from '../../../hooks/useMoveConversationToProject';
import type { AttachmentId, Conversation } from '../../../types';
import { useProjects } from '../hooks/useProjects';

interface MoveToProjectModalProps extends ModalStateProps {
    conversation: Conversation;
}

export const MoveToProjectModal = ({ conversation, ...modalProps }: MoveToProjectModalProps) => {
    const projects = useProjects();
    const { moveToProject, isMoving, recovery, dismissRecovery } = useMoveConversationToProject(
        conversation.id,
        modalProps.open
    );
    const cancelRef = useRef<HTMLButtonElement>(null);
    const availableProjects = projects.filter((project) => project.id !== conversation.spaceId);
    const missingCount = recovery?.missing.length ?? 0;

    useEffect(() => {
        if (modalProps.open && recovery) {
            cancelRef.current?.focus();
        }
    }, [modalProps.open, recovery]);

    const close = () => {
        dismissRecovery();
        modalProps.onClose();
    };
    const handleSelect = (spaceId: string, name: string, confirmedMissingAttachmentIds?: AttachmentId[]) => {
        moveToProject(spaceId, name, { confirmedMissingAttachmentIds, onSuccess: modalProps.onClose });
    };

    return (
        <ModalTwo {...modalProps} onClose={close} size="small" enableCloseWhenClickOutside={!recovery}>
            <ModalTwoHeader
                title={
                    recovery
                        ? c('collider_2025:Title').t`Move without missing files?`
                        : c('collider_2025:Title').t`Move to project`
                }
            />
            <ModalTwoContent>
                {isMoving && <output className="block mb-4">{c('collider_2025:Info').t`Moving chat…`}</output>}
                {recovery ? (
                    <>
                        <p>
                            {c('collider_2025:Info').ngettext(
                                msgid`We checked this device and the server and could not find ${missingCount} file referenced by this chat.`,
                                `We checked this device and the server and could not find ${missingCount} files referenced by this chat.`,
                                missingCount
                            )}
                        </p>
                        <ul className="mb-4">
                            {recovery.missing.map(({ id, filename }) => (
                                <li key={id} className="text-break">
                                    {filename ?? c('collider_2025:Label').t`Filename unavailable`}
                                </li>
                            ))}
                        </ul>
                        <p>
                            {c('collider_2025:Info')
                                .t`If the files may still be syncing, cancel and try again later. A copy may still be on the device that created the file or in an earlier download. If you think you have a copy, find it and save it before continuing.`}
                        </p>
                        <p>
                            {c('collider_2025:Info')
                                .t`Confirming moves the chat and its available files to ${recovery.name}. Once the copy syncs, we remove the original chat.`}{' '}
                            <strong className="lumo-color-signal-danger">{c('collider_2025:Warning')
                                .t`This move cannot be undone.`}</strong>
                        </p>
                    </>
                ) : availableProjects.length === 0 ? (
                    <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{c('collider_2025:Info')
                        .t`You don't have any other projects yet.`}</p>
                ) : (
                    <ul className="unstyled m-0 flex flex-column gap-1">
                        {availableProjects.map((project) => (
                            <li key={project.id}>
                                <Button
                                    shape="ghost"
                                    fullWidth
                                    className="flex items-center gap-2 text-left"
                                    disabled={isMoving}
                                    onClick={() => handleSelect(project.id, project.name)}
                                >
                                    <ProjectIcon iconId={project.icon} size={16} className="shrink-0" />
                                    <span className="text-ellipsis">{project.name}</span>
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button ref={cancelRef} onClick={close} color="weak">
                    {isMoving ? c('collider_2025:Button').t`Close` : c('collider_2025:Button').t`Cancel`}
                </Button>
                {recovery && (
                    <Button
                        color="danger"
                        onClick={() =>
                            handleSelect(
                                recovery.spaceId,
                                recovery.name,
                                recovery.missing.map(({ id }) => id)
                            )
                        }
                    >
                        {c('collider_2025:Button').t`Confirm move`}
                    </Button>
                )}
            </ModalTwoFooter>
        </ModalTwo>
    );
};
