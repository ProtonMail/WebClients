import type { ConversationId } from '../../types';

export const OPERATION_IN_PROGRESS_MESSAGE = 'Another operation is already in progress';
export const USER_STOP_ABORT_REASON = new DOMException('Generation stopped by user', 'AbortError');

const getLockName = (conversationId: ConversationId) => `lumo-generation:${conversationId}`;

/**
 * App-level registry of in-flight generation AbortControllers, keyed by conversation id.
 *
 * Generation itself runs inside Redux thunks (see `sendMessageWithRedux`), which are detached
 * from the React component tree and keep running after a component unmounts. Previously the only
 * thing tying a generation to a mounted page was the per-component `AbortController`, which was
 * aborted on unmount — so navigating away cancelled the in-flight response.
 *
 * By owning the controllers here (module singleton) instead of in a component hook, generation
 * survives navigation and is only cancelled on an *explicit* user stop (or a deliberate teardown
 * such as logout via `abortAll`). The per-conversation key also allows multiple conversations to
 * generate concurrently.
 */
export class GenerationRegistry {
    private entries = new Map<ConversationId, { controller: AbortController; active: boolean }>();
    private listeners = new Set<() => void>();
    private ownership = new Map<ConversationId, { controller: AbortController; release: () => void }>();

    canRecover(): boolean {
        return navigator.locks !== undefined;
    }

    async startExclusive(
        conversationId: ConversationId,
        { active = true, waitForLock }: { active?: boolean; waitForLock?: AbortSignal } = {}
    ): Promise<AbortController> {
        waitForLock?.throwIfAborted();
        const locks = navigator.locks;
        const controller = this.start(conversationId, { active: active && (!locks || !waitForLock) });
        if (!locks) {
            return controller;
        }
        const acquired = Promise.withResolvers<void>();
        const released = Promise.withResolvers<void>();
        const forgetOwnership = () => {
            if (this.ownership.get(conversationId)?.controller === controller) {
                this.ownership.delete(conversationId);
                this.notifyListeners();
            }
        };
        const abortWait = () => controller.abort(waitForLock?.reason);
        waitForLock?.addEventListener('abort', abortWait, { once: true });
        if (waitForLock?.aborted) abortWait();
        try {
            const options = waitForLock ? { signal: controller.signal } : { ifAvailable: true };
            void locks
                .request(getLockName(conversationId), options, async (lock) => {
                    if (lock === null) {
                        acquired.reject(new Error(OPERATION_IN_PROGRESS_MESSAGE));
                        return;
                    }
                    if (controller.signal.aborted || this.entries.get(conversationId)?.controller !== controller) {
                        acquired.reject(new DOMException('Generation stopped', 'AbortError'));
                        return;
                    }
                    this.ownership.set(conversationId, { controller, release: released.resolve });
                    acquired.resolve();
                    await released.promise;
                })
                .then(forgetOwnership, (error) => {
                    forgetOwnership();
                    acquired.reject(error);
                });
            await acquired.promise;
            if (waitForLock) {
                controller.signal.throwIfAborted();
                if (active && !this.activate(conversationId, controller)) {
                    throw new DOMException('Generation stopped', 'AbortError');
                }
            }
            return controller;
        } catch (error) {
            this.finish(conversationId, controller);
            throw error;
        } finally {
            waitForLock?.removeEventListener('abort', abortWait);
        }
    }

    /** Inspect idle state without publishing active generation or taking over another tab's work. */
    async withIdleLock(conversationId: ConversationId, inspect: (signal: AbortSignal) => Promise<void>): Promise<void> {
        if (this.isBusy(conversationId)) {
            return;
        }
        let controller: AbortController;
        try {
            controller = await this.startExclusive(conversationId, { active: false });
        } catch (error) {
            if (error instanceof Error && error.message === OPERATION_IN_PROGRESS_MESSAGE) {
                return;
            }
            throw error;
        }
        try {
            await inspect(controller.signal);
        } finally {
            this.finish(conversationId, controller);
        }
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    private notifyListeners(): void {
        this.listeners.forEach((listener) => listener());
    }

    /**
     * Register and return a fresh AbortController for the given conversation.
     * Throws if a generation is already in progress for that conversation.
     */
    start(conversationId: ConversationId, { active = true } = {}): AbortController {
        if (this.isBusy(conversationId)) {
            throw new Error(OPERATION_IN_PROGRESS_MESSAGE);
        }
        const controller = new AbortController();
        this.entries.set(conversationId, { controller, active });
        this.notifyListeners();
        return controller;
    }

    activate(conversationId: ConversationId, controller: AbortController): boolean {
        const entry = this.entries.get(conversationId);
        if (!entry || entry.controller !== controller || controller.signal.aborted) {
            return false;
        }
        entry.active = true;
        this.notifyListeners();
        return true;
    }

    /** Remove the controller for a conversation once its generation settles. */
    finish(conversationId: ConversationId, controller?: AbortController): void {
        const ownership = this.ownership.get(conversationId);
        if (controller === undefined || ownership?.controller === controller) {
            ownership?.release();
        }
        const entry = this.entries.get(conversationId);
        if (entry && (controller === undefined || entry.controller === controller)) {
            this.entries.delete(conversationId);
            this.notifyListeners();
        }
    }

    /** Keep aborted generations registered until finishing, so recovery cannot restart them. */
    abort(conversationId: ConversationId): void {
        const controller = this.entries.get(conversationId)?.controller;
        if (controller) {
            controller.abort(USER_STOP_ABORT_REASON);
        }
    }

    /** Abort every in-flight generation (e.g. on logout / app teardown). */
    abortAll(): void {
        for (const { controller } of this.entries.values()) {
            controller.abort();
        }
        this.entries.clear();
        this.notifyListeners();
    }

    isGenerating(conversationId: ConversationId): boolean {
        return this.entries.get(conversationId)?.active === true;
    }

    isInProgress(conversationId: ConversationId): boolean {
        return this.entries.has(conversationId);
    }

    isBusy(conversationId: ConversationId): boolean {
        return this.isInProgress(conversationId) || this.ownership.has(conversationId);
    }
}

export const generationRegistry = new GenerationRegistry();
