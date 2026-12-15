import { useEffect, useState } from 'react';

import type { MessageLoadFailureMap } from '../../redux/slices/messageLoadFailures';
import type { ConversationId, Message } from '../../types';
import { isAwaitingDecryption } from './messageChain/message/DecryptingMessage/DecryptingMessage';

/* Reveal the transcript after this delay even if the newest message is still pending. */
export const MAX_CENTRAL_DECRYPTION_WAIT_MS = 6000;

type Params = {
    conversationId: ConversationId | undefined;
    messageChain: Message[];
    /** Local data is loaded and the conversation list is synced (always true for guests). */
    isSynced: boolean;
    /** The conversation's message list is being fetched from the server. */
    isPulling: boolean;
    /** Live messages the server listed in the last fetch, if it has completed. */
    listedMessageCount: number | undefined;
    messageLoadFailures: MessageLoadFailureMap;
    isGenerating: boolean;
};

/**
 * Whether to show one central decrypting indicator instead of the conversation.
 * It covers opening a conversation only: once the conversation has been shown, later syncs (for example after
 * a generation) never hide it again.
 */
export function useConversationDecryptionGate({
    conversationId,
    messageChain,
    isSynced,
    isPulling,
    listedMessageCount,
    messageLoadFailures,
    isGenerating,
}: Params): boolean {
    const [revealedId, setRevealedId] = useState<ConversationId>();
    const isRevealed = conversationId !== undefined && revealedId === conversationId;

    // Shells arrive just after the fetch settles, so an empty chain still counts as pending unless the
    // server listed no messages at all.
    const isKnownEmpty = !isPulling && listedMessageCount === 0;
    const latestMessage = messageChain.at(-1);
    const isLatestMessagePending = latestMessage
        ? isAwaitingDecryption(latestMessage) && !messageLoadFailures[latestMessage.id]
        : !isKnownEmpty;
    const isWaiting =
        conversationId !== undefined && !isRevealed && !isGenerating && (!isSynced || isLatestMessagePending);

    useEffect(() => {
        if (conversationId !== undefined && !isRevealed && !isWaiting) {
            setRevealedId(conversationId);
        }
    }, [conversationId, isRevealed, isWaiting]);

    useEffect(() => {
        if (conversationId === undefined || isRevealed) {
            return;
        }
        const timeoutId = window.setTimeout(() => setRevealedId(conversationId), MAX_CENTRAL_DECRYPTION_WAIT_MS);
        return () => window.clearTimeout(timeoutId);
    }, [conversationId, isRevealed]);

    return isWaiting;
}
