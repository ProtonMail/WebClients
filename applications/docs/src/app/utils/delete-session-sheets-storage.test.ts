import 'fake-indexeddb/auto'
import {
  CURRENT_SHEETS_DB_VERSION,
  SHEETS_DATABASE_NAME,
  sheetsDBMigrations,
} from '@proton/docs-core/Database/SheetsDBSchema'

import { deleteSessionSheetsStorage } from './delete-session-sheets-storage'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SHEETS_DATABASE_NAME, CURRENT_SHEETS_DB_VERSION)
    request.onupgradeneeded = (event) => {
      for (const migration of sheetsDBMigrations) {
        migration(request.result, event.oldVersion, CURRENT_SHEETS_DB_VERSION)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function seed(nodeKeys: string[]) {
  const db = await openDatabase()
  const transaction = db.transaction(['patches', 'actions', 'nodes'], 'readwrite')
  for (const nodeKey of nodeKeys) {
    transaction.objectStore('patches').put({ nodeKey })
    transaction.objectStore('actions').put({ nodeKey, timestamp: 0 })
    transaction.objectStore('nodes').put({ nodeKey })
  }
  await new Promise((resolve) => (transaction.oncomplete = resolve))
  db.close()
}

async function storedNodeKeys(): Promise<Record<string, string[]>> {
  const db = await openDatabase()
  const result: Record<string, string[]> = {}
  for (const storeName of ['patches', 'actions', 'nodes']) {
    const request = db.transaction(storeName).objectStore(storeName).getAll()
    const records: { nodeKey: string }[] = await new Promise(
      (resolve) => (request.onsuccess = () => resolve(request.result)),
    )
    result[storeName] = records.map((record) => record.nodeKey).sort()
  }
  db.close()
  return result
}

describe('deleteSessionSheetsStorage', () => {
  beforeEach(() => {
    indexedDB = new IDBFactory()
  })

  it("deletes only the given session's records", async () => {
    await seed([
      'sheets.1.volume-a.nodeKey',
      'sheets.1.nodeKey',
      'sheets.12.volume-b.nodeKey',
      'sheets.2.volume-a.nodeKey',
    ])

    await deleteSessionSheetsStorage(1)

    const remaining = ['sheets.12.volume-b.nodeKey', 'sheets.2.volume-a.nodeKey']
    expect(await storedNodeKeys()).toEqual({ patches: remaining, actions: remaining, nodes: remaining })
  })

  it("doesn't create the database when it doesn't exist", async () => {
    await deleteSessionSheetsStorage(1)

    expect(await indexedDB.databases()).toEqual([])
  })
})
