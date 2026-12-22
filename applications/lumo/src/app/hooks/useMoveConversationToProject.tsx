import { useCallback, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';

import { addListener } from '@reduxjs/toolkit';
import { c, msgid } from 'ttag';
import { v4 as uuidv4 } from 'uuid';

import { useNotifications } from '@proton/app-context/useNotifications';

import { useLumoDispatch } from '../redux/hooks';
import {
    type MoveConversationToSpaceFailure,
    type MoveConversationToSpaceProgress,
    moveConversationToSpaceFailure,
    moveConversationToSpaceProgress,
    moveConversationToSpaceRequest,
    moveConversationToSpaceSuccess,
} from '../redux/slices/core/conversations';
import type { AttachmentId, ConversationId, SpaceId } from '../types';
import { sendConversationMoveToProjectEvent } from '../util/telemetry';
import { useLumoNavigate } from './useLumoNavigate';

// A move that finishes quickly shouldn't flash a progress message, so it only shows up once the move is taking a while.
const PROGRESS_DELAY_MS = 1500;

const getProgressText = ({ stage, total }: MoveConversationToSpaceProgress, projectName: string) => {
    switch (stage) {
        case 'loading':
            return c('collider_2025:Info')
                .t`Checking the chat’s messages and files before moving it to ${projectName}. This can take a while on a slow connection.`;
        case 'copying':
            return total
                ? c('collider_2025:Info').ngettext(
                      msgid`Moving chat to ${projectName}: saving ${total} item…`,
                      `Moving chat to ${projectName}: saving ${total} items…`,
                      total
                  )
                : c('collider_2025:Info').t`Moving chat to ${projectName}: saving the copy…`;
        case 'finishing':
            return c('collider_2025:Info').t`Moving chat to ${projectName}: finishing up…`;
    }
};

/** What to tell the person when a move fails, by the saga's failure reason. Shared with the bulk move. */
export const getMoveFailureText = (reason: MoveConversationToSpaceFailure['reason'], projectName: string) => {
    switch (reason) {
        case 'busy':
            return c('collider_2025:Error').t`Wait for the response to finish before moving this chat.`;
        case 'limit':
            return c('collider_2025:Error').t`${projectName} has reached its limit of chats or files.`;
        case 'privacy':
            return c('collider_2025:Error').t`Chats in a private project can only be moved to another private project.`;
        case 'unavailable':
            return c('collider_2025:Error').t`Some of this chat's files aren't available yet. Try again in a moment.`;
        default:
            return c('collider_2025:Error').t`Couldn't move the chat. Please try again.`;
    }
};

type MoveOptions = {
    confirmedMissingAttachmentIds?: AttachmentId[];
    onSuccess: () => void;
};

type MoveRecovery = {
    spaceId: SpaceId;
    name: string;
    missing: NonNullable<MoveConversationToSpaceFailure['missingAttachments']>;
};
export const movingConversations = new Set<ConversationId>();
const recoveries = new Map<ConversationId, MoveRecovery>();
const subscribers = new Map<() => void, ConversationId | undefined>();

function subscribeToMoves(listener: () => void, openPickerFor?: ConversationId) {
    subscribers.set(listener, openPickerFor);
    return () => {
        subscribers.delete(listener);
    };
}

export function setConversationMoveState(id: ConversationId, state?: true | MoveRecovery) {
    if (state === true) {
        movingConversations.add(id);
    } else {
        movingConversations.delete(id);
    }

    if (state && state !== true) {
        recoveries.set(id, state);
    } else {
        recoveries.delete(id);
    }
    subscribers.forEach((_, listener) => listener());
}

export const getMissingFilesRecoveryText = () =>
    c('collider_2025:Warning')
        .t`Some files could not be found. Choose Move to project from the affected chat’s menu to continue without the missing files.`;

export const useMoveConversationToProject = (conversationId: ConversationId, isPickerOpen: boolean) => {
    const dispatch = useLumoDispatch();
    const navigate = useLumoNavigate();
    const location = useLocation();
    const { createNotification, removeNotification } = useNotifications();
    const subscribe = useCallback(
        (listener: () => void) => subscribeToMoves(listener, isPickerOpen ? conversationId : undefined),
        [conversationId, isPickerOpen]
    );
    const moveState = useSyncExternalStore(subscribe, () =>
        movingConversations.has(conversationId) ? true : recoveries.get(conversationId)
    );
    const dismissRecovery = () => {
        if (recoveries.has(conversationId)) {
            setConversationMoveState(conversationId);
        }
    };

    const moveToProject = useCallback(
        (targetSpaceId: SpaceId, projectName: string, options: MoveOptions) => {
            // Reopening the modal during a slow move must not start a second attempt.
            if (movingConversations.has(conversationId)) {
                return;
            }
            setConversationMoveState(conversationId, true);
            const attemptId = uuidv4();
            const wasActive = location.pathname.includes(conversationId);
            const startedAt = Date.now();

            // One persistent message, replaced at each stage, so a slow move doesn't look stuck.
            let latestProgress: MoveConversationToSpaceProgress | undefined;
            let shownStage: MoveConversationToSpaceProgress['stage'] | undefined;
            let progressNotificationId: number | undefined;
            const showProgress = () => {
                if (!latestProgress || latestProgress.stage === shownStage) {
                    return;
                }
                if (progressNotificationId !== undefined) {
                    removeNotification(progressNotificationId);
                }
                shownStage = latestProgress.stage;
                progressNotificationId = createNotification({
                    text: getProgressText(latestProgress, projectName),
                    type: 'info',
                    expiration: -1,
                    showCloseButton: false,
                    deduplicate: false,
                });
            };
            const progressTimer = setTimeout(showProgress, PROGRESS_DELAY_MS);
            const stopProgress = () => {
                clearTimeout(progressTimer);
                latestProgress = undefined;
                if (progressNotificationId !== undefined) {
                    removeNotification(progressNotificationId);
                    progressNotificationId = undefined;
                }
            };

            const unsubscribe = dispatch(
                addListener({
                    predicate: (action) =>
                        (moveConversationToSpaceProgress.match(action) ||
                            moveConversationToSpaceSuccess.match(action) ||
                            moveConversationToSpaceFailure.match(action)) &&
                        action.payload.attemptId === attemptId,
                    effect: (action) => {
                        if (moveConversationToSpaceProgress.match(action)) {
                            latestProgress = action.payload;
                            // Once the message is up (the move is slow), keep it current.
                            if (progressNotificationId !== undefined) {
                                showProgress();
                            }
                            return;
                        }

                        stopProgress();
                        unsubscribe();
                        const missing = moveConversationToSpaceFailure.match(action)
                            ? action.payload.missingAttachments
                            : undefined;
                        setConversationMoveState(
                            conversationId,
                            missing?.length ? { spaceId: targetSpaceId, name: projectName, missing } : undefined
                        );
                        const durationMs = Date.now() - startedAt;

                        if (moveConversationToSpaceSuccess.match(action)) {
                            options.onSuccess();
                            sendConversationMoveToProjectEvent({ result: 'success', durationMs });
                            if (action.payload.cleanupFailed) {
                                createNotification({
                                    text: c('collider_2025:Warning')
                                        .t`Chat moved to ${projectName}, but the original couldn't be fully removed. You can delete it manually.`,
                                    type: 'warning',
                                });
                            } else {
                                createNotification({
                                    text: c('collider_2025:Success').t`Chat moved to ${projectName}`,
                                });
                            }
                            if (wasActive) {
                                navigate(`/c/${action.payload.newConversationId}`);
                            }
                            return;
                        }

                        if (moveConversationToSpaceFailure.match(action)) {
                            sendConversationMoveToProjectEvent({
                                result: 'failure',
                                reason: action.payload.reason ?? 'other',
                                durationMs,
                            });
                            if (missing?.length) {
                                if (![...subscribers.values()].includes(conversationId)) {
                                    createNotification({ text: getMissingFilesRecoveryText(), type: 'warning' });
                                }
                                return;
                            }
                            const text = getMoveFailureText(action.payload.reason, projectName);
                            createNotification({ text, type: 'error' });
                        }
                    },
                })
            );

            dispatch(
                moveConversationToSpaceRequest({
                    conversationId,
                    targetSpaceId,
                    attemptId,
                    confirmedMissingAttachmentIds: options.confirmedMissingAttachmentIds,
                })
            );
        },
        [conversationId, createNotification, dispatch, location.pathname, navigate, removeNotification]
    );

    return {
        moveToProject,
        isMoving: moveState === true,
        recovery: moveState === true ? undefined : moveState,
        dismissRecovery,
    };
};
