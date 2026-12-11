import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import { type NodeEntity, generateNodeUid } from '@proton/drive/sdk'
import { getDrive } from '~/drive-sdk/drive'
import { SupportedProtonDocsMimeTypes } from '@proton/shared/lib/drive/constants'
import {
  getDocsConversionType,
  isConvertibleToProtonDocsDocument,
  isConvertibleToProtonDocsSpreadsheet,
} from '@proton/shared/lib/helpers/mimetype'
import { getPlatformFriendlyDateForFileName } from '@proton/docs-shared/getPlatformFriendlyDateForFileName'
import { getDefaultDocumentName } from '@proton/docs-shared/isDefaultDocumentName'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import mergeUint8Arrays from '@proton/utils/mergeUint8Arrays'
import { DocsApiError, SeedError } from '@proton-docs/realtime-sdk'

import { canOrganizeDocument, getDocumentRole } from './getDocumentRole'
import { getNodeName } from './getNodeName'
import type { SeedingClient } from './documentFileActions'

/** The Docs API's answer to a seed of a node that already has a commit, which it keeps (the SDK's `seedInitialCommit`) */
export const ALREADY_HAS_A_COMMIT = 250003

export type ConversionFailureReason =
  | 'sourceLoadFailed'
  | 'unsupportedFormat'
  | 'conversionFailed'
  | 'creationFailed'
  | 'convertTooLarge'
  | 'seedFailed'

/** Why a conversion stopped. `editorMessage`: the editor's own words for a failed import, already translated. */
export class ConversionFailure extends Error {
  readonly editorMessage: string | undefined

  constructor(
    readonly reason: ConversionFailureReason,
    options?: { cause?: unknown; editorMessage?: string },
  ) {
    super(`Conversion failed: ${reason}`, { cause: options?.cause })
    this.editorMessage = options?.editorMessage
  }
}

export type ConvertibleDataType = ReturnType<typeof getDocsConversionType>

export type ConversionDeps = {
  /** The node and its folders, the node last */
  getNodeHierarchy: (nodeUid: string) => Promise<NodeEntity[]>
  download: (nodeUid: string, signal: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>
  /** The editor's import of `data` into a new document, as one yjs update */
  convert: (
    data: Uint8Array<ArrayBuffer>,
    dataType: ConvertibleDataType,
    signal: AbortSignal,
  ) => Promise<Uint8Array<ArrayBuffer>>
  /** Creates a text document named `name` next to `source`, or in My files when the user may not organize it */
  createDocument: (source: NodeEntity, canOrganize: boolean, name: string) => Promise<NodeMeta>
  client: SeedingClient
  trash: (nodeUid: string) => Promise<void>
  logger: LoggerInterface
}

export type ConversionResult = { kind: 'converted'; document: NodeMeta } | { kind: 'spreadsheet' }

/**
 * `/doc?mode=convert` on v1: turns the imported file `source` into a new text document, seeded with the editor's import of
 * it as its first commit (ADR-0013). Converts before it creates anything, so a file that doesn't convert leaves no
 * document; a seed that fails trashes the one it made, unless the Docs API says it already has a commit. A spreadsheet
 * is left to legacy sheets. Rejects with a `ConversionFailure`, or quietly once `signal` aborts.
 * Adapted from `applications/docs/src/app/routes/(user)/(document)/doc/__components/DocumentConverter.tsx` and
 * docs-core's conversion, which create the document first and seed it from the open editor
 * (why it converts first: ADR-0013's amendment, realtime `packages/realtime-sdk/documentation/adr/0013-*.md`).
 */
export async function convertFile(
  source: NodeMeta,
  deps: ConversionDeps,
  signal: AbortSignal,
): Promise<ConversionResult> {
  const sourceUid = generateNodeUid(source.volumeId, source.linkId)

  const hierarchy = await failAs('sourceLoadFailed', () => deps.getNodeHierarchy(sourceUid))
  const node = hierarchy.at(-1)
  if (node?.uid !== sourceUid) {
    throw new ConversionFailure('sourceLoadFailed', {
      cause: new Error('The node hierarchy does not end with the file'),
    })
  }
  const mediaType = node.mediaType ?? ''
  if (isConvertibleToProtonDocsSpreadsheet(mediaType)) {
    return { kind: 'spreadsheet' }
  }
  if (!isConvertibleToProtonDocsDocument(mediaType)) {
    deps.logger.info('Not a convertible file', { mediaType })
    throw new ConversionFailure('unsupportedFormat')
  }

  const data = await failAs('sourceLoadFailed', () => deps.download(sourceUid, signal))
  throwIfAborted(signal)
  // An empty file imports nothing, and the SDK seeds no empty state: it opens as a new, empty document
  const state = data.byteLength > 0 ? await deps.convert(data, getDocsConversionType(mediaType), signal) : undefined
  throwIfAborted(signal)

  const fileName = getNodeName(node)
  const name = fileName
    ? getNameWithoutExtension(fileName, mediaType)
    : getDefaultDocumentName('doc', getPlatformFriendlyDateForFileName())
  const canOrganize = canOrganizeDocument(getDocumentRole(hierarchy), node)
  const document = await failAs('creationFailed', () => deps.createDocument(node, canOrganize, name))

  if (state) {
    await seed(document, state, deps)
  }
  return { kind: 'converted', document }
}

async function seed(document: NodeMeta, state: Uint8Array<ArrayBuffer>, deps: ConversionDeps) {
  const attempt = () => deps.client.seedInitialCommit({ nodeMeta: document, state })
  let mayHoldCommit = false
  try {
    await attempt().catch(async (error) => {
      if (!(error instanceof DocsApiError) || error.status !== undefined) {
        throw error
      }
      // No answer came, so the commit may be written: the SDK says seeding again is safe, and answers that it was
      deps.logger.warn('Seeding got no answer, seeding again')
      mayHoldCommit = true
      return attempt().catch((retryError) => {
        if (!isAlreadySeeded(retryError)) {
          throw retryError
        }
      })
    })
  } catch (error) {
    // A document that has a commit, or may, holds the conversion or someone's work: it stays
    if (!mayHoldCommit && !isAlreadySeeded(error)) {
      await deps.trash(generateNodeUid(document.volumeId, document.linkId)).catch((trashError) => {
        deps.logger.error('Failed to trash the document a failed conversion left empty', trashError)
      })
    }
    throw new ConversionFailure(error instanceof SeedError ? 'convertTooLarge' : 'seedFailed', { cause: error })
  }
}

function isAlreadySeeded(error: unknown) {
  return error instanceof DocsApiError && error.code === ALREADY_HAS_A_COMMIT
}

async function failAs<T>(reason: ConversionFailureReason, step: () => Promise<T>): Promise<T> {
  try {
    return await step()
  } catch (error) {
    throw error instanceof ConversionFailure ? error : new ConversionFailure(reason, { cause: error })
  }
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) {
    throw signal.reason
  }
}

const EXTENSIONS: Partial<Record<string, string>> = {
  [SupportedProtonDocsMimeTypes.md]: 'md',
  [SupportedProtonDocsMimeTypes.docx]: 'docx',
  [SupportedProtonDocsMimeTypes.odt]: 'odt',
  [SupportedProtonDocsMimeTypes.html]: 'html',
}

/**
 * The file's name without the extension its type has, as the converted document's name. Copied from
 * `packages/docs-core/lib/Util/getNodeNameWithoutExtension.ts`, which doc2 must not import, for text files only.
 */
export function getNameWithoutExtension(name: string, mediaType: string): string {
  const extension = `.${EXTENSIONS[mediaType] ?? 'txt'}`
  return name.endsWith(extension) ? name.substring(0, name.lastIndexOf(extension)) : name
}

/**
 * The file's bytes. Copied from `packages/docs-core/lib/DriveSDK/getNodeContents.ts`, which doc2 must not import: the
 * download only, without its error report.
 */
export async function downloadFile(nodeUid: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const downloader = await getDrive().getFileDownloader(nodeUid, signal)
  const chunks: Uint8Array<ArrayBuffer>[] = []
  // eslint-disable-next-line compat/compat
  const stream = new WritableStream<Uint8Array<ArrayBuffer>>({
    write(chunk) {
      chunks.push(chunk)
    },
  })
  await downloader.downloadToStream(stream, () => {}).completion()
  return mergeUint8Arrays(chunks)
}
