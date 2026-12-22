import type { SheetsActionType } from '@proton/docs-shared/SheetsActionType'
import type { SheetsPatchesType } from '@proton/docs-shared/SheetsPatchesType'

const SheetsDBVersions = {
  InitialVersion: 1,
  AddedActionsStore: 2,
  AddedNodesStore: 3,
} as const

export const CURRENT_SHEETS_DB_VERSION = SheetsDBVersions.AddedNodesStore
export const SHEETS_DATABASE_NAME = 'proton-sheets'

/**
 * Which key/method encrypted a record's payload, so a reader can pick the matching
 * decryption path. Records written before this field existed have it `undefined` and
 * are treated as {@link SheetsRecordEncryption.ClientKey} (the original scheme).
 */
export enum SheetsRecordEncryption {
  /** Legacy: encrypted with the rotating session client key via `encryptDataForLocalStorage`. */
  ClientKey = 'clientKey',
  /** Encrypted with the document's own content key via `encryptAnonymousData`. */
  DocumentKey = 'documentKey',
}

export interface SheetsPatches {
  /**
   * Auto-incrementing primary key assigned by IndexedDB (see `sheetsDBMigrations`).
   * Absent when constructing a record to save; present when reading records back.
   */
  id?: number
  nodeKey: string
  timestamp: number
  patches: Uint8Array<ArrayBuffer>
  updateHash?: string
  type: SheetsPatchesType
  browserId?: string
  /**
   * Which key/method encrypted `patches`. Absent on legacy records (client key).
   */
  encryption?: SheetsRecordEncryption
  /**
   * Fingerprint of the document content key that encrypted this record, set only for
   * {@link SheetsRecordEncryption.DocumentKey} records. Lets a reader detect a record
   * encrypted under a different document key and skip it without a doomed decryption.
   * It is a SHA-256 digest, so it does not leak the key.
   */
  keyId?: string
}

export interface SheetsAction {
  /**
   * Auto-incrementing primary key assigned by IndexedDB (see `sheetsDBMigrations`).
   * Absent when constructing a record to save; present when reading records back.
   */
  id?: number
  nodeKey: string
  timestamp: number
  type: SheetsActionType
  content: Uint8Array<ArrayBuffer>
  browserId: string
  /**
   * Which key/method encrypted `content`. Absent on legacy records (client key).
   */
  encryption?: SheetsRecordEncryption
  /**
   * Fingerprint of the document content key that encrypted this record. See `SheetsPatches.keyId`.
   */
  keyId?: string
}

/**
 * What one document stores, kept up to date in the same transaction as every write so
 * eviction can decide without reading the (large, encrypted) records themselves.
 * Sizes are the encrypted payload sizes in bytes.
 */
export interface SheetsNode {
  nodeKey: string
  /** Timestamp of the stored Base patch, absent when the document has no Base patch. */
  baseAt?: number
  baseBytes: number
  /** Bytes of the Delta and Drifted patches. */
  deltaBytes: number
  actionBytes: number
  lastWriteAt: number
}

export interface SheetsDatabaseSchema {
  patches: SheetsPatches
  actions: SheetsAction
  nodes: SheetsNode
}

export const sheetsDBMigrations: ((db: IDBDatabase, oldVersion: number, newVersion: number) => void)[] = [
  (db, oldVersion) => {
    if (oldVersion < SheetsDBVersions.AddedNodesStore) {
      // Records written before the nodes store have no size metadata, so they could never be
      // evicted. They are only debug data, so drop them and start over.
      for (const storeName of Array.from(db.objectStoreNames)) {
        db.deleteObjectStore(storeName)
      }

      const patches = db.createObjectStore('patches', { keyPath: 'id', autoIncrement: true })
      patches.createIndex('nodeKey', 'nodeKey')

      const actions = db.createObjectStore('actions', { keyPath: 'id', autoIncrement: true })
      actions.createIndex('nodeKey', 'nodeKey')
      actions.createIndex('timestamp', 'timestamp')

      db.createObjectStore('nodes', { keyPath: 'nodeKey' })
    }
  },
]
