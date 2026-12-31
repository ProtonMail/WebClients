import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InputField } from '@proton/atoms/InputField/InputField';

import { ScheduleBreadcrumbs } from '../../../features/schedules/components/ScheduleBreadcrumbs';
import { useConversationStar } from '../../../hooks/useConversationStar';
import ChatDropdownMenu from '../../../layouts/sidepanel/ChatDropdownMenu';
import { useIsGuest } from '../../../providers/IsGuestProvider';
import { useSidebar } from '../../../providers/SidebarProvider';
import { useLumoDispatch, useLumoSelector } from '../../../redux/hooks';
import { selectAttachments, selectAttachmentsBySpaceId, selectSpaceById } from '../../../redux/selectors';
import { changeConversationTitle, pushConversationRequest } from '../../../redux/slices/core/conversations';
import type { Conversation, Message } from '../../../types';
import { SpaceType, getProjectInfo } from '../../../types';
import { getConversationDisplayTitle } from '../../../util/conversationTitle';
import { sendConversationEditTitleEvent } from '../../../util/telemetry';
import type { DropdownOptions } from '../../DropdownMenu';
import FavoritesUpsellPrompt from '../../Guest/FavoritesUpsellPrompt';
import { LumoIcon } from '../../LumoIcon/LumoIcon';

import './ConversationHeader.scss';

interface Props {
    conversation: Conversation;
    messageChain: Message[];
    // onOpenFiles: (message?: Message) => void; TODO: remove this prop
}

// TODO: major clean up of this component
const ConversationHeaderComponent = ({ conversation, messageChain }: Props) => {
    const { id, title, spaceId } = conversation;
    const dispatch = useLumoDispatch();
    const history = useHistory();
    const [conversationTitle, setConversationTitle] = useState(title);
    const [isEditing, setIsEditing] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const isGuest = useIsGuest();

    // const { isGhostChatMode } = useGhostChat();
    const { showFavoritesUpsellModal, favoritesUpsellModalProps } = useConversationStar({
        conversation,
        location: 'header',
    });
    const { isSmallScreen } = useSidebar();
    const allAttachments = useLumoSelector(selectAttachments);
    // const { navigateToAllProjects } = useProjectActions();

    // Get space/project info if this conversation is part of a project
    const space = useLumoSelector(selectSpaceById(spaceId));
    const { project } = getProjectInfo(space);
    const isProjectConversation = project !== undefined;
    const projectName = project?.projectName;

    // Count total files in conversation: message attachments + space-level files (deduplicated)
    // Get space-level assets (persistent project files) and attachments
    const spaceAssets = useLumoSelector(selectAttachmentsBySpaceId(spaceId));
    const spaceAttachments = useLumoSelector(selectAttachmentsBySpaceId(spaceId));

    // Exclude auto-retrieved files as they're from Drive indexing, not user uploads
    const validSpaceAssets = Object.values(spaceAssets).filter(
        (asset) => !asset.error && !asset.processing && !asset.autoRetrieved
    );
    // Exclude auto-retrieved attachments as they're conversation-specific, not space-level
    const validSpaceAttachments = Object.values(spaceAttachments).filter((att) => !att.error && !att.autoRetrieved);

    // Count unique files by FILENAME (not ID) since the same file can exist as:
    // - space asset, space attachment, or message attachment with different IDs
    const uniqueFilenames = new Set<string>();

    // Add space assets
    validSpaceAssets.forEach((asset) => {
        if (asset.filename) uniqueFilenames.add(asset.filename);
    });

    // Add space attachments
    validSpaceAttachments.forEach((att) => {
        if (att.filename) uniqueFilenames.add(att.filename);
    });

    // Add message attachments (excluding auto-retrieved)
    messageChain.forEach((message) => {
        (message.attachments || []).forEach((att) => {
            const fullAtt = allAttachments[att.id];
            // Skip auto-retrieved files - they're shown in Linked Drive Folder section
            // Skip assistant-generated attachments (e.g., images)
            if (fullAtt && fullAtt.filename && fullAtt.role !== 'assistant') {
                uniqueFilenames.add(fullAtt.filename);
            }
        });
    });

    // Total = unique filenames across all sources
    // const totalFiles = uniqueFilenames.size;

    // // Handler for opening the full knowledge base (no filter)
    // const handleOpenFilesClick = useCallback(() => {
    //     onOpenFiles(); // Call with no arguments to show full knowledge base
    // }, [onOpenFiles]);

    useEffect(() => {
        // Only update local state if user is not currently editing
        // This prevents cursor jumping when Redux state updates during editing
        if (!isEditing) {
            setConversationTitle(title);
        }
    }, [title, isEditing]);

    const startEditing = useCallback(() => setIsEditing(true), []);

    const handleTitleChange = useCallback(() => {
        // Don't update React state during editing to prevent re-renders
        // The input value is managed by the DOM directly
    }, []);

    const saveTitleChange = useCallback(() => {
        const draft = inputRef.current?.value;
        const currentValue = draft?.trim() ? draft : title;

        if (title !== currentValue) {
            dispatch(
                changeConversationTitle({
                    title: currentValue,
                    id: id,
                    persist: true,
                    spaceId,
                })
            );
            dispatch(pushConversationRequest({ id }));
        }

        setConversationTitle(currentValue);
        sendConversationEditTitleEvent('header');
        setIsEditing(false);
    }, [title, spaceId, id, dispatch]);

    const cancelTitleChange = useCallback(() => {
        setConversationTitle(title); // Reset to original title
        setIsEditing(false);
    }, [title]);

    const handleKeyEvent = useCallback(
        (e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'Enter') {
                saveTitleChange();
            } else if (e.key === 'Escape') {
                cancelTitleChange();
            }
        },
        [saveTitleChange, cancelTitleChange]
    );

    const handleFocusEvent = useCallback(
        (e: React.FocusEvent<HTMLInputElement>) => {
            if (e.type === 'blur') {
                saveTitleChange();
            }
        },
        [saveTitleChange]
    );

    const navigateToAllProjects = useCallback(() => {
        history.push('/projects');
    }, [history]);

    const handleNavigateToProject = useCallback(() => {
        if (spaceId) {
            history.push(`/projects/${spaceId}`);
        }
    }, [spaceId, history]);

    const additionalOptions: DropdownOptions[] = isProjectConversation
        ? [
              {
                  label: c('Option').t`Go to project`,
                  icon: <LumoIcon name="ArrowUpLeft" size={16} />,
                  onClick: handleNavigateToProject,
              },
              {
                  label: c('Option').t`Go to all projects`,
                  icon: <LumoIcon name="FolderOpen" size={16} />,
                  onClick: navigateToAllProjects,
              },
          ]
        : [];

    if (space?.spaceType === SpaceType.Schedule) {
        return (
            <ScheduleBreadcrumbs
                createdAt={conversation.createdAt}
                scheduleId={spaceId}
                scheduleName={space.schedule.name}
            />
        );
    }

    if (isSmallScreen) {
        return (
            <>
                <header className="w-full max-w-full flex flex-nowrap items-center justify-end mx-auto p-3 header-lumo">
                    {/* <NewChatButtonHeader /> */}
                    {!isGuest && <ChatDropdownMenu conversation={conversation} additionalOptions={additionalOptions} />}
                </header>
                {/* <HeaderWrapper>
                    <div className="flex flex-row items-center gap-1">
                        {!isGhostChatMode && (
                            <div className="relative">
                                <LumoButton
                                    iconSize={5}
                                    iconName={isStarred ? 'star-filled' : 'star'}
                                    title={
                                        isStarred
                                            ? c('collider_2025:Button').t`Unfavorite`
                                            : c('collider_2025:Button').t`Favorite`
                                    }
                                    alt={c('collider_2025:Button').t`Favorite`}
                                    onClick={handleStarClick}
                                    tooltipPlacement="top"
                                    isActive={isStarred}
                                    className="no-print"
                                    size="medium"
                                />
                            </div>
                        )}

                        <div className="relative">
                            <Button
                                size="medium"
                                shape="ghost"
                                icon
                                title={c('collider_2025:Button').t`Manage chat knowledge files (${totalFiles})`}
                                onClick={handleOpenFilesClick}
                                aria-label={c('collider_2025:Button').t`Manage chat knowledge files (${totalFiles})`}
                                className="no-print"
                            >
                                <IcMonitor size={5} />
                            </Button>
                        </div>
                        <NewChatButtonHeader />
                    </div>
                </HeaderWrapper> */}
                {/* {isProjectConversation && projectName && (
                    <div className="conversation-breadcrumb-mobile flex items-center gap-2 px-4 py-2 border-b lumo-bg-panel">
                        <Button
                            icon
                            shape="ghost"
                            onClick={handleNavigateToProject}
                            className="flex lumo-color-glyph-mid"
                            title={c('collider_2025:Action').t`Back to project`}
                        >
                            <IcFolder className="mr-1" />
                            <span className="lumo-body-medium lumo-color-glyph-mid">{projectName}</span>
                        </Button>
                    </div>
                )} */}
                {/* {showFavoritesUpsellModal && <FavoritesUpsellPrompt {...favoritesUpsellModalProps} />} */}
            </>
        );
    }

    const RenderTitle = ({ isEditing }: { isEditing: boolean }) => {
        if (isEditing) {
            return (
                <InputField
                    dir="auto"
                    key={`title-edit-${id}`}
                    type="text"
                    dense
                    defaultValue={conversationTitle}
                    onChange={handleTitleChange}
                    onBlur={handleFocusEvent} // Save on blur
                    onKeyDown={handleKeyEvent} // Save on Enter key, discard on Escape
                    inputClassName="px-1.5 p-1 border-none"
                    aria-label={c('collider_2025:Label').t`Edit conversation title`}
                    inputContainerClassName="conversation-title"
                    autoFocus
                    ref={inputRef}
                />
            );
        }
        return (
            <div className="flex flex-row flex-nowrap items-center gap-1 min-w-0 conversation-header-title-view">
                {isProjectConversation && projectName && (
                    <>
                        <Button
                            shape="ghost"
                            onClick={handleNavigateToProject}
                            className="py-1 px-2 flex flex-row flex-nowrap items-center gap-1 min-w-0 project-breadcrumb"
                            title={c('collider_2025:Action').t`Go to project`}
                        >
                            <LumoIcon name="Folder" size={16} className="shrink-0" />
                            <span className="text-ellipsis lumo-color-glyph-mid">{projectName}</span>
                        </Button>
                        <LumoIcon
                            name="ChevronRight"
                            width={12}
                            height={12}
                            className="hide-on-small-screens shrink-0 lumo-color-glyph-mid"
                        />
                    </>
                )}
                {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
                <span role="heading" aria-level={2} className="min-w-0 flex-1">
                    <span className="sr-only">{c('collider_2025:Info').t`Current chat:`}</span>
                    <Button
                        shape="ghost"
                        dir="auto"
                        onClick={startEditing}
                        className="py-1 px-2 text-ellipsis w-full hide-on-small-screens"
                    >
                        {getConversationDisplayTitle(conversationTitle)}
                    </Button>
                </span>
            </div>
        );
    };

    return (
        <div className="conversation-header flex flex-column flex-nowrap w-full">
            <div className="flex flex-row flex-nowrap justify-space-between items-center pt-2 pb-2 px-3 group-hover-opacity-container">
                <div className="inline-flex flex-row flex-nowrap items-center justify-start gap-1 min-w-0">
                    <RenderTitle isEditing={isEditing} />
                    {!isGuest && <ChatDropdownMenu conversation={conversation} />}
                </div>

                {/* <div className="flex flex-row items-center gap-1">
                    {!isGhostChatMode && (
                        <div className="relative">
                            <LumoButton
                                iconName={isStarred ? 'star-filled' : 'star'}
                                title={
                                    isStarred
                                        ? c('collider_2025:Button').t`Unfavorite`
                                        : c('collider_2025:Button').t`Favorite`
                                }
                                alt={c('collider_2025:Button').t`Favorite`}
                                onClick={handleStarClick}
                                tooltipPlacement="top"
                                isActive={isStarred}
                                className="no-print"
                                size="medium"
                            />
                        </div>
                    )}

                    <div className="relative">
                        <Button
                            size="medium"
                            shape="ghost"
                            icon
                            title={c('collider_2025:Button').t`Manage chat knowledge files (${totalFiles})`}
                            onClick={handleOpenFilesClick}
                            className="no-print"
                        >
                            <IcMonitor size={4} />
                        </Button>
                    </div>
                </div> */}
            </div>
            {showFavoritesUpsellModal && <FavoritesUpsellPrompt {...favoritesUpsellModalProps} />}
        </div>
    );
};

export const ConversationHeader = React.memo(ConversationHeaderComponent, (prevProps, nextProps) => {
    const conversationChanged =
        prevProps.conversation.id !== nextProps.conversation.id ||
        prevProps.conversation.title !== nextProps.conversation.title ||
        prevProps.conversation.spaceId !== nextProps.conversation.spaceId ||
        prevProps.conversation.createdAt !== nextProps.conversation.createdAt ||
        prevProps.conversation.starred !== nextProps.conversation.starred;

    // Check if attachment references have changed (we can't filter by role here without Redux access)
    // So we compare the full attachment arrays and let the component re-render to recalculate
    const prevAttachmentIds = prevProps.messageChain.flatMap((m) => m.attachments?.map((a) => a.id) || []).join(',');
    const nextAttachmentIds = nextProps.messageChain.flatMap((m) => m.attachments?.map((a) => a.id) || []).join(',');

    const attachmentsChanged = prevAttachmentIds !== nextAttachmentIds;
    return !conversationChanged && !attachmentsChanged;
});
