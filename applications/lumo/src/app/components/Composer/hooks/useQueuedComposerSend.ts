import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';

import type { HandleSendMessage } from '../../../hooks/useLumoActions';
import { generationRegistry } from '../../../services/generation/generationRegistry';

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
    canSend: (value: string, waitingForLock?: boolean) => boolean,
    send: (...request: SendRequest) => void | Promise<void>,
    {
        conversationId,
        draftScope = scope,
        onAccepted,
    }: { conversationId?: string; draftScope?: string; onAccepted?: (value: string) => void } = {}
) => {
    const pending = useRef<
        { scope: string; draftScope: string; request: SendRequest; waitForLock: boolean } | undefined
    >(undefined);
    const submitting = useRef<{ scope: string; lockWait?: AbortController } | undefined>(undefined);
    const localScope = useState<string>();
    const [lockWaitScope, setLockWaitScope] = useState<string>();
    const [queuedScope, setQueuedScope] = useContext(QueuedSendScopeContext) ?? localScope;
    useEffect(() => () => setQueuedScope(undefined), [setQueuedScope]);
    const matchesScope = useCallback(
        (key: string | undefined) => key !== undefined && (key === scope || key === draftScope),
        [draftScope, scope]
    );
    const isWaitingToSend = matchesScope(queuedScope);
    const readGenerationState = useCallback(() => {
        if (conversationId === undefined || !generationRegistry.isBusy(conversationId)) return 'idle';
        return generationRegistry.isGenerating(conversationId) ? 'generating' : 'busy';
    }, [conversationId]);
    const generationState = useSyncExternalStore(
        generationRegistry.subscribe,
        readGenerationState,
        readGenerationState
    );
    const canCancelQueuedSend = matchesScope(lockWaitScope) && generationState !== 'generating';
    const currentDraft = useRef<symbol | undefined>(undefined);
    useLayoutEffect(() => {
        currentDraft.current = Symbol(draftScope);
        return () => {
            currentDraft.current = undefined;
            submitting.current?.lockWait?.abort();
        };
    }, [draftScope]);
    useLayoutEffect(() => {
        if (submitting.current && !matchesScope(submitting.current.scope)) {
            submitting.current.lockWait?.abort();
            submitting.current = undefined;
            setQueuedScope(undefined);
            setLockWaitScope(undefined);
        }
    }, [matchesScope, setQueuedScope]);

    const sendRequest = useCallback(
        (request: SendRequest, waitForLock = false) => {
            if (!onAccepted && !waitForLock) {
                send(...request);
                return;
            }
            const [value, webSearch, imageOptions, isFromQuery, artifactId] = request;
            const lockWait = waitForLock ? new AbortController() : undefined;
            const submission = { scope: waitForLock ? draftScope : scope, lockWait };
            const draft = currentDraft.current;
            submitting.current = submission;
            setQueuedScope(submission.scope);
            setLockWaitScope(lockWait ? draftScope : undefined);
            const finish = () => {
                if (submitting.current !== submission) return;
                submitting.current = undefined;
                if (currentDraft.current === draft) {
                    setQueuedScope(undefined);
                    setLockWaitScope(undefined);
                }
            };
            void Promise.resolve(
                send(
                    value,
                    webSearch,
                    imageOptions,
                    isFromQuery,
                    artifactId,
                    () => {
                        if (currentDraft.current === draft && !lockWait?.signal.aborted) onAccepted?.(value);
                        finish();
                    },
                    lockWait?.signal
                )
            ).then(finish, finish);
        },
        [draftScope, onAccepted, scope, send, setQueuedScope]
    );

    const submit = useCallback(
        (...request: SendRequest) => {
            if (
                matchesScope(pending.current?.scope) ||
                matchesScope(submitting.current?.scope) ||
                !canSend(request[0])
            ) {
                return;
            }
            const busy = conversationId !== undefined && generationRegistry.isBusy(conversationId);
            if (isProcessingAttachment || busy) {
                const waitForLock = busy && !generationRegistry.isGenerating(conversationId);
                const queueScope = waitForLock ? draftScope : scope;
                pending.current = { scope: queueScope, draftScope, request, waitForLock };
                setQueuedScope(queueScope);
                setLockWaitScope(waitForLock ? queueScope : undefined);
                return;
            }
            sendRequest(request);
        },
        [canSend, conversationId, isProcessingAttachment, matchesScope, draftScope, scope, sendRequest, setQueuedScope]
    );

    useEffect(() => {
        const queued = pending.current;
        if (!queued) return;
        const state = readGenerationState();
        const busy = state !== 'idle';
        if (!queued.waitForLock && state === 'busy' && queued.draftScope === draftScope) {
            queued.waitForLock = true;
            queued.scope = draftScope;
            setQueuedScope(draftScope);
            setLockWaitScope(draftScope);
        }
        const sameScope = matchesScope(queued.scope);
        if (sameScope && (isProcessingAttachment || busy)) return;
        pending.current = undefined;
        setQueuedScope(undefined);
        setLockWaitScope(undefined);
        if (sameScope && canSend(queued.request[0], queued.waitForLock)) {
            sendRequest(queued.request, queued.waitForLock);
        }
    }, [
        canSend,
        draftScope,
        generationState,
        isProcessingAttachment,
        matchesScope,
        readGenerationState,
        sendRequest,
        setQueuedScope,
    ]);

    const cancelQueuedSend = () => {
        if (!canCancelQueuedSend || readGenerationState() === 'generating') return false;
        if (pending.current?.waitForLock && matchesScope(pending.current.scope)) {
            pending.current = undefined;
        }
        const submission = submitting.current;
        if (submission?.lockWait && matchesScope(submission.scope)) {
            submitting.current = undefined;
            submission.lockWait.abort();
        }
        setQueuedScope(undefined);
        setLockWaitScope(undefined);
        return true;
    };

    return { submit, isWaitingToSend, onCancelQueuedSend: canCancelQueuedSend ? cancelQueuedSend : undefined };
};
