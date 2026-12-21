import type { DriveDocument } from '../../types/documents';
import type { SearchService } from './searchService';

// Real encryption, in-memory storage: what lands in the store is exactly what IndexedDB would hold.
// `vi.doMock` + dynamic import, as in `searchService.keyRecovery.test.ts` (fresh module graph per test).

const CANARY = 'canary-salary-figures-7f3a';

const document = (id: string): DriveDocument => ({
    id,
    name: `${CANARY}-name.md`,
    content: `The ${CANARY} for 2027 are confidential.`,
    mimeType: 'text/markdown',
    size: 0,
    modifiedTime: 0,
    folderId: 'folder',
    folderPath: `/${CANARY}-folder`,
    spaceId: 'space',
});

let userCount = 0;

async function setup(
    options: {
        store?: Map<string, unknown>;
        keyAvailable?: boolean;
        saveSearchBlob?: (name: string, data: unknown, store: Map<string, unknown>) => Promise<void>;
    } = {}
) {
    const store = options.store ?? new Map<string, unknown>();
    const removed: string[] = [];
    vi.doMock('../../indexedDb/db', () => ({
        DbApi: vi.fn().mockImplementation(function () {
            return {
                initialize: async () => undefined,
                loadSearchBlob: async (name: string) => store.get(name) ?? null,
                saveSearchBlob: async (
                    name: string,
                    data: unknown,
                    _tx: unknown,
                    companion?: { name: string; data: string }
                ) => {
                    if (options.saveSearchBlob) {
                        await options.saveSearchBlob(name, data, store);
                    } else {
                        store.set(name, data);
                    }
                    if (companion) {
                        store.set(companion.name, companion.data);
                    }
                },
                removeSearchBlob: async (name: string) => {
                    removed.push(name);
                    store.delete(name);
                },
            };
        }),
    }));
    const crypto = await import('../../crypto');
    const { SearchService } = await import('./searchService');
    return { store, removed, crypto, SearchService };
}

/** A service for one user whose search key is `key`, or unavailable when `key` is null. */
function serviceWithKey(serviceClass: typeof SearchService, userId: string, key: string | null) {
    const service = serviceClass.get(userId);
    vi.spyOn(service, 'getSearchIndexKey').mockImplementation(async () => {
        if (key === null) {
            throw new Error('User ID and master key required to get search index key');
        }
        return key;
    });
    return service;
}

const storedText = (store: Map<string, unknown>) =>
    [...store.values()].map((value) => (typeof value === 'string' ? value : JSON.stringify(value))).join('\n');

function installTabLocks() {
    const queues = new Map<string, Promise<unknown>>();
    const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
    Object.defineProperty(navigator, 'locks', {
        configurable: true,
        value: {
            request: (name: string, callback: LockGrantedCallback<Promise<unknown>>) => {
                const next = (queues.get(name) ?? Promise.resolve()).then(() => callback({ name, mode: 'exclusive' }));
                queues.set(
                    name,
                    next.catch(() => {})
                );
                return next;
            },
        },
    });
    return () => {
        if (originalLocks) {
            Object.defineProperty(navigator, 'locks', originalLocks);
        } else {
            Reflect.deleteProperty(navigator, 'locks');
        }
    };
}

describe('search index at rest', () => {
    afterEach(() => {
        vi.resetModules();
        vi.restoreAllMocks();
    });

    it('stores project file text, names and paths only encrypted, and reads them back', async () => {
        userCount += 1;
        const userId = `at-rest-${userCount}`;
        const { store, crypto, SearchService } = await setup();
        const key = crypto.generateSearchIndexKeyBase64();

        await serviceWithKey(SearchService, userId, key).indexDocuments([document('doc-1')]);

        expect(store.has('drive_manifest')).toBe(true);
        expect(store.has('bm25_index')).toBe(true);
        expect(storedText(store)).not.toContain(CANARY);
        expect(storedText(store)).not.toContain('canary');
        expect(() => JSON.parse(store.get('drive_manifest') as string)).toThrow();

        vi.resetModules();
        const reloaded = await setup({ store });
        const documents = await serviceWithKey(reloaded.SearchService, userId, key).getDriveDocuments();
        expect(documents.map((doc: DriveDocument) => doc.id)).toEqual(['doc-1']);
    });

    it.each([
        ['a string', (json: string) => json],
        ['bytes', (json: string) => new TextEncoder().encode(json)],
    ])('migrates a plaintext manifest stored as %s by older versions to encrypted storage', async (_, encode) => {
        userCount += 1;
        const userId = `at-rest-${userCount}`;
        const store = new Map<string, unknown>([
            ['drive_manifest', encode(JSON.stringify([document('legacy')]))],
            ['bm25_index', JSON.stringify({ legacy: CANARY })],
        ]);
        const { removed, crypto, SearchService } = await setup({ store });
        const key = crypto.generateSearchIndexKeyBase64();

        const documents = await serviceWithKey(SearchService, userId, key).getDriveDocuments();

        expect(documents.map((doc: DriveDocument) => doc.id)).toEqual(['legacy']);
        expect(removed).toEqual([]);
        expect(storedText(store)).not.toContain(CANARY);
        expect(() => JSON.parse(store.get('drive_manifest') as string)).toThrow();

        vi.resetModules();
        const reloaded = await setup({ store });
        const service = serviceWithKey(reloaded.SearchService, userId, key);
        expect((await service.getDriveDocuments()).map((doc: DriveDocument) => doc.id)).toEqual(['legacy']);
    });

    it('drops a manifest that is neither readable ciphertext nor a plaintext manifest', async () => {
        userCount += 1;
        const store = new Map<string, unknown>([
            ['drive_manifest', 'not-json-and-not-ciphertext'],
            ['bm25_index', 'x'],
        ]);
        const { removed, crypto, SearchService } = await setup({ store });

        const service = serviceWithKey(SearchService, `at-rest-${userCount}`, crypto.generateSearchIndexKeyBase64());

        expect(await service.getDriveDocuments()).toEqual([]);
        expect(removed).toEqual(expect.arrayContaining(['drive_manifest', 'bm25_index']));
        expect(store.has('drive_manifest')).toBe(false);
    });

    it('rejects a blob moved in from another name', async () => {
        userCount += 1;
        const userId = `at-rest-${userCount}`;
        const { store, crypto, SearchService } = await setup();
        const key = crypto.generateSearchIndexKeyBase64();
        await serviceWithKey(SearchService, userId, key).indexDocuments([document('doc-1')]);
        store.set('drive_manifest', store.get('bm25_index'));

        vi.resetModules();
        const reloaded = await setup({ store });

        expect(await serviceWithKey(reloaded.SearchService, userId, key).getDriveDocuments()).toEqual([]);
        expect(store.has('drive_manifest')).toBe(false);
    });

    it('writes nothing, and keeps what is stored, while the search key is unavailable', async () => {
        userCount += 1;
        const userId = `at-rest-${userCount}`;
        const { store, crypto, SearchService } = await setup();
        const key = crypto.generateSearchIndexKeyBase64();
        await serviceWithKey(SearchService, userId, key).indexDocuments([document('doc-1')]);
        const before = new Map(store);

        vi.resetModules();
        const locked = await setup({ store });
        const service = serviceWithKey(locked.SearchService, userId, null);
        await service.indexDocuments([document('doc-2')]);

        expect(store).toEqual(before);
        expect(storedText(store)).not.toContain(CANARY);
    });

    it('writes only encrypted manifest checkpoints until recovery finishes and restores search across a restart', async () => {
        const userId = 'interrupted-recovery';
        const writes: string[] = [];
        const { store, crypto, SearchService } = await setup({
            saveSearchBlob: async (name, data, blobs) => {
                writes.push(name);
                blobs.set(name, data);
            },
        });
        const key = crypto.generateSearchIndexKeyBase64();
        const first = serviceWithKey(SearchService, userId, key);
        await first.ensureManifestReady();
        expect(first.startRehydration()).toBe(true);
        await first.indexDocuments([document('one'), document('two')]);
        await first.indexDocuments([{ ...document('three'), content: 'kumquatledger' }]);

        expect(writes).toEqual(['drive_manifest', 'drive_manifest']);
        expect(storedText(store)).not.toContain(CANARY);
        expect(storedText(store)).not.toContain('kumquatledger');

        vi.resetModules();
        const resumed = serviceWithKey((await setup({ store })).SearchService, userId, key);
        expect((await resumed.getDriveDocuments()).map(({ id }) => id)).toEqual(['one', 'two', 'three']);
        const emptyState = { conversations: {}, messages: {}, spaces: {} };
        const expectedMatch = expect.objectContaining({ type: 'document', documentId: 'three' });
        expect(await resumed.searchAsync('kumquatledger', emptyState)).toEqual([expectedMatch]);
        expect(resumed.startRehydration()).toBe(true);
        await resumed.finishRehydration(true);

        expect(store.has('bm25_index')).toBe(true);
        expect(storedText(store)).not.toContain('kumquatledger');
        vi.resetModules();
        const completed = serviceWithKey((await setup({ store })).SearchService, userId, key);
        await completed.ensureManifestReady();
        expect(completed.startRehydration()).toBe(false);
        expect(await completed.searchAsync('kumquatledger', emptyState)).toEqual([expectedMatch]);
    });

    it.each([
        { failedBlob: 'drive_manifest', durable: ['first'] },
        { failedBlob: 'bm25_index', durable: ['first', 'second'] },
    ])(
        'releases waiters and resumes the last durable checkpoint after a $failedBlob write fails',
        async ({ failedBlob, durable }) => {
            const userId = 'failed-recovery-write';
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            let rejectWrite = false;
            const { store, crypto, SearchService } = await setup({
                saveSearchBlob: async (name, data, blobs) => {
                    if (rejectWrite && name === failedBlob) {
                        throw new Error('Simulated storage failure');
                    }
                    blobs.set(name, data);
                },
            });
            const key = crypto.generateSearchIndexKeyBase64();
            const running = serviceWithKey(SearchService, userId, key);
            await running.ensureManifestReady();
            expect(running.startRehydration()).toBe(true);
            await running.indexDocuments([document('first')]);

            rejectWrite = true;
            await running.indexDocuments([document('second')]);
            const waiter = running.waitForRehydration();
            await running.finishRehydration(true);
            await waiter;
            expect(running.rehydrationActive).toBe(false);
            expect(warn).toHaveBeenCalledWith(expect.stringContaining('Failed to persist'), expect.any(Error));

            vi.resetModules();
            const resumed = serviceWithKey((await setup({ store })).SearchService, userId, key);
            expect((await resumed.getDriveDocuments()).map(({ id }) => id)).toEqual(durable);
            expect(resumed.startRehydration()).toBe(true);
            await resumed.indexDocuments([document('second')]);
            await resumed.finishRehydration(true);

            vi.resetModules();
            const completed = serviceWithKey((await setup({ store })).SearchService, userId, key);
            expect((await completed.getDriveDocuments()).map(({ id }) => id)).toEqual(['first', 'second']);
            expect(completed.startRehydration()).toBe(false);
        }
    );

    it('keeps one recovery owner until the completed snapshot is stored', async () => {
        userCount += 1;
        const snapshotStarted = Promise.withResolvers<void>();
        const snapshotWrite = Promise.withResolvers<void>();
        let holdSnapshot = false;
        const { crypto, SearchService } = await setup({
            saveSearchBlob: async (name, data, store) => {
                if (name === 'bm25_index' && holdSnapshot) {
                    snapshotStarted.resolve();
                    await snapshotWrite.promise;
                }
                store.set(name, data);
            },
        });
        const service = serviceWithKey(
            SearchService,
            `recovery-owner-${userCount}`,
            crypto.generateSearchIndexKeyBase64()
        );
        await service.getDriveDocuments();
        expect(service.startRehydration()).toBe(true);

        holdSnapshot = true;
        const earlyWaiter = service.waitForRehydration();
        const completion = service.finishRehydration(true);
        await snapshotStarted.promise;

        const startedAnotherRecovery = service.startRehydration();
        expect(startedAnotherRecovery).toBe(false);
        let waiterFinished = false;
        const waiter = service.waitForRehydration().then(() => {
            waiterFinished = true;
        });
        await Promise.resolve();
        expect(waiterFinished).toBe(false);

        snapshotWrite.resolve();
        await Promise.all([completion, earlyWaiter, waiter]);
        expect(waiterFinished).toBe(true);
    });

    it('persists recovery completion after a checkpoint already writing to storage', async () => {
        const userId = 'checkpoint-before-completion';
        const checkpointStarted = Promise.withResolvers<void>();
        const releaseCheckpoint = Promise.withResolvers<void>();
        const { store, crypto, SearchService } = await setup({
            saveSearchBlob: async (name, data, blobs) => {
                if (name === 'drive_manifest' && !blobs.has('bm25_index')) {
                    checkpointStarted.resolve();
                    await releaseCheckpoint.promise;
                }
                blobs.set(name, data);
            },
        });
        const key = crypto.generateSearchIndexKeyBase64();
        const service = serviceWithKey(SearchService, userId, key);
        await service.getDriveDocuments();
        expect(service.startRehydration()).toBe(true);

        const checkpoint = service.indexDocuments([document('checkpoint')]);
        await checkpointStarted.promise;
        const completion = service.finishRehydration(true);
        expect(store.has('bm25_index')).toBe(false);

        releaseCheckpoint.resolve();
        await Promise.all([checkpoint, completion]);

        vi.resetModules();
        const reloaded = await setup({ store });
        const reopened = serviceWithKey(reloaded.SearchService, userId, key);
        expect((await reopened.getDriveDocuments()).map((doc) => doc.id)).toEqual(['checkpoint']);
        expect(reopened.startRehydration()).toBe(false);
    });

    it('preserves a second tab upload when recovery finalizes an older generation', async () => {
        const { store, crypto, SearchService } = await setup();
        const userId = 'upload-from-another-tab';
        const key = crypto.generateSearchIndexKeyBase64();
        const recovery = serviceWithKey(SearchService, userId, key);
        await recovery.ensureManifestReady();
        expect(recovery.startRehydration()).toBe(true);
        await recovery.indexDocuments([document('drive-file')]);

        vi.resetModules();
        const uploader = serviceWithKey((await setup({ store })).SearchService, userId, key);
        await uploader.indexDocuments([document('project-file')]);
        await recovery.finishRehydration(true);

        vi.resetModules();
        const reopened = serviceWithKey((await setup({ store })).SearchService, userId, key);
        expect((await reopened.getDriveDocuments()).map((doc) => doc.id)).toEqual(['drive-file', 'project-file']);
        expect(reopened.startRehydration()).toBe(true);
        await reopened.finishRehydration(true);

        vi.resetModules();
        const completed = serviceWithKey((await setup({ store })).SearchService, userId, key);
        expect((await completed.getDriveDocuments()).map((doc) => doc.id)).toEqual(['drive-file', 'project-file']);
        expect(completed.startRehydration()).toBe(false);
    });

    it('preserves a second tab upload between recovery batches', async () => {
        const restoreLocks = installTabLocks();
        try {
            const { store, crypto, SearchService } = await setup();
            const userId = 'upload-between-batches';
            const key = crypto.generateSearchIndexKeyBase64();
            const recovery = serviceWithKey(SearchService, userId, key);
            await recovery.ensureManifestReady();
            expect(recovery.startRehydration()).toBe(true);
            await recovery.indexDocuments([document('first-batch')]);

            vi.resetModules();
            const uploader = serviceWithKey((await setup({ store })).SearchService, userId, key);
            await uploader.indexDocuments([document('project-file')]);
            await recovery.indexDocuments([document('last-batch')]);
            await recovery.finishRehydration(true);

            vi.resetModules();
            const reopened = serviceWithKey((await setup({ store })).SearchService, userId, key);
            expect((await reopened.getDriveDocuments()).map((doc) => doc.id)).toEqual([
                'first-batch',
                'project-file',
                'last-batch',
            ]);
            expect(reopened.startRehydration()).toBe(false);
        } finally {
            restoreLocks();
        }
    });

    it('resolves a deletion against the latest folder membership from another tab', async () => {
        const restoreLocks = installTabLocks();
        try {
            const { store, crypto, SearchService } = await setup();
            const userId = 'delete-in-a-stale-tab';
            const key = crypto.generateSearchIndexKeyBase64();
            const stale = serviceWithKey(SearchService, userId, key);
            await stale.ensureManifestReady();

            vi.resetModules();
            const writer = serviceWithKey((await setup({ store })).SearchService, userId, key);
            await writer.indexDocuments([document('deleted')]);

            expect(await stale.removeDriveFileFromFolders('deleted', new Set(['other-folder']))).toBeUndefined();
            expect(await stale.removeDriveFileFromFolders('deleted', new Set(['folder']))).toBe('folder');

            vi.resetModules();
            const reopened = serviceWithKey((await setup({ store })).SearchService, userId, key);
            expect(await reopened.getDriveDocuments()).toEqual([]);
        } finally {
            restoreLocks();
        }
    });

    it('reloads a completed manifest before a second tab can resume an old checkpoint', async () => {
        const restoreLocks = installTabLocks();
        try {
            const { store, crypto, SearchService } = await setup();
            const userId = 'two-recovery-tabs';
            const key = crypto.generateSearchIndexKeyBase64();
            const first = serviceWithKey(SearchService, userId, key);
            const checkpoint = Promise.withResolvers<void>();
            const finishFirst = Promise.withResolvers<void>();
            const firstRecovery = first.withDriveRecoveryLock(async () => {
                await first.ensureManifestReady();
                expect(first.startRehydration()).toBe(true);
                await first.indexDocuments([document('drive-file')]);
                checkpoint.resolve();
                await finishFirst.promise;
                await first.indexDocuments([document('project-file')]);
                await first.finishRehydration(true);
            });
            await checkpoint.promise;

            vi.resetModules();
            const secondTab = await setup({ store });
            const second = serviceWithKey(secondTab.SearchService, userId, key);
            expect((await second.getDriveDocuments()).map((doc) => doc.id)).toEqual(['drive-file']);
            const secondRecovery = second.withDriveRecoveryLock(async () => {
                expect(second.startRehydration()).toBe(false);
                expect((await second.getDriveDocuments()).map((doc) => doc.id)).toEqual(['drive-file', 'project-file']);
            });

            finishFirst.resolve();
            await Promise.all([firstRecovery, secondRecovery]);
        } finally {
            restoreLocks();
        }
    });
});
