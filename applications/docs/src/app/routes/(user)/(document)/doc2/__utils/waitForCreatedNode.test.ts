import { ValidationError, generateNodeUid } from '@proton/drive/sdk'

import { CREATED_NODE_RETRY_DELAYS_MS, CreatedNodeNotFoundError, waitForCreatedNode } from './waitForCreatedNode'

const NODE_META = { volumeId: 'VOLUME', linkId: 'LINK' }
const NODE = { uid: generateNodeUid('VOLUME', 'LINK') }
const SDK_NOT_FOUND = new ValidationError('Item not found')
const API_NOT_FOUND = new ValidationError('Item not found', 2501)
const ALL_RETRIES_MS = CREATED_NODE_RETRY_DELAYS_MS.reduce((sum, delay) => sum + delay, 0)

/** A Drive that answers `misses` errors, then the node */
function fakeDrive(misses: unknown[]) {
  let reads = 0
  return {
    getNode: vi.fn(async (_uid: string) => {
      const miss = misses[reads++]
      if (miss) {
        throw miss
      }
      return NODE as never
    }),
  }
}

describe('waitForCreatedNode', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  test('resolves with the node at once when Drive finds it', async () => {
    const drive = fakeDrive([])

    await expect(waitForCreatedNode(NODE_META, {}, drive)).resolves.toBe(NODE)

    expect(drive.getNode).toHaveBeenCalledExactlyOnceWith(NODE.uid)
  })

  test("reads again, waiting longer each time, while Drive says Item not found, the SDK's or the API's", async () => {
    const drive = fakeDrive([SDK_NOT_FOUND, API_NOT_FOUND])
    const logger = { warn: vi.fn() }
    const waited = waitForCreatedNode(NODE_META, { logger: logger as never }, drive)

    await vi.advanceTimersByTimeAsync(0)
    expect(drive.getNode).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(CREATED_NODE_RETRY_DELAYS_MS[0])
    expect(drive.getNode).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(CREATED_NODE_RETRY_DELAYS_MS[1] - 1)
    expect(drive.getNode).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)

    await expect(waited).resolves.toBe(NODE)
    expect(drive.getNode).toHaveBeenCalledTimes(3)
    expect(logger.warn.mock.calls).toEqual([
      ['Drive did not find the document just created, reading it again', { attempt: 1, delayMs: 250 }],
      ['Drive did not find the document just created, reading it again', { attempt: 2, delayMs: 500 }],
    ])
  })

  test('fails as not found once Drive still does not find it after every read', async () => {
    const drive = fakeDrive(Array(CREATED_NODE_RETRY_DELAYS_MS.length + 1).fill(SDK_NOT_FOUND))
    const waited = waitForCreatedNode(NODE_META, {}, drive)
    const failed = expect(waited).rejects.toEqual(new CreatedNodeNotFoundError(SDK_NOT_FOUND))

    await vi.advanceTimersByTimeAsync(ALL_RETRIES_MS)

    await failed
    await expect(waited.catch((error) => error.cause)).resolves.toBe(SDK_NOT_FOUND)
    expect(drive.getNode).toHaveBeenCalledTimes(CREATED_NODE_RETRY_DELAYS_MS.length + 1)
  })

  test.each([
    ['a refused permission', new ValidationError('Insufficient permissions', 2011)],
    ['a server error', new Error('Boom')],
  ])('fails at once on %s', async (_, error) => {
    const drive = fakeDrive([error])

    await expect(waitForCreatedNode(NODE_META, {}, drive)).rejects.toBe(error)

    expect(drive.getNode).toHaveBeenCalledTimes(1)
  })

  test('an abort while it waits rejects at once and reads no more', async () => {
    const drive = fakeDrive([SDK_NOT_FOUND, SDK_NOT_FOUND])
    const controller = new AbortController()
    const waited = waitForCreatedNode(NODE_META, { signal: controller.signal }, drive)
    await vi.advanceTimersByTimeAsync(0)

    controller.abort(new Error('Unmounted'))

    await expect(waited).rejects.toThrow('Unmounted')
    await vi.advanceTimersByTimeAsync(ALL_RETRIES_MS)
    expect(drive.getNode).toHaveBeenCalledTimes(1)
  })
})
