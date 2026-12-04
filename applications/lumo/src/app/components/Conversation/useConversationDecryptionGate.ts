import { useEffect, useState } from 'react';

import type { MessageLoadFailureMap } from '../../redux/slices/messageLoadFailures';
import type { ConversationId, Message } from '../../types';
import { isAwaitingDecryption } from './messageChain/message/DecryptingMessage/DecryptingMessage';

/**
 * Longest time the central indicator hides a conversation. A message whose fetch failed is never retried,
 * so after this the conversation is shown anyway and any remaining message keeps its inline placeholder.
 */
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
    /** Messages whose body failed to load; they show their own error and no longer hold the conversation back. */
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
    const hasPendingMessages =
        messageChain.length === 0
            ? !isKnownEmpty
            : messageChain.some((message) => isAwaitingDecryption(message) && !messageLoadFailures[message.id]);
    const isWaiting =
        conversationId !== undefined && !isRevealed && !isGenerating && (!isSynced || isPulling || hasPendingMessages);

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
