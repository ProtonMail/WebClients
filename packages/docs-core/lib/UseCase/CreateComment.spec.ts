import type { Mock, Mocked } from 'vitest'
import { ApiResult } from '@proton/docs-shared/ApiResult'
import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import { DocumentRole } from '@proton/docs-shared/Doc/DocumentRole'
import { GenerateUUID } from '@proton/docs-shared/GenerateUuid'
import { Result } from '@proton/docs-shared/Result'
import type { DocumentKeys } from '@proton/docs-shared/CryptoTypes'
import { Comment } from '../Models/Comments'
import type { EncryptComment } from './EncryptComment'
import type { LocalCommentsState } from '../Services/Comments/LocalCommentsState'
import { CreateComment } from './CreateComment'
import type { DocsApi } from '../Api/DocsApi'
import { DocsApiErrorCode } from '@proton/docs-shared/DocsApiErrorCode'
import type { DocumentEntitlements } from '../Types/DocumentEntitlements'

vi.mock('@proton/docs-shared/GenerateUuid', async () => ({
  ...(await vi.importActual('@proton/docs-shared/GenerateUuid')),
  GenerateUUID: vi.fn(),
}))

const mockEncryptComment = {
  execute: vi.fn(),
} as unknown as Mocked<EncryptComment>

const mockCommentsApi = {
  addCommentToThread: vi.fn(),
} as unknown as Mocked<DocsApi>

const mockCommentsState = {
  findThreadById: vi.fn(),
  addComment: vi.fn(),
  deleteComment: vi.fn(),
  replacePlaceholderComment: vi.fn(),
} as unknown as Mocked<LocalCommentsState>

describe('CreateComment', () => {
  let createComment: CreateComment

  const entitlements = {
    keys: {
      userOwnAddress: 'foo@bar.com',
    } as DocumentKeys,
    role: new DocumentRole('Editor'),
    nodeMeta: { volumeId: 'volume-id', linkId: 'link-id' } as NodeMeta,
  } as unknown as DocumentEntitlements

  const dto: Parameters<CreateComment['execute']>[0] = {
    text: 'Test comment',
    threadID: 'thread-id',
    entitlements,
    commentsState: mockCommentsState,
    type: 1,
    decryptedDocumentName: 'Test',
  }

  beforeEach(() => {
    createComment = new CreateComment(
      mockCommentsApi as unknown as DocsApi,
      mockEncryptComment as unknown as EncryptComment,
    )
    ;(GenerateUUID as Mock).mockReturnValue('uuid')
  })

  it('should call encryptComment, api.addCommentToThread, and decryptComment in order', async () => {
    mockCommentsState.findThreadById.mockReturnValue({ markID: 'mark-id' } as never)
    mockEncryptComment.execute.mockResolvedValue(Result.ok('encrypted-comment'))
    mockCommentsApi.addCommentToThread.mockResolvedValue(
      ApiResult.ok({
        Comment: { text: 'encrypted-response-comment', AuthorEmail: 'foo@bar.com' } as never,
        Code: 1000,
      }),
    )

    await createComment.execute(dto)

    expect(mockCommentsState.findThreadById).toHaveBeenCalledWith('thread-id')
    expect(mockCommentsState.addComment).toHaveBeenCalledWith(expect.any(Comment), 'thread-id')
    expect(mockEncryptComment.execute).toHaveBeenCalledWith('Test comment', 'mark-id', {
      userOwnAddress: 'foo@bar.com',
    })
    expect(mockCommentsApi.addCommentToThread).toHaveBeenCalledWith(
      {
        threadId: 'thread-id',
        encryptedContent: 'encrypted-comment',
        parentCommentId: null,
        decryptedDocumentName: 'Test',
        type: 1,
      },
      entitlements,
    )
    expect(mockCommentsState.replacePlaceholderComment).toHaveBeenCalled()
  })

  it('should delete comment if encryption fails', async () => {
    mockCommentsState.findThreadById.mockReturnValue({ markID: 'mark-id' } as never)
    mockEncryptComment.execute.mockResolvedValue(Result.fail('encryption error'))

    const result = await createComment.execute(dto)

    expect(result.isFailed()).toBe(true)
    expect(mockCommentsState.deleteComment).toHaveBeenCalledWith({ commentID: 'uuid', threadID: 'thread-id' })
  })

  it('should delete comment if api call fails', async () => {
    mockCommentsState.findThreadById.mockReturnValue({ markID: 'mark-id' } as never)
    mockEncryptComment.execute.mockResolvedValue(Result.ok('encrypted-comment'))
    mockCommentsApi.addCommentToThread.mockResolvedValue(
      ApiResult.fail({ code: DocsApiErrorCode.Unknown, message: 'api error' }),
    )

    const result = await createComment.execute(dto)

    expect(result.isFailed()).toBe(true)
    expect(mockCommentsState.deleteComment).toHaveBeenCalledWith({ commentID: 'uuid', threadID: 'thread-id' })
  })
})
