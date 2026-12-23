import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { describe, expect, it, vi } from 'vitest';

import type * as DriveSdk from '@proton/drive/sdk';
import { NodeType } from '@proton/drive/sdk';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import { subscribeToTrashEvents } from './subscribeToTrashEvents';
import { useTrashStore } from './useTrash.store';

// Where the bus reports what its listeners throw, error #185 included.
vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceError: vi.fn(),
}));

const { scheduler, photos } = vi.hoisted(() => {
    const scheduler = {
        poll: undefined as ((treeEventScopeId: string) => Promise<void>) | undefined,
        addScope: vi.fn(),
        removeScope: vi.fn(),
        setForeground: vi.fn(),
    };
    const uidsToDelete: string[] = [];
    const photos = {
        uidsToDelete,
        getMyPhotosRootFolder: async () => ({ treeEventScopeId: 'photos' }),
        getEventScheduler: async (poll: (treeEventScopeId: string) => Promise<void>) => {
            scheduler.poll = poll;
            return scheduler;
        },
        // As when emptying the trash: one event per node, back to back.
        async *iterateEvents() {
            for (const nodeUid of uidsToDelete) {
                yield { type: 'node_deleted', nodeUid, eventId: nodeUid };
            }
        },
    };
    return { scheduler, photos };
});
vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<typeof DriveSdk>()),
    getDriveForPhotos: () => photos,
}));

const COUNT = 200;
const uids = Array.from({ length: COUNT }, (_, index) => `volume~node-${index}`);

// State set in an effect on every change: past 50 chained renders, React 19 throws error #185.
const TrashCount = () => {
    const items = useTrashStore((state) => state.items);
    const [count, setCount] = useState(0);
    useEffect(() => setCount(items.size), [items]);
    return <span>{`${count} items`}</span>;
};

// In a browser, as React's scheduler decides what runs between two events.
describe('subscribeToTrashEvents with many removals', () => {
    it('applies consecutive SDK deletions in one store update without a React error', async () => {
        useTrashStore
            .getState()
            .setItems(
                uids.map((uid) => ({ uid, name: uid, type: NodeType.File, modificationTime: new Date(0), size: 0 }))
            );
        const unsubscribe = subscribeToTrashEvents();
        const container = document.body.appendChild(document.createElement('div'));
        const root = createRoot(container);
        const onChange = vi.fn();
        const stopListening = useTrashStore.subscribe(onChange);
        try {
            root.render(<TrashCount />);
            await expect.poll(() => container.textContent).toBe(`${COUNT} items`);

            await expect.poll(() => scheduler.addScope.mock.calls.length).toBe(1);
            photos.uidsToDelete.push(...uids);
            await scheduler.poll?.('photos');

            await expect.poll(() => container.textContent).toBe('0 items');
            expect(onChange).toHaveBeenCalledTimes(1);
            expect(traceError).not.toHaveBeenCalled();
        } finally {
            stopListening();
            unsubscribe();
            root.unmount();
            container.remove();
        }
    });
});
