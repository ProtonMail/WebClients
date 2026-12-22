import { SHEETS_DATABASE_NAME } from '@proton/docs-core/Database/SheetsDBSchema'
import { registerSessionRemovalListener } from '@proton/shared/lib/authentication/persistedSessionStorage'

/** The stores whose records are keyed by `nodeKey`, which starts with `sheets.<localID>.`. */
const STORES = ['patches', 'actions', 'nodes']

/**
 * Deletes the Sheets patches and actions a session stored, leaving other signed-in accounts'
 * records alone. Never rejects, so logout continues if the database can't be opened.
 */
export async function deleteSessionSheetsStorage(localID: number): Promise<void> {
  const prefix = `sheets.${localID}.`
  const range = IDBKeyRange.bound(prefix, `${prefix}￿`)

  try {
    // Opening without a version neither upgrades the database nor waits on other tabs.
    const db = await new Promise<IDBDatabase | undefined>((resolve, reject) => {
      const request = indexedDB.open(SHEETS_DATABASE_NAME)
      request.onupgradeneeded = () => {
        // The database doesn't exist, so there is nothing to delete: don't create it.
        request.transaction?.abort()
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = (event) => {
        event.preventDefault()
        resolve(undefined)
      }
      request.onblocked = () => reject(new Error('Opening the Sheets database was blocked'))
    })
    if (!db) {
      return
    }

    try {
      const storeNames = STORES.filter((storeName) => db.objectStoreNames.contains(storeName))
      if (storeNames.length === 0) {
        return
      }
      const transaction = db.transaction(storeNames, 'readwrite')
      for (const storeName of storeNames) {
        const store = transaction.objectStore(storeName)
        if (store.keyPath === 'nodeKey') {
          store.delete(range)
        } else {
          const request = store.index('nodeKey').getAllKeys(range)
          request.onsuccess = () => request.result.forEach((key) => store.delete(key))
        }
      }
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(transaction.error)
      })
    } finally {
      db.close()
    }
  } catch (error) {
    console.error('Failed to delete stored Sheets patches and actions', error)
  }
}

/**
 * Deletes a session's stored Sheets patches and actions whenever the session is removed: on logout,
 * or when resuming finds it revoked. They keep document IDs, action types and timestamps
 * unencrypted, so they don't outlive the session. Call before loading the session.
 */
export function startSheetsStorageCleanupOnLogout(): void {
  registerSessionRemovalListener((persistedSession) => deleteSessionSheetsStorage(persistedSession.localID))
}
