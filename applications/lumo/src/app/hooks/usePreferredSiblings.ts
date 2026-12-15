import { useCallback, useMemo, useState } from 'react';

import type { MessageMap } from '../redux/slices/core/messages';
import type { Message, MessageId } from '../types';
import { sortByDate } from '../util/date';

export type SiblingInfo = {
    idx: number;
    count: number;
    onPrev: () => void;
    onNext: () => void;
};

/** Track one preferred branch per parent and provide chronological sibling navigation for each message. */
const usePreferredSiblings = (messageMap: MessageMap) => {
    const [preferredSiblings, setPreferredSiblings] = useState<MessageId[]>([]);

    // Scroll renders revisit the same branch. Group messages once per map revision.
    const siblingsByParent = useMemo(() => {
        const groups = new Map<Message['parentId'], Message[]>();
        for (const message of Object.values(messageMap)) {
            const siblings = groups.get(message.parentId);
            if (siblings) siblings.push(message);
            else groups.set(message.parentId, [message]);
        }
        for (const siblings of groups.values()) siblings.sort(sortByDate('asc'));
        return groups;
    }, [messageMap]);

    /** Replace the preference for this parent while retaining other branch choices. */
    const preferSibling = useCallback(
        (message: Message | undefined) => {
            if (message === undefined) {
                return;
            }
            setPreferredSiblings((prefs) => {
                // Remove the siblings of `message` from the preference list
                const filtered = prefs.filter((prefId) => {
                    const m = messageMap[prefId];
                    return m !== undefined && m.parentId !== message.parentId;
                });
                console.assert(!filtered.includes(message.id));
                // Add message itself at the front of the preference list
                return [message.id, ...filtered];
            });
        },
        [messageMap, setPreferredSiblings]
    );

    /** Return the message's position, sibling count, and navigation actions in chronological order. */
    const getSiblingInfo = useCallback(
        (message: Message): SiblingInfo => {
            const siblings = siblingsByParent.get(message.parentId) ?? [];
            const count = siblings.length;
            const idx = siblings.findIndex((s) => s.id === message.id);
            console.assert(idx >= 0);

            const onPrev = () => {
                const prevMessage = siblings[idx - 1];
                preferSibling(prevMessage);
            };
            const onNext = () => {
                const nextMessage = siblings[idx + 1];
                preferSibling(nextMessage);
            };
            return {
                idx,
                count,
                onPrev,
                onNext,
            };
        },
        [siblingsByParent, preferSibling]
    );

    return { preferredSiblings, preferSibling, getSiblingInfo };
};

export default usePreferredSiblings;
