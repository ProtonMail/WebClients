import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getBusDriver, resetBusDriverForTest } from '@proton/drive/modules/busDriver';
import { createFakeDriveVolume, createFakePhotosVolume, setDriveClientsForTest } from '@proton/drive/modules/testing';
import { type DriveEvent, DriveEventType, NodeType } from '@proton/drive/sdk';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import { subscribeToPhotosEvents } from './photos/subscribeToPhotosEvents';
import { usePhotosStore } from './photos/usePhotos.store';
import { subscribeToFolderEvents } from './sections/folders/subscribeToFolderEvents';
import { type FolderViewItem, useFolderStore } from './sections/folders/useFolder.store';
import { subscribeToTrashEvents } from './sections/trash/subscribeToTrashEvents';
import { useTrashStore } from './sections/trash/useTrash.store';

// Where the bus reports what its listeners throw, error #185 included.
vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceError: vi.fn(),
}));

const COUNT = 200;
const keys = Array.from({ length: COUNT }, (_, index) => 'node-' + index);
const uids = keys.map((key) => 'photos~' + key);
const pending: DriveEvent[] = [];
const polls: ((scope: string) => Promise<void>)[] = [];

const setupClients = () => {
    const { drive } = createFakeDriveVolume();
    const photos = createFakePhotosVolume({ photos: Object.fromEntries(keys.map((key) => [key, { name: key }])) });
    const getScheduler = drive.getEventScheduler;
    drive.getEventScheduler = photos.getEventScheduler = async (poll) => {
        polls.push(poll);
        return getScheduler(poll);
    };
    drive.iterateEvents = photos.iterateEvents = async function* () {
        yield* pending;
    };
    setDriveClientsForTest({ drive, photos });
};

const file = { type: NodeType.File, modificationTime: new Date(0) };

const nodeEvent = (
    type: DriveEventType.NodeCreated | DriveEventType.NodeUpdated,
    change: { parentNodeUid: string; isTrashed: boolean }
): DriveEvent[] =>
    uids.map((nodeUid) => ({
        type,
        nodeUid,
        isShared: false,
        eventId: nodeUid,
        treeEventScopeId: 'tree-scope-id',
        ...change,
    }));

const useFolderSize = () => useFolderStore((state) => state.items).size;
const usePhotosSize = () => usePhotosStore((state) => state.photoItems).size;
const useTrashSize = () => useTrashStore((state) => state.items).size;

const showPhotos = () =>
    usePhotosStore
        .getState()
        .setPhotoItems(
            uids.map((nodeUid) => ({ nodeUid, captureTime: new Date(0), tags: [], relatedPhotoNodeUids: [] }))
        );
const subscribeToPhotos = async () => {
    await getBusDriver().subscribePhotosEventsMyUpdates('test');
    return subscribeToPhotosEvents(usePhotosStore.getState);
};

const scenarios = [
    {
        name: 'files moved out of the open folder',
        useSize: useFolderSize,
        setup: async () => {
            useFolderStore
                .getState()
                .setFolder(
                    { uid: 'folder', name: '', parentUid: 'root', isRoot: false, shareId: 'share' },
                    'tree-scope-id'
                );
            useFolderStore
                .getState()
                .setItems(uids.map((uid) => ({ ...file, uid, name: uid }) as unknown as FolderViewItem));
            return subscribeToFolderEvents('tree-scope-id', { onRefreshTree: async () => {} });
        },
        events: nodeEvent(DriveEventType.NodeUpdated, { parentNodeUid: 'other', isTrashed: false }),
        before: COUNT,
        after: 0,
    },
    {
        name: 'photos trashed elsewhere',
        useSize: usePhotosSize,
        setup: async () => {
            showPhotos();
            return subscribeToPhotos();
        },
        events: nodeEvent(DriveEventType.NodeUpdated, { parentNodeUid: 'photos~root', isTrashed: true }),
        before: COUNT,
        after: 0,
    },
    {
        name: 'photos uploaded from this tab, then reported by the SDK',
        useSize: usePhotosSize,
        setup: subscribeToPhotos,
        events: nodeEvent(DriveEventType.NodeCreated, { parentNodeUid: 'photos~root', isTrashed: false }),
        before: 0,
        after: COUNT,
    },
    {
        name: 'items restored from Trash elsewhere',
        useSize: useTrashSize,
        setup: async () => {
            useTrashStore.getState().setItems(uids.map((uid) => ({ ...file, uid, name: uid, size: 0 })));
            return subscribeToTrashEvents();
        },
        events: nodeEvent(DriveEventType.NodeUpdated, { parentNodeUid: 'photos~root', isTrashed: false }),
        before: COUNT,
        after: 0,
    },
];

// In a browser, as React's scheduler decides what runs between two events.
describe('many SDK events, one node each', () => {
    const reset = () => {
        resetBusDriverForTest();
        polls.length = 0;
        pending.length = 0;
        useFolderStore.getState().reset();
        usePhotosStore.setState({ photoItems: new Map(), photoTimelineUids: new Set() });
        useTrashStore.setState(useTrashStore.getInitialState());
        vi.mocked(traceError).mockClear();
    };
    beforeEach(() => {
        reset();
        setupClients();
    });
    afterEach(reset);

    // A deletion between updates ends the bus driver's batch of consecutive deletions.
    const mixed = scenarios.map((scenario) => ({
        ...scenario,
        name: scenario.name + ' with unrelated deletions',
        events: scenario.events.flatMap((event, index) => [
            event,
            {
                type: DriveEventType.NodeDeleted as const,
                nodeUid: 'volume~other-' + index,
                eventId: 'delete-' + index,
                treeEventScopeId: 'tree-scope-id',
            },
        ]),
    }));

    it.each([...scenarios, ...mixed])('$name: no React error', async ({ useSize, setup, events, before, after }) => {
        // State set in an effect on every change: past 50 chained renders, React throws error #185.
        const Count = () => {
            const size = useSize();
            const [count, setCount] = useState(-1);
            useEffect(() => setCount(size), [size]);
            return <span>{`${count} items`}</span>;
        };
        const unsubscribe = await setup();
        const container = document.body.appendChild(document.createElement('div'));
        const root = createRoot(container);
        try {
            root.render(<Count />);
            await expect.poll(() => container.textContent).toBe(`${before} items`);
            await expect.poll(() => polls.length).toBe(1);

            pending.push(...events);
            await polls[0]('tree-scope-id');

            await expect.poll(() => container.textContent).toBe(`${after} items`);
            expect([...usePhotosStore.getState().photoTimelineUids]).toEqual(after ? uids : []);
            expect(traceError).not.toHaveBeenCalled();
        } finally {
            unsubscribe();
            root.unmount();
            container.remove();
        }
    });
});
