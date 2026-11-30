import type { Mock, Mocked } from 'vitest'
import { Result } from '@proton/docs-shared/Result'
import type { DecryptedNode } from '@proton/docs-shared/DecryptedNode'
import { getDrive } from '@proton/drive/sdk'
import { CreateNewDocument } from './CreateNewDocument'
import type { GetDocumentMeta } from './GetDocumentMeta'
import { getMyFilesNodeMeta } from '../DriveSDK/getMyFilesNodeMeta'
import { findAvailableNodeName } from '../DriveSDK/findAvailableNodeName'

vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: vi.fn(),
}))
vi.mock('../DriveSDK/traceErrorSDK')
vi.mock('../DriveSDK/getMyFilesNodeMeta')
vi.mock('../DriveSDK/findAvailableNodeName')

const parentMeta = { volumeId: 'volume', linkId: 'parent' }
const shell = { ...parentMeta, linkId: 'new-document', keys: {} }
const myFilesMeta = { volumeId: 'my-volume', linkId: 'my-files' }

describe('CreateNewDocument', () => {
  let createDocumentNode: Mock
  let getDocumentMeta: Mocked<GetDocumentMeta>

  beforeEach(() => {
    createDocumentNode = vi.fn().mockResolvedValue(shell)
    getDocumentMeta = { execute: vi.fn().mockResolvedValue(Result.ok({})) } as unknown as Mocked<GetDocumentMeta>
    vi.mocked(findAvailableNodeName).mockResolvedValue('name')
    vi.mocked(getMyFilesNodeMeta).mockResolvedValue(myFilesMeta)
  })

  /** `driveNode` is the node Drive's SDK answers, which tells whether the sibling is shared directly, or its error */
  const execute = (canEdit = true, driveNode: { membership?: object } | Error = {}) => {
    const getNode =
      driveNode instanceof Error ? vi.fn().mockRejectedValue(driveNode) : vi.fn().mockResolvedValue(driveNode)
    vi.mocked(getDrive).mockReturnValue({ getNode } as unknown as ReturnType<typeof getDrive>)
    return new CreateNewDocument(getDocumentMeta, createDocumentNode).execute(
      'name',
      parentMeta,
      { parentNodeId: 'parent' } as DecryptedNode,
      'sheet',
      canEdit,
    )
  }

  it('creates the document node', async () => {
    const result = await execute()

    expect(result.getValue()).toBe(shell)
    expect(createDocumentNode).toHaveBeenCalledWith(parentMeta, 'name', 'sheet')
  })

  it('creates next to the sibling for a user who can edit it, when it is not shared with them directly', async () => {
    await execute()

    expect(findAvailableNodeName).toHaveBeenCalledWith(parentMeta, 'name')
    expect(getMyFilesNodeMeta).not.toHaveBeenCalled()
  })

  it("creates in My files for a viewer, who can't write to the sibling's folder", async () => {
    await execute(false)

    expect(findAvailableNodeName).toHaveBeenCalledWith(myFilesMeta, 'name')
    expect(createDocumentNode).toHaveBeenCalledWith(myFilesMeta, 'name', 'sheet')
  })

  it('creates in My files for an editor of a sibling shared with them directly', async () => {
    await execute(true, { membership: {} })

    expect(createDocumentNode).toHaveBeenCalledWith(myFilesMeta, 'name', 'sheet')
  })

  it("creates in My files when Drive can't tell whether the sibling is shared directly", async () => {
    await execute(true, new Error('offline'))

    expect(createDocumentNode).toHaveBeenCalledWith(myFilesMeta, 'name', 'sheet')
  })
})
