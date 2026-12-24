import type { DriveEvent } from '@protontech/drive-sdk';

import type { SearchEventsSource } from '../mainThread/MainThreadBridge';

export class FakeSearchEventsSource implements SearchEventsSource {
    private consumers = new Map<string, (event: DriveEvent) => Promise<void>>();
    private disposedScopes = new Set<string>();

    /** The value returned by getLatestEventId. */
    public latestEventId = 'evt-1';
    /** Scope IDs for which getLatestEventId was called. */
    public readonly latestEventIdScopes: string[] = [];
    /** Cursor each scope was subscribed from. */
    public readonly subscribedCursors = new Map<string, string | undefined>();

    subscribeEventsConsumer(
        treeEventScopeId: string,
        consumer: { id: string; cursor?: string; onEvent: (event: DriveEvent) => Promise<void> }
    ): void {
        this.consumers.set(treeEventScopeId, consumer.onEvent);
        this.subscribedCursors.set(treeEventScopeId, consumer.cursor);
    }

    unsubscribeEventsConsumer(treeEventScopeId: string): void {
        this.consumers.delete(treeEventScopeId);
        this.disposedScopes.add(treeEventScopeId);
    }

    async getLatestEventId(treeEventScopeId: string): Promise<string> {
        this.latestEventIdScopes.push(treeEventScopeId);
        return this.latestEventId;
    }

    emitEvent(scopeId: string, event: DriveEvent): void {
        const onEvent = this.consumers.get(scopeId);
        if (!onEvent) {
            throw new Error(`FakeSearchEventsSource: no subscription for scope ${scopeId}`);
        }
        void onEvent(event);
    }

    wasDisposed(scopeId: string): boolean {
        return this.disposedScopes.has(scopeId);
    }
}
