import 'fake-indexeddb/auto';
import { deleteDB, openDB } from 'idb';

import { openContentSearchDB } from './open';
import { getDBName } from './schema';

describe('openContentSearchDB', () => {
    it('closes an open connection instead of blocking a delete of the database', async () => {
        const db = await openContentSearchDB('blocking-user');
        await db.put('config', 'enabled', 'status');
        const blocked = vi.fn();

        // Without the fix, this never resolves and the test times out.
        await deleteDB(getDBName('blocking-user'), { blocked });

        expect(blocked).not.toHaveBeenCalled();
        await expect(db.get('config', 'status')).rejects.toThrow();
        const reopened = await openContentSearchDB('blocking-user');
        try {
            expect(await reopened.get('config', 'status')).toBeUndefined();
        } finally {
            reopened.close();
        }
    });

    it('tells the holder when another connection closes it', async () => {
        const onClosed = vi.fn();
        await openContentSearchDB('closed-user', onClosed);

        await deleteDB(getDBName('closed-user'));

        expect(onClosed).toHaveBeenCalledTimes(1);
    });

    it('drops the store of the import from v1 when upgrading a version 3 database', async () => {
        const name = getDBName('upgrading-user');
        const v3 = await openDB(name, 3, {
            upgrade: (db) => {
                for (const store of [
                    'config',
                    'index_blobs',
                    'outdated_import_ids',
                    'anchors',
                    'event_cursor',
                    'message_cache',
                ]) {
                    db.createObjectStore(store);
                }
            },
        });
        await v3.put('config', 'enabled', 'status');
        v3.close();

        const db = await openContentSearchDB('upgrading-user');
        try {
            expect([...db.objectStoreNames].sort()).toEqual([
                'anchors',
                'config',
                'event_cursor',
                'index_blobs',
                'message_cache',
            ]);
            expect(await db.get('config', 'status')).toBe('enabled');
        } finally {
            db.close();
        }
    });
});
