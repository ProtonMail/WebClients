import downloadFile from '@proton/shared/lib/helpers/downloadFile'
import { CryptoProxy } from '@protontech/crypto'
import type { BufferEntry, DebugArtifacts, HistoryEntry } from '@proton-docs/realtime-sdk'
import { obfuscateUpdate } from 'yjs'

import type { EditorInvoker } from './EditorInvoker'

// The debug menu's downloads, in /doc's file formats. They hold document content: build them only on a click, and
// never log them.

/**
 * One file per History Log entry, oldest first, named as /doc names them, then one per buffer entry. A name marks an
 * edit the server hasn't acknowledged: `-unacknowledged` for one sent, `-buffered` for one not sent yet. The marks come
 * after the timestamp the Update Replay Tool orders by. Adapted from
 * `packages/docs-core/lib/AuthenticatedDocController/AuthenticatedDocController.ts`, its `getAllUpdatesAsZip`.
 */
export async function getAllUpdatesZip(history: UpdatesZipHistory, buffer: UpdatesZipBuffer): Promise<Blob> {
  return getUpdatesZip(history, buffer, (content) => content)
}

/**
 * The same files as {@link getAllUpdatesZip}, each update obfuscated: yjs replaces its text and values, keeping its
 * structure, so it can be shared with less of the document in it. A name keeps the hash of the update before it was
 * obfuscated, so it matches the plain zip's. Adapted from
 * `packages/docs-core/lib/AuthenticatedDocController/AuthenticatedDocController.ts`, its `downloadObfuscatedUpdates`.
 */
export async function getObfuscatedUpdatesZip(history: UpdatesZipHistory, buffer: UpdatesZipBuffer): Promise<Blob> {
  return getUpdatesZip(history, buffer, (content) => obfuscateUpdate(content) as Uint8Array<ArrayBuffer>)
}

type UpdatesZipHistory = Pick<HistoryEntry, 'timestamp' | 'content' | 'acknowledged'>[]
type UpdatesZipBuffer = Pick<BufferEntry, 'since' | 'content'>[]

async function getUpdatesZip(
  history: UpdatesZipHistory,
  buffer: UpdatesZipBuffer,
  transform: (content: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>,
): Promise<Blob> {
  const zip = await createZip()
  for (const { timestamp, content, acknowledged } of history) {
    zip.file(
      `${timestamp}-${await getSha1Hex(content)}${acknowledged ? '' : '-unacknowledged'}.bin`,
      transform(content),
    )
  }
  for (const { since, content } of buffer) {
    zip.file(`${since}-${await getSha1Hex(content)}-buffered.bin`, transform(content))
  }
  return zip.generateAsync({ type: 'blob' })
}

/**
 * Adapted from `packages/docs-core/lib/EditorController/EditorController.ts`, its `getBaseCommitAsZip`. An update the
 * SDK could not read has no plaintext to give.
 */
export async function getBaseCommitZip(baseCommit: DebugArtifacts['baseCommit']): Promise<Blob> {
  const zip = await createZip()
  for (const { decrypted } of baseCommit.updates) {
    if (decrypted) {
      zip.file(`${decrypted.timestamp}.bin`, decrypted.content)
    }
  }
  return zip.generateAsync({ type: 'blob' })
}

type LogsSource = Pick<EditorInvoker, 'getYDocAsJSON' | 'getCurrentEditorState'>

/**
 * The document's logs, as /doc downloads them. Adapted from `applications/docs/src/app/utils/downloadLogs.ts`, its
 * `getLogsAsJSON` and `downloadLogsAsZip`, which take docs-core's editor controller.
 */
export async function downloadLogs(editorInvoker: LogsSource): Promise<void> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  downloadFile(await getLogsZip(editorInvoker, timestamp), `document-logs-${timestamp}.zip`)
}

export async function getLogsZip(editorInvoker: LogsSource, timestamp: string): Promise<Blob> {
  const zip = await createZip()
  zip.file(`ydoc-${timestamp}.json`, JSON.stringify(await editorInvoker.getYDocAsJSON(), null, 2))
  zip.file(`editor-${timestamp}.json`, JSON.stringify(await editorInvoker.getCurrentEditorState(), null, 2))
  return zip.generateAsync({ type: 'blob' })
}

async function createZip() {
  const JSZip = (await import('jszip')).default
  return new JSZip()
}

/** A file name, as docs-core `utils/hash.ts` (`getBufferHash`) gives it, so no security property hangs on SHA-1 */
export async function getSha1Hex(data: Uint8Array<ArrayBuffer>) {
  return (await CryptoProxy.computeHash({ algorithm: 'unsafeSHA1', data })).toHex()
}
