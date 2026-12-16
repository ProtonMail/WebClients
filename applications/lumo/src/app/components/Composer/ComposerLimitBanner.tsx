import { useCallback, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { c } from 'ttag';

import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { useAssetsLimitStatus, useMessagesLimitStatus } from '../../hooks/useResourceLimitStatus';
import { useGhostChat } from '../../providers/GhostChatProvider';
import { useLumoSelector } from '../../redux/hooks';
import { selectSpaceById } from '../../redux/selectors';
import type { ConversationId, SpaceId } from '../../types';
import { SpaceType } from '../../types';
import { getIsMobileDevice } from '../../util/device';
import { LumoIcon } from '../LumoIcon/LumoIcon';
import { ComposerNotificationCard, type NotificationSeverity } from '../Notifications/ComposerNotificationCard';

interface Props {
    conversationId?: ConversationId;
    spaceId?: SpaceId;
    onOpenFiles?: () => void;
}

type BannerConfig = {
    key: string;
    title: string;
    description: string;
    action?: { label: string; onClick: () => void };
    severity: NotificationSeverity;
    dismissible: boolean;
};

/**
 * Inline banner shown above the composer for conversation length or project file limits.
 * Chat-model quota is handled by ComposerModelLimitUpsell (UpsellCard).
 */
export const ComposerLimitBanner = ({ conversationId, spaceId, onOpenFiles }: Props) => {
    const history = useHistory();
    const { setGhostChatMode } = useGhostChat();
    const space = useLumoSelector(selectSpaceById(spaceId ?? ''));
    const newChatPath = space?.spaceType === SpaceType.Project ? `/projects/${space.id}` : '/';
    const isMobile = getIsMobileDevice();

    const messagesStatus = useMessagesLimitStatus(conversationId);
    const assetsStatus = useAssetsLimitStatus(spaceId);

    const [dismissed, setDismissed] = useState<Set<string>>(new Set());
    const canShowMessageLimit = Boolean(conversationId);

    const startNewChat = useCallback(() => {
        setGhostChatMode(false);
        history.push(newChatPath);
    }, [history, newChatPath, setGhostChatMode]);

    const banner: BannerConfig | null = useMemo(() => {
        if (canShowMessageLimit && messagesStatus.isAtLimit) {
            return {
                key: `messages-at-${conversationId ?? 'none'}`,
                severity: 'error',
                dismissible: false,
                title: c('collider_2025: Warning').t`Conversation too long`,
                description: c('collider_2025: Warning')
                    .t`This conversation is too long to continue. Start a new chat to keep ${LUMO_SHORT_APP_NAME} purring and responsive.`,
                action: { label: c('collider_2025: Action').t`Start new chat`, onClick: startNewChat },
            };
        }
        if (assetsStatus.isAtLimit) {
            return {
                key: `assets-at-${spaceId ?? 'none'}`,
                severity: 'error',
                dismissible: false,
                title: c('collider_2025: Warning').t`Too many files to juggle`,
                description: c('collider_2025: Warning')
                    .t`That's a lot of files for ${LUMO_SHORT_APP_NAME} to juggle. Remove some before uploading new ones to keep things purring.`,
                action: onOpenFiles
                    ? { label: c('collider_2025: Action').t`Manage files`, onClick: () => onOpenFiles() }
                    : undefined,
            };
        }
        if (canShowMessageLimit && messagesStatus.isApproaching) {
            return {
                key: `messages-approaching-${conversationId ?? 'none'}`,
                severity: 'warning',
                dismissible: true,
                title: c('collider_2025: Warning').t`This conversation is getting long`,
                description: c('collider_2025: Warning')
                    .t`Long conversations can slow down responses. Start a new chat to keep ${LUMO_SHORT_APP_NAME} purring.`,
                action: { label: c('collider_2025: Action').t`Start new chat`, onClick: startNewChat },
            };
        }
        if (assetsStatus.isApproaching) {
            return {
                key: `assets-approaching-${spaceId ?? 'none'}`,
                severity: 'warning',
                dismissible: true,
                title: c('collider_2025: Warning').t`This project is filling up`,
                description: c('collider_2025: Warning')
                    .t`Tidying away files you no longer need keeps ${LUMO_SHORT_APP_NAME} purring.`,
                action: onOpenFiles
                    ? { label: c('collider_2025: Action').t`Manage files`, onClick: () => onOpenFiles() }
                    : undefined,
            };
        }
        return null;
    }, [messagesStatus, assetsStatus, canShowMessageLimit, conversationId, spaceId, startNewChat, onOpenFiles]);

    // Mobile has a dedicated native composer, so resource-limit cards would
    // render in the wrong place. The resource-limit toast (wired up in
    // `useResourceLimitNotifications`) still fires on 422 responses.
    // A conversation at its message limit hides the composer entirely, so the
    // card is the only way forward and must show everywhere.
    const isConversationClosed = canShowMessageLimit && messagesStatus.isAtLimit;
    if (isMobile && !isConversationClosed) {
        return null;
    }

    if (!banner || dismissed.has(banner.key)) {
        return null;
    }

    const handleDismiss = () => setDismissed((prev) => new Set(prev).add(banner.key));

    return (
        <ComposerNotificationCard
            icon={<LumoIcon name="Info" />}
            title={banner.title}
            description={banner.description}
            action={banner.action}
            severity={banner.severity}
            dismissible={banner.dismissible}
            onDismiss={handleDismiss}
        />
    );
};
