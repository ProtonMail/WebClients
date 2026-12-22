import { computeSha256AsBase64 } from '../crypto';
import type { AttachmentId, ConversationId, MessageId } from '../types';
import { getIndexedDB, requestToPromise } from './util';

/**
 * Device-local flags that never sync to the server.
 *
 * Kept in its own database rather than as a LumoDB store: adding a store to LumoDB means bumping its
 * version, and `handleIndexedDBVersionDowngrade` deletes LumoDB (including unsynced messages) when an
 * older client opens it after a rollback. An older client never opens this database at all.
 *
 * Holds only opaque IDs, positions and timestamps.
 */
const DB_BASE_NAME = 'LumoLocalFlags';
const DB_NAME_SALT = 'Qm3vLx8tR2pWc7nZ4kHs9dYf6gJb1eTa';
const DB_VERSION = 2;
const GENERATED_UPLOADS = 'generated_uploads_v1';

export interface GeneratedUpload {
    id: AttachmentId;
    attempts: number[];
    nextWindow?: number;
    previousId?: AttachmentId;
    superseded?: AttachmentId[];
    key: [ConversationId, MessageId, number, string];
}

const MESSAGE_LIMIT_REACHED_STORE = 'message_limit_reached_v1';

interface MessageLimitReachedEntry {
    conversationId: ConversationId;
    reachedAt: number;
}

export class LocalFlagsDb {
    private db: Promise<IDBDatabase> | undefined;

    constructor(private readonly userId: string | undefined) {}

    private getDb = (): Promise<IDBDatabase> => {
        this.db ??= this.openDb().catch((error) => {
            this.db = undefined;
            throw error;
        });
        return this.db;
    };

    private openDb = async (): Promise<IDBDatabase> => {
        const idb = getIndexedDB();
        const userHash = this.userId ? await computeSha256AsBase64(`${this.userId}:${DB_NAME_SALT}`) : undefined;
        const dbName = userHash ? `${DB_BASE_NAME}_${userHash}` : DB_BASE_NAME;

        const request = idb.open(dbName, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(GENERATED_UPLOADS)) {
                db.createObjectStore(GENERATED_UPLOADS);
            }
            if (!db.objectStoreNames.contains(MESSAGE_LIMIT_REACHED_STORE)) {
                db.createObjectStore(MESSAGE_LIMIT_REACHED_STORE, { keyPath: 'conversationId' });
            }
        };
        const db = await requestToPromise(request);
        db.onversionchange = () => {
            db.close();
            this.db = undefined;
        };
        return db;
    };

    private getStore = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => {
        const db = await this.getDb();
        return db.transaction(MESSAGE_LIMIT_REACHED_STORE, mode).objectStore(MESSAGE_LIMIT_REACHED_STORE);
    };

    public reserveGeneratedUpload = async (
        conversationId: ConversationId,
        messageId: MessageId,
        position: number,
        previousId: AttachmentId | undefined,
        candidate: AttachmentId,
        earlierVersions: [MessageId, number][] = []
    ): Promise<GeneratedUpload> => {
        const db = await this.getDb();
        const key: GeneratedUpload['key'] = [conversationId, messageId, position, previousId ?? ''];
        return new Promise((resolve, reject) => {
            const tx = db.transaction(GENERATED_UPLOADS, 'readwrite');
            const store = tx.objectStore(GENERATED_UPLOADS);
            const earlier = earlierVersions.map(([message, slot]) =>
                store.get([conversationId, message, slot, previousId ?? ''])
            );
            const read = store.get(key);
            let upload: GeneratedUpload;
            read.onsuccess = () => {
                upload = read.result ?? { id: candidate, attempts: [], previousId };
                if (!upload.key) {
                    upload.previousId = previousId;
                    upload.key = key;
                }
                const superseded = new Set(upload.superseded);
                for (const request of earlier) {
                    const prior: GeneratedUpload | undefined = request.result;
                    if (prior && prior.id !== upload.id) {
                        superseded.add(prior.id);
                    }
                }
                upload.superseded = [...superseded];
                const now = Math.floor(Date.now() / 1000);
                const latest = upload.attempts.at(-1);
                if (latest === undefined || Math.abs(now - latest) > 60) {
                    upload.attempts.push(now);
                }
                store.put(upload, key);
            };
            tx.oncomplete = () => resolve(upload);
            tx.onabort = () => reject(tx.error);
        });
    };

    public nextGeneratedWindows = async (upload: GeneratedUpload): Promise<number[]> => {
        if (upload.attempts.length <= 3) {
            return upload.attempts;
        }
        const db = await this.getDb();
        const store = db.transaction(GENERATED_UPLOADS, 'readwrite').objectStore(GENERATED_UPLOADS);
        const current: GeneratedUpload | undefined = await requestToPromise(store.get(upload.key));
        if (current?.id !== upload.id) {
            return [];
        }
        const history = current.attempts.slice(0, -1);
        const start = current.nextWindow ?? 0;
        current.nextWindow = start + 2 < history.length ? start + 2 : 0;
        await requestToPromise(store.put(current, upload.key));
        return [...history.slice(start, start + 2), current.attempts[history.length]];
    };

    public generatedUploads = async (conversationId: ConversationId): Promise<GeneratedUpload[]> => {
        const db = await this.getDb();
        const store = db.transaction(GENERATED_UPLOADS).objectStore(GENERATED_UPLOADS);
        return requestToPromise(store.getAll(IDBKeyRange.bound([conversationId], [conversationId, []])));
    };

    public finishGeneratedCleanup = async (upload: GeneratedUpload, pending: AttachmentId[]): Promise<void> => {
        const db = await this.getDb();
        const store = db.transaction(GENERATED_UPLOADS, 'readwrite').objectStore(GENERATED_UPLOADS);
        const current: GeneratedUpload | undefined = await requestToPromise(store.get(upload.key));
        if (current?.id !== upload.id) {
            return;
        }
        delete current.previousId;
        const added = current.superseded?.filter((id) => !upload.superseded?.includes(id)) ?? [];
        current.superseded = [...new Set([...added, ...pending])];
        await requestToPromise(store.put(current, upload.key));
    };

    public clearGeneratedUploads = async (conversationId?: ConversationId): Promise<void> => {
        const db = await this.getDb();
        const store = db.transaction(GENERATED_UPLOADS, 'readwrite').objectStore(GENERATED_UPLOADS);
        if (conversationId === undefined) {
            await requestToPromise(store.clear());
        } else {
            await requestToPromise(store.delete(IDBKeyRange.bound([conversationId], [conversationId, []])));
        }
    };

    public getMessageLimitReachedConversationIds = async (): Promise<ConversationId[]> => {
        const store = await this.getStore('readonly');
        const keys = await requestToPromise(store.getAllKeys());
        return keys.filter((key): key is ConversationId => typeof key === 'string');
    };

    public markMessageLimitReached = async (conversationId: ConversationId): Promise<void> => {
        const store = await this.getStore('readwrite');
        const entry: MessageLimitReachedEntry = { conversationId, reachedAt: Date.now() };
        await requestToPromise(store.put(entry));
    };

    public clearMessageLimitReached = async (conversationId: ConversationId): Promise<void> => {
        const store = await this.getStore('readwrite');
        await requestToPromise(store.delete(conversationId));
    };

    public clearAllMessageLimitReached = async (): Promise<void> => {
        const store = await this.getStore('readwrite');
        await requestToPromise(store.clear());
    };
}
