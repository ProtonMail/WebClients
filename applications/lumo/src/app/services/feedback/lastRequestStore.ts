import type { ChatCompletionsRequest } from '@proton/lumo-api-client/core/types';
import { getStandaloneUnleashClient } from '@proton/unleash/standaloneClient';

import type { ConversationId, MessageId } from '../../types';
import type { HappinessPromptConfig } from '../../util/happinessPrompt';
import { parseHappinessPromptConfig } from '../../util/happinessPrompt';
import { sendHappinessPromptParticipationEvent } from '../../util/telemetry';

const MAX_RECORDS = 5;

// Plaintext conversation content: memory only, never persisted, logged or sent anywhere except an explicit feedback.
interface FeedbackRequest {
    messageId: MessageId;
    body: ChatCompletionsRequest;
    completed: boolean;
    happinessConfig?: HappinessPromptConfig;
    participation?: { shown: boolean; answered: boolean };
}
const lastRequests = new Map<ConversationId, FeedbackRequest>();

export function recordLastRequest(conversationId: ConversationId, messageId: MessageId, body: ChatCompletionsRequest) {
    // Re-inserting moves the conversation to the back of the Map's insertion order, so eviction drops the oldest write.
    const previous = lastRequests.get(conversationId);
    lastRequests.delete(conversationId);
    lastRequests.set(conversationId, {
        messageId,
        body,
        completed: previous?.messageId === messageId && previous.completed,
        happinessConfig: previous?.messageId === messageId ? previous.happinessConfig : undefined,
        participation: previous?.messageId === messageId ? previous.participation : undefined,
    });

    // Simple FIFO cache to reduce memory usage.
    if (lastRequests.size > MAX_RECORDS) {
        const [oldest] = lastRequests.keys();
        lastRequests.delete(oldest);
    }
}

export function getLastRequestForMessage(
    conversationId: ConversationId,
    messageId: MessageId
): ChatCompletionsRequest | undefined {
    const entry = lastRequests.get(conversationId);
    return entry?.messageId === messageId ? entry.body : undefined;
}

export function completeFeedbackRequest(conversationId: ConversationId, messageId: MessageId, excluded: boolean): void {
    const entry = lastRequests.get(conversationId);
    if (entry?.messageId !== messageId || entry.completed) {
        return;
    }
    entry.completed = true;
    const client = getStandaloneUnleashClient();
    if (excluded || !client?.isEnabled('LumoHappinessPrompt')) {
        return;
    }
    const variant = client.getVariant('LumoHappinessPrompt');
    if (variant.name === 'Config' && variant.enabled && variant.payload?.type === 'json') {
        entry.happinessConfig = parseHappinessPromptConfig(variant.payload.value);
    }
}

export function getHappinessPromptConfigForMessage(
    conversationId: ConversationId,
    messageId: MessageId
): HappinessPromptConfig | undefined {
    const entry = lastRequests.get(conversationId);
    return entry?.messageId === messageId ? entry.happinessConfig : undefined;
}

export function trackHappinessPromptParticipation(
    conversationId: ConversationId,
    messageId: MessageId,
    eventType: 'shown' | 'answered'
): void {
    const entry = lastRequests.get(conversationId);
    if (entry?.messageId !== messageId || entry.happinessConfig === undefined) {
        return;
    }
    const participation = (entry.participation ??= { shown: false, answered: false });
    if (participation[eventType] || (eventType === 'answered' && !participation.shown)) {
        return;
    }
    participation[eventType] = sendHappinessPromptParticipationEvent(eventType, entry.happinessConfig);
}
