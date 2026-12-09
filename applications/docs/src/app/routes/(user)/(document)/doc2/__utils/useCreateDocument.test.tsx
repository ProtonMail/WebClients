import { renderHook, waitFor } from '@testing-library/react'

import { createTestDocsSession, withDocsSession } from '~/session/testing'
import { getMyFilesNodeMeta } from './getMyFilesNodeMeta'
import { useCreateDocument } from './useCreateDocument'
import { waitForCreatedNode } from './waitForCreatedNode'

const mockNavigate = vi.fn()
const mockLogger = { error: vi.fn(), warn: vi.fn() }
vi.mock('react-router-dom-v5-compat', () => ({ useNavigate: () => mockNavigate }))
vi.mock('~/utils/application-context', () => ({ useApplication: () => ({ logger: mockLogger }) }))
vi.mock('./getMyFilesNodeMeta', () => ({ getMyFilesNodeMeta: vi.fn() }))
vi.mock('./waitForCreatedNode', () => ({ waitForCreatedNode: vi.fn() }))

const NEW = { volumeId: 'VOLUME', linkId: 'NEW' }

function create() {
  const createDocumentNode = vi.fn(async () => ({ ...NEW, keys: {} as never }))
  return {
    createDocumentNode,
    rendered: renderHook(() => useCreateDocument(undefined, createDocumentNode), {
      wrapper: withDocsSession(createTestDocsSession()),
    }),
  }
}

describe('useCreateDocument', () => {
  beforeEach(() => {
    vi.mocked(getMyFilesNodeMeta).mockResolvedValue({ volumeId: 'VOLUME', linkId: 'MYFILES' })
  })
  afterEach(() => vi.clearAllMocks())

  test('opens the document only once Drive finds it (R-774)', async () => {
    let found: () => void = () => {}
    vi.mocked(waitForCreatedNode).mockReturnValue(new Promise((resolve) => (found = () => resolve({} as never))))
    const { createDocumentNode } = create()

    await waitFor(() => expect(waitForCreatedNode).toHaveBeenCalled())
    expect(createDocumentNode).toHaveBeenCalledWith(
      { volumeId: 'VOLUME', linkId: 'MYFILES' },
      expect.any(String),
      'doc',
    )
    expect(vi.mocked(waitForCreatedNode).mock.calls[0][0]).toEqual(NEW)
    expect(mockNavigate).not.toHaveBeenCalled()

    found()

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        { pathname: '/doc', search: '?mode=open&volumeId=VOLUME&linkId=NEW' },
        { replace: true },
      ),
    )
  })

  test('fails the create, and opens nothing, when Drive never finds it', async () => {
    vi.mocked(waitForCreatedNode).mockRejectedValue(new Error('Drive did not find the document just created'))
    const { rendered } = create()

    await waitFor(() => expect(rendered.result.current.failed).toBe(true))
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to create a document', expect.any(Error))
  })

  test('an unmount while it waits aborts the wait and opens nothing', async () => {
    vi.mocked(waitForCreatedNode).mockImplementation(
      (_nodeMeta, { signal } = {}) =>
        new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason))),
    )
    const { rendered } = create()
    await waitFor(() => expect(waitForCreatedNode).toHaveBeenCalled())
    const { signal } = vi.mocked(waitForCreatedNode).mock.calls[0][1]!

    rendered.unmount()

    expect(signal?.aborted).toBe(true)
    await Promise.resolve()
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(mockLogger.error).not.toHaveBeenCalled()
  })
})
