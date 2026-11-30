import type { Mock, Mocked } from 'vitest'
import { Result } from '@proton/docs-shared/Result'
import { DuplicateDocument } from './DuplicateDocument'
import type { GetDocumentMeta } from './GetDocumentMeta'
import type { SeedInitialCommit } from './SeedInitialCommit'
import { getDrive } from '@proton/drive/sdk'
import { traceErrorSDK } from '../DriveSDK/traceErrorSDK'
import { getMyFilesNodeMeta } from '../DriveSDK/getMyFilesNodeMeta'
import { findAvailableNodeName } from '../DriveSDK/findAvailableNodeName'
import { getDecryptedNode } from '../DriveSDK/getDecryptedNode'

vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: vi.fn(),
}))
vi.mock('../DriveSDK/traceErrorSDK')
vi.mock('../DriveSDK/getMyFilesNodeMeta')
vi.mock('../DriveSDK/findAvailableNodeName')
vi.mock('../DriveSDK/getDecryptedNode')

const rootMeta = { volumeId: 'volume', linkId: 'root' }
const shell = { volumeId: 'volume', linkId: 'new-document', keys: {} }
const state = new Uint8Array()

describe('DuplicateDocument', () => {
  let createDocumentNode: Mock
  let getDocumentMeta: Mocked<GetDocumentMeta>
  let seedInitialCommit: Mocked<SeedInitialCommit>
  let duplicateDocument: DuplicateDocument

  beforeEach(() => {
    createDocumentNode = vi.fn().mockResolvedValue(shell)
    getDocumentMeta = { execute: vi.fn().mockResolvedValue(Result.ok({})) } as unknown as Mocked<GetDocumentMeta>
    seedInitialCommit = {
      execute: vi.fn().mockResolvedValue(Result.ok({})),
    } as unknown as Mocked<SeedInitialCommit>
    vi.mocked(getMyFilesNodeMeta).mockResolvedValue(rootMeta)
    vi.mocked(findAvailableNodeName).mockResolvedValue('name')
    duplicateDocument = new DuplicateDocument(getDocumentMeta, seedInitialCommit, createDocumentNode)
  })

  it('creates a public copy in My files and seeds it', async () => {
    const result = await duplicateDocument.executePublic('name', state, 'sheet')

    expect(result.getValue()).toBe(shell)
    expect(createDocumentNode).toHaveBeenCalledWith(rootMeta, 'name', 'sheet')
    expect(seedInitialCommit.execute).toHaveBeenCalledWith(
      { volumeId: 'volume', linkId: 'new-document' },
      state,
      shell.keys,
    )
  })

  describe('executePrivate', () => {
    /** `driveNode` is the node Drive's SDK answers, which tells whether the document is shared directly, or its error */
    const executePrivate = (canEdit: boolean, driveNode: { membership?: object } | Error = {}) => {
      vi.mocked(getDecryptedNode).mockResolvedValue({
        name: 'Plans',
        volumeId: 'volume',
        parentNodeId: 'folder',
        mimeType: 'text/plain',
      } as Awaited<ReturnType<typeof getDecryptedNode>>)
      const getNode =
        driveNode instanceof Error ? vi.fn().mockRejectedValue(driveNode) : vi.fn().mockResolvedValue(driveNode)
      vi.mocked(getDrive).mockReturnValue({ getNode } as unknown as ReturnType<typeof getDrive>)
      return duplicateDocument.executePrivate({ volumeId: 'volume', linkId: 'document' }, state, canEdit)
    }

    it('creates the copy in the original folder for a user who can edit a document not shared with them directly', async () => {
      await executePrivate(true)

      expect(createDocumentNode).toHaveBeenCalledWith({ volumeId: 'volume', linkId: 'folder' }, 'name', 'doc')
    })

    it("creates the copy in My files for a viewer, who can't write to the original folder", async () => {
      await executePrivate(false)

      expect(createDocumentNode).toHaveBeenCalledWith(rootMeta, 'name', 'doc')
    })

    it('creates the copy in My files for an editor of a document shared with them directly', async () => {
      await executePrivate(true, { membership: {} })

      expect(createDocumentNode).toHaveBeenCalledWith(rootMeta, 'name', 'doc')
    })

    it("creates the copy in My files when Drive can't tell whether the document is shared directly", async () => {
      await executePrivate(true, new Error('offline'))

      expect(createDocumentNode).toHaveBeenCalledWith(rootMeta, 'name', 'doc')
      expect(traceErrorSDK).toHaveBeenCalled()
    })
  })
})
