import type { Mock, Mocked } from 'vitest'
import { Result } from '@proton/docs-shared/Result'
import type { DecryptedNode } from '@proton/docs-shared/DecryptedNode'
import { CreateEmptyDocumentForConversion } from './CreateEmptyDocumentForConversion'
import type { GetDocumentMeta } from './GetDocumentMeta'
import { findAvailableNodeName } from '../DriveSDK/findAvailableNodeName'

vi.mock('../DriveSDK/findAvailableNodeName')

const parentMeta = { volumeId: 'volume', linkId: 'parent' }
const shell = { ...parentMeta, linkId: 'new-document', keys: {} }
const node = { volumeId: 'volume', parentNodeId: 'parent', name: 'file.docx', mimeType: 'text/plain' } as DecryptedNode

describe('CreateEmptyDocumentForConversion', () => {
  let createDocumentNode: Mock
  let getDocumentMeta: Mocked<GetDocumentMeta>

  beforeEach(() => {
    createDocumentNode = vi.fn().mockResolvedValue(shell)
    getDocumentMeta = { execute: vi.fn().mockResolvedValue(Result.ok({})) } as unknown as Mocked<GetDocumentMeta>
    vi.mocked(findAvailableNodeName).mockResolvedValue('name')
  })

  it('creates the document node next to the file', async () => {
    const result = await new CreateEmptyDocumentForConversion(getDocumentMeta, createDocumentNode).execute({
      node,
      contents: new Uint8Array(),
    })

    expect(result.getValue().newShell).toBe(shell)
    expect(findAvailableNodeName).toHaveBeenCalledWith(parentMeta, 'file.docx')
    expect(createDocumentNode).toHaveBeenCalledWith(parentMeta, 'name', 'doc')
  })
})
