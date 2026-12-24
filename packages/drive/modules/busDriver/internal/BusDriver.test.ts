import type { NodeEntity } from '@protontech/drive-sdk';
import type { MockInstance } from 'vitest';

import type { EventManager } from '@proton/shared/lib/eventManager/eventManager';

import { getBusDriver, resetBusDriverForTest } from './BusDriver';
import type {
    AcceptInvitationsEvent,
    BusDriverClient,
    CreatedNodesEvent,
    DeleteBookmarksEvent,
    RefreshShareWithMeEvent,
    RejectInvitationsEvent,
    TrashedNodesEvent,
} from './BusDriverTypes';
import { BusDriverEventName, SdkClient } from './BusDriverTypes';
import { ScopeEvents } from './ScopeEvents';

const mockDriveClient = {} as BusDriverClient;

vi.mock('@proton/shared/lib/helpers/promise', async () => {
    const actual = await vi.importActual('@proton/shared/lib/helpers/promise');
    return {
        ...actual,
        wait: vi.fn(() => Promise.resolve()),
    };
});

vi.mock('./errorHandling', async () => {
    const actual = await vi.importActual('./errorHandling');
    return {
        ...actual,
        sendErrorReport: vi.fn(),
        handleSdkError: vi.fn(),
    };
});

// A new mock per service, so that the drive and photos ones can be told apart.
vi.mock('./ScopeEvents', () => ({
    ScopeEvents: vi.fn(function () {
        return {
            subscribe: vi.fn(),
            unsubscribe: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
            getLatestEventId: vi.fn(async () => 'e-latest'),
            pollNow: vi.fn(),
            stop: vi.fn(),
        };
    }),
}));

const scopeEventsServices = () => vi.mocked(ScopeEvents).mock.results.map((result) => result.value);

const mockGetMyFilesRootFolder = vi.fn(async () => ({ treeEventScopeId: 'own-scope' }));
const mockGetMyPhotosRootFolder = vi.fn(async () => ({ treeEventScopeId: 'photos-scope' }));
// Distinct from the drive client, so that the client of each service can be told apart.
const mockPhotosClient = { getMyPhotosRootFolder: mockGetMyPhotosRootFolder };

vi.mock('../../../sdk', () => ({
    getDrive: vi.fn(() => ({ getMyFilesRootFolder: mockGetMyFilesRootFolder })),
    getDriveForPhotos: vi.fn(() => mockPhotosClient),
    DriveEventType: {
        NodeCreated: 'NodeCreated',
        NodeUpdated: 'NodeUpdated',
        NodeDeleted: 'NodeDeleted',
        SharedWithMeUpdated: 'SharedWithMeUpdated',
        TreeRefresh: 'TreeRefresh',
        TreeRemove: 'TreeRemove',
        FastForward: 'FastForward',
    },
}));

const mockNodeEntity: NodeEntity = {
    uid: 'test-node-uid',
    name: { ok: true, value: 'test-node' },
    type: 'folder',
} as NodeEntity;

describe('BusDriver', () => {
    let eventBus: ReturnType<typeof getBusDriver>;
    let consoleWarnSpy: MockInstance;

    beforeEach(() => {
        eventBus = getBusDriver();
        eventBus.clear();
        consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        eventBus.clear();
        consoleWarnSpy.mockRestore();
    });

    describe('subscribe and emit', () => {
        it('should call listener when event is emitted', async () => {
            const mockListener = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, mockListener);
            await eventBus.emit(testEvent, mockDriveClient);

            expect(mockListener).toHaveBeenCalledWith(testEvent, mockDriveClient);
            expect(mockListener).toHaveBeenCalledTimes(1);
        });

        it('should call multiple listeners for the same event type', async () => {
            const mockListener1 = vi.fn().mockResolvedValue(undefined);
            const mockListener2 = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, mockListener1);
            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, mockListener2);
            await eventBus.emit(testEvent, mockDriveClient);

            expect(mockListener1).toHaveBeenCalledWith(testEvent, mockDriveClient);
            expect(mockListener2).toHaveBeenCalledWith(testEvent, mockDriveClient);
        });

        it('should only call listeners for the correct event type', async () => {
            const trashListener = vi.fn().mockResolvedValue(undefined);
            const createListener = vi.fn().mockResolvedValue(undefined);
            const trashEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, trashListener);
            eventBus.subscribe(BusDriverEventName.CREATED_NODES, createListener);
            await eventBus.emit(trashEvent, mockDriveClient);

            expect(trashListener).toHaveBeenCalledWith(trashEvent, mockDriveClient);
            expect(createListener).not.toHaveBeenCalled();
        });
    });

    describe('unsubscribe', () => {
        it('should remove listener when unsubscribed', async () => {
            const mockListener = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            const unsubscribe = eventBus.subscribe(BusDriverEventName.TRASHED_NODES, mockListener);
            unsubscribe();
            await eventBus.emit(testEvent, mockDriveClient);

            expect(mockListener).not.toHaveBeenCalled();
        });

        it('should only remove the specific listener', async () => {
            const mockListener1 = vi.fn().mockResolvedValue(undefined);
            const mockListener2 = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            const unsubscribe1 = eventBus.subscribe(BusDriverEventName.TRASHED_NODES, mockListener1);
            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, mockListener2);
            unsubscribe1();
            await eventBus.emit(testEvent, mockDriveClient);

            expect(mockListener1).not.toHaveBeenCalled();
            expect(mockListener2).toHaveBeenCalledWith(testEvent, mockDriveClient);
        });
    });

    describe('event type enforcement', () => {
        it('should handle different event shapes correctly', async () => {
            const trashListener = vi.fn().mockResolvedValue(undefined);
            const createListener = vi.fn().mockResolvedValue(undefined);
            const bookmarkDeleteListener = vi.fn().mockResolvedValue(undefined);
            const acceptInvitationListener = vi.fn().mockResolvedValue(undefined);
            const rejectInvitationListener = vi.fn().mockResolvedValue(undefined);

            const trashEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            const createEvent: CreatedNodesEvent = {
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: mockNodeEntity.uid, parentUid: undefined }],
            };

            const deleteBookmarkEvent: DeleteBookmarksEvent = {
                type: BusDriverEventName.DELETE_BOOKMARKS,
                uids: ['bookmark-1'],
            };

            const acceptInvitationEvent: AcceptInvitationsEvent = {
                type: BusDriverEventName.ACCEPT_INVITATIONS,
                uids: [mockNodeEntity.uid],
            };

            const rejectInvitationEvent: RejectInvitationsEvent = {
                type: BusDriverEventName.REJECT_INVITATIONS,
                uids: ['invitation-1'],
            };

            const refreshShareWithMeEvent: RefreshShareWithMeEvent = {
                type: BusDriverEventName.REFRESH_SHARED_WITH_ME,
            };

            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, trashListener);
            eventBus.subscribe(BusDriverEventName.CREATED_NODES, createListener);
            eventBus.subscribe(BusDriverEventName.DELETE_BOOKMARKS, bookmarkDeleteListener);
            eventBus.subscribe(BusDriverEventName.ACCEPT_INVITATIONS, acceptInvitationListener);
            eventBus.subscribe(BusDriverEventName.REJECT_INVITATIONS, rejectInvitationListener);

            await eventBus.emit(trashEvent, mockDriveClient);
            await eventBus.emit(createEvent, mockDriveClient);
            await eventBus.emit(deleteBookmarkEvent, mockDriveClient);
            await eventBus.emit(acceptInvitationEvent, mockDriveClient);
            await eventBus.emit(rejectInvitationEvent, mockDriveClient);
            await eventBus.emit(refreshShareWithMeEvent, mockDriveClient);

            expect(trashListener).toHaveBeenCalledWith(trashEvent, mockDriveClient);
            expect(createListener).toHaveBeenCalledWith(createEvent, mockDriveClient);
            expect(bookmarkDeleteListener).toHaveBeenCalledWith(deleteBookmarkEvent, mockDriveClient);
            expect(acceptInvitationListener).toHaveBeenCalledWith(acceptInvitationEvent, mockDriveClient);
            expect(rejectInvitationListener).toHaveBeenCalledWith(rejectInvitationEvent, mockDriveClient);
        });
    });

    describe('error handling', () => {
        it('should handle listener errors gracefully', async () => {
            const errorListener = vi.fn().mockRejectedValue(new Error('Test error'));
            const successListener = vi.fn().mockResolvedValue(undefined);

            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, errorListener);
            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, successListener);

            await expect(eventBus.emit(testEvent, mockDriveClient)).resolves.not.toThrow();
            expect(errorListener).toHaveBeenCalled();
            expect(successListener).toHaveBeenCalled();
        });
    });

    describe('BusDriverEventName.ALL subscription', () => {
        it('should call ALL listener for any event type', async () => {
            const allListener = vi.fn().mockResolvedValue(undefined);
            const trashEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };
            const createEvent: CreatedNodesEvent = {
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: mockNodeEntity.uid, parentUid: undefined }],
            };
            const bookmarkEvent: DeleteBookmarksEvent = {
                type: BusDriverEventName.DELETE_BOOKMARKS,
                uids: ['bookmark1'],
            };

            const acceptInvitationEvent: AcceptInvitationsEvent = {
                type: BusDriverEventName.ACCEPT_INVITATIONS,
                uids: [mockNodeEntity.uid],
            };

            const rejectInvitationEvent: RejectInvitationsEvent = {
                type: BusDriverEventName.REJECT_INVITATIONS,
                uids: ['invitation1'],
            };

            const refreshShareWithMeEvent: RefreshShareWithMeEvent = {
                type: BusDriverEventName.REFRESH_SHARED_WITH_ME,
            };

            eventBus.subscribe(BusDriverEventName.ALL, allListener);
            await eventBus.emit(trashEvent, mockDriveClient);
            await eventBus.emit(createEvent, mockDriveClient);
            await eventBus.emit(bookmarkEvent, mockDriveClient);
            await eventBus.emit(acceptInvitationEvent, mockDriveClient);
            await eventBus.emit(rejectInvitationEvent, mockDriveClient);
            await eventBus.emit(refreshShareWithMeEvent, mockDriveClient);

            expect(allListener).toHaveBeenCalledTimes(6);
            expect(allListener).toHaveBeenCalledWith(trashEvent, mockDriveClient);
            expect(allListener).toHaveBeenCalledWith(createEvent, mockDriveClient);
            expect(allListener).toHaveBeenCalledWith(bookmarkEvent, mockDriveClient);
            expect(allListener).toHaveBeenCalledWith(acceptInvitationEvent, mockDriveClient);
            expect(allListener).toHaveBeenCalledWith(rejectInvitationEvent, mockDriveClient);
            expect(allListener).toHaveBeenCalledWith(refreshShareWithMeEvent, mockDriveClient);
        });

        it('should call both specific and ALL listeners when event is emitted', async () => {
            const specificListener = vi.fn().mockResolvedValue(undefined);
            const allListener = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            eventBus.subscribe(BusDriverEventName.TRASHED_NODES, specificListener);
            eventBus.subscribe(BusDriverEventName.ALL, allListener);
            await eventBus.emit(testEvent, mockDriveClient);

            expect(specificListener).toHaveBeenCalledWith(testEvent, mockDriveClient);
            expect(allListener).toHaveBeenCalledWith(testEvent, mockDriveClient);
            expect(specificListener).toHaveBeenCalledTimes(1);
            expect(allListener).toHaveBeenCalledTimes(1);
        });

        it('should be able to unsubscribe from ALL events', async () => {
            const allListener = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            const unsubscribe = eventBus.subscribe(BusDriverEventName.ALL, allListener);
            unsubscribe();
            await eventBus.emit(testEvent, mockDriveClient);

            expect(allListener).not.toHaveBeenCalled();
        });

        it('should handle multiple ALL listeners', async () => {
            const allListener1 = vi.fn().mockResolvedValue(undefined);
            const allListener2 = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            eventBus.subscribe(BusDriverEventName.ALL, allListener1);
            eventBus.subscribe(BusDriverEventName.ALL, allListener2);
            await eventBus.emit(testEvent, mockDriveClient);

            expect(allListener1).toHaveBeenCalledWith(testEvent, mockDriveClient);
            expect(allListener2).toHaveBeenCalledWith(testEvent, mockDriveClient);
        });

        it('should only remove specific ALL listener when unsubscribed', async () => {
            const allListener1 = vi.fn().mockResolvedValue(undefined);
            const allListener2 = vi.fn().mockResolvedValue(undefined);
            const testEvent: TrashedNodesEvent = {
                type: BusDriverEventName.TRASHED_NODES,
                uids: ['1'],
            };

            const unsubscribe1 = eventBus.subscribe(BusDriverEventName.ALL, allListener1);
            eventBus.subscribe(BusDriverEventName.ALL, allListener2);
            unsubscribe1();
            await eventBus.emit(testEvent, mockDriveClient);

            expect(allListener1).not.toHaveBeenCalled();
            expect(allListener2).toHaveBeenCalledWith(testEvent, mockDriveClient);
        });
    });

    describe('scope events', () => {
        beforeEach(() => {
            eventBus.resetEvents();
            vi.clearAllMocks();
        });

        it('should create one scope events service per client, lazily', async () => {
            expect(ScopeEvents).not.toHaveBeenCalled();

            await eventBus.subscribeSdkEventsMyUpdates('folders');
            await eventBus.subscribeSdkEventsMyUpdates('trash');
            await eventBus.subscribePhotosEventsMyUpdates('photos');

            expect(ScopeEvents).toHaveBeenCalledTimes(2);
            const [driveCall, photosCall] = vi.mocked(ScopeEvents).mock.calls;
            expect(driveCall[0].syncErrorShareType).toBe('main');
            expect(photosCall[0].syncErrorShareType).toBe('photo');
            await expect(driveCall[0].getOwnTreeEventScopeId()).resolves.toBe('own-scope');
            expect(photosCall[0].client).toBe(mockPhotosClient);
            await expect(photosCall[0].getOwnTreeEventScopeId()).resolves.toBe('photos-scope');
        });

        it('should pass the contexts of the own scopes to the service of their client', async () => {
            await eventBus.subscribeSdkEventsMyUpdates('folders');
            await eventBus.subscribePhotosEventsMyUpdates('photos');
            await eventBus.unsubscribeSdkEventsMyUpdates('folders');
            await eventBus.unsubscribePhotosEventsMyUpdates('photos');

            const [drive, photos] = scopeEventsServices();
            expect(drive.subscribe).toHaveBeenCalledWith('folders');
            expect(drive.unsubscribe).toHaveBeenCalledWith('folders');
            expect(photos.subscribe).toHaveBeenCalledWith('photos');
            expect(photos.unsubscribe).toHaveBeenCalledWith('photos');
            expect(drive.subscribe).toHaveBeenCalledTimes(1);
            expect(photos.subscribe).toHaveBeenCalledTimes(1);
        });

        it('should pass the contexts of other scopes to the service of their client', async () => {
            eventBus.subscribeSdkEventsScope('shared-folder', 'folders');
            eventBus.subscribePhotosEventsScope('shared-album', 'album-photos');
            await eventBus.unsubscribeSdkEventsScope('shared-folder', 'folders');
            await eventBus.unsubscribeSdkEventsScope('shared-album', 'album-photos', SdkClient.Photos);

            const [drive, photos] = scopeEventsServices();
            expect(drive.subscribe).toHaveBeenCalledWith('folders', 'shared-folder');
            expect(drive.unsubscribe).toHaveBeenCalledWith('folders', 'shared-folder');
            expect(photos.subscribe).toHaveBeenCalledWith('album-photos', 'shared-album');
            expect(photos.unsubscribe).toHaveBeenCalledWith('album-photos', 'shared-album');
        });

        it('should not create a service to unsubscribe or poll', async () => {
            await eventBus.unsubscribeSdkEventsMyUpdates('folders');
            await eventBus.unsubscribePhotosEventsMyUpdates('photos');
            await eventBus.unsubscribeSdkEventsScope('shared-folder', 'folders');
            await eventBus.pollSdkEventsMyUpdatesNow();

            expect(ScopeEvents).not.toHaveBeenCalled();
        });

        it('should poll My files on demand', async () => {
            await eventBus.subscribeSdkEventsMyUpdates('folders');
            await eventBus.subscribePhotosEventsMyUpdates('photos');

            await eventBus.pollSdkEventsMyUpdatesNow();

            const [drive, photos] = scopeEventsServices();
            expect(drive.pollNow).toHaveBeenCalledTimes(1);
            expect(photos.pollNow).not.toHaveBeenCalled();
        });

        it('should emit events of the service with its client', async () => {
            const emitInternalSpy = vi.spyOn(eventBus as any, 'emitInternal');
            await eventBus.subscribeSdkEventsMyUpdates('folders');
            const { onEvent } = vi.mocked(ScopeEvents).mock.calls[0][0];

            await onEvent({
                type: 'NodeDeleted',
                nodeUid: 'uid',
                treeEventScopeId: 'own-scope',
                eventId: 'e-1',
            } as any);

            expect(emitInternalSpy).toHaveBeenCalledWith(
                { type: BusDriverEventName.DELETED_NODES, uids: ['uid'] },
                expect.objectContaining({ getMyFilesRootFolder: expect.any(Function) })
            );
        });

        it('should emit events of the photos service with the photos client', async () => {
            const emitInternalSpy = vi.spyOn(eventBus as any, 'emitInternal');
            await eventBus.subscribePhotosEventsMyUpdates('photos');
            const { onEvent } = vi.mocked(ScopeEvents).mock.calls[0][0];

            await onEvent({
                type: 'NodeDeleted',
                nodeUid: 'uid',
                treeEventScopeId: 'photos-scope',
                eventId: 'e-1',
            } as any);

            expect(emitInternalSpy).toHaveBeenCalledWith(
                { type: BusDriverEventName.DELETED_NODES, uids: ['uid'] },
                mockPhotosClient
            );
        });

        it('should add search as a listener of My files', async () => {
            const consumer = { id: 'search', cursor: 'e-1', onEvent: vi.fn() };

            eventBus.subscribeEventsConsumer('own-scope', consumer);
            eventBus.unsubscribeEventsConsumer('own-scope', 'search');

            const [drive] = scopeEventsServices();
            expect(drive.addListener).toHaveBeenCalledWith({
                ...consumer,
                treeEventScopeId: 'own-scope',
            });
            expect(drive.removeListener).toHaveBeenCalledWith('search');
            await expect(eventBus.getLatestEventId('own-scope')).resolves.toBe('e-latest');
        });

        it('should stop both services on reset and create new ones afterwards', async () => {
            await eventBus.subscribeSdkEventsMyUpdates('folders');
            await eventBus.subscribePhotosEventsMyUpdates('photos');
            const [drive, photos] = scopeEventsServices();

            eventBus.resetEvents();

            expect(drive.stop).toHaveBeenCalledTimes(1);
            expect(photos.stop).toHaveBeenCalledTimes(1);

            await eventBus.subscribeSdkEventsMyUpdates('folders');
            expect(ScopeEvents).toHaveBeenCalledTimes(3);
        });
    });

    describe('handleSdkEvent', () => {
        let eventBus: ReturnType<typeof getBusDriver>;
        let emitInternalSpy: MockInstance;

        beforeEach(() => {
            eventBus = getBusDriver();
            eventBus.clear();
            emitInternalSpy = vi.spyOn(eventBus as any, 'emitInternal');
        });

        afterEach(() => {
            emitInternalSpy.mockRestore();
        });

        it('should handle NodeCreated SDK event correctly', async () => {
            const mockDriveEvent = {
                type: 'NodeCreated',
                nodeUid: 'node-123',
                parentNodeUid: 'parent-456',
                isTrashed: false,
                isShared: true,
            };

            await (eventBus as any).handleSdkEvent(mockDriveEvent, mockDriveClient);

            expect(emitInternalSpy).toHaveBeenCalledWith(
                {
                    type: BusDriverEventName.CREATED_NODES,
                    items: [
                        {
                            uid: 'node-123',
                            parentUid: 'parent-456',
                            isTrashed: false,
                            isShared: true,
                        },
                    ],
                },
                mockDriveClient
            );
            expect(emitInternalSpy).toHaveBeenCalledTimes(1);
        });

        it('should handle NodeUpdated SDK event correctly', async () => {
            const mockDriveEvent = {
                type: 'NodeUpdated',
                nodeUid: 'node-789',
                parentNodeUid: 'parent-101',
                isTrashed: true,
                isShared: false,
            };

            await (eventBus as any).handleSdkEvent(mockDriveEvent, mockDriveClient);

            expect(emitInternalSpy).toHaveBeenCalledWith(
                {
                    type: BusDriverEventName.UPDATED_NODES,
                    items: [
                        {
                            uid: 'node-789',
                            parentUid: 'parent-101',
                            isTrashed: true,
                            isShared: false,
                        },
                    ],
                },
                mockDriveClient
            );
            expect(emitInternalSpy).toHaveBeenCalledTimes(1);
        });

        it('should handle NodeDeleted SDK event correctly', async () => {
            const mockDriveEvent = {
                type: 'NodeDeleted',
                nodeUid: 'deleted-node-123',
            };

            await (eventBus as any).handleSdkEvent(mockDriveEvent, mockDriveClient);

            expect(emitInternalSpy).toHaveBeenCalledWith(
                { type: BusDriverEventName.DELETED_NODES, uids: ['deleted-node-123'] },
                mockDriveClient
            );
            expect(emitInternalSpy).toHaveBeenCalledTimes(1);
        });

        it('should handle SharedWithMeUpdated SDK event correctly', async () => {
            const mockDriveEvent = {
                type: 'SharedWithMeUpdated',
            };

            await (eventBus as any).handleSdkEvent(mockDriveEvent, mockDriveClient);

            expect(emitInternalSpy).toHaveBeenCalledWith(
                { type: BusDriverEventName.REFRESH_SHARED_WITH_ME },
                mockDriveClient
            );
            expect(emitInternalSpy).toHaveBeenCalledTimes(1);
        });

        it('should handle TreeRefresh SDK event as tree refresh', async () => {
            await (eventBus as any).handleSdkEvent(
                { type: 'TreeRefresh', treeEventScopeId: 'scope1' },
                mockDriveClient
            );

            expect(emitInternalSpy).toHaveBeenCalledWith(
                { type: BusDriverEventName.REFRESH_TREE, treeEventScopeId: 'scope1' },
                mockDriveClient
            );
            expect(emitInternalSpy).toHaveBeenCalledTimes(1);
        });

        it('should ignore FastForward SDK event', async () => {
            await (eventBus as any).handleSdkEvent(
                { type: 'FastForward', treeEventScopeId: 'scope1' },
                mockDriveClient
            );

            expect(emitInternalSpy).not.toHaveBeenCalled();
        });

        it('should handle unknown SDK event types gracefully', async () => {
            const mockDriveEvent = {
                type: 'UnknownEventType',
                nodeUid: 'some-node',
            };

            await (eventBus as any).handleSdkEvent(mockDriveEvent, mockDriveClient);

            expect(emitInternalSpy).not.toHaveBeenCalled();
        });

        it('should handle SDK events with undefined parent correctly', async () => {
            const mockDriveEvent = {
                type: 'NodeCreated',
                nodeUid: 'root-node-123',
                parentNodeUid: undefined,
                isTrashed: false,
                isShared: false,
            };

            await (eventBus as any).handleSdkEvent(mockDriveEvent, mockDriveClient);

            expect(emitInternalSpy).toHaveBeenCalledWith(
                {
                    type: BusDriverEventName.CREATED_NODES,
                    items: [
                        {
                            uid: 'root-node-123',
                            parentUid: undefined,
                            isTrashed: false,
                            isShared: false,
                        },
                    ],
                },
                mockDriveClient
            );
        });

        it('should handle errors in handleSdkEvent and report them', async () => {
            emitInternalSpy.mockRejectedValue(new Error('Emit failed'));

            const mockDriveEvent = {
                type: 'NodeCreated',
                nodeUid: 'node-123',
                parentNodeUid: 'parent-456',
                isTrashed: false,
                isShared: false,
            };

            await (eventBus as any).handleSdkEvent(mockDriveEvent, mockDriveClient);
        });
    });

    describe('own scopes', () => {
        beforeEach(() => {
            eventBus.resetEvents();
            vi.clearAllMocks();
        });

        it('asks the service of each client whether a scope is its own scope', async () => {
            const service = (ownScope: string) =>
                ({
                    subscribe: vi.fn(),
                    stop: vi.fn(),
                    isOwnScope: (id: string) => id === ownScope,
                }) as unknown as ScopeEvents;
            vi.mocked(ScopeEvents)
                .mockImplementationOnce(function () {
                    return service('own-scope');
                })
                .mockImplementationOnce(function () {
                    return service('own-photos-scope');
                });

            expect(eventBus.isMyFilesScope('own-scope')).toBe(false);

            await eventBus.subscribeSdkEventsMyUpdates('context');
            await eventBus.subscribePhotosEventsMyUpdates('context');

            expect(eventBus.isMyFilesScope('own-scope')).toBe(true);
            expect(eventBus.isMyPhotosScope('own-photos-scope')).toBe(true);
            expect(eventBus.isMyFilesScope('own-photos-scope')).toBe(false);
            expect(eventBus.isMyPhotosScope('own-scope')).toBe(false);
            expect(eventBus.isMyFilesOrPhotosScope('own-scope')).toBe(true);
            expect(eventBus.isMyFilesOrPhotosScope('own-photos-scope')).toBe(true);
            expect(eventBus.isMyFilesOrPhotosScope('shared-scope')).toBe(false);
        });
    });
});

describe('resetBusDriverForTest', () => {
    it('makes the next getBusDriver call create a fresh instance', () => {
        const previous = getBusDriver();

        resetBusDriverForTest();

        expect(getBusDriver()).not.toBe(previous);
        expect(getBusDriver()).toBe(getBusDriver());
    });

    it('stops the subscriptions of the previous instance', async () => {
        const unsubscribe = vi.fn();
        const coreEventManager = { subscribe: vi.fn(() => unsubscribe) } as unknown as EventManager<unknown>;
        const previous = getBusDriver();
        const listener = vi.fn();
        previous.subscribe(BusDriverEventName.TRASHED_NODES, listener);
        await previous.subscribeSdkDriveEvents('test', coreEventManager);

        resetBusDriverForTest();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
        await previous.emit({ type: BusDriverEventName.TRASHED_NODES, uids: ['1'] }, mockDriveClient);
        expect(listener).not.toHaveBeenCalled();
    });
});
