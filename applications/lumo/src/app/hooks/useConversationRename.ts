import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { c } from 'ttag';

import { getScrollParent } from '@proton/shared/lib/helpers/dom';

import { useLumoDispatch } from '../redux/hooks';
import { changeConversationTitle, pushConversationRequest } from '../redux/slices/core/conversations';
import type { Conversation } from '../types';
import { sendConversationEditTitleEvent } from '../util/telemetry';

export const useConversationRename = (conversation: Conversation) => {
    const dispatch = useLumoDispatch();
    const [isRenaming, setIsRenaming] = useState(false);
    const [draftTitle, setDraftTitle] = useState(conversation.title);
    const renameInputRef = useRef<HTMLInputElement>(null);

    const startRenaming = useCallback(() => {
        // Mount the field now: iOS only raises the keyboard for a focus made while the tap is being handled.
        flushSync(() => {
            setDraftTitle(conversation.title);
            setIsRenaming(true);
        });
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
    }, [conversation.title]);

    // The iOS keyboard shrinks the list only after window 'resize' has fired, so watch the list itself.
    useEffect(() => {
        const field = renameInputRef.current;
        if (!isRenaming || !field) {
            return;
        }
        const observer = new ResizeObserver(() => field.scrollIntoView({ block: 'nearest' }));
        observer.observe(getScrollParent(field));
        return () => observer.disconnect();
    }, [isRenaming]);

    const cancelRenaming = useCallback(() => {
        setDraftTitle(conversation.title);
        setIsRenaming(false);
    }, [conversation.title]);

    const commitRename = useCallback(() => {
        const nextTitle = draftTitle.trim() || c('collider_2025:Button').t`Untitled chat`;

        if (nextTitle !== conversation.title) {
            dispatch(
                changeConversationTitle({
                    id: conversation.id,
                    title: nextTitle,
                    spaceId: conversation.spaceId,
                    persist: true,
                })
            );
            dispatch(pushConversationRequest({ id: conversation.id }));
            sendConversationEditTitleEvent('sidebar');
        }

        setDraftTitle(nextTitle);
        setIsRenaming(false);
    }, [conversation.id, conversation.spaceId, conversation.title, dispatch, draftTitle]);

    const handleRenameKeyDown = useCallback(
        (event: React.KeyboardEvent<HTMLInputElement>) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                commitRename();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                cancelRenaming();
            }
        },
        [cancelRenaming, commitRename]
    );

    return {
        isRenaming,
        draftTitle,
        setDraftTitle,
        renameInputRef,
        startRenaming,
        cancelRenaming,
        commitRename,
        handleRenameKeyDown,
    };
};
