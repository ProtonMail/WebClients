import { readFileSync } from 'fs';

import { initSync } from '@proton/proton-foundation-search';

import { type IndexableConversation, SearchEngine } from './SearchEngine';
import type { CryptoAdapter } from './adapters/CryptoAdapter';
import type { DatabaseAdapter } from './adapters/DatabaseAdapter';

const passthroughCrypto: CryptoAdapter = {
    setSearchIndexKey: () => {},
    deriveSearchDek: async () => ({}) as CryptoKey,
    encrypt: async (data) => data.toBase64(),
    decrypt: async (encrypted) =>
        typeof encrypted === 'string' ? (Uint8Array.fromBase64(encrypted) as Uint8Array<ArrayBuffer>) : encrypted,
};

function memoryDatabase(store: Map<string, Uint8Array<ArrayBuffer> | string>): DatabaseAdapter {
    return {
        saveSearchBlob: async (name, data) => {
            store.set(name, data);
        },
        loadSearchBlob: async (name) => store.get(name) ?? null,
        removeSearchBlob: async (name) => {
            store.delete(name);
        },
        removeSearchBlobs: async (names) => names.forEach((name) => store.delete(name)),
        listSearchBlobNames: async () => [...store.keys()],
        clearEngineBlobs: async () => store.clear(),
        checkSearchStatus: async () => ({ tableExists: true, hasEntries: store.size > 0, entryCount: store.size }),
    };
}

const chat = (id: string, content: string): IndexableConversation => ({
    id,
    title: `Chat ${id}`,
    messages: [
        { role: 'user', content },
        { role: 'assistant', content: `Answer about ${content}` },
    ],
    fingerprint: content,
});

describe('SearchEngine cleanup', () => {
    beforeAll(() => {
        initSync({
            module: readFileSync(require.resolve('@proton/proton-foundation-search/proton_foundation_search_bg.wasm')),
        });
    });

    let store: Map<string, Uint8Array<ArrayBuffer> | string>;
    let engine: SearchEngine;

    beforeEach(async () => {
        store = new Map();
        engine = new SearchEngine('user', passthroughCrypto, memoryDatabase(store));
        await engine.ensureCompatibleBlobFormat();
        await engine.indexConversations(
            Array.from({ length: 5 }, (_, i) => chat(`c${i}`, `topic${i} pelican harbour`)),
            []
        );
    });

    it('removes the blob versions that re-indexing a chat superseded', async () => {
        const indexedSize = store.size;
        for (let edit = 0; edit < 5; edit++) {
            await engine.indexConversations([chat('c0', `topic0 pelican harbour edit${edit}`)], []);
        }
        expect(store.size).toBeGreaterThan(indexedSize);

        const beforeCleanup = store.size;
        const { released } = await engine.cleanup();

        expect(released).toBeGreaterThan(0);
        expect(store.size).toBe(beforeCleanup - released);
        const liveSize = store.size;
        await expect(engine.cleanup()).resolves.toEqual({ released: 0, orphans: 0 });
        expect(store.size).toBe(liveSize);
        const results = await engine.performSearch('edit4');
        expect(results.map(([, id]) => id)).toEqual(['c0']);
    });

    it('reclaims what an earlier session superseded', async () => {
        for (let edit = 0; edit < 3; edit++) {
            await engine.indexConversations([chat('c1', `topic1 pelican edit${edit}`)], []);
        }
        const restarted = new SearchEngine('user', passthroughCrypto, memoryDatabase(store));

        const { released } = await restarted.cleanup();

        expect(released).toBeGreaterThan(0);
        expect((await restarted.performSearch('pelican')).length).toBe(5);
    });

    it('removes orphaned engine blobs and keeps the blobs Lumo writes itself', async () => {
        const orphan = 'ABCDEF0123456789ABCDEF0123456789';
        store.set(orphan, 'left by an interrupted write');
        store.set('bm25_index', 'project file index');
        store.set('search_index_key', 'wrapped key');

        const { orphans } = await engine.cleanup();

        expect(orphans).toBe(1);
        expect(store.has(orphan)).toBe(false);
        expect(store.has('bm25_index')).toBe(true);
        expect(store.has('search_index_key')).toBe(true);
        expect(store.has('conversation_manifest')).toBe(true);
        expect((await engine.performSearch('pelican')).length).toBe(5);
    });

    it('tells another tab its engine is stale once the index changed', async () => {
        const otherTab = new SearchEngine('user', passthroughCrypto, memoryDatabase(store));
        await otherTab.ensureCompatibleBlobFormat();
        expect(await otherTab.isStale()).toBe(false);

        await engine.indexConversations([chat('c2', 'topic2 pelican lighthouse')], []);
        expect(await otherTab.isStale()).toBe(true);
        expect(await engine.isStale()).toBe(false);

        const reloaded = new SearchEngine('user', passthroughCrypto, memoryDatabase(store));
        await reloaded.ensureCompatibleBlobFormat();
        await engine.cleanup();
        expect(await reloaded.isStale()).toBe(true);
    });

    it('deletes nothing until searches that started earlier are done, then marks the index changed', async () => {
        await engine.indexConversations([chat('c3', 'topic3 pelican edit')], []);
        const sizeBefore = store.size;
        let sizeWhenExclusive = 0;
        let staleWhenExclusive = true;
        const otherTab = new SearchEngine('user', passthroughCrypto, memoryDatabase(store));
        await otherTab.ensureCompatibleBlobFormat();

        await engine.cleanup(async (task) => {
            sizeWhenExclusive = store.size;
            staleWhenExclusive = await otherTab.isStale();
            await task();
        });

        expect(sizeWhenExclusive).toBe(sizeBefore);
        expect(staleWhenExclusive).toBe(false);
        expect(await otherTab.isStale()).toBe(true);
        expect(store.size).toBeLessThan(sizeBefore);
    });

    it('leaves other tabs alone when there is nothing to clean up', async () => {
        await engine.cleanup();
        const otherTab = new SearchEngine('user', passthroughCrypto, memoryDatabase(store));
        await otherTab.ensureCompatibleBlobFormat();
        const exclusive = vi.fn((task: () => Promise<void>) => task());

        await expect(engine.cleanup(exclusive)).resolves.toEqual({ released: 0, orphans: 0 });

        expect(exclusive).not.toHaveBeenCalled();
        expect(await otherTab.isStale()).toBe(false);
    });

    it('removes engine blobs no manifest references', async () => {
        const unreachable = new Map<string, Uint8Array<ArrayBuffer> | string>([
            ['ABCDEF0123456789ABCDEF0123456789', 'unknown'],
            ['drive_manifest', 'project files'],
        ]);
        const fresh = new SearchEngine('user', passthroughCrypto, memoryDatabase(unreachable));

        await expect(fresh.cleanup()).resolves.toEqual({ released: 0, orphans: 1 });
        expect(unreachable.has('ABCDEF0123456789ABCDEF0123456789')).toBe(false);
        expect(unreachable.has('drive_manifest')).toBe(true);
    });
});
