import type { CacheConfig } from '@proton/docs-shared/CacheConfig'
import type { AnyNodeMeta } from '@proton/docs-shared/NodeMetaHelpers'
import { nodeMetaUniqueId } from '@proton/docs-shared/NodeMetaHelpers'
import { Result } from '@proton/docs-shared/Result'
import type { IndexedDatabase } from '../../Database/IndexedDB'
import type { SheetsAction, SheetsDatabaseSchema, SheetsNode, SheetsPatches } from '../../Database/SheetsDBSchema'
import { SheetsRecordEncryption } from '../../Database/SheetsDBSchema'
import { SheetsPatchesType } from '@proton/docs-shared/SheetsPatchesType'
import type { EncryptionService } from '../Encryption/EncryptionService'
import type { EncryptionContext } from '../Encryption/EncryptionContext'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import { getClientKey } from '@proton/shared/lib/authentication/clientKey'
import { getPersistedSession } from '@proton/shared/lib/authentication/persistedSessionStorage'
import { uint8ArrayToUtf8String } from '@protontech/crypto/utils'
import { CryptoProxy } from '@protontech/crypto'
import type { SessionKey } from '@protontech/crypto'
import type { SheetsActionType } from '@proton/docs-shared/SheetsActionType'
import { v4 as uuidv4 } from 'uuid'

const DAY_MS = 24 * 60 * 60 * 1000
const MB = 1024 * 1024

/**
 * Stored patches and actions are only read back for debugging, so they are kept within these
 * limits rather than for as long as possible.
 */
export const SheetsStorageLimits = {
  /** A patch chain whose Base patch is older than this is replaced by a fresh Base patch. */
  maxChainAge: 30 * DAY_MS,
  /** A patch chain whose deltas outgrow max(Base patch, this) is replaced by a fresh Base patch. */
  minDeltaBytesBeforeRotation: 5 * MB,
  /** A document with no write for this long has everything it stored deleted. */
  idleExpiry: 30 * DAY_MS,
  maxActionAge: 30 * DAY_MS,
  /** Above this total, the documents written to least recently are deleted first. */
  maxTotalBytes: 100 * MB,
  /** How often the eviction sweep runs, across all tabs. */
  sweepInterval: DAY_MS,
} as const

const SWEEP_TIMESTAMP_KEY = 'sheets.storageSweptAt'
const SWEEP_LOCK_NAME = 'proton-sheets-storage-sweep'
/** How much one sweep transaction deletes. See {@link SheetsStorageService.evictIfDue}. */
export const SWEEP_BATCH_SIZE = { actions: 500, documents: 1 } as const

type SheetsStoreName = keyof SheetsDatabaseSchema

function nodeBytes(node: SheetsNode): number {
  return node.baseBytes + node.deltaBytes + node.actionBytes
}

/** Whether a patch chain should be dropped so the editor writes a fresh Base patch. */
export function shouldRotatePatchChain(node: SheetsNode, now: number): boolean {
  if (node.baseAt === undefined) {
    return false
  }
  const isTooOld = now - node.baseAt > SheetsStorageLimits.maxChainAge
  const deltasOutgrewBase = node.deltaBytes > Math.max(node.baseBytes, SheetsStorageLimits.minDeltaBytesBeforeRotation)
  return isTooOld || deltasOutgrewBase
}

/**
 * The documents the sweep deletes: those idle for too long, then the least recently written
 * ones until the total fits the limit. The open document is never selected.
 */
export function selectNodesToEvict(nodes: SheetsNode[], openNodeKey: string | undefined, now: number): string[] {
  const candidates = nodes.filter((node) => node.nodeKey !== openNodeKey)
  const evicted = new Set(
    candidates.filter((node) => now - node.lastWriteAt > SheetsStorageLimits.idleExpiry).map((node) => node.nodeKey),
  )

  let totalBytes = nodes
    .filter((node) => !evicted.has(node.nodeKey))
    .reduce((total, node) => total + nodeBytes(node), 0)
  const leastRecentlyWrittenFirst = candidates
    .filter((node) => !evicted.has(node.nodeKey))
    .sort((a, b) => a.lastWriteAt - b.lastWriteAt)
  for (const node of leastRecentlyWrittenFirst) {
    if (totalBytes <= SheetsStorageLimits.maxTotalBytes) {
      break
    }
    evicted.add(node.nodeKey)
    totalBytes -= nodeBytes(node)
  }

  return [...evicted]
}

function isQuotaExceededError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'QuotaExceededError'
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function emptyNode(nodeKey: string): SheetsNode {
  return { nodeKey, baseBytes: 0, deltaBytes: 0, actionBytes: 0, lastWriteAt: 0 }
}

async function getNode(transaction: IDBTransaction, nodeKey: string): Promise<SheetsNode> {
  const node: SheetsNode | undefined = await requestToPromise(transaction.objectStore('nodes').get(nodeKey))
  return node ?? emptyNode(nodeKey)
}

async function deleteRecordsOfNode(transaction: IDBTransaction, storeName: 'patches' | 'actions', nodeKey: string) {
  const store = transaction.objectStore(storeName)
  const keys = await requestToPromise(store.index('nodeKey').getAllKeys(nodeKey))
  for (const key of keys) {
    store.delete(key)
  }
}

/** Saves a document's metadata, or deletes it once nothing is stored, so its identifier isn't kept. */
function putOrDeleteNode(transaction: IDBTransaction, node: SheetsNode) {
  if (nodeBytes(node) > 0) {
    transaction.objectStore('nodes').put(node)
  } else {
    transaction.objectStore('nodes').delete(node.nodeKey)
  }
}

function deletePatchChainOfNode(transaction: IDBTransaction, node: SheetsNode) {
  putOrDeleteNode(transaction, { ...node, baseAt: undefined, baseBytes: 0, deltaBytes: 0 })
  return deleteRecordsOfNode(transaction, 'patches', node.nodeKey)
}

export class SheetsStorageService {
  /**
   * The legacy session client key. Kept only to decrypt records written before the
   * switch to document-scoped keys; all new records are encrypted with the document key.
   */
  private clientKey: Promise<CryptoKey>
  private textEncoder = new TextEncoder()
  /** Every storage operation, in call order. See {@link enqueue}. */
  private queue: Promise<unknown> = Promise.resolve()
  /** Set when a write still exceeds the quota after evicting every other document. */
  private isStorageDisabled = false
  /** The session stored when this service was created, if any. See {@link isSignedOut}. */
  private readonly sessionUID: string | undefined

  constructor(
    private cacheConfig: CacheConfig,
    private encryptionService: EncryptionService<EncryptionContext.LocalStorage>,
    private database: IndexedDatabase<SheetsDatabaseSchema>,
    private logger: LoggerInterface,
  ) {
    this.clientKey = getClientKey(cacheConfig.encryptionKey)
    this.sessionUID = this.getPersistedSessionUID()
  }

  private getPersistedSessionUID(): string | undefined {
    return getPersistedSession(Number(this.cacheConfig.namespace))?.UID
  }

  /**
   * Whether the session was removed, by a logout in this or another tab, even if another session
   * now uses the same local ID. Logout removes the session, then deletes the session's records in
   * one transaction. Writes and deletions check this inside their own transaction: IndexedDB runs
   * overlapping readwrite transactions in the order they were created, so a write either sees the
   * session gone or runs before the deletion, which then removes what it wrote. Reads check it
   * after reading, see {@link readRecordsOfNode}.
   */
  private isSignedOut(): boolean {
    return this.sessionUID !== undefined && this.getPersistedSessionUID() !== this.sessionUID
  }

  /**
   * Runs storage operations one at a time, in call order. The editor sends a fresh Base patch
   * and then the delta that follows it without waiting, and the Base patch takes longer to
   * encrypt, so without this the delta could be stored first. It also keeps a patch chain
   * rotation from interleaving with a write.
   */
  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation)
    this.queue = result.catch(() => undefined)
    return result
  }

  /** Runs `body` in one readwrite transaction and resolves once it has committed. */
  private async runTransaction<T>(
    storeNames: SheetsStoreName[],
    body: (transaction: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    const dbResult = await this.database.openDatabase()
    if (dbResult.isFailed()) {
      throw new Error(dbResult.getError())
    }

    const transaction = dbResult.getValue().transaction(storeNames, 'readwrite')
    const committed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'))
    })

    try {
      const value = await body(transaction)
      await committed
      return value
    } catch (error) {
      try {
        transaction.abort()
      } catch {
        // The transaction already finished.
      }
      await committed.catch(() => undefined)
      throw error
    }
  }

  /**
   * Writes a record. If the write exceeds the storage quota, deletes every other document and
   * retries once. If it still does not fit, deletes this document's patch chain and stores
   * nothing more until the page reloads.
   */
  private async writeWithQuotaFallback(nodeKey: string, write: () => Promise<void>): Promise<void> {
    try {
      await write()
      return
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        throw error
      }
    }

    this.logger.warn('[SheetsStorageService] Storage quota exceeded; evicting other documents and retrying')
    await this.evictNodes((nodes) => nodes.filter((node) => node.nodeKey !== nodeKey).map((node) => node.nodeKey))

    try {
      await write()
      return
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        throw error
      }
    }

    this.logger.warn('[SheetsStorageService] Storage quota still exceeded; dropping patches and disabling storage')
    this.isStorageDisabled = true
    await this.runTransaction(['patches', 'nodes'], async (transaction) => {
      if (this.isSignedOut()) {
        return
      }
      await deletePatchChainOfNode(transaction, await getNode(transaction, nodeKey))
    })
    throw new Error('Storage quota exceeded')
  }

  /**
   * Deletes everything stored for the first `limit` documents `select` returns, in one
   * transaction. Returns how many documents `select` returned.
   */
  private async evictNodes(select: (nodes: SheetsNode[]) => string[], limit = Infinity): Promise<number> {
    return this.runTransaction(['patches', 'actions', 'nodes'], async (transaction) => {
      if (this.isSignedOut()) {
        return 0
      }
      const nodes: SheetsNode[] = await requestToPromise(transaction.objectStore('nodes').getAll())
      const nodeKeys = select(nodes)
      for (const nodeKey of nodeKeys.slice(0, limit)) {
        transaction.objectStore('nodes').delete(nodeKey)
        await deleteRecordsOfNode(transaction, 'patches', nodeKey)
        await deleteRecordsOfNode(transaction, 'actions', nodeKey)
      }
      return nodeKeys.length
    })
  }

  /** Deletes up to `limit` actions older than the limit, from every document. Returns how many it deleted. */
  private async expireOldActions(now: number, limit: number): Promise<number> {
    return this.runTransaction(['actions', 'nodes'], async (transaction) => {
      const actions = transaction.objectStore('actions')
      const cutoff = IDBKeyRange.upperBound(now - SheetsStorageLimits.maxActionAge, true)
      // One bulk read: a cursor would wait for a round trip per action.
      const expired: SheetsAction[] = await requestToPromise(actions.index('timestamp').getAll(cutoff, limit))
      const bytesByNodeKey = new Map<string, number>()
      for (const action of expired) {
        actions.delete(action.id!)
        bytesByNodeKey.set(action.nodeKey, (bytesByNodeKey.get(action.nodeKey) ?? 0) + action.content.byteLength)
      }

      for (const [nodeKey, bytes] of bytesByNodeKey) {
        const node = await getNode(transaction, nodeKey)
        putOrDeleteNode(transaction, { ...node, actionBytes: Math.max(0, node.actionBytes - bytes) })
      }
      return expired.length
    })
  }

  /**
   * Reads a document's records. Queued, so it sees every write requested before it. The session
   * is checked after reading: if it was still this one then, the records were this session's too.
   */
  private readRecordsOfNode<StoreName extends 'patches' | 'actions'>(
    storeName: StoreName,
    nodeKey: string,
  ): Promise<Result<SheetsDatabaseSchema[StoreName][]>> {
    return this.enqueue(async () => {
      const result = await this.database.getRecordsByIndex(storeName, 'nodeKey', nodeKey)
      return this.isSignedOut() ? Result.ok<SheetsDatabaseSchema[StoreName][]>([]) : result
    })
  }

  buildKey(document: AnyNodeMeta | undefined, key: string) {
    if (document) {
      return `sheets.${this.cacheConfig.namespace}.${nodeMetaUniqueId(document)}.${key}`
    } else {
      return `sheets.${this.cacheConfig.namespace}.${key}`
    }
  }

  getBrowserId(): string {
    const persisted = localStorage.getItem('sheets.browserId')
    if (persisted) {
      return persisted
    }
    const browserId = uuidv4()
    localStorage.setItem('sheets.browserId', browserId)
    return browserId
  }

  /**
   * A stable, non-reversible fingerprint of the document content key. Stored alongside
   * each document-key record so a reader can cheaply detect records encrypted under a
   * different document key and skip them without attempting a doomed decryption. It is a
   * SHA-256 digest, so it does not leak the key itself.
   */
  private async computeKeyId(documentKey: SessionKey): Promise<string> {
    const digest = await CryptoProxy.computeHash({
      algorithm: 'SHA256',
      data: documentKey.data as Uint8Array<ArrayBuffer>,
    })
    return digest.toBase64()
  }

  /**
   * Decrypt a record's payload using the scheme it was written with: the document content
   * key for new records, or the legacy session client key for older ones.
   */
  private async decryptRecordPayload(
    encryptedBytes: Uint8Array<ArrayBuffer>,
    encryption: SheetsRecordEncryption,
    documentKey: SessionKey,
  ): Promise<Result<Uint8Array<ArrayBuffer>>> {
    if (encryption === SheetsRecordEncryption.DocumentKey) {
      const result = await this.encryptionService.decryptData(encryptedBytes, this.cacheConfig.namespace, documentKey)
      if (result.isFailed()) {
        return Result.fail(result.getError())
      }
      return Result.ok(result.getValue().content as Uint8Array<ArrayBuffer>)
    }

    // Legacy client-key records.
    const clientKey = await this.clientKey
    return this.encryptionService.decryptDataForLocalStorage(encryptedBytes, this.cacheConfig.namespace, clientKey)
  }

  async savePatches(dto: {
    document: AnyNodeMeta | undefined
    documentKey: SessionKey
    patches: object
    timestamp: number
    updateHash?: string
    type: SheetsPatchesType
  }): Promise<Result<void>> {
    return this.enqueue(() => this.savePatchesNow(dto))
  }

  private async savePatchesNow(dto: {
    document: AnyNodeMeta | undefined
    documentKey: SessionKey
    patches: object
    timestamp: number
    updateHash?: string
    type: SheetsPatchesType
  }): Promise<Result<void>> {
    if (this.isStorageDisabled || this.isSignedOut()) {
      return Result.ok()
    }
    try {
      const nodeKey = this.buildKey(dto.document, 'nodeKey')

      const stringifiedPatches = JSON.stringify(dto.patches)
      const uint8ArrayPatches = this.textEncoder.encode(stringifiedPatches)
      const encryptedPatches = await this.encryptionService.encryptAnonymousData(
        uint8ArrayPatches,
        this.cacheConfig.namespace,
        dto.documentKey,
      )
      if (encryptedPatches.isFailed()) {
        return Result.fail(encryptedPatches.getError())
      }

      const patches: SheetsPatches = {
        nodeKey,
        timestamp: dto.timestamp,
        patches: encryptedPatches.getValue(),
        updateHash: dto.updateHash,
        type: dto.type,
        browserId: this.getBrowserId(),
        encryption: SheetsRecordEncryption.DocumentKey,
        keyId: await this.computeKeyId(dto.documentKey),
      }

      const bytes = patches.patches.byteLength
      await this.writeWithQuotaFallback(nodeKey, () =>
        this.runTransaction(['patches', 'nodes'], async (transaction) => {
          if (this.isSignedOut()) {
            return
          }
          const node = await getNode(transaction, nodeKey)
          if (dto.type === SheetsPatchesType.Base) {
            // A Base patch starts a new chain. Another tab may have stored a chain since this one
            // asked hasBasePatches, so it is replaced rather than extended.
            await deleteRecordsOfNode(transaction, 'patches', nodeKey)
            node.baseAt = dto.timestamp
            node.baseBytes = bytes
            node.deltaBytes = 0
          } else {
            // Deltas replay on top of a Base patch, so without one they are useless. A chain that
            // outgrew the limits is dropped here too: once the editor has written a Base patch it
            // stops calling hasBasePatches until the page reloads, so only this write sees the chain.
            if (node.baseAt === undefined) {
              return
            }
            if (shouldRotatePatchChain(node, Date.now())) {
              await deletePatchChainOfNode(transaction, node)
              return
            }
            node.deltaBytes += bytes
          }
          transaction.objectStore('patches').put(patches)
          node.lastWriteAt = Date.now()
          transaction.objectStore('nodes').put(node)
        }),
      )

      return Result.ok()
    } catch (error) {
      this.logger.error(`[SheetsStorageService] Failed to save patches: ${error}`)
      return Result.fail(`Failed to save patches: ${error}`)
    }
  }

  async getEncryptedPatches(dto: { document: AnyNodeMeta | undefined }): Promise<Result<SheetsPatches[]>> {
    try {
      const nodeKey = this.buildKey(dto.document, 'nodeKey')
      const result = await this.readRecordsOfNode('patches', nodeKey)
      if (result.isFailed()) {
        return Result.fail(result.getError())
      }
      return Result.ok(result.getValue())
    } catch (error) {
      this.logger.error(`[SheetsStorageService] Failed to get encrypted patches: ${error}`)
      return Result.fail(`Failed to get encrypted patches: ${error}`)
    }
  }

  /**
   * Whether the document has a Base patch. The editor asks before storing patches and writes a
   * fresh Base patch when the answer is no, so a patch chain that is too old or too large is
   * deleted here and reported as missing.
   */
  async hasBasePatches(dto: { document: AnyNodeMeta | undefined }): Promise<Result<boolean>> {
    return this.enqueue(async () => {
      if (this.isSignedOut()) {
        return Result.ok(false)
      }
      try {
        const nodeKey = this.buildKey(dto.document, 'nodeKey')
        const status = await this.runTransaction(['patches', 'nodes'], async (transaction) => {
          if (this.isSignedOut()) {
            return 'missing'
          }
          const node = await getNode(transaction, nodeKey)
          if (node.baseAt === undefined) {
            return 'missing'
          }
          if (!shouldRotatePatchChain(node, Date.now())) {
            return 'present'
          }
          await deletePatchChainOfNode(transaction, node)
          return 'rotated'
        })
        if (status === 'rotated') {
          this.logger.info('[SheetsStorageService] Patch chain too old or too large; dropped it for a fresh Base')
        }
        return Result.ok(status === 'present')
      } catch (error) {
        this.logger.error(`[SheetsStorageService] Failed to check if patches exist: ${error}`)
        return Result.fail(`Failed to check if patches exist: ${error}`)
      }
    })
  }

  async getDecryptedPatches(dto: {
    document: AnyNodeMeta | undefined
    documentKey: SessionKey
  }): Promise<Result<{ patches: object; timestamp: number; updateHash?: string; type: SheetsPatchesType }[]>> {
    try {
      const patches = await this.getEncryptedPatches({ document: dto.document })
      if (patches.isFailed()) {
        return Result.fail(patches.getError())
      }
      const decryptedPatchesArray: {
        patches: object
        timestamp: number
        updateHash?: string
        type: SheetsPatchesType
      }[] = []
      const currentKeyId = await this.computeKeyId(dto.documentKey)
      // Patches are replayed in order: the Base snapshot, then deltas on top of it. If any
      // record can't be used (encrypted under a different/rotated key, or otherwise
      // undecryptable) the sequence has a gap, and replaying what's left would reconstruct
      // a state that never existed. Rather than risk silent corruption we invalidate the
      // whole node's cache and fall back to a fresh server load.
      let invalidPatch: SheetsPatches | undefined

      for (const patch of patches.getValue()) {
        const encryption = patch.encryption ?? SheetsRecordEncryption.ClientKey

        // Cheap check for document-key records: a record stamped with a different key
        // fingerprint will never decrypt under the current document key.
        if (
          encryption === SheetsRecordEncryption.DocumentKey &&
          patch.keyId !== undefined &&
          patch.keyId !== currentKeyId
        ) {
          this.logger.warn(
            `[SheetsStorageService] Patch encrypted under a different document key (type ${patch.type}, timestamp ${patch.timestamp}); invalidating patch cache for node`,
          )
          invalidPatch = patch
          break
        }

        const decryptedPatches = await this.decryptRecordPayload(patch.patches, encryption, dto.documentKey)
        if (decryptedPatches.isFailed()) {
          this.logger.warn(
            `[SheetsStorageService] Undecryptable patch (type ${patch.type}, timestamp ${patch.timestamp}); invalidating patch cache for node: ${decryptedPatches.getError()}`,
          )
          invalidPatch = patch
          break
        }
        const decryptedPatchesString = uint8ArrayToUtf8String(decryptedPatches.getValue())
        decryptedPatchesArray.push({
          patches: JSON.parse(decryptedPatchesString),
          timestamp: patch.timestamp,
          updateHash: patch.updateHash,
          type: patch.type,
        })
      }

      if (invalidPatch) {
        // The cached sequence is incomplete, so clear the node's entire patch cache. The
        // caller falls back to a fresh server load and a new Base patch is written on the
        // next change.
        this.logger.warn(
          `[SheetsStorageService] Patch cache is incomplete; clearing it for node so it rebuilds from the server`,
        )
        const removeResult = await this.removePatchChain(this.buildKey(dto.document, 'nodeKey'), invalidPatch)
        if (removeResult.isFailed()) {
          this.logger.error(`[SheetsStorageService] Failed to clear invalid patch cache: ${removeResult.getError()}`)
        }
        return Result.ok([])
      }

      return Result.ok(decryptedPatchesArray)
    } catch (error) {
      this.logger.error(`[SheetsStorageService] Failed to get patches: ${error}`)
      return Result.fail(`Failed to get patches: ${error}`)
    }
  }

  async removePatches(dto: { document: AnyNodeMeta | undefined }): Promise<Result<void>> {
    return this.removePatchChain(this.buildKey(dto.document, 'nodeKey'))
  }

  /**
   * Deletes the document's patch chain. With `ifStillStored`, only if that patch is still stored:
   * another tab may have replaced the chain it belonged to since it was read.
   */
  private async removePatchChain(nodeKey: string, ifStillStored?: SheetsPatches): Promise<Result<void>> {
    return this.enqueue(async () => {
      try {
        await this.runTransaction(['patches', 'nodes'], async (transaction) => {
          if (this.isSignedOut()) {
            return
          }
          if (
            ifStillStored &&
            !(await requestToPromise(transaction.objectStore('patches').getKey(ifStillStored.id!)))
          ) {
            return
          }
          await deletePatchChainOfNode(transaction, await getNode(transaction, nodeKey))
        })
        return Result.ok()
      } catch (error) {
        this.logger.error(`[SheetsStorageService] Failed to remove patches: ${error}`)
        return Result.fail(`Failed to remove patches: ${error}`)
      }
    })
  }

  async saveAction(dto: {
    document: AnyNodeMeta | undefined
    documentKey: SessionKey
    type: SheetsActionType
    content: unknown
    timestamp: number
  }): Promise<Result<void>> {
    return this.enqueue(() => this.saveActionNow(dto))
  }

  private async saveActionNow(dto: {
    document: AnyNodeMeta | undefined
    documentKey: SessionKey
    type: SheetsActionType
    content: unknown
    timestamp: number
  }): Promise<Result<void>> {
    if (this.isStorageDisabled || this.isSignedOut()) {
      return Result.ok()
    }
    try {
      const nodeKey = this.buildKey(dto.document, 'nodeKey')

      const stringifiedContent = JSON.stringify(dto.content)
      const uint8ArrayContent = this.textEncoder.encode(stringifiedContent)
      const encryptedContent = await this.encryptionService.encryptAnonymousData(
        uint8ArrayContent,
        this.cacheConfig.namespace,
        dto.documentKey,
      )
      if (encryptedContent.isFailed()) {
        return Result.fail(encryptedContent.getError())
      }

      const action: SheetsAction = {
        nodeKey,
        timestamp: dto.timestamp,
        type: dto.type,
        content: encryptedContent.getValue(),
        browserId: this.getBrowserId(),
        encryption: SheetsRecordEncryption.DocumentKey,
        keyId: await this.computeKeyId(dto.documentKey),
      }
      const bytes = action.content.byteLength
      await this.writeWithQuotaFallback(nodeKey, () =>
        this.runTransaction(['actions', 'nodes'], async (transaction) => {
          if (this.isSignedOut()) {
            return
          }
          const node = await getNode(transaction, nodeKey)
          transaction.objectStore('actions').put(action)
          node.actionBytes += bytes
          node.lastWriteAt = Date.now()
          transaction.objectStore('nodes').put(node)
        }),
      )
      return Result.ok()
    } catch (error) {
      this.logger.error(`[SheetsStorageService] Failed to save action: ${error}`)
      return Result.fail(`Failed to save action: ${error}`)
    }
  }

  async getDecryptedActions(dto: {
    document: AnyNodeMeta | undefined
    documentKey: SessionKey
  }): Promise<Result<{ type: SheetsActionType; content: unknown; timestamp: number }[]>> {
    try {
      const nodeKey = this.buildKey(dto.document, 'nodeKey')
      const recordsResult = await this.readRecordsOfNode('actions', nodeKey)
      if (recordsResult.isFailed()) {
        return Result.fail(recordsResult.getError())
      }
      const decryptedActionsArray: {
        type: SheetsActionType
        content: unknown
        timestamp: number
      }[] = []
      const currentKeyId = await this.computeKeyId(dto.documentKey)
      // Actions encrypted under a different/rotated key can no longer be decrypted; drop
      // them instead of failing the whole read, and prune them so they don't recur.
      const unusableActions: SheetsAction[] = []

      for (const record of recordsResult.getValue()) {
        const encryption = record.encryption ?? SheetsRecordEncryption.ClientKey

        if (
          encryption === SheetsRecordEncryption.DocumentKey &&
          record.keyId !== undefined &&
          record.keyId !== currentKeyId
        ) {
          this.logger.warn(
            `[SheetsStorageService] Discarding action encrypted under a different document key (type ${record.type}, timestamp ${record.timestamp})`,
          )
          unusableActions.push(record)
          continue
        }

        const decryptedContent = await this.decryptRecordPayload(record.content, encryption, dto.documentKey)
        if (decryptedContent.isFailed()) {
          this.logger.warn(
            `[SheetsStorageService] Skipping undecryptable action (type ${record.type}, timestamp ${record.timestamp}): ${decryptedContent.getError()}`,
          )
          unusableActions.push(record)
          continue
        }

        try {
          const decryptedContentString = uint8ArrayToUtf8String(decryptedContent.getValue())
          decryptedActionsArray.push({
            type: record.type,
            content: JSON.parse(decryptedContentString),
            timestamp: record.timestamp,
          })
        } catch (error) {
          this.logger.error('[SheetsStorageService] Failed to parse action content', error as Error)
          unusableActions.push(record)
        }
      }

      if (unusableActions.length > 0) {
        const deleteResult = await this.deleteActions(nodeKey, unusableActions)
        if (deleteResult.isFailed()) {
          this.logger.error(`[SheetsStorageService] Failed to prune unusable actions: ${deleteResult.getError()}`)
        }
      }

      return Result.ok(decryptedActionsArray)
    } catch (error) {
      this.logger.error(`[SheetsStorageService] Failed to get decrypted actions: ${error}`)
      return Result.fail(`Failed to get decrypted actions: ${error}`)
    }
  }

  private async deleteActions(nodeKey: string, actions: SheetsAction[]): Promise<Result<void>> {
    return this.enqueue(async () => {
      try {
        await this.runTransaction(['actions', 'nodes'], async (transaction) => {
          if (this.isSignedOut()) {
            return
          }
          let bytes = 0
          for (const action of actions) {
            if (action.id === undefined) {
              continue
            }
            // The sweep may have deleted it since it was read.
            const stored: SheetsAction | undefined = await requestToPromise(
              transaction.objectStore('actions').get(action.id),
            )
            if (stored) {
              transaction.objectStore('actions').delete(action.id)
              bytes += stored.content.byteLength
            }
          }
          const node = await getNode(transaction, nodeKey)
          putOrDeleteNode(transaction, { ...node, actionBytes: Math.max(0, node.actionBytes - bytes) })
        })
        return Result.ok()
      } catch (error) {
        return Result.fail(`Failed to delete actions: ${error}`)
      }
    })
  }

  /**
   * Runs {@link evictIfDue} once the browser is idle, so it doesn't compete with loading the
   * document. Called when a sheet opens, whether or not patch and action storage is enabled,
   * so turning storage off still reclaims what was stored.
   */
  scheduleEviction(dto: { document: AnyNodeMeta | undefined }): void {
    const run = () => {
      void this.evictIfDue(dto).then((result) => {
        if (result.isFailed()) {
          this.logger.error(`[SheetsStorageService] Eviction failed: ${result.getError()}`)
        }
      })
    }
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(run, { timeout: 60_000 })
    } else {
      setTimeout(run, 0)
    }
  }

  /**
   * Applies the storage limits to every document but the open one: deletes old actions, then
   * documents idle for too long, then the least recently written documents until the total fits.
   * Runs at most once per {@link SheetsStorageLimits.sweepInterval}, and in one tab at a time.
   */
  async evictIfDue(dto: { document: AnyNodeMeta | undefined }): Promise<Result<void>> {
    const isDue = () => {
      const sweptAt = Number(localStorage.getItem(SWEEP_TIMESTAMP_KEY))
      return !(Date.now() - sweptAt < SheetsStorageLimits.sweepInterval)
    }

    // Each batch is its own transaction and its own turn in the queue, so a write from the open
    // document waits for one batch at most, not the whole sweep.
    const sweep = async () => {
      if (!(await this.enqueue(async () => !this.isSignedOut() && isDue()))) {
        return
      }
      const now = Date.now()
      const openNodeKey = this.buildKey(dto.document, 'nodeKey')

      let expiredCount: number
      do {
        expiredCount = await this.enqueue(async () =>
          this.isSignedOut() ? 0 : this.expireOldActions(now, SWEEP_BATCH_SIZE.actions),
        )
      } while (expiredCount === SWEEP_BATCH_SIZE.actions)

      let evictedCount = 0
      let selectedCount: number
      do {
        selectedCount = await this.enqueue(async () =>
          this.isSignedOut()
            ? 0
            : this.evictNodes((nodes) => selectNodesToEvict(nodes, openNodeKey, now), SWEEP_BATCH_SIZE.documents),
        )
        evictedCount += Math.min(selectedCount, SWEEP_BATCH_SIZE.documents)
      } while (selectedCount > SWEEP_BATCH_SIZE.documents)

      if (this.isSignedOut()) {
        return
      }
      localStorage.setItem(SWEEP_TIMESTAMP_KEY, String(now))
      if (evictedCount > 0) {
        this.logger.info(`[SheetsStorageService] Evicted stored patches and actions of ${evictedCount} documents`)
      }
    }

    try {
      if (this.isSignedOut() || !isDue()) {
        return Result.ok()
      }
      if (typeof navigator !== 'undefined' && navigator.locks) {
        await navigator.locks.request(SWEEP_LOCK_NAME, { ifAvailable: true }, async (lock) => {
          if (lock) {
            await sweep()
          }
        })
      } else {
        await sweep()
      }
      return Result.ok()
    } catch (error) {
      return Result.fail(`Failed to evict stored patches and actions: ${error}`)
    }
  }
}
