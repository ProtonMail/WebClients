import { type IDBPDatabase, openDB, unwrap } from 'idb';

import { type Database, getDBName } from './schema';

/**
 * Every connection closes itself when another one wants to delete or upgrade the database, e.g. another tab
 * clearing the user's data, instead of blocking it for as long as it stays open.
 * Anything still using this connection afterwards fails, which only happens to a tab whose database is gone.
 * `onClosed` is called when that happens, or when the browser closes the connection itself, so a holder of
 * a long-lived connection can replace it.
 */
export async function openContentSearchDB(userId: string, onClosed?: () => void): Promise<IDBPDatabase<Database>> {
    const db = await openDB<Database>(getDBName(userId), 4, {
        blocking: () => {
            db.close();
            onClosed?.();
        },
        terminated: () => {
            onClosed?.();
        },
        upgrade: (db, oldVersion) => {
            if (oldVersion < 1) {
                db.createObjectStore('config');
                db.createObjectStore('index_blobs');
            }
            if (oldVersion < 3) {
                db.createObjectStore('anchors');
                db.createObjectStore('event_cursor');
                db.createObjectStore('message_cache');
            }
            // Versions 2 and 3 had an `outdated_import_ids` store for the import from v1, which is gone.
            // Not part of the schema anymore, so only the unwrapped database can name it.
            if (oldVersion >= 2 && oldVersion < 4) {
                unwrap(db).deleteObjectStore('outdated_import_ids');
            }
        },
    });
    return db;
}
