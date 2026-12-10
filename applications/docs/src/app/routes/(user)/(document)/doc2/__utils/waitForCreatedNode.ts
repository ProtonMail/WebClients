import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import { type NodeEntity, ValidationError, generateNodeUid } from '@proton/drive/sdk'
import { getDrive } from '~/drive-sdk/drive'
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors'

/**
 * The waits before each read of a node just created again while Drive answers "Item not found": Drive may not list a
 * node it has just created yet (R-774). About 8 s in all.
 */
export const CREATED_NODE_RETRY_DELAYS_MS = [250, 500, 1_000, 2_000, 4_000]

/** Drive still didn't find the node just created after every read: the create fails, the document is never opened */
export class CreatedNodeNotFoundError extends Error {
  constructor(cause: unknown) {
    super('Drive did not find the document just created', { cause })
    this.name = 'CreatedNodeNotFoundError'
  }
}

export type WaitForCreatedNodeOptions = {
  signal?: AbortSignal
  logger?: LoggerInterface
}

/**
 * Resolves with the node just created once Drive finds it, reading it again on Drive's "Item not found"
 * (`CREATED_NODE_RETRY_DELAYS_MS`), so its open never takes Drive's lag for no access. The Drive SDK keeps the node it
 * read, so an open in this tab reads it from there. Rejects with `CreatedNodeNotFoundError` once the reads run out, at
 * once with any other error, and with the signal's reason on abort.
 */
export async function waitForCreatedNode(
  { volumeId, linkId }: NodeMeta,
  { signal, logger }: WaitForCreatedNodeOptions = {},
  drive: Pick<ReturnType<typeof getDrive>, 'getNode'> = getDrive(),
): Promise<NodeEntity> {
  const uid = generateNodeUid(volumeId, linkId)
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    try {
      return await drive.getNode(uid)
    } catch (error) {
      if (!isNodeNotFound(error)) {
        throw error
      }
      const delay = CREATED_NODE_RETRY_DELAYS_MS[attempt]
      if (delay === undefined) {
        throw new CreatedNodeNotFoundError(error)
      }
      logger?.warn('Drive did not find the document just created, reading it again', {
        attempt: attempt + 1,
        delayMs: delay,
      })
      await sleep(delay, signal)
    }
  }
}

/**
 * Drive's "Item not found": the SDK's own when Drive's answer leaves the node out, which has no code, or the API's
 * `NOT_FOUND`. Not a refused permission, which is a `ValidationError` too.
 */
function isNodeNotFound(error: unknown): boolean {
  return (
    error instanceof ValidationError && (error.code === undefined || error.code === API_CUSTOM_ERROR_CODES.NOT_FOUND)
  )
}

/** Resolves after `ms`, or rejects at once on abort */
function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const onAbort = () => {
      clearTimeout(timeout)
      reject(signal?.reason)
    }
    const timeout = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
