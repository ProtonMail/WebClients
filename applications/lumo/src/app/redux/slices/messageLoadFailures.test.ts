import type { RemoteMessage } from '../../remote/types';
import { Role } from '../../types';
import { addMessage, addMessages, pullMessageFailure, pullMessageRequest } from './core/messages';
import { messageDecryptionFailed, messageLoadFailuresReducer } from './messageLoadFailures';

const remote: RemoteMessage = {
    id: 'message-1',
    conversationId: 'conversation-1',
    createdAt: '2026-12-03',
    role: Role.Assistant,
    remoteId: 'remote-1',
    remoteConversationId: 'remote-conversation-1',
    remoteParentId: undefined,
};

describe('messageLoadFailuresReducer', () => {
    it('records fetch and decryption failures and clears them on retry', () => {
        let state = messageLoadFailuresReducer(undefined, pullMessageFailure(remote));
        expect(state[remote.id]).toEqual(remote);

        state = messageLoadFailuresReducer(state, pullMessageRequest(remote));
        expect(state[remote.id]).toBeUndefined();

        state = messageLoadFailuresReducer(state, messageDecryptionFailed(remote));
        expect(state[remote.id]).toEqual(remote);
    });

    it('clears a failure once the message body arrives, but not for another shell', () => {
        let state = messageLoadFailuresReducer(undefined, pullMessageFailure(remote));
        const shell = {
            id: remote.id,
            conversationId: remote.conversationId,
            createdAt: remote.createdAt,
            role: remote.role,
        };

        state = messageLoadFailuresReducer(state, addMessage(shell));
        expect(state[remote.id]).toEqual(remote);

        state = messageLoadFailuresReducer(state, addMessage({ ...shell, content: 'Hello' } as typeof shell));
        expect(state[remote.id]).toBeUndefined();
    });

    it('clears failures for messages with a body when they arrive in a batch', () => {
        const other: RemoteMessage = { ...remote, id: 'message-2', remoteId: 'remote-2' };
        let state = messageLoadFailuresReducer(undefined, pullMessageFailure(remote));
        state = messageLoadFailuresReducer(state, messageDecryptionFailed(other));

        const shell = (message: RemoteMessage) => ({
            id: message.id,
            conversationId: message.conversationId,
            createdAt: message.createdAt,
            role: message.role,
        });

        state = messageLoadFailuresReducer(
            state,
            addMessages([{ ...shell(remote), content: 'Hello' } as ReturnType<typeof shell>, shell(other)])
        );
        expect(state[remote.id]).toBeUndefined();
        expect(state[other.id]).toEqual(other);
    });
});
