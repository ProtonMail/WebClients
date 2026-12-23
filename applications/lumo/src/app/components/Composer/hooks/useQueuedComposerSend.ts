import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import type { HandleSendMessage } from '../../../hooks/useLumoActions';

type QueuedScope = [string | undefined, (scope: string | undefined) => void];
export const QueuedSendScopeContext = createContext<QueuedScope | undefined>(undefined);

export const getSendScope = (
    conversationId: string | undefined,
    draftKey: string | undefined,
    showWebComposer: boolean,
    tipId: string | undefined,
    files: { id: string }[]
) => JSON.stringify([conversationId, draftKey, showWebComposer, tipId, files.map(({ id }) => id)]);

type SendRequest = Parameters<HandleSendMessage>;

export const useQueuedComposerSend = (
    scope: string,
    isProcessingAttachment: boolean,
    canSend: (value: string) => boolean,
    send: (...request: SendRequest) => void
) => {
    const pending = useRef<{ scope: string; request: SendRequest } | undefined>(undefined);
    const localScope = useState<string>();
    const [queuedScope, setQueuedScope] = useContext(QueuedSendScopeContext) ?? localScope;
    useEffect(() => () => setQueuedScope(undefined), [setQueuedScope]);
    const isWaitingToSend = queuedScope === scope;

    const submit = useCallback(
        (...request: SendRequest) => {
            if (pending.current?.scope === scope || !canSend(request[0])) return;
            if (isProcessingAttachment) {
                pending.current = { scope, request };
                setQueuedScope(scope);
                return;
            }
            send(...request);
        },
        [canSend, isProcessingAttachment, scope, send, setQueuedScope]
    );

    useEffect(() => {
        const queued = pending.current;
        if (!queued || (queued.scope === scope && isProcessingAttachment)) return;
        pending.current = undefined;
        setQueuedScope(undefined);
        if (queued.scope === scope && canSend(queued.request[0])) send(...queued.request);
    }, [canSend, isProcessingAttachment, scope, send, setQueuedScope]);

    return { submit, isWaitingToSend };
};
