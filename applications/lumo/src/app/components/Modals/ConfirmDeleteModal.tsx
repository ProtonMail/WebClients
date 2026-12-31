import type { ReactNode } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { Prompt } from '@proton/atoms/Prompt/Prompt';

import { getConversationDisplayTitle } from '../../util/conversationTitle';
import { LumoIcon } from '../LumoIcon/LumoIcon';

interface Props extends ModalStateProps {
    handleDelete: () => void;
    /** Confirm deletion of every conversation (settings "Delete all"). */
    deleteAll?: boolean;
    /** Number of conversations being deleted. Used for plural messaging on bulk delete. Defaults to 1. */
    count?: number;
    conversationTitle?: string;
    loading?: boolean;
}

const ConfirmDeleteModal = ({
    handleDelete,
    deleteAll = false,
    count = 1,
    conversationTitle,
    loading,
    ...modalProps
}: Props) => {
    // "Delete all" and any multi-selection share the plural copy; a single conversation uses the singular copy.
    const isPlural = deleteAll || count > 1;

    let title: string;
    if (deleteAll) {
        title = c('Action').t`Delete all conversations?`;
    } else if (isPlural) {
        // translator: ${count} is the number of selected conversations being deleted
        title = c('Action').ngettext(msgid`Delete ${count} conversation?`, `Delete ${count} conversations?`, count);
    } else {
        title = c('Action').t`Delete conversation?`;
    }

    let message: ReactNode;
    if (deleteAll) {
        message = c('Action').t`Are you sure you want to delete all conversations?`;
    } else if (isPlural) {
        // translator: ${count} is the number of selected conversations being deleted
        message = c('Action').ngettext(
            msgid`Are you sure you want to delete this ${count} conversation?`,
            `Are you sure you want to delete these ${count} conversations?`,
            count
        );
    } else if (conversationTitle !== undefined) {
        const conversationName = (
            <strong key="conversation-name" className="text-break">
                <bdi>{getConversationDisplayTitle(conversationTitle)}</bdi>
            </strong>
        );
        // translator: ${conversationName} is the title of the chat being deleted.
        message = c('Action').jt`Are you sure you want to delete "${conversationName}"?`;
    } else {
        message = c('Action').t`Are you sure you want to delete this conversation?`;
    }

    const contentWarning = isPlural
        ? c('collider_2025:Info')
              .t`Artifacts, generated images and everything else created in these conversations will also be deleted. This can't be undone.`
        : c('collider_2025:Info')
              .t`Artifacts, generated images and everything else created in this conversation will also be deleted. This can't be undone.`;

    const deleteButtonText = deleteAll ? c('collider_2025').t`Delete all` : c('collider_2025').t`Delete`;

    return (
        <Prompt
            {...modalProps}
            title={title}
            buttons={[
                <Button color="danger" onClick={handleDelete} loading={loading}>
                    {deleteButtonText}
                </Button>,
                <Button onClick={modalProps.onClose}>{c('collider_2025:Action').t`Cancel`}</Button>,
            ]}
        >
            <p className="m-0">{message}</p>
            <div className="flex flex-row flex-nowrap items-start gap-2 mt-4 p-3 radius-8 lumo-bg-control-fill">
                <LumoIcon
                    name="TriangleExclamationPoint"
                    className="shrink-0 mt-0.5 lumo-color-signal-warning"
                    size={16}
                />
                <span className="lumo-title-small">{contentWarning}</span>
            </div>
        </Prompt>
    );
};

export default ConfirmDeleteModal;
