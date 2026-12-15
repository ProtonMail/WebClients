import { clsx } from 'clsx';
import { c } from 'ttag';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';

import type { Message } from '../types';
import { Role } from '../types';
import ChatContainerItem from './ChatContainerItem';

import './ConversationSkeleton.scss';

/** Draw one placeholder using natural height or the space already reserved by the virtualizer. */
export const MessageSkeleton = ({ role, reserved = false }: { role: Message['role']; reserved?: boolean }) => {
    const isUser = role === Role.User;
    const lines = isUser ? ['100%', '65%'] : ['100%', '100%', '80%'];

    return (
        <ChatContainerItem
            className={clsx(
                'conversation-message-skeleton',
                isUser && 'conversation-message-skeleton--user justify-end',
                reserved && 'conversation-message-skeleton--reserved'
            )}
        >
            <div className="conversation-message-skeleton__content flex flex-column flex-nowrap" aria-hidden="true">
                <div
                    className={clsx(
                        'conversation-message-skeleton__lines flex flex-column flex-nowrap lumo-body-medium',
                        isUser && 'user-msg-container markdown-rendering radius-16 p-4'
                    )}
                >
                    {!reserved &&
                        lines.map((width, index) => (
                            <div key={index} className="conversation-message-skeleton__line flex items-center">
                                <SkeletonLoader
                                    className="conversation-message-skeleton__loader"
                                    width={width}
                                    height="1rem"
                                />
                            </div>
                        ))}
                </div>
            </div>
        </ChatContainerItem>
    );
};

const ConversationSkeleton = () => {
    return (
        <div className="flex flex-column flex-nowrap flex-1 gap-4 w-full h-full min-h-0 px-8 pt-6 pb-8">
            <output className="sr-only" aria-busy="true" aria-label={c('collider_2025:Info').t`Loading…`} />
            <SkeletonLoader className="shrink-0 radius-full" width="8rem" height="0.875rem" />
            <div
                className="flex flex-column flex-nowrap shrink-0 gap-6 w-full max-w-custom mx-auto"
                style={{ '--max-w-custom': '45rem' }}
            >
                <MessageSkeleton role={Role.User} />
                <MessageSkeleton role={Role.Assistant} />
            </div>
            <div
                className="flex flex-column flex-nowrap shrink-0 gap-4 w-full max-w-custom mx-auto mt-auto p-4 border lumo-border-mid radius-28 lumo-bg-panel-elevated lumo-elevation-1"
                style={{ '--max-w-custom': '45rem' }}
                aria-hidden="true"
            >
                <SkeletonLoader className="radius-full" width="7rem" height="0.625rem" />
                <SkeletonLoader className="self-end radius-full" width="2rem" height="2rem" />
            </div>
        </div>
    );
};

export default ConversationSkeleton;
