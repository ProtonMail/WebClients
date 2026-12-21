import { c } from 'ttag';
import { v4 as uuidv4 } from 'uuid';

import { ENABLE_FOUNDATION_SEARCH } from '../../config/search';
import type { AesGcmCryptoKey } from '../../crypto/types';
import { DbApi } from '../../indexedDb/db';
import { applyRetentionPolicy } from '../../layouts/sidepanel/helpers';
import { getMessageContent } from '../../messageHelpers';
import { selectMasterKeysBundle } from '../../redux/selectors';
import type { SpaceMap } from '../../redux/slices/core/spaces';
import { getStoreRef } from '../../redux/storeRef';
import { type Conversation, ConversationStatus, type Message, Role, SpaceType } from '../../types';
import type { DriveDocument } from '../../types/documents';
import { buildMasterKeyContext } from '../../util/masterKeys';
import { safeLogger } from '../../util/safeLogger';
import type { IndexableConversation } from '../../workers/search/SearchEngine';
import { type ProjectKnowledgeSnapshot, findStaleProjectDocumentIds } from '../reconcileProjectSearchIndex';
import { BM25Index } from './bm25Index';
import { chunkDocument } from './documentChunker';
import type { SearchOptions, SearchResult, SearchScope, SearchServiceStatus, SearchState } from './types';

const matchesConversationScope = (conversation: Conversation, scope: SearchScope = 'chats'): boolean => {
    if (conversation.ghost) return false;
    return scope === 'schedule-runs' ? Boolean(conversation.scheduleRun) : !conversation.scheduleRun;
};

const WorkerMessageType = {
    Search: 0,
    IndexConversation: 2,
    Status: 3,
    IndexedConversations: 4,
    Reset: 5,
} as const;

/** Chats sent to the worker per write, so one commit stays small. */
const CONVERSATION_INDEX_BATCH = 25;

/**
 * How long a worker request may take before its caller gives up. Searches wait behind the
 * engine's start-up, writes behind other writes; the worker still finishes what it was given.
 */
const SEARCH_TIMEOUT_MS = 5_000;
const WRITE_TIMEOUT_MS = 120_000;

/** Same scheme as the engine's blobs, so a blob only decrypts under the name it was stored as. */
const searchBlobAd = (name: string) => `lumo.search.blob.constant.${name}`;

class UnreadableSearchBlobError extends Error {}

type DriveManifest = {
    state: 'complete' | 'rehydrating';
    generation?: string;
    documents: DriveDocument[];
};

type BM25Snapshot = {
    generation: string;
    index: string;
    recoveryComplete?: boolean;
};

type DriveRecovery = {
    finished: Promise<void>;
    resolve: () => void;
    finalizing: boolean;
};

const parseManifest = (json: string): DriveManifest | undefined => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(json);
    } catch {
        return undefined;
    }

    const legacy = Array.isArray(parsed);
    const state =
        !legacy && typeof parsed === 'object' && parsed !== null && 'state' in parsed ? parsed.state : 'complete';
    const entries =
        !legacy && typeof parsed === 'object' && parsed !== null && 'documents' in parsed ? parsed.documents : parsed;
    if ((state !== 'complete' && state !== 'rehydrating') || !Array.isArray(entries)) {
        return undefined;
    }
    const generation =
        !legacy && typeof parsed === 'object' && parsed !== null && 'generation' in parsed
            ? parsed.generation
            : undefined;
    if (generation !== undefined && (typeof generation !== 'string' || generation.length === 0)) {
        return undefined;
    }

    const encoder = new TextEncoder();
    const documents = (entries as DriveDocument[]).map((doc) => {
        if (!doc.size && doc.content) {
            try {
                return { ...doc, size: encoder.encode(doc.content).byteLength };
            } catch {
                return { ...doc, size: 0 };
            }
        }
        return doc;
    });
    return { state, generation: typeof generation === 'string' ? generation : undefined, documents };
};

/** FNV-1a: cheap, and only compared for equality. */
function hashString(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return hash.toString(36);
}

/** Ghost chats are transient and must never be indexed. */
const isIndexableConversation = (conversation: Conversation) => !conversation.ghost;

function toIndexableConversation(conversation: Conversation, messages: Message[]): IndexableConversation {
    const indexed = messages
        .filter((message) => (message.role === Role.User || message.role === Role.Assistant) && !message.placeholder)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((message) => ({
            id: message.id,
            role: message.role === Role.User ? ('user' as const) : ('assistant' as const),
            content: getMessageContent(message).trim(),
        }))
        .filter((message) => message.content);
    const title = conversation.title ?? '';
    return {
        id: conversation.id,
        title,
        messages: indexed.map(({ role, content }) => ({ role, content })),
        fingerprint: hashString(
            `${title}\u0000${indexed.map(({ id, content }) => `${id}:${content.length}`).join(',')}`
        ),
    };
}

/** Words the worker's query language reads as operators. */
const WORKER_QUERY_OPERATORS = new Set(['and', 'or', 'not']);
const MAX_CONVERSATION_QUERY_WORDS = 12;

const buildSearchableText = (doc: DriveDocument, includeChunkTitle = false): string => {
    const chunkContext = includeChunkTitle && doc.chunkTitle ? ` [${doc.chunkTitle}]` : '';
    return `${doc.name}${chunkContext} ${doc.folderPath || ''} ${doc.content}`;
};

const getProjectInfo = (spaceId: string, spaces: SpaceMap): { projectName?: string; projectIcon?: string } => {
    const space = spaces[spaceId];
    if (space?.spaceType === SpaceType.Project) {
        return { projectName: space.projectName, projectIcon: space.projectIcon };
    }
    return {};
};

/** Characters of a chunk's start looked for in the previous chunk to find their overlap. */
const OVERLAP_PROBE_CHARS = 200;

/** Rejoin chunks in order, dropping the text each chunk repeats from the end of the previous one. */
function joinChunks(contents: string[]): string {
    return contents.reduce((joined, next) => {
        if (!joined) {
            return next;
        }
        const start = joined.lastIndexOf(next.slice(0, OVERLAP_PROBE_CHARS));
        const overlap = start >= 0 ? joined.slice(start) : '';
        if (overlap && next.startsWith(overlap)) {
            return joined + next.slice(overlap.length);
        }
        return `${joined}\n\n${next}`;
    }, '');
}

export class SearchService {
    private static instances: Map<string, SearchService> = new Map();
    private static defaultInstance: SearchService | null = null;

    // Keep the userId to allow per-user instances when needed
    private constructor(private readonly userId?: string) {
        if (userId) {
            this.ensureWorker();
        }
    }

    // In-memory drive documents indexed for search
    private driveDocuments: DriveDocument[] = [];
    private manifestState: DriveManifest['state'] = 'complete';
    private driveRecovery?: DriveRecovery;
    private manifestWrite = Promise.resolve(true);
    private driveIndexGeneration: string = uuidv4();
    private persistedDriveGeneration?: string;
    // BM25 index for relevance-based ranking
    private bm25Index: BM25Index = new BM25Index();
    private static readonly BM25_INDEX_BLOB = 'bm25_index';
    private worker: Worker | null = null;
    private workerReady: Promise<void> | null = null;
    private pending = new Map<
        string,
        {
            resolve: (value: any) => void;
            reject: (reason?: any) => void;
        }
    >();
    private manifestReady: Promise<void> | null = null;
    private static readonly MANIFEST_BLOB = 'drive_manifest';
    private static readonly MANIFEST_GENERATION = 'drive_manifest_generation';
    private static readonly SEARCH_INDEX_KEY_BLOB = 'search_index_key';
    // Search index key (unwrapped) for deriving the search DEK
    private searchIndexKey: string | null = null;
    // Cached DEK for BM25 index encryption
    private cachedSearchDek: AesGcmCryptoKey | null = null;
    /** Fingerprint of each chat in the worker's index; read from the worker on the first sync. */
    private indexedConversations: Map<string, string> | null = null;
    private conversationTasks: Promise<void> = Promise.resolve();

    private getMasterKeysBundle() {
        const store = getStoreRef();
        if (!store) return null;
        return selectMasterKeysBundle(store.getState()) ?? null;
    }

    /**
     * Get the search index key, generating and storing it if needed.
     * The search index key is wrapped with the master key and stored in IndexedDB.
     */
    async getSearchIndexKey(): Promise<string> {
        if (this.searchIndexKey) {
            return this.searchIndexKey;
        }

        const masterKeysBundle = this.getMasterKeysBundle();
        if (!this.userId || !masterKeysBundle) {
            throw new Error('User ID and master key required to get search index key');
        }

        const dbApi = new DbApi(this.userId);
        await dbApi.initialize();
        const {
            cryptoKeyToBase64,
            generateSearchIndexKeyBase64,
            bytesToAesGcmCryptoKey,
            unwrapAesKeyWithMasterKeys,
            wrapAesKey,
        } = await import('../../crypto');

        const wrappedKeyBlob = await dbApi.loadSearchBlob(SearchService.SEARCH_INDEX_KEY_BLOB);
        const { primary: primaryMasterKeyObj, legacy: legacyMasterKeys } =
            await buildMasterKeyContext(masterKeysBundle);

        if (wrappedKeyBlob && typeof wrappedKeyBlob === 'string') {
            try {
                const wrappedKeyBytes = Uint8Array.fromBase64(wrappedKeyBlob);
                const { key: unwrappedKey, usedPrimaryMasterKey } = await unwrapAesKeyWithMasterKeys(
                    wrappedKeyBytes,
                    primaryMasterKeyObj,
                    legacyMasterKeys,
                    true
                );
                this.searchIndexKey = await cryptoKeyToBase64(unwrappedKey.encryptKey);

                if (!usedPrimaryMasterKey) {
                    try {
                        const wrappedWithPrimary = await wrapAesKey(unwrappedKey, primaryMasterKeyObj);
                        await dbApi.saveSearchBlob(SearchService.SEARCH_INDEX_KEY_BLOB, wrappedWithPrimary.toBase64());
                    } catch (error) {
                        safeLogger.warn('Failed to re-wrap search index key with primary master key:', error);
                    }
                }

                return this.searchIndexKey;
            } catch (error) {
                // The stored key is wrapped with a master key we no longer have (e.g. a password
                // reset without data recovery minted a brand-new master key — see LUMO-853). That
                // old search index key, and therefore the existing BM25 index it protects, is gone
                // for good. Fall through to minting a replacement rather than throwing: every future
                // call would hit this exact same unwrap failure forever otherwise, permanently
                // breaking search (including for brand-new, post-reset conversations). The stale,
                // now-undecryptable BM25 index blob self-heals the next time it's loaded, since
                // `loadBM25Index` already rebuilds from scratch on a decrypt failure.
                safeLogger.warn(
                    'Could not unwrap the stored search index key with any available master key; minting a new one:',
                    error
                );
            }
        }

        const newKeyBase64 = generateSearchIndexKeyBase64();
        const newKeyObj = await bytesToAesGcmCryptoKey(Uint8Array.fromBase64(newKeyBase64), true);

        const wrappedKeyBytes = await wrapAesKey(newKeyObj, primaryMasterKeyObj);
        const wrappedKeyBase64 = wrappedKeyBytes.toBase64();

        await dbApi.saveSearchBlob(SearchService.SEARCH_INDEX_KEY_BLOB, wrappedKeyBase64);

        this.searchIndexKey = newKeyBase64;
        return this.searchIndexKey;
    }

    /**
     * Get or derive the DEK for encrypting/decrypting the BM25 index.
     * The DEK is derived from the search index key using HKDF.
     */
    private async getSearchDek(): Promise<AesGcmCryptoKey> {
        if (this.cachedSearchDek) {
            return this.cachedSearchDek;
        }

        const searchIndexKeyBase64 = await this.getSearchIndexKey();
        const { deriveSearchIndexDek } = await import('../../crypto');
        const searchIndexKeyBytes = Uint8Array.fromBase64(searchIndexKeyBase64);
        this.cachedSearchDek = await deriveSearchIndexDek(searchIndexKeyBytes);
        return this.cachedSearchDek;
    }

    private ensureWorker() {
        if (!ENABLE_FOUNDATION_SEARCH || this.worker || !this.userId) return;
        try {
            this.worker = new Worker(new URL('../../workers/search/searchWorker.ts', import.meta.url), {
                type: 'module',
            });
            this.worker.onmessage = (event: MessageEvent) => {
                const { id } = event.data ?? {};
                if (!id) return;
                const pending = this.pending.get(id);
                if (pending) {
                    this.pending.delete(id);
                    pending.resolve(event.data);
                }
            };
            this.worker.onerror = (err) => {
                this.worker = null;
                this.workerReady = null;
                this.pending.forEach((p) => p.reject(err));
                this.pending.clear();
            };
            this.workerReady = Promise.resolve();
        } catch (error) {
            console.error('Failed to start search worker', error);
            this.worker = null;
            this.workerReady = null;
        }
    }

    private async postToWorker(message: any): Promise<any> {
        if (!this.userId) throw new Error('User ID required for search worker');

        // Get or generate the search index key (this will get master key from store)
        const searchIndexKey = await this.getSearchIndexKey();

        this.ensureWorker();
        if (!this.worker || !this.workerReady) {
            throw new Error('Search worker unavailable');
        }
        await this.workerReady;
        const id = message.id ?? uuidv4();
        const payload = { ...message, id, userId: this.userId, searchIndexKey };
        const timeoutMs = message.type === WorkerMessageType.Search ? SEARCH_TIMEOUT_MS : WRITE_TIMEOUT_MS;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                reject(new Error('Search worker timed out'));
            }, timeoutMs);
            this.pending.set(id, {
                resolve: (value: any) => {
                    clearTimeout(timer);
                    resolve(value);
                },
                reject: (error: any) => {
                    clearTimeout(timer);
                    reject(error);
                },
            });
            this.worker!.postMessage(payload);
        });
    }

    static get(userId?: string): SearchService {
        if (!userId) {
            if (!SearchService.defaultInstance) {
                SearchService.defaultInstance = new SearchService();
            }
            return SearchService.defaultInstance;
        }
        const existing = SearchService.instances.get(userId);
        if (existing) return existing;
        const created = new SearchService(userId);
        SearchService.instances.set(userId, created);
        return created;
    }

    /** Encrypts `plaintext` under the search DEK, bound to the blob's name. Never stores it otherwise. */
    private async saveEncryptedBlob(dbApi: DbApi, name: string, plaintext: string, generation?: string): Promise<void> {
        const { encryptUint8Array } = await import('../../crypto');
        const dek = await this.getSearchDek();
        const encrypted = await encryptUint8Array(new TextEncoder().encode(plaintext), dek, searchBlobAd(name));
        if (generation === undefined) {
            await dbApi.saveSearchBlob(name, encrypted);
        } else {
            await dbApi.saveSearchBlob(name, encrypted, undefined, {
                name: SearchService.MANIFEST_GENERATION,
                data: generation,
            });
        }
    }

    /**
     * The decrypted blob, or undefined when there is none. Throws `UnreadableSearchBlobError` for
     * anything that doesn't decrypt under the search DEK as this blob, plaintext included.
     */
    private async loadEncryptedBlob(dbApi: DbApi, name: string): Promise<string | undefined> {
        const blob = await dbApi.loadSearchBlob(name);
        if (blob === null) {
            return undefined;
        }
        const dek = await this.getSearchDek();
        const { decryptUint8Array } = await import('../../crypto');
        try {
            if (typeof blob !== 'string') {
                throw new Error('Not ciphertext');
            }
            return new TextDecoder('utf-8').decode(await decryptUint8Array(blob, dek, searchBlobAd(name)));
        } catch {
            throw new UnreadableSearchBlobError();
        }
    }

    private async loadManifest(): Promise<void> {
        this.driveDocuments = [];
        this.persistedDriveGeneration = undefined;
        this.manifestState = 'complete';
        this.bm25Index = new BM25Index();
        if (!this.userId) return;
        const dbApi = new DbApi(this.userId);
        await dbApi.initialize();
        let json: string | undefined;
        try {
            json = await this.loadEncryptedBlob(dbApi, SearchService.MANIFEST_BLOB);
        } catch (error) {
            if (error instanceof UnreadableSearchBlobError) {
                await this.migrateLegacyManifest(dbApi);
            } else {
                // No search key yet: load again on the next use instead of settling on an empty manifest.
                console.warn('[SearchService] Drive manifest not loaded, search key unavailable');
                this.manifestReady = null;
            }
            return;
        }
        const manifest = json === undefined ? undefined : parseManifest(json);
        if (!manifest) {
            return;
        }
        this.driveDocuments = manifest.documents;
        this.driveIndexGeneration = manifest.generation ?? uuidv4();
        this.persistedDriveGeneration = manifest.generation;
        this.manifestState = this.rehydrationActive ? 'rehydrating' : manifest.state;
        await this.loadBM25Index(dbApi, manifest.generation);
    }

    /**
     * Older versions stored the manifest and BM25 index as plaintext. Re-saves that manifest encrypted
     * and rebuilds the index from it, so Drive folder documents survive the upgrade without a re-index.
     * Anything else that doesn't decrypt, such as ciphertext under a search key that is gone, is dropped.
     */
    private async migrateLegacyManifest(dbApi: DbApi): Promise<void> {
        const blob = await dbApi.loadSearchBlob(SearchService.MANIFEST_BLOB).catch(() => null);
        const text = typeof blob === 'string' ? blob : blob ? new TextDecoder('utf-8').decode(blob) : undefined;
        const documents = text === undefined ? undefined : parseManifest(text)?.documents;
        if (!documents) {
            console.warn('[SearchService] Discarding a drive manifest that is not readable');
            await dbApi.removeSearchBlob(SearchService.MANIFEST_GENERATION).catch(() => {});
            await dbApi.removeSearchBlob(SearchService.MANIFEST_BLOB).catch(() => {});
            await dbApi.removeSearchBlob(SearchService.BM25_INDEX_BLOB).catch(() => {});
            return;
        }
        this.driveDocuments = documents;
        this.rebuildBM25Index();
        try {
            const manifest: DriveManifest = {
                state: 'complete',
                generation: this.driveIndexGeneration,
                documents,
            };
            const bm25Snapshot: BM25Snapshot = {
                generation: this.driveIndexGeneration,
                index: this.bm25Index.serialize(),
            };
            await this.saveEncryptedBlob(
                dbApi,
                SearchService.MANIFEST_BLOB,
                JSON.stringify(manifest),
                manifest.generation
            );
            this.persistedDriveGeneration = manifest.generation;
            await this.saveEncryptedBlob(dbApi, SearchService.BM25_INDEX_BLOB, JSON.stringify(bm25Snapshot));
            console.log('[SearchService] Migrated a plaintext drive manifest to encrypted storage');
        } catch (error) {
            console.warn('[SearchService] Could not encrypt the migrated drive manifest', error);
        }
    }

    async withDriveRecoveryLock(recover: () => Promise<void>): Promise<void> {
        if (!this.userId || !globalThis.navigator?.locks) {
            await recover();
            return;
        }

        await navigator.locks.request(`lumo-drive-recovery:${this.userId}`, async () => {
            await this.withDriveManifestWrite(async () => {}, true);
            await recover();
        });
    }

    private async withDriveManifestWrite<T>(write: () => Promise<T>, recheckRecovery = false): Promise<T> {
        if (!this.userId || !globalThis.navigator?.locks) {
            await this.ensureManifestReady();
            return write();
        }

        const userId = this.userId;
        return navigator.locks.request(`lumo-drive-manifest:${userId}`, async () => {
            if (this.manifestReady) {
                await this.manifestReady;
                const dbApi = new DbApi(userId);
                await dbApi.initialize();
                const storedGeneration = await dbApi.loadSearchBlob(SearchService.MANIFEST_GENERATION);
                if (
                    (storedGeneration ?? undefined) !== this.persistedDriveGeneration ||
                    (recheckRecovery && (!this.driveDocuments.length || this.manifestState === 'rehydrating'))
                ) {
                    this.manifestReady = this.loadManifest();
                }
            }
            await this.ensureManifestReady();
            return write();
        });
    }

    startRehydration(): boolean {
        if (
            !this.manifestReady ||
            this.driveRecovery ||
            (this.driveDocuments.length && this.manifestState === 'complete')
        ) {
            return false;
        }
        const { promise, resolve } = Promise.withResolvers<void>();
        this.driveRecovery = { finished: promise, resolve, finalizing: false };
        this.manifestState = 'rehydrating';
        return true;
    }

    get rehydrationActive(): boolean {
        return this.driveRecovery !== undefined;
    }

    async waitForRehydration(): Promise<void> {
        await this.driveRecovery?.finished;
    }

    async finishRehydration(complete: boolean): Promise<void> {
        const recovery = this.driveRecovery;
        if (!recovery) {
            return;
        }
        if (recovery.finalizing) {
            await recovery.finished;
            return;
        }
        recovery.finalizing = true;

        try {
            for (;;) {
                const generation = this.driveIndexGeneration;
                if (!(await this.manifestWrite)) {
                    return;
                }
                if (generation !== this.driveIndexGeneration) {
                    continue;
                }
                if (!(await this.persistBM25Index(complete))) {
                    return;
                }
                if (generation === this.driveIndexGeneration) {
                    this.manifestState = complete ? 'complete' : 'rehydrating';
                    return;
                }
            }
        } finally {
            this.driveRecovery = undefined;
            recovery.resolve();
        }
    }

    private persistManifest(): Promise<boolean> {
        const userId = this.userId;
        if (!userId) return Promise.resolve(false);
        this.manifestWrite = this.manifestWrite.then(async () => {
            try {
                const dbApi = new DbApi(userId);
                await dbApi.initialize();
                const manifest: DriveManifest = {
                    state: this.manifestState,
                    generation: this.driveIndexGeneration,
                    documents: this.driveDocuments,
                };
                await this.saveEncryptedBlob(
                    dbApi,
                    SearchService.MANIFEST_BLOB,
                    JSON.stringify(manifest),
                    manifest.generation
                );
                this.persistedDriveGeneration = manifest.generation;
                return true;
            } catch (error) {
                console.warn('Failed to persist drive manifest', error);
                return false;
            }
        });
        return this.manifestWrite;
    }

    private async persistBM25Index(recoveryComplete?: boolean): Promise<boolean> {
        if (!this.userId) return false;
        try {
            const dbApi = new DbApi(this.userId);
            await dbApi.initialize();
            const snapshot: BM25Snapshot = {
                generation: this.driveIndexGeneration,
                index: this.bm25Index.serialize(),
                recoveryComplete,
            };
            await this.saveEncryptedBlob(dbApi, SearchService.BM25_INDEX_BLOB, JSON.stringify(snapshot));
            return true;
        } catch (error) {
            console.warn('Failed to persist BM25 index', error);
            return false;
        }
    }

    private async loadBM25Index(dbApi: DbApi, manifestGeneration?: string): Promise<void> {
        try {
            const json = await this.loadEncryptedBlob(dbApi, SearchService.BM25_INDEX_BLOB);
            if (!json) {
                this.rebuildBM25Index();
                return;
            }
            const parsed = JSON.parse(json) as Partial<BM25Snapshot>;
            const snapshot =
                typeof parsed.generation === 'string' && typeof parsed.index === 'string'
                    ? (parsed as BM25Snapshot)
                    : undefined;
            if (snapshot?.generation !== manifestGeneration) {
                this.rebuildBM25Index();
                return;
            }
            this.bm25Index = BM25Index.deserialize(snapshot?.index ?? json);
            if (!this.rehydrationActive && snapshot?.recoveryComplete === true) {
                this.manifestState = 'complete';
            }
            console.log('[SearchService] Loaded BM25 index:', this.bm25Index.getStats());
        } catch (error) {
            console.warn('Failed to load BM25 index, rebuilding:', error);
            this.rebuildBM25Index();
        }
    }

    private rebuildBM25Index(): void {
        this.bm25Index = new BM25Index();
        for (const doc of this.driveDocuments) {
            if (doc.content) {
                this.bm25Index.addDocument(doc.id, buildSearchableText(doc, true));
            }
        }
    }

    async getAllConversations(state: SearchState, options?: SearchOptions): Promise<SearchResult[]> {
        const { conversations, spaces } = state;

        const hasLumoPlus = options?.hasLumoPlus ?? true;
        const scopedConversations = Object.values(conversations).filter((conversation) =>
            matchesConversationScope(conversation, options?.scope)
        );
        const accessibleConversations = applyRetentionPolicy(scopedConversations, hasLumoPlus);

        const results: SearchResult[] = accessibleConversations.map((conversation) => {
            const projectInfo = conversation.spaceId ? getProjectInfo(conversation.spaceId, spaces) : {};
            const timestamp = new Date(
                conversation.scheduleRun ? conversation.createdAt : conversation.updatedAt
            ).getTime();

            return {
                type: 'conversation',
                conversationId: conversation.id,
                // translator: Fallback title for a conversation without a name.
                conversationTitle: conversation.title || c('collider_2025:Title').t`Untitled`,
                timestamp,
                ...projectInfo,
            };
        });

        return results.sort((a, b) => b.timestamp - a.timestamp);
    }

    /**
     * Sanitize query for the foundation search worker
     * Removes trailing boolean operators that would cause parse errors
     */
    private sanitizeWorkerQuery(query: string): string {
        // The worker interprets AND, OR, NOT as boolean operators
        // Remove trailing operators that would cause parse errors like "scala and"
        const sanitized = query
            .replace(/\s+(and|or|not)\s*$/i, '') // trailing "and", "or", "not"
            .trim();

        // If the entire query was just a boolean operator, return empty
        if (/^(and|or|not)$/i.test(sanitized)) {
            return '';
        }

        return sanitized;
    }

    /**
     * Search using the foundation search full-text index (worker)
     * Returns conversation IDs sorted by relevance
     */
    private async searchWithWorker(query: string): Promise<[number, string][]> {
        if (!this.userId || !this.worker) {
            return [];
        }

        // Sanitize query to avoid parse errors with boolean operators
        const sanitizedQuery = this.sanitizeWorkerQuery(query);
        if (!sanitizedQuery) {
            return [];
        }

        try {
            const response = await this.postToWorker({
                type: WorkerMessageType.Search,
                query: sanitizedQuery,
            });

            if (response.error) {
                console.warn('[SearchService] Worker search error:', response.error);
                return [];
            }

            return response.results || [];
        } catch (error) {
            console.warn('[SearchService] Worker search failed:', error);
            return [];
        }
    }

    /**
     * Allowed conversations whose indexed text matches any word of `query`, best first. Empty when the
     * chat index isn't available, so callers need their own fallback.
     */
    async rankConversations(query: string, limit: number, allowedIds: ReadonlySet<string>): Promise<string[]> {
        const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])]
            .filter((word) => word.length > 1 && !WORKER_QUERY_OPERATORS.has(word))
            .slice(0, MAX_CONVERSATION_QUERY_WORDS);
        if (words.length === 0) {
            return [];
        }
        const results = await this.searchWithWorker(words.join(' OR '));
        return results
            .filter(([, conversationId]) => allowedIds.has(conversationId))
            .slice(0, limit)
            .map(([, conversationId]) => conversationId);
    }

    async searchAsync(query: string, state: SearchState, options?: SearchOptions): Promise<SearchResult[]> {
        const normalizedQuery = query.toLowerCase().trim();
        if (!normalizedQuery) {
            return [];
        }

        const results: SearchResult[] = [];
        const { conversations, messages, spaces } = state;

        const hasLumoPlus = options?.hasLumoPlus ?? true;
        const scopedConversations = Object.values(conversations).filter((conversation) =>
            matchesConversationScope(conversation, options?.scope)
        );
        const accessibleConversations = applyRetentionPolicy(scopedConversations, hasLumoPlus);
        const accessibleConversationIds = new Set(accessibleConversations.map((c) => c.id));

        const workerResults = await this.searchWithWorker(normalizedQuery);
        const foundConversationIds = new Set<string>();

        if (workerResults.length > 0) {
            for (const [_score, conversationId] of workerResults) {
                const conversation = conversations[conversationId];
                if (!conversation || !accessibleConversationIds.has(conversationId)) continue;

                foundConversationIds.add(conversationId);
                const projectInfo = conversation.spaceId ? getProjectInfo(conversation.spaceId, spaces) : {};
                const timestamp = new Date(
                    conversation.scheduleRun ? conversation.createdAt : conversation.updatedAt
                ).getTime();

                results.push({
                    type: 'conversation',
                    conversationId: conversation.id,
                    // translator: Fallback title for a conversation without a name.
                    conversationTitle: conversation.title || c('collider_2025:Title').t`Untitled`,
                    timestamp,
                    ...projectInfo,
                });
            }
        }

        accessibleConversations.forEach((conversation) => {
            if (foundConversationIds.has(conversation.id)) return;

            const title = conversation.title?.toLowerCase() || '';
            if (title.includes(normalizedQuery)) {
                const projectInfo = conversation.spaceId ? getProjectInfo(conversation.spaceId, spaces) : {};
                const timestamp = new Date(
                    conversation.scheduleRun ? conversation.createdAt : conversation.updatedAt
                ).getTime();

                results.push({
                    type: 'conversation',
                    conversationId: conversation.id,
                    // translator: Fallback title for a conversation without a name.
                    conversationTitle: conversation.title || c('collider_2025:Title').t`Untitled`,
                    timestamp,
                    ...projectInfo,
                });
            }
        });

        // Search projects by name and description
        Object.values(spaces).forEach((space) => {
            if (options?.scope === 'schedule-runs' || space.spaceType !== SpaceType.Project) {
                return;
            }

            const projectName = space.projectName?.toLowerCase() || '';
            const projectDescription = space.projectInstructions?.toLowerCase() || '';

            if (projectName.includes(normalizedQuery) || projectDescription.includes(normalizedQuery)) {
                const timestamp = new Date(space.createdAt).getTime();

                results.push({
                    type: 'project',
                    projectId: space.id,
                    // translator: Fallback title for a project without a name.
                    projectName: space.projectName || c('collider_2025:Title').t`Untitled Project`,
                    projectIcon: space.projectIcon,
                    projectDescription: space.projectInstructions,
                    timestamp,
                });
            }
        });

        Object.values(messages).forEach((message) => {
            if (message.role !== Role.User && message.role !== Role.Assistant) {
                return;
            }

            const messageContent = getMessageContent(message);
            if (messageContent.toLowerCase().includes(normalizedQuery)) {
                const conversation = conversations[message.conversationId];
                if (!conversation || !accessibleConversationIds.has(conversation.id)) return;

                const projectInfo = conversation.spaceId ? getProjectInfo(conversation.spaceId, spaces) : {};
                const timestamp = new Date(
                    conversation.scheduleRun ? conversation.createdAt : message.createdAt
                ).getTime();
                const preview = messageContent.substring(0, 100);

                results.push({
                    type: 'message',
                    conversationId: message.conversationId,
                    messageId: message.id,
                    // translator: Fallback title for a conversation without a name.
                    conversationTitle: conversation.title || c('collider_2025:Title').t`Untitled`,
                    messagePreview: preview,
                    timestamp,
                    ...projectInfo,
                });
            }
        });

        // Remove duplicates (if a conversation matches both title and message, prefer conversation result)
        const seenConversations = new Set<string>();
        const deduplicated: SearchResult[] = [];

        // First pass: add conversation results
        results.forEach((result) => {
            if (result.type === 'conversation') {
                if (!seenConversations.has(result.conversationId)) {
                    seenConversations.add(result.conversationId);
                    deduplicated.push(result);
                }
            }
        });

        // Second pass: add message results only if we don't already have the conversation
        // Also add project and document results
        results.forEach((result) => {
            if (result.type === 'message') {
                // Skip if we already have a conversation result for this conversation
                if (!seenConversations.has(result.conversationId)) {
                    deduplicated.push(result);
                }
            } else if (result.type === 'project' || result.type === 'document') {
                deduplicated.push(result);
            }
        });

        const docCandidates = (options?.scope === 'schedule-runs' ? [] : this.driveDocuments)
            .filter((doc) => doc.content)
            .map((doc) => ({
                id: doc.id,
                text: buildSearchableText(doc),
                doc,
            }));

        if (docCandidates.length > 0) {
            let rankedDocs: ReturnType<BM25Index['rankDocuments']> = [];

            try {
                // Use BM25 to rank documents by relevance
                rankedDocs = this.bm25Index.rankDocuments(query, docCandidates, 50, 0.1);
            } catch (error) {
                console.warn('[SearchService] Document ranking failed, skipping file results:', error);
            }

            for (const { document: candidate, score } of rankedDocs) {
                const doc = candidate.doc as DriveDocument;

                // Extract context snippet - find the best matching part of content
                let matchContext: string | undefined;
                if (doc.content) {
                    // Get the most relevant terms from the query that exist in the document
                    const matchingTerms = this.bm25Index.getMatchingTerms(query);

                    if (matchingTerms.length > 0) {
                        // Find the first matching term in the content
                        const contentLower = doc.content.toLowerCase();
                        let bestMatchIndex = -1;

                        for (const term of matchingTerms) {
                            const idx = contentLower.indexOf(term);
                            if (idx !== -1 && (bestMatchIndex === -1 || idx < bestMatchIndex)) {
                                bestMatchIndex = idx;
                            }
                        }

                        if (bestMatchIndex !== -1) {
                            const snippetRadius = 80;
                            const start = Math.max(0, bestMatchIndex - snippetRadius);
                            const end = Math.min(doc.content.length, bestMatchIndex + snippetRadius);

                            let snippet = doc.content.slice(start, end);
                            if (start > 0) snippet = '…' + snippet;
                            if (end < doc.content.length) snippet = snippet + '…';

                            matchContext = snippet.replace(/\s+/g, ' ').trim();
                        }
                    }
                }

                deduplicated.push({
                    type: 'document',
                    documentId: doc.id,
                    documentName: doc.name,
                    documentPreview: doc.folderPath,
                    matchContext,
                    timestamp: doc.modifiedTime,
                    // Store score for sorting (we'll use it below)
                    _score: score,
                } as SearchResult & { _score?: number });
            }
        }

        // Sort: documents by relevance score, then by timestamp for others
        return deduplicated.sort((a, b) => {
            // Documents with scores should be sorted by score
            const aScore = (a as any)._score;
            const bScore = (b as any)._score;

            if (aScore !== undefined && bScore !== undefined) {
                return bScore - aScore; // Higher score first
            }
            if (aScore !== undefined) return -1; // Documents with scores first
            if (bScore !== undefined) return 1;

            // Fall back to timestamp for non-documents
            return b.timestamp - a.timestamp;
        });
    }

    async indexDocuments(documents: DriveDocument[]): Promise<{ success: boolean; error?: string }> {
        return this.withDriveManifestWrite(() => this.indexDocumentsInternal(documents));
    }

    private async indexDocumentsInternal(documents: DriveDocument[]): Promise<{ success: boolean; error?: string }> {
        const docsWithContent = documents.filter((d) => d.content && d.content.length);
        if (!docsWithContent.length) {
            return { success: false, error: 'No content to index' };
        }

        const processedDocs: DriveDocument[] = [];
        for (const doc of docsWithContent) {
            processedDocs.push(...chunkDocument(doc));
        }

        const incomingParentIds = new Set(docsWithContent.map((d) => d.id));

        const oldDocsToRemove = this.driveDocuments.filter((existing) => {
            const parentId = existing.parentDocumentId || existing.id;
            return incomingParentIds.has(parentId) || incomingParentIds.has(existing.id);
        });

        for (const oldDoc of oldDocsToRemove) {
            this.bm25Index.removeDocument(oldDoc.id, buildSearchableText(oldDoc, true));
        }

        const remaining = this.driveDocuments.filter((existing) => {
            const parentId = existing.parentDocumentId || existing.id;
            return !incomingParentIds.has(parentId) && !incomingParentIds.has(existing.id);
        });
        this.driveDocuments = [...remaining, ...processedDocs];
        this.driveIndexGeneration = uuidv4();

        for (const doc of processedDocs) {
            this.bm25Index.addDocument(doc.id, buildSearchableText(doc, true));
        }

        await this.persistIndexChanges();
        return { success: true };
    }

    async getDriveDocuments(): Promise<DriveDocument[]> {
        if (this.userId && !this.manifestReady) {
            this.manifestReady = this.loadManifest();
        }
        if (this.manifestReady) {
            await this.manifestReady;
        }
        return [...this.driveDocuments];
    }

    async clearDriveDocuments(): Promise<void> {
        await this.withDriveManifestWrite(() => this.clearDriveDocumentsInternal());
    }

    private async clearDriveDocumentsInternal(): Promise<void> {
        this.manifestState = 'complete';
        this.driveDocuments = [];
        this.driveIndexGeneration = uuidv4();
        this.bm25Index.clear();
        this.manifestReady = null;
        if (this.userId) {
            const dbApi = new DbApi(this.userId);
            await dbApi.initialize();
            try {
                await dbApi.removeSearchBlob(SearchService.MANIFEST_GENERATION);
                await dbApi.removeSearchBlob(SearchService.MANIFEST_BLOB);
                this.persistedDriveGeneration = undefined;
                await dbApi.removeSearchBlob(SearchService.BM25_INDEX_BLOB);
            } catch (error) {
                console.warn('Failed to remove drive manifest/index', error);
            }
        }
    }

    private removeDocumentsMatchingInternal(predicate: (doc: DriveDocument) => boolean): number {
        const docsToRemove = this.driveDocuments.filter(predicate);
        for (const doc of docsToRemove) {
            this.bm25Index.removeDocument(doc.id, buildSearchableText(doc, true));
        }
        const removeIds = new Set(docsToRemove.map((doc) => doc.id));
        this.driveDocuments = this.driveDocuments.filter((doc) => !removeIds.has(doc.id));
        if (docsToRemove.length > 0) {
            this.driveIndexGeneration = uuidv4();
        }
        return docsToRemove.length;
    }

    private async persistIndexChanges(): Promise<void> {
        await this.persistManifest();
        if (!this.rehydrationActive) {
            await this.persistBM25Index();
        }
    }

    private async removeDocumentsMatching(predicate: (doc: DriveDocument) => boolean): Promise<number> {
        return this.withDriveManifestWrite(async () => {
            const removed = this.removeDocumentsMatchingInternal(predicate);
            if (removed > 0) {
                await this.persistIndexChanges();
            }
            return removed;
        });
    }

    async removeDocument(documentId: string): Promise<void> {
        await this.removeDocumentsMatching((doc) => doc.id === documentId || doc.parentDocumentId === documentId);
    }

    async removeDriveFileFromFolders(documentId: string, folderIds: ReadonlySet<string>): Promise<string | undefined> {
        return this.withDriveManifestWrite(async () => {
            const folderId = this.getDocumentById(documentId)?.folderId;
            if (folderId === undefined || !folderIds.has(folderId)) {
                return undefined;
            }
            const removed = this.removeDocumentsMatchingInternal(
                (doc) => doc.folderId === folderId && (doc.id === documentId || doc.parentDocumentId === documentId)
            );
            if (removed > 0) {
                await this.persistIndexChanges();
            }
            return folderId;
        });
    }

    async removeDocumentsByFolder(folderId: string): Promise<void> {
        await this.removeDocumentsMatching((doc) => doc.folderId === folderId);
    }

    async removeDocumentsMissingFromFolder(folderId: string, currentDocumentIds: Set<string>): Promise<number> {
        return this.removeDocumentsMatching((doc) => {
            const documentId = doc.parentDocumentId ?? doc.id;
            return doc.folderId === folderId && !currentDocumentIds.has(documentId);
        });
    }

    async removeDocumentsBySpace(spaceId: string): Promise<void> {
        await this.removeDocumentsMatching((doc) => doc.spaceId === spaceId);
    }

    /**
     * Remove Drive-indexed documents for a project without touching uploaded project files.
     */
    async removeDriveDocumentsBySpace(spaceId: string): Promise<void> {
        await this.removeDocumentsMatching((doc) => doc.spaceId === spaceId && doc.folderPath !== 'Uploaded Files');
    }

    /**
     * Remove project search index entries that no longer match project knowledge sources.
     */
    async reconcileStaleProjectDocuments(projects: ProjectKnowledgeSnapshot[]): Promise<number> {
        return this.withDriveManifestWrite(async () => {
            const staleIds = new Set(findStaleProjectDocumentIds(this.driveDocuments, projects));
            const removed = this.removeDocumentsMatchingInternal(
                (doc) =>
                    staleIds.has(doc.id) || (doc.parentDocumentId !== undefined && staleIds.has(doc.parentDocumentId))
            );

            if (removed > 0) {
                console.log('[SearchService] Reconciled stale project documents:', removed);
                await this.persistIndexChanges();
            }

            return removed;
        });
    }

    /**
     * Reindex uploaded attachments (non-Drive files) for search.
     * This should be called on app initialization to ensure uploaded project files
     * are indexed for RAG retrieval.
     *
     * @param attachments - Array of attachments with spaceId (project attachments)
     * @returns Object with success status and count of indexed attachments
     */
    async reindexUploadedAttachments(
        attachments: {
            id: string;
            spaceId?: string;
            filename: string;
            mimeType?: string;
            rawBytes?: number;
            markdown?: string;
            uploadedAt: string;
            driveNodeId?: string;
        }[]
    ): Promise<{ success: boolean; indexed: number }> {
        if (this.userId && !this.manifestReady) {
            this.manifestReady = this.loadManifest();
        }
        if (this.manifestReady) {
            await this.manifestReady;
        }

        // Filter to only project attachments (have spaceId, have markdown, not from Drive)
        const projectAttachments = attachments.filter(
            (attachment) => attachment.spaceId && attachment.markdown && !attachment.driveNodeId
        );

        if (projectAttachments.length === 0) {
            console.log('[SearchService] No uploaded attachments to reindex');
            return { success: true, indexed: 0 };
        }

        console.log(`[SearchService] Reindexing ${projectAttachments.length} uploaded attachments`);

        let indexed = 0;
        for (const attachment of projectAttachments) {
            try {
                // Check if this attachment is already indexed
                const existingDoc = this.driveDocuments.find(
                    (doc) => doc.id === attachment.id || doc.parentDocumentId === attachment.id
                );

                if (existingDoc) {
                    console.log(`[SearchService] Attachment ${attachment.id} already indexed, skipping`);
                    continue;
                }

                // Create a DriveDocument from the attachment
                const document: DriveDocument = {
                    id: attachment.id,
                    name: attachment.filename,
                    content: attachment.markdown!,
                    mimeType: attachment.mimeType || 'application/octet-stream',
                    size: attachment.rawBytes || 0,
                    modifiedTime: new Date(attachment.uploadedAt).getTime(),
                    folderId: attachment.spaceId!, // Use spaceId as the folder
                    folderPath: 'Uploaded Files', // Virtual folder path for uploaded files
                    spaceId: attachment.spaceId!,
                };

                // Index the document (will chunk if large)
                const result = await this.indexDocuments([document]);
                if (result.success) {
                    indexed++;
                    console.log(`[SearchService] Indexed uploaded attachment: ${attachment.filename}`);
                }
            } catch (error) {
                console.warn(`[SearchService] Failed to index attachment ${attachment.id}:`, error);
            }
        }

        console.log(`[SearchService] Finished reindexing: ${indexed}/${projectAttachments.length} attachments indexed`);
        return { success: true, indexed };
    }

    /**
     * Get a document by its ID (nodeUid for Drive files, attachment id for uploads).
     * For chunked documents, returns the first chunk's metadata without combining content.
     */
    getDocumentById(documentId: string): DriveDocument | null {
        const exactMatch = this.driveDocuments.find((doc) => doc.id === documentId);
        if (exactMatch) {
            return exactMatch;
        }

        return this.driveDocuments.find((doc) => doc.parentDocumentId === documentId) || null;
    }

    /**
     * Ensure the drive document manifest is loaded from IndexedDB before lookups.
     */
    async ensureManifestReady(): Promise<void> {
        if (this.userId && !this.manifestReady) {
            this.manifestReady = this.loadManifest();
        }
        if (this.manifestReady) {
            await this.manifestReady;
        }
    }

    /**
     * Retrieve document content for @mentions and send-time resolution.
     * For chunked documents, returns the best-matching chunk rather than the full file.
     */
    retrieveDocumentForMention(
        fileName: string,
        spaceId?: string,
        query?: string,
        documentId?: string
    ): {
        id: string;
        name: string;
        content: string;
        size?: number;
        isChunk?: boolean;
        chunkTitle?: string;
        chunkIndex?: number;
        totalChunks?: number;
        parentDocumentId?: string;
        isDriveDocument?: boolean;
    } | null {
        const searchQuery = query?.trim() || fileName;

        if (documentId) {
            const byId = this.resolveMentionDocumentById(documentId, searchQuery);
            if (byId) {
                return byId;
            }
        }

        if (!spaceId) {
            return null;
        }

        const lowerName = fileName.toLowerCase();
        const inSpace = this.driveDocuments.filter(
            (doc) => doc.spaceId === spaceId && doc.name.toLowerCase() === lowerName && doc.content
        );

        const nonChunk = inSpace.find((doc) => !doc.isChunk);
        if (nonChunk) {
            return this.toMentionRetrievalResult(nonChunk);
        }

        const chunks = inSpace.filter((doc) => doc.isChunk).sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));
        if (chunks.length > 0) {
            const parentId = chunks[0]!.parentDocumentId || chunks[0]!.id;
            const bestChunk = this.rankDocumentChunks(chunks, searchQuery);
            return bestChunk ? this.toMentionRetrievalResult(bestChunk, parentId) : null;
        }

        return null;
    }

    private resolveMentionDocumentById(
        documentId: string,
        searchQuery: string
    ): ReturnType<SearchService['retrieveDocumentForMention']> {
        const exactMatch = this.driveDocuments.find((doc) => doc.id === documentId && !doc.isChunk && doc.content);
        if (exactMatch) {
            return this.toMentionRetrievalResult(exactMatch);
        }

        const chunks = this.driveDocuments
            .filter((doc) => doc.parentDocumentId === documentId && doc.isChunk && doc.content)
            .sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));

        if (chunks.length > 0) {
            const bestChunk = this.rankDocumentChunks(chunks, searchQuery);
            return bestChunk ? this.toMentionRetrievalResult(bestChunk, documentId) : null;
        }

        return null;
    }

    private rankDocumentChunks(chunks: DriveDocument[], query: string): DriveDocument | null {
        if (chunks.length === 0) {
            return null;
        }
        if (chunks.length === 1) {
            return chunks[0]!;
        }

        const candidates = chunks.map((doc) => ({
            id: doc.id,
            text: buildSearchableText(doc, true),
            doc,
        }));
        const ranked = this.bm25Index.rankDocuments(query, candidates, chunks.length, 0);
        return ranked[0]?.document.doc ?? chunks[0]!;
    }

    private toMentionRetrievalResult(doc: DriveDocument, parentId?: string) {
        const parentDocumentId = parentId || doc.parentDocumentId || doc.id;
        const isDriveDocument = doc.folderPath !== 'Uploaded Files';
        return {
            id: parentDocumentId,
            name: doc.name,
            content: doc.content,
            size: doc.size,
            isDriveDocument,
            ...(doc.isChunk && {
                isChunk: true,
                chunkTitle: doc.chunkTitle,
                chunkIndex: doc.chunkIndex,
                totalChunks: doc.totalChunks,
                parentDocumentId,
            }),
        };
    }

    /**
     * Check if a document exists in the index by ID
     */
    hasDocument(documentId: string): boolean {
        return this.driveDocuments.some((doc) => doc.id === documentId);
    }

    /**
     * Get all unique space IDs referenced by documents in the index
     * Used for diagnosing orphaned documents (documents referencing deleted spaces)
     */
    getReferencedSpaceIds(): Set<string> {
        const spaceIds = new Set<string>();
        for (const doc of this.driveDocuments) {
            if (doc.spaceId) {
                spaceIds.add(doc.spaceId);
            }
        }
        return spaceIds;
    }

    /**
     * Get documents that reference spaces not in the provided valid set
     * Returns orphaned documents grouped by space ID (counting unique documents, not chunks)
     */
    getOrphanedDocuments(validSpaceIds: Set<string>): {
        bySpace: Map<string, string[]>;
        totalDocs: number;
        totalChunks: number;
    } {
        const bySpace = new Map<string, Set<string>>();
        let totalChunks = 0;

        for (const doc of this.driveDocuments) {
            if (doc.spaceId && !validSpaceIds.has(doc.spaceId)) {
                totalChunks++;
                // Use parent document ID for chunks, or doc.id for non-chunks
                const docId = doc.parentDocumentId || doc.id;
                const existing = bySpace.get(doc.spaceId) || new Set<string>();
                existing.add(docId);
                bySpace.set(doc.spaceId, existing);
            }
        }

        // Convert Sets to Arrays and count unique docs
        const result = new Map<string, string[]>();
        let totalDocs = 0;
        for (const [spaceId, docIds] of bySpace) {
            result.set(spaceId, Array.from(docIds));
            totalDocs += docIds.size;
        }

        return { bySpace: result, totalDocs, totalChunks };
    }

    /**
     * Remove all orphaned documents (documents referencing spaces not in the valid set)
     * Returns the space IDs that had orphaned documents removed
     */
    async cleanupOrphanedDocuments(validSpaceIds: Set<string>): Promise<string[]> {
        const orphaned = this.getOrphanedDocuments(validSpaceIds);
        const orphanedSpaceIds = Array.from(orphaned.bySpace.keys());

        if (orphanedSpaceIds.length === 0) {
            return [];
        }

        console.log('[SearchService] Cleaning up orphaned documents:', {
            spaceIds: orphanedSpaceIds,
            totalDocs: orphaned.totalDocs,
            totalChunks: orphaned.totalChunks,
        });

        const orphanedSpaceIdSet = new Set(orphanedSpaceIds);
        const removed = this.removeDocumentsMatchingInternal(
            (doc) => doc.spaceId !== undefined && orphanedSpaceIdSet.has(doc.spaceId)
        );

        if (removed > 0) {
            await this.persistIndexChanges();
        }

        console.log('[SearchService] Orphaned documents cleanup complete');
        return orphanedSpaceIds;
    }

    /**
     * Retrieve relevant documents for a query, filtered by spaceId (for RAG)
     * Used to automatically inject document context into prompts for projects
     *
     * @param query - The user's prompt/query
     * @param spaceId - The project spaceId to filter documents by
     * @param topK - Maximum number of documents to return (default 50)
     * @param minScore - Minimum relevance score threshold (default 0 - include all)
     * @returns Array of relevant documents with their content
     */
    async retrieveForRAG(
        query: string,
        spaceId: string,
        topK: number = 50,
        minScore: number = 0
    ): Promise<{ id: string; name: string; content: string; score: number; coverage: number }[]> {
        return this.rankDocumentsInScope(query, { spaceId }, topK, minScore);
    }

    /**
     * Rank indexed documents for a query, keeping the best-scoring chunk of each document.
     * `spaceId` restricts to one space; `documentIds` to specific documents (by parent id).
     */
    async rankDocumentsInScope(
        query: string,
        scope: { spaceId?: string; documentIds?: ReadonlySet<string> } = {},
        topK: number = 50,
        minScore: number = 0
    ): Promise<
        {
            id: string;
            name: string;
            content: string;
            score: number;
            coverage: number;
            spaceId?: string;
            isChunk?: boolean;
            chunkIndex?: number;
            totalChunks?: number;
            chunkTitle?: string;
        }[]
    > {
        await this.ensureManifestReady();

        const { spaceId, documentIds } = scope;
        const spaceDocuments = this.driveDocuments.filter(
            (doc) =>
                doc.content &&
                doc.content.length > 0 &&
                (spaceId === undefined || doc.spaceId === spaceId) &&
                (documentIds === undefined || documentIds.has(doc.parentDocumentId || doc.id))
        );

        if (spaceDocuments.length === 0) {
            return [];
        }

        const initialTopK = topK * 3;
        const effectiveTopK = Math.min(initialTopK, spaceDocuments.length);

        const candidates = spaceDocuments.map((doc) => ({
            id: doc.id,
            text: buildSearchableText(doc),
            doc,
        }));

        const rankedResults = this.bm25Index.rankDocuments(query, candidates, effectiveTopK, minScore);

        const docBestChunk = new Map<string, { doc: DriveDocument; score: number; coverage: number }>();

        for (const { document: candidate, score, coverage } of rankedResults) {
            const doc = candidate.doc;
            const parentId = doc.parentDocumentId || doc.id;
            const existing = docBestChunk.get(parentId);
            if (!existing || score > existing.score) {
                docBestChunk.set(parentId, { doc, score, coverage });
            }
        }

        const mergedResults = Array.from(docBestChunk.values())
            .sort((a, b) => b.score - a.score)
            .slice(0, topK);

        return mergedResults.map(({ doc, score, coverage }) => ({
            id: doc.parentDocumentId || doc.id,
            name: doc.name,
            content: doc.content,
            score,
            coverage,
            spaceId: doc.spaceId,
            ...(doc.isChunk && {
                isChunk: true,
                chunkIndex: doc.chunkIndex,
                totalChunks: doc.totalChunks,
                chunkTitle: doc.chunkTitle,
            }),
        }));
    }

    /**
     * Full text of an indexed document, rebuilt from its chunks when it was split.
     */
    async getIndexedDocument(
        documentId: string
    ): Promise<{ id: string; name: string; spaceId?: string; text: string } | undefined> {
        await this.ensureManifestReady();
        const whole = this.driveDocuments.find((doc) => doc.id === documentId && !doc.isChunk && doc.content);
        if (whole) {
            return { id: whole.id, name: whole.name, spaceId: whole.spaceId, text: whole.content };
        }
        const chunks = this.driveDocuments
            .filter((doc) => doc.parentDocumentId === documentId && doc.isChunk && doc.content)
            .sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));
        if (chunks.length === 0) {
            return undefined;
        }
        return {
            id: documentId,
            name: chunks[0]!.name,
            spaceId: chunks[0]!.spaceId,
            text: joinChunks(chunks.map((chunk) => chunk.content)),
        };
    }

    /**
     * Distinct indexed documents (chunks folded into their parent), optionally of one space.
     * `folderPath` is the Drive folder, or "Uploaded Files" for uploads.
     */
    async listDocuments(
        scope: { spaceId?: string } = {}
    ): Promise<{ id: string; name: string; folderPath?: string; spaceId?: string }[]> {
        await this.ensureManifestReady();
        const byId = new Map<string, { id: string; name: string; folderPath?: string; spaceId?: string }>();
        for (const doc of this.driveDocuments) {
            if ((scope.spaceId === undefined || doc.spaceId === scope.spaceId) && doc.content) {
                const id = doc.parentDocumentId || doc.id;
                byId.set(id, { id, name: doc.name, folderPath: doc.folderPath || undefined, spaceId: doc.spaceId });
            }
        }
        return Array.from(byId.values());
    }

    static formatRAGContext(
        documents: { name: string; content: string; score?: number }[],
        maxContextChars: number = 100000
    ): string {
        if (documents.length === 0) {
            return '';
        }

        const contextParts: string[] = [];
        let totalLength = 0;
        const headerFooterOverhead = 50;

        for (const doc of documents) {
            const docText = `--- Document: ${doc.name} ---\n${doc.content}`;
            const newLength = totalLength + docText.length + 4;

            if (totalLength > 0 && newLength + headerFooterOverhead > maxContextChars) {
                break;
            }

            contextParts.push(docText);
            totalLength = newLength;
        }

        if (contextParts.length === 0) {
            return '';
        }

        return `[Relevant project documents for context:\n\n${contextParts.join('\n\n')}\n]`;
    }

    // Placeholder status method; will be wired to worker when enabled
    async status(): Promise<SearchServiceStatus> {
        if (this.userId && !this.manifestReady) {
            this.manifestReady = this.loadManifest();
        }
        if (this.manifestReady) {
            await this.manifestReady;
        }

        const encoder = new TextEncoder();
        const totalBytes = this.driveDocuments.reduce((acc, doc) => {
            try {
                return acc + encoder.encode(doc.content || '').byteLength;
            } catch {
                return acc;
            }
        }, 0);

        const bm25Stats = this.bm25Index.getStats();

        // Count unique documents vs chunks
        const chunks = this.driveDocuments.filter((doc) => doc.isChunk);
        const nonChunks = this.driveDocuments.filter((doc) => !doc.isChunk);
        const uniqueParentIds = new Set(chunks.map((doc) => doc.parentDocumentId));
        const uniqueDocCount = nonChunks.length + uniqueParentIds.size;

        // Prefer worker/IDB status when user is known
        if (this.userId) {
            const dbApi = new DbApi(this.userId);
            await dbApi.initialize();
            const status = await dbApi.checkFoundationSearchStatus();
            // If the store or entries are gone (e.g., IDB cleared), reset in-memory docs
            if (!status.tableExists || !status.hasEntries) {
                this.driveDocuments = [];
                this.bm25Index = new BM25Index();
                this.manifestReady = null;
            }
            return {
                ...status,
                driveDocuments: this.driveDocuments.length,
                driveDocumentsUnique: uniqueDocCount,
                driveChunks: chunks.length,
                bm25Stats: {
                    totalDocs: bm25Stats.totalDocs,
                    vocabularySize: bm25Stats.vocabularySize,
                    avgDocLength: bm25Stats.avgDocLength,
                },
            };
        }

        return Promise.resolve({
            tableExists: true,
            hasEntries: this.driveDocuments.length > 0,
            entryCount: this.driveDocuments.length,
            isEnabled: true,
            totalBytes,
            driveDocuments: this.driveDocuments.length,
            driveDocumentsUnique: uniqueDocCount,
            driveChunks: chunks.length,
            bm25Stats: {
                totalDocs: bm25Stats.totalDocs,
                vocabularySize: bm25Stats.vocabularySize,
                avgDocLength: bm25Stats.avgDocLength,
            },
        });
    }

    /** Chats in the index, once a sync has read what the worker holds. */
    getIndexedConversationCount(): number | undefined {
        return this.indexedConversations?.size;
    }

    /**
     * Bring the chat index up to date: index new and changed chats, drop deleted ones. Chats still
     * generating wait for a later sync. Syncs run one at a time, each on the state of when it starts.
     */
    syncConversations(getState: () => Pick<SearchState, 'conversations' | 'messages'>): Promise<void> {
        return this.enqueueConversationTask(() => this.runConversationSync(getState()));
    }

    /** After the index's blobs were wiped from storage, so the next sync indexes every chat again. */
    resetConversationIndex(): Promise<void> {
        return this.enqueueConversationTask(async () => {
            this.indexedConversations = null;
            await this.postToWorker({ type: WorkerMessageType.Reset });
        });
    }

    private enqueueConversationTask(task: () => Promise<void>): Promise<void> {
        const run = this.conversationTasks.then(task);
        this.conversationTasks = run.catch(() => {});
        return run;
    }

    private async runConversationSync(state: Pick<SearchState, 'conversations' | 'messages'>): Promise<void> {
        if (!this.userId || !ENABLE_FOUNDATION_SEARCH) {
            return;
        }
        if (!this.indexedConversations) {
            const response = await this.postToWorker({ type: WorkerMessageType.IndexedConversations });
            if (response?.error) {
                throw new Error(response.error);
            }
            this.indexedConversations = new Map(Object.entries(response?.fingerprints ?? {}));
        }
        const indexed = this.indexedConversations;

        const messagesByConversation = new Map<string, Message[]>();
        for (const message of Object.values(state.messages)) {
            const list = messagesByConversation.get(message.conversationId);
            if (list) {
                list.push(message);
            } else {
                messagesByConversation.set(message.conversationId, [message]);
            }
        }

        const present = new Set<string>();
        const changed: IndexableConversation[] = [];
        for (const conversation of Object.values(state.conversations)) {
            if (!isIndexableConversation(conversation)) {
                continue;
            }
            present.add(conversation.id);
            if (conversation.status === ConversationStatus.GENERATING) {
                continue;
            }
            const indexable = toIndexableConversation(conversation, messagesByConversation.get(conversation.id) ?? []);
            if (indexed.get(conversation.id) !== indexable.fingerprint) {
                changed.push(indexable);
            }
        }
        let removedIds = [...indexed.keys()].filter((id) => !present.has(id));

        for (let start = 0; start < changed.length || removedIds.length > 0; start += CONVERSATION_INDEX_BATCH) {
            const batch = changed.slice(start, start + CONVERSATION_INDEX_BATCH);
            const response = await this.postToWorker({
                type: WorkerMessageType.IndexConversation,
                conversations: batch,
                removedIds,
            });
            if (response?.success === false) {
                throw new Error(response.error || 'Indexing chats failed');
            }
            removedIds.forEach((id) => indexed.delete(id));
            batch.forEach(({ id, fingerprint }) => indexed.set(id, fingerprint));
            removedIds = [];
        }
    }
}
