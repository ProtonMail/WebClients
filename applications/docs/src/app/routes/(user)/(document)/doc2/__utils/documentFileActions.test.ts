import { getMyFilesNodeMeta } from './getMyFilesNodeMeta'
import { ValidationError, getDrive } from '@proton/drive/sdk'
import { DocsApiError } from '@proton-docs/realtime-sdk'

import {
  createDocumentNextTo,
  duplicateWithState,
  getDocumentHref,
  getDriveFolderPath,
  getNewDocumentHref,
  getSpreadsheetHref,
  restoreNode,
  trashNode,
} from './documentFileActions'
import { CREATED_NODE_RETRY_DELAYS_MS, CreatedNodeNotFoundError } from './waitForCreatedNode'

vi.mock('./getMyFilesNodeMeta', () => ({ getMyFilesNodeMeta: vi.fn() }))
vi.mock('@proton/drive/sdk', async () => ({ ...(await vi.importActual('@proton/drive/sdk')), getDrive: vi.fn() }))

const drive = {
  trashNodes: vi.fn(),
  restoreNodes: vi.fn(),
  getNodeHierarchy: vi.fn(),
  getAvailableName: vi.fn(),
  getNode: vi.fn(),
}
const createDocumentNode = vi.fn()
const client = { seedInitialCommit: vi.fn() }
const STATE = new Uint8Array([1, 2, 3])

function duplicate(node: { uid: string; parentUid?: string }, canOrganize = true) {
  return duplicateWithState(STATE, 'Plans (copy)', {
    node,
    canOrganize,
    createDocumentNode,
    client,
  })
}

async function* results(...items: ({ ok: true } | { ok: false; error: Error })[]) {
  for (const item of items) {
    yield { uid: 'VOLUME~LINK', ...item }
  }
}

describe('documentFileActions', () => {
  beforeEach(() => {
    vi.mocked(getDrive).mockReturnValue(drive as unknown as ReturnType<typeof getDrive>)
    drive.getAvailableName.mockImplementation(async (_parentUid: string, name: string) => `${name} (1)`)
    vi.mocked(getMyFilesNodeMeta).mockResolvedValue({ volumeId: 'MYVOLUME', linkId: 'MYFILES' })
    createDocumentNode.mockResolvedValue({ volumeId: 'VOLUME', linkId: 'COPY', keys: {} })
    drive.getNode.mockResolvedValue({ uid: 'VOLUME~COPY' })
    client.seedInitialCommit.mockResolvedValue({ commitId: 'COMMIT' })
  })
  afterEach(() => vi.clearAllMocks())

  test('getNewDocumentHref creates in the sibling folder, without a local ID too', () => {
    expect(getNewDocumentHref({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' }, true, undefined)).toBe(
      'http://docs.localhost/doc?mode=create&volumeId=VOLUME&parentLinkId=PARENT',
    )
  })

  test('getNewDocumentHref for a user who may not organize the node is the bare doc2 URL, which creates in My files', () => {
    expect(getNewDocumentHref({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' }, false, undefined)).toBe(
      'http://docs.localhost/doc',
    )
  })

  test('duplicateWithState creates a text document next to the node, under the name Drive offers, and seeds it', async () => {
    await expect(duplicate({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' })).resolves.toEqual({
      volumeId: 'VOLUME',
      linkId: 'COPY',
    })

    expect(drive.getAvailableName).toHaveBeenCalledWith('VOLUME~PARENT', 'Plans (copy)', 'file')
    expect(createDocumentNode).toHaveBeenCalledWith({ volumeId: 'VOLUME', linkId: 'PARENT' }, 'Plans (copy) (1)', 'doc')
    expect(client.seedInitialCommit).toHaveBeenCalledWith({
      nodeMeta: { volumeId: 'VOLUME', linkId: 'COPY' },
      state: STATE,
    })
  })

  test('duplicateWithState seeds the copy only once Drive finds it (R-774)', async () => {
    await duplicate({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' })

    expect(drive.getNode).toHaveBeenCalledWith('VOLUME~COPY')
    expect(drive.getNode.mock.invocationCallOrder[0]).toBeLessThan(client.seedInitialCommit.mock.invocationCallOrder[0])
  })

  describe('createDocumentNextTo, while Drive does not find what it created yet (R-774)', () => {
    const NOT_FOUND = new ValidationError('Item not found')
    afterEach(() => vi.useRealTimers())

    test('reads it again, then resolves once Drive finds it', async () => {
      vi.useFakeTimers()
      drive.getNode.mockRejectedValueOnce(NOT_FOUND).mockResolvedValueOnce({ uid: 'VOLUME~COPY' })
      let resolved = false
      const created = createDocumentNextTo(undefined, false, createDocumentNode, 'Plans', 'doc').then((nodeMeta) => {
        resolved = true
        return nodeMeta
      })

      await vi.advanceTimersByTimeAsync(0)
      expect(resolved).toBe(false)
      await vi.advanceTimersByTimeAsync(CREATED_NODE_RETRY_DELAYS_MS[0])

      await expect(created).resolves.toEqual({ volumeId: 'VOLUME', linkId: 'COPY' })
      expect(drive.getNode).toHaveBeenCalledTimes(2)
    })

    test('fails the create once Drive still does not find it after every read', async () => {
      vi.useFakeTimers()
      drive.getNode.mockRejectedValue(NOT_FOUND)
      const created = createDocumentNextTo(undefined, false, createDocumentNode, 'Plans', 'doc')
      const failed = expect(created).rejects.toBeInstanceOf(CreatedNodeNotFoundError)

      await vi.advanceTimersByTimeAsync(CREATED_NODE_RETRY_DELAYS_MS.reduce((sum, delay) => sum + delay, 0))

      await failed
    })
  })

  test('duplicateWithState fails, and seeds nothing, when Drive fails to read the copy', async () => {
    drive.getNode.mockRejectedValue(new Error('Boom'))

    await expect(duplicate({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' })).rejects.toThrow('Boom')

    expect(client.seedInitialCommit).not.toHaveBeenCalled()
  })

  test('duplicateWithState without a parent folder creates the copy in My files', async () => {
    await duplicate({ uid: 'VOLUME~LINK' })

    expect(createDocumentNode.mock.calls[0][0]).toEqual({ volumeId: 'MYVOLUME', linkId: 'MYFILES' })
  })

  test('duplicateWithState creates the copy in My files for a user who may not organize the node', async () => {
    await duplicate({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' }, false)

    expect(createDocumentNode.mock.calls[0][0]).toEqual({ volumeId: 'MYVOLUME', linkId: 'MYFILES' })
  })

  test("duplicateWithState rejects with the SDK's seed error", async () => {
    const error = new DocsApiError('seedInitialCommit', 422, 250003)
    client.seedInitialCommit.mockRejectedValue(error)

    await expect(duplicate({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' })).rejects.toBe(error)
  })

  test('getDocumentHref opens the document in doc2', () => {
    expect(getDocumentHref({ volumeId: 'VOLUME', linkId: 'COPY' }, 3)).toBe(
      'http://docs.localhost/u/3/doc?mode=open&volumeId=VOLUME&linkId=COPY',
    )
  })

  test('getSpreadsheetHref opens legacy sheets', () => {
    expect(getSpreadsheetHref({ volumeId: 'VOLUME', linkId: 'SHEET' }, 0)).toBe(
      'http://docs.localhost/u/0/sheet?mode=open&volumeId=VOLUME&linkId=SHEET',
    )
  })

  test("getDriveFolderPath without the root's share ID opens the Drive root", async () => {
    drive.getNodeHierarchy.mockResolvedValue([{ uid: 'VOLUME~ROOT', directRole: 'admin' }])

    await expect(getDriveFolderPath({ uid: 'VOLUME~LINK', parentUid: 'VOLUME~PARENT' })).resolves.toBe('/')
  })

  test.each([
    ['trashNode', trashNode, drive.trashNodes],
    ['restoreNode', restoreNode, drive.restoreNodes],
  ] as const)('%s resolves on success and throws a failed result', async (_name, run, sdkCall) => {
    sdkCall.mockImplementationOnce(() => results({ ok: true }))
    await expect(run('VOLUME~LINK')).resolves.toBeUndefined()
    expect(sdkCall).toHaveBeenCalledWith(['VOLUME~LINK'])

    sdkCall.mockImplementationOnce(() => results({ ok: false, error: new Error('Insufficient permissions') }))
    await expect(run('VOLUME~LINK')).rejects.toThrow('Error: Insufficient permissions; UID=VOLUME~LINK')
  })
})
