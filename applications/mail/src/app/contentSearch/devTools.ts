import type { DecryptedKey } from '@proton/shared/lib/interfaces/Key';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { getIndexKey } from './crypto/indexKey';
import { openContentSearchDB } from './db/open';
import { createMailSearchEngine } from './engine/create';
import { initWasm } from './init';
import { IndexReader } from './search/worker/IndexReader';

export interface DocLookupResult {
    docId: string;
    /** The document as stored in the foundation-search index, if it's indexed. */
    indexDoc: Record<string, any[]> | undefined;
}

export async function lookupDoc(user: UserModel, userKeys: DecryptedKey[], docId: string): Promise<DocLookupResult> {
    await initWasm();
    const db = await openContentSearchDB(user.ID);
    const key = await getIndexKey(db, userKeys);
    if (!key) {
        db.close();
        throw new Error('No index key found, is the index created?');
    }
    const engine = createMailSearchEngine();
    const reader = new IndexReader(db, key, engine);
    try {
        const indexDoc = await reader.getDocumentById(docId);
        return { docId, indexDoc };
    } finally {
        engine.free();
        db.close();
    }
}

export async function getIndexByteSize(userId: string): Promise<number> {
    const db = await openContentSearchDB(userId);
    try {
        const store = db.transaction('index_blobs').store;
        let byteSize = 0;
        for await (const cursor of store.iterate()) {
            byteSize += cursor.value.byteLength;
        }
        return byteSize;
    } finally {
        db.close();
    }
}
