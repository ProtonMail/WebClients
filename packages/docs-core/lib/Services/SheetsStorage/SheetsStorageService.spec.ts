import 'fake-indexeddb/auto'
import type { SessionKey } from '@protontech/crypto'
import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import type { CacheConfig } from '@proton/docs-shared/CacheConfig'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import { Result } from '@proton/docs-shared/Result'
import { SheetsActions } from '@proton/docs-shared/SheetsActionType'
import { SheetsPatchesType } from '@proton/docs-shared/SheetsPatchesType'
import { getPersistedSession } from '@proton/shared/lib/authentication/persistedSessionStorage'
import { IndexedDatabase } from '../../Database/IndexedDB'
import type { SheetsDatabaseSchema, SheetsNode } from '../../Database/SheetsDBSchema'
import {
  CURRENT_SHEETS_DB_VERSION,
  SHEETS_DATABASE_NAME,
  SheetsRecordEncryption,
  sheetsDBMigrations,
} from '../../Database/SheetsDBSchema'
import type { EncryptionContext } from '../Encryption/EncryptionContext'
import type { EncryptionService } from '../Encryption/EncryptionService'
import {
  SWEEP_BATCH_SIZE,
  SheetsStorageLimits,
  SheetsStorageService,
  selectNodesToEvict,
  shouldRotatePatchChain,
} from './SheetsStorageService'

vi.mock('@proton/shared/lib/authentication/clientKey', () => ({
  getClientKey: vi.fn(async () => ({})),
}))

vi.mock('@proton/shared/lib/authentication/persistedSessionStorage', () => ({
  getPersistedSession: vi.fn(() => ({})),
}))

vi.mock('@protontech/crypto', () => ({
  CryptoProxy: { computeHash: vi.fn(async () => new Uint8Array([1, 2, 3])) },
}))

// The code under test reads window.indexedDB and localStorage
vi.stubGlobal('window', globalThis)

const DAY_MS = 24 * 60 * 60 * 1000
const MB = 1024 * 1024
const NOW = Date.UTC(2026, 11, 1)

const cacheConfig: CacheConfig = { encryptionKey: 'key', namespace: '0' }
const documentKey = { data: new Uint8Array(32), algorithm: 'aes256' } as unknown as SessionKey
const openDocument: NodeMeta = { volumeId: 'volume', linkId: 'open' }
const otherDocument: NodeMeta = { volumeId: 'volume', linkId: 'other' }
const openNodeKey = 'sheets.0.volume-open.nodeKey'
const otherNodeKey = 'sheets.0.volume-other.nodeKey'

const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() } as unknown as LoggerInterface

function node(overrides: Partial<SheetsNode> & Pick<SheetsNode, 'nodeKey'>): SheetsNode {
  return { baseBytes: 0, deltaBytes: 0, actionBytes: 0, lastWriteAt: NOW, ...overrides }
}

describe('SheetsStorageService', () => {
  let database: IndexedDatabase<SheetsDatabaseSchema>
  let encryptionService: EncryptionService<EncryptionContext.LocalStorage>
  let service: SheetsStorageService

  async function getAll<StoreName extends keyof SheetsDatabaseSchema>(
    storeName: StoreName,
  ): Promise<SheetsDatabaseSchema[StoreName][]> {
    const db = (await database.openDatabase()).getValue()
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  async function put<StoreName extends keyof SheetsDatabaseSchema>(
    storeName: StoreName,
    records: SheetsDatabaseSchema[StoreName][],
  ) {
    const result = await database.saveRecords(storeName, records)
    expect(result.isFailed()).toBe(false)
  }

  function savePatches(document: NodeMeta, type: SheetsPatchesType, patches: object = { value: 'x' }) {
    return service.savePatches({ document, documentKey, patches, timestamp: Date.now(), type })
  }

  function saveAction(document: NodeMeta) {
    return service.saveAction({ document, documentKey, type: SheetsActions.Copy, content: null, timestamp: Date.now() })
  }

  beforeEach(() => {
    indexedDB = new IDBFactory()
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    })
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    vi.mocked(getPersistedSession).mockReturnValue({ UID: 'session' } as ReturnType<typeof getPersistedSession>)

    encryptionService = {
      encryptAnonymousData: vi.fn(async (data: Uint8Array<ArrayBuffer>) => Result.ok(new Uint8Array(data))),
      decryptData: vi.fn(async (data: Uint8Array<ArrayBuffer>) => Result.ok({ content: data })),
    } as unknown as EncryptionService<EncryptionContext.LocalStorage>
    database = new IndexedDatabase<SheetsDatabaseSchema>(
      SHEETS_DATABASE_NAME,
      CURRENT_SHEETS_DB_VERSION,
      sheetsDBMigrations,
      logger,
    )
    service = new SheetsStorageService(cacheConfig, encryptionService, database, logger)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('migration', () => {
    it('drops records written before the nodes store existed', async () => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(SHEETS_DATABASE_NAME, 2)
        request.onupgradeneeded = () => {
          const db = request.result
          db.createObjectStore('patches', { keyPath: 'id', autoIncrement: true }).createIndex('nodeKey', 'nodeKey')
          db.createObjectStore('actions', { keyPath: 'id', autoIncrement: true }).createIndex('nodeKey', 'nodeKey')
          request.transaction!.objectStore('patches').put({ nodeKey: openNodeKey, type: SheetsPatchesType.Base })
        }
        request.onsuccess = () => {
          request.result.close()
          resolve()
        }
        request.onerror = () => reject(request.error)
      })

      const db = (await database.openDatabase()).getValue()

      expect(Array.from(db.objectStoreNames).sort()).toEqual(['actions', 'nodes', 'patches'])
      expect(await getAll('patches')).toEqual([])
    })
  })

  describe('writes', () => {
    it('tracks the stored bytes of each document', async () => {
      await savePatches(openDocument, SheetsPatchesType.Base, { base: 'a'.repeat(100) })
      await savePatches(openDocument, SheetsPatchesType.Delta, { delta: 'b' })
      await savePatches(openDocument, SheetsPatchesType.Drifted, { delta: 'c' })
      await saveAction(openDocument)

      const [patches, actions, nodes] = await Promise.all([getAll('patches'), getAll('actions'), getAll('nodes')])
      const bytesOf = (type: SheetsPatchesType) =>
        patches.filter((patch) => patch.type === type).reduce((total, patch) => total + patch.patches.byteLength, 0)
      expect(nodes).toEqual([
        {
          nodeKey: openNodeKey,
          baseAt: NOW,
          baseBytes: bytesOf(SheetsPatchesType.Base),
          deltaBytes: bytesOf(SheetsPatchesType.Delta) + bytesOf(SheetsPatchesType.Drifted),
          actionBytes: actions[0].content.byteLength,
          lastWriteAt: NOW,
        },
      ])
    })

    it('stores records in call order even when an earlier one takes longer to encrypt', async () => {
      vi.mocked(encryptionService.encryptAnonymousData).mockImplementationOnce(async (data) => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        return Result.ok(new Uint8Array(data))
      })

      await Promise.all([
        savePatches(openDocument, SheetsPatchesType.Base),
        savePatches(openDocument, SheetsPatchesType.Delta),
      ])

      expect((await getAll('patches')).map((patch) => patch.type)).toEqual([
        SheetsPatchesType.Base,
        SheetsPatchesType.Delta,
      ])
    })

    it('removing patches resets the patch sizes and keeps the actions', async () => {
      await savePatches(openDocument, SheetsPatchesType.Base)
      await saveAction(openDocument)

      await service.removePatches({ document: openDocument })

      const [patches, actions, nodes] = await Promise.all([getAll('patches'), getAll('actions'), getAll('nodes')])
      expect(patches).toEqual([])
      expect(actions).toHaveLength(1)
      expect(nodes[0]).toMatchObject({ baseBytes: 0, deltaBytes: 0, actionBytes: actions[0].content.byteLength })
      expect(nodes[0].baseAt).toBeUndefined()
    })

    it('does not store deltas without a Base patch', async () => {
      await savePatches(openDocument, SheetsPatchesType.Delta)
      await savePatches(openDocument, SheetsPatchesType.Drifted)

      expect(await getAll('patches')).toEqual([])
    })

    it('drops a patch chain that outgrew the limits instead of extending it', async () => {
      await put('patches', [
        { nodeKey: openNodeKey, timestamp: NOW, patches: new Uint8Array(1), type: SheetsPatchesType.Base },
      ])
      await put('nodes', [node({ nodeKey: openNodeKey, baseAt: NOW, baseBytes: 1 * MB, deltaBytes: 5 * MB + 1 })])

      await savePatches(openDocument, SheetsPatchesType.Delta)
      await savePatches(openDocument, SheetsPatchesType.Delta)

      expect(await getAll('patches')).toEqual([])
      expect(await getAll('nodes')).toEqual([])
    })

    it('replaces the chain another tab stored when writing a Base patch', async () => {
      const otherTab = new SheetsStorageService(cacheConfig, encryptionService, database, logger)
      for (const type of [SheetsPatchesType.Base, SheetsPatchesType.Delta]) {
        await otherTab.savePatches({ document: openDocument, documentKey, patches: {}, timestamp: NOW - 1, type })
      }

      await savePatches(openDocument, SheetsPatchesType.Base, { base: 'a'.repeat(100) })
      await savePatches(openDocument, SheetsPatchesType.Delta, { delta: 'b' })

      const [patches, nodes] = await Promise.all([getAll('patches'), getAll('nodes')])
      expect(patches.map((patch) => [patch.type, patch.timestamp])).toEqual([
        [SheetsPatchesType.Base, NOW],
        [SheetsPatchesType.Delta, NOW],
      ])
      expect(nodes).toEqual([
        node({
          nodeKey: openNodeKey,
          baseAt: NOW,
          baseBytes: patches[0].patches.byteLength,
          deltaBytes: patches[1].patches.byteLength,
        }),
      ])
    })

    it('reads include the writes requested before them', async () => {
      vi.mocked(encryptionService.encryptAnonymousData).mockImplementationOnce(async (data) => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        return Result.ok(new Uint8Array(data))
      })

      void savePatches(openDocument, SheetsPatchesType.Base)
      void saveAction(openDocument)
      const [patches, actions] = await Promise.all([
        service.getEncryptedPatches({ document: openDocument }),
        service.getDecryptedActions({ document: openDocument, documentKey }),
      ])

      expect(patches.getValue()).toHaveLength(1)
      expect(actions.getValue()).toHaveLength(1)
    })

    it('clearing an unusable chain keeps the chain that replaced it since it was read', async () => {
      await put('patches', [
        {
          nodeKey: openNodeKey,
          timestamp: NOW,
          patches: new Uint8Array(1),
          type: SheetsPatchesType.Base,
          encryption: SheetsRecordEncryption.DocumentKey,
          keyId: 'previous document key',
        },
      ])
      await put('nodes', [node({ nodeKey: openNodeKey, baseAt: NOW, baseBytes: 1 })])

      const read = service.getDecryptedPatches({ document: openDocument, documentKey })
      void savePatches(openDocument, SheetsPatchesType.Base)
      void savePatches(openDocument, SheetsPatchesType.Delta)

      expect((await read).getValue()).toEqual([])
      expect((await getAll('patches')).map((patch) => patch.type)).toEqual([
        SheetsPatchesType.Base,
        SheetsPatchesType.Delta,
      ])
    })

    it('removing patches leaves no metadata for a document without actions', async () => {
      await savePatches(openDocument, SheetsPatchesType.Base)

      await service.removePatches({ document: openDocument })
      await service.removePatches({ document: otherDocument })

      expect(await getAll('nodes')).toEqual([])
    })

    it('does not count a pruned action that was already deleted', async () => {
      await saveAction(openDocument)
      await saveAction(openDocument)
      const [first, second] = await getAll('actions')
      vi.mocked(encryptionService.decryptData).mockImplementationOnce(async () => {
        // The first action is deleted, by the sweep for example, while it is being decrypted.
        const db = (await database.openDatabase()).getValue()
        const transaction = db.transaction(['actions', 'nodes'], 'readwrite')
        transaction.objectStore('actions').delete(first.id!)
        transaction.objectStore('nodes').put(node({ nodeKey: openNodeKey, actionBytes: second.content.byteLength }))
        await new Promise((resolve) => (transaction.oncomplete = resolve))
        return Result.fail('undecryptable')
      })

      await service.getDecryptedActions({ document: openDocument, documentKey })

      expect((await getAll('nodes'))[0].actionBytes).toBe(second.content.byteLength)
    })
  })

  describe('logout', () => {
    it('stores nothing once the session is removed', async () => {
      vi.mocked(getPersistedSession).mockReturnValue(undefined)

      expect((await saveAction(openDocument)).isFailed()).toBe(false)
      expect(await indexedDB.databases()).toEqual([])
    })

    it('stores nothing once another session takes the same local ID', async () => {
      vi.mocked(getPersistedSession).mockReturnValue({ UID: 'other' } as ReturnType<typeof getPersistedSession>)

      await saveAction(openDocument)
      await service.hasBasePatches({ document: openDocument })
      await service.evictIfDue({ document: openDocument })

      expect(await indexedDB.databases()).toEqual([])
    })

    it('reads and deletes nothing once another session takes the same local ID', async () => {
      await savePatches(openDocument, SheetsPatchesType.Base)
      await saveAction(openDocument)
      vi.mocked(getPersistedSession).mockReturnValue({ UID: 'other' } as ReturnType<typeof getPersistedSession>)

      expect((await service.getDecryptedPatches({ document: openDocument, documentKey })).getValue()).toEqual([])
      expect((await service.getDecryptedActions({ document: openDocument, documentKey })).getValue()).toEqual([])
      await service.removePatches({ document: openDocument })

      expect(await getAll('patches')).toHaveLength(1)
      expect(await getAll('actions')).toHaveLength(1)
    })

    it('does not sweep when the session is removed while the sweep waits for its turn', async () => {
      let finishEncryption = () => {}
      vi.mocked(encryptionService.encryptAnonymousData).mockImplementationOnce(async (data) => {
        await new Promise<void>((resolve) => (finishEncryption = resolve))
        return Result.ok(new Uint8Array(data))
      })
      const write = saveAction(openDocument)
      await vi.waitFor(() => expect(encryptionService.encryptAnonymousData).toHaveBeenCalled())

      const sweep = service.evictIfDue({ document: openDocument })
      vi.mocked(getPersistedSession).mockReturnValue(undefined)
      finishEncryption()
      await Promise.all([write, sweep])

      expect(localStorage.getItem('sheets.storageSweptAt')).toBeNull()
    })

    it('keeps storing when the session was not stored to begin with', async () => {
      vi.mocked(getPersistedSession).mockReturnValue(undefined)
      service = new SheetsStorageService(cacheConfig, encryptionService, database, logger)

      await saveAction(openDocument)

      expect(await getAll('actions')).toHaveLength(1)
    })

    it('stores nothing when the session is removed while the write encrypts', async () => {
      await saveAction(openDocument)
      let finishEncryption = () => {}
      vi.mocked(encryptionService.encryptAnonymousData).mockImplementationOnce(async (data) => {
        await new Promise<void>((resolve) => (finishEncryption = resolve))
        return Result.ok(new Uint8Array(data))
      })

      const write = saveAction(openDocument)
      await vi.waitFor(() => expect(encryptionService.encryptAnonymousData).toHaveBeenCalledTimes(2))
      vi.mocked(getPersistedSession).mockReturnValue(undefined)
      finishEncryption()
      await write

      expect(await getAll('actions')).toHaveLength(1)
    })
  })

  describe('hasBasePatches', () => {
    it('is false until a Base patch is stored', async () => {
      expect((await service.hasBasePatches({ document: openDocument })).getValue()).toBe(false)
      await savePatches(openDocument, SheetsPatchesType.Delta)
      expect((await service.hasBasePatches({ document: openDocument })).getValue()).toBe(false)
      await savePatches(openDocument, SheetsPatchesType.Base)
      expect((await service.hasBasePatches({ document: openDocument })).getValue()).toBe(true)
    })

    it('drops a patch chain whose Base patch is too old, keeping the actions', async () => {
      await savePatches(openDocument, SheetsPatchesType.Base)
      await savePatches(openDocument, SheetsPatchesType.Delta)
      await saveAction(openDocument)

      vi.mocked(Date.now).mockReturnValue(NOW + SheetsStorageLimits.maxChainAge + 1)

      expect((await service.hasBasePatches({ document: openDocument })).getValue()).toBe(false)
      expect(await getAll('patches')).toEqual([])
      expect(await getAll('actions')).toHaveLength(1)
      const [storedNode] = await getAll('nodes')
      expect(storedNode).toMatchObject({ baseBytes: 0, deltaBytes: 0 })
      expect(storedNode.baseAt).toBeUndefined()
    })

    it('drops a patch chain whose deltas outgrew the limit', async () => {
      await put('patches', [
        { nodeKey: openNodeKey, timestamp: NOW, patches: new Uint8Array(1), type: SheetsPatchesType.Base },
      ])
      await put('nodes', [node({ nodeKey: openNodeKey, baseAt: NOW, baseBytes: 1 * MB, deltaBytes: 5 * MB + 1 })])

      expect((await service.hasBasePatches({ document: openDocument })).getValue()).toBe(false)
      expect(await getAll('patches')).toEqual([])
    })
  })

  describe('evictIfDue', () => {
    it('deletes old actions and idle documents, but never the open document', async () => {
      const idle = NOW - SheetsStorageLimits.idleExpiry - 1
      await put('nodes', [
        node({ nodeKey: openNodeKey, baseAt: idle, baseBytes: 1, lastWriteAt: idle }),
        node({ nodeKey: otherNodeKey, baseAt: idle, baseBytes: 1, lastWriteAt: idle }),
        node({ nodeKey: 'recent', actionBytes: 3 }),
      ])
      await put('patches', [
        { nodeKey: openNodeKey, timestamp: idle, patches: new Uint8Array(1), type: SheetsPatchesType.Base },
        { nodeKey: otherNodeKey, timestamp: idle, patches: new Uint8Array(1), type: SheetsPatchesType.Base },
      ])
      await put('actions', [
        {
          nodeKey: 'recent',
          timestamp: NOW - SheetsStorageLimits.maxActionAge - 1,
          type: SheetsActions.Copy,
          content: new Uint8Array(2),
          browserId: 'browser',
        },
        {
          nodeKey: 'recent',
          timestamp: NOW,
          type: SheetsActions.Copy,
          content: new Uint8Array(1),
          browserId: 'browser',
        },
      ])

      expect((await service.evictIfDue({ document: openDocument })).isFailed()).toBe(false)

      const nodes = await getAll('nodes')
      expect(nodes.map((storedNode) => storedNode.nodeKey).sort()).toEqual(['recent', openNodeKey].sort())
      expect(nodes.find((storedNode) => storedNode.nodeKey === 'recent')?.actionBytes).toBe(1)
      expect((await getAll('patches')).map((patch) => patch.nodeKey)).toEqual([openNodeKey])
      expect((await getAll('actions')).map((action) => action.timestamp)).toEqual([NOW])
    })

    it('drops the metadata of the open document once its last action expires', async () => {
      await put('nodes', [node({ nodeKey: openNodeKey, actionBytes: 2 })])
      await put('actions', [
        {
          nodeKey: openNodeKey,
          timestamp: NOW - SheetsStorageLimits.maxActionAge - 1,
          type: SheetsActions.Copy,
          content: new Uint8Array(2),
          browserId: 'browser',
        },
      ])

      await service.evictIfDue({ document: openDocument })

      expect(await getAll('nodes')).toEqual([])
    })

    it('expires old actions across batches and keeps the sizes right', async () => {
      const expiredCount = SWEEP_BATCH_SIZE.actions + 1
      await put('nodes', [node({ nodeKey: openNodeKey, actionBytes: expiredCount * 2 + 1 })])
      const action = { nodeKey: openNodeKey, type: SheetsActions.Copy, browserId: 'browser' }
      await put('actions', [
        ...Array.from({ length: expiredCount }, () => ({
          ...action,
          timestamp: NOW - SheetsStorageLimits.maxActionAge - 1,
          content: new Uint8Array(2),
        })),
        { ...action, timestamp: NOW, content: new Uint8Array(1) },
      ])

      await service.evictIfDue({ document: openDocument })

      expect((await getAll('actions')).map((stored) => stored.timestamp)).toEqual([NOW])
      expect((await getAll('nodes'))[0].actionBytes).toBe(1)
    })

    it('lets a write from the open document through between batches', async () => {
      const idle = NOW - SheetsStorageLimits.idleExpiry - 1
      await put(
        'nodes',
        ['a', 'b', 'c'].map((name) => node({ nodeKey: `idle-${name}`, baseBytes: 1, lastWriteAt: idle })),
      )
      const finished: string[] = []
      let write: Promise<unknown> | undefined
      const originalGetAll = IDBObjectStore.prototype.getAll
      vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (this: IDBObjectStore, ...args) {
        // The first batch is reading the documents to evict: the user edits now.
        if (this.name === 'nodes') {
          write ??= saveAction(openDocument).then(() => finished.push('write'))
        }
        return originalGetAll.apply(this, args)
      })

      await service.evictIfDue({ document: openDocument }).then(() => finished.push('sweep'))
      await write

      expect(finished).toEqual(['write', 'sweep'])
      expect((await getAll('nodes')).map((stored) => stored.nodeKey)).toEqual([openNodeKey])
    })

    it('runs at most once per sweep interval', async () => {
      await service.evictIfDue({ document: openDocument })
      const idle = NOW - SheetsStorageLimits.idleExpiry - 1
      await put('nodes', [node({ nodeKey: otherNodeKey, lastWriteAt: idle })])

      await service.evictIfDue({ document: openDocument })
      expect(await getAll('nodes')).toHaveLength(1)

      vi.mocked(Date.now).mockReturnValue(NOW + SheetsStorageLimits.sweepInterval)
      await service.evictIfDue({ document: openDocument })
      expect(await getAll('nodes')).toEqual([])
    })
  })

  describe('quota', () => {
    function failPatchWrites(times: number, onFail = () => {}) {
      const originalPut = IDBObjectStore.prototype.put
      let remaining = times
      vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
        this: IDBObjectStore,
        ...args: Parameters<IDBObjectStore['put']>
      ) {
        if (this.name === 'patches' && remaining > 0) {
          remaining--
          onFail()
          throw new DOMException('Quota exceeded', 'QuotaExceededError')
        }
        return originalPut.apply(this, args)
      })
    }

    it('evicts the other documents and retries once', async () => {
      await savePatches(otherDocument, SheetsPatchesType.Base)
      failPatchWrites(1)

      expect((await savePatches(openDocument, SheetsPatchesType.Base)).isFailed()).toBe(false)

      expect((await getAll('patches')).map((patch) => patch.nodeKey)).toEqual([openNodeKey])
      expect((await getAll('nodes')).map((storedNode) => storedNode.nodeKey)).toEqual([openNodeKey])
    })

    it('evicts nothing when the session is removed while the write fails', async () => {
      await savePatches(otherDocument, SheetsPatchesType.Base)
      await savePatches(openDocument, SheetsPatchesType.Base)
      failPatchWrites(1, () => vi.mocked(getPersistedSession).mockReturnValue(undefined))

      await savePatches(openDocument, SheetsPatchesType.Delta)

      expect((await getAll('patches')).map((patch) => patch.nodeKey)).toEqual([otherNodeKey, openNodeKey])
    })

    it('drops the patch chain and stops storing when the retry still exceeds the quota', async () => {
      await savePatches(openDocument, SheetsPatchesType.Base)
      failPatchWrites(2)

      expect((await savePatches(openDocument, SheetsPatchesType.Delta)).isFailed()).toBe(true)
      expect((await saveAction(openDocument)).isFailed()).toBe(false)

      expect(await getAll('patches')).toEqual([])
      expect(await getAll('actions')).toEqual([])
    })
  })
})

describe('shouldRotatePatchChain', () => {
  it('rotates chains whose Base patch is too old', () => {
    expect(shouldRotatePatchChain(node({ nodeKey: 'a', baseAt: NOW - SheetsStorageLimits.maxChainAge }), NOW)).toBe(
      false,
    )
    expect(shouldRotatePatchChain(node({ nodeKey: 'a', baseAt: NOW - SheetsStorageLimits.maxChainAge - 1 }), NOW)).toBe(
      true,
    )
  })

  it('rotates chains whose deltas outgrow both the Base patch and the floor', () => {
    const chain = (baseBytes: number, deltaBytes: number) =>
      shouldRotatePatchChain(node({ nodeKey: 'a', baseAt: NOW, baseBytes, deltaBytes }), NOW)
    expect(chain(1 * MB, 5 * MB)).toBe(false)
    expect(chain(1 * MB, 5 * MB + 1)).toBe(true)
    expect(chain(10 * MB, 6 * MB)).toBe(false)
    expect(chain(10 * MB, 10 * MB + 1)).toBe(true)
  })

  it('never rotates without a Base patch', () => {
    expect(shouldRotatePatchChain(node({ nodeKey: 'a', deltaBytes: 100 * MB }), NOW)).toBe(false)
  })
})

describe('selectNodesToEvict', () => {
  it('deletes the least recently written documents until the total fits, skipping the open one', () => {
    const nodes = [
      node({ nodeKey: 'open', baseBytes: 40 * MB, lastWriteAt: NOW - 3 * DAY_MS }),
      node({ nodeKey: 'older', baseBytes: 40 * MB, lastWriteAt: NOW - 2 * DAY_MS }),
      node({ nodeKey: 'old', baseBytes: 40 * MB, lastWriteAt: NOW - 1 * DAY_MS }),
      node({ nodeKey: 'new', baseBytes: 30 * MB, lastWriteAt: NOW }),
    ]

    expect(selectNodesToEvict(nodes, 'open', NOW)).toEqual(['older', 'old'])
  })

  it('counts idle documents as already freed', () => {
    const nodes = [
      node({ nodeKey: 'idle', baseBytes: 90 * MB, lastWriteAt: NOW - SheetsStorageLimits.idleExpiry - 1 }),
      node({ nodeKey: 'recent', baseBytes: 90 * MB }),
    ]

    expect(selectNodesToEvict(nodes, undefined, NOW)).toEqual(['idle'])
  })
})
