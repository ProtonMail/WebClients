import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'

import { getMyFilesNodeMeta } from './getMyFilesNodeMeta'
import { MemberRole, type NodeEntity, getDrive } from '@proton/drive/sdk'
import { assignUrl } from '@proton/shared/lib/helpers/location'
import { getNewWindow } from '@proton/shared/lib/helpers/window'
import { type Comment, type CommentThread, DocsApiError, SeedError } from '@proton-docs/realtime-sdk'

import { DocsSessionProvider } from '~/session/docsSession'
import { createTestDocsSession } from '~/session/testing'
import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'
import { reportSpreadsheetCreated } from '~/utils/sheetsTelemetry'
import { reportDocumentCreated } from '~/utils/docsTelemetry'
import type { DocumentRole } from './getDocumentRole'
import { type DocumentFileActions, useDocumentFileActions } from './useDocumentFileActions'

let mockIsSheetsEnabled = true
vi.mock('./getMyFilesNodeMeta', () => ({ getMyFilesNodeMeta: vi.fn() }))
vi.mock('~/utils/flags', () => ({ useIsSheetsEnabled: () => mockIsSheetsEnabled }))
const mockCreateNotification = vi.fn()
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: mockCreateNotification }),
}))
const api = vi.fn()
vi.mock('~/utils/sheetsTelemetry')
vi.mock('~/utils/docsTelemetry')
const mockShowMoveItemsModal = vi.fn()
vi.mock('@proton/drive/public/moveItemsModal', () => ({
  useMoveItemsModal: () => ({ moveItemsModal: <div>Move modal</div>, showMoveItemsModal: mockShowMoveItemsModal }),
}))
vi.mock('@proton/drive/sdk', async () => ({ ...(await vi.importActual('@proton/drive/sdk')), getDrive: vi.fn() }))
vi.mock('@proton/shared/lib/helpers/location')
vi.mock('@proton/shared/lib/helpers/window', () => ({ getNewWindow: vi.fn() }))
vi.mock('@proton/docs-shared/getPlatformFriendlyDateForFileName', () => ({
  getPlatformFriendlyDateForFileName: () => '2026-11-10 09.00.00',
}))

const NODE = {
  uid: 'VOLUME~LINK',
  parentUid: 'VOLUME~PARENT',
  name: { ok: true, value: 'Plans' },
} as unknown as NodeEntity
const TRASHED_NODE = { ...NODE, trashTime: new Date() } as NodeEntity
const SHARED_DIRECTLY_NODE = { ...NODE, membership: {} } as NodeEntity

const drive = {
  trashNodes: vi.fn(),
  restoreNodes: vi.fn(),
  getNodeHierarchy: vi.fn(),
  getAvailableName: vi.fn(),
  // What New spreadsheet and Make a copy create, which Drive finds at once
  getNode: vi.fn(async (uid: string) => ({ uid })),
}
const session = createTestDocsSession({
  api,
  localId: 3,
})
const createDocumentNode = vi.fn()
const STATE = new Uint8Array([1, 2, 3])
const client = { seedInitialCommit: vi.fn(), copyCommentThreads: vi.fn() }
const exportInvoker = { exportData: vi.fn(), addCopiedCommentHeaders: vi.fn() }

function comment(id: string, overrides: Partial<Comment> = {}): Comment {
  return {
    id,
    authorAddress: 'alice@proton.me',
    content: `text of ${id}`,
    type: 'comment',
    createTime: 1_772_546_700_000,
    modifyTime: 1_772_546_700_000,
    verification: 'verified',
    isPlaceholder: false,
    ...overrides,
  }
}

function thread(markId: string, overrides: Partial<CommentThread> = {}): CommentThread {
  return {
    id: `thread-${markId}`,
    markId,
    type: 'comment',
    state: 'active',
    createTime: 1_772_546_700_000,
    modifyTime: 1_772_546_700_000,
    comments: [comment(`${markId}-1`)],
    unread: false,
    isPlaceholder: false,
    ...overrides,
  }
}
const newWindow = { handle: { location: { assign: vi.fn() } }, close: vi.fn() }

/** A promise to settle from the test, for an action in flight */
function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function* results(...items: ({ ok: true } | { ok: false; error: Error })[]) {
  for (const item of items) {
    yield { uid: NODE.uid, ...item }
  }
}

async function* waitThen(gate: Promise<void>, ...items: ({ ok: true } | { ok: false; error: Error })[]) {
  await gate
  yield* results(...items)
}

describe('useDocumentFileActions', () => {
  beforeEach(() => {
    mockIsSheetsEnabled = true
    vi.mocked(getDrive).mockReturnValue(drive as unknown as ReturnType<typeof getDrive>)
    vi.mocked(getNewWindow).mockReturnValue(newWindow as unknown as ReturnType<typeof getNewWindow>)
    drive.trashNodes.mockImplementation(() => results({ ok: true }))
    drive.restoreNodes.mockImplementation(() => results({ ok: true }))
    drive.getAvailableName.mockImplementation(async (_parentUid: string, name: string) => name)
    vi.mocked(getMyFilesNodeMeta).mockResolvedValue({ volumeId: 'MYVOLUME', linkId: 'MYFILES' })
    createDocumentNode.mockResolvedValue({ volumeId: 'VOLUME', linkId: 'SHEET', keys: {} })
    client.seedInitialCommit.mockResolvedValue({ commitId: 'COMMIT' })
    exportInvoker.exportData.mockResolvedValue(STATE)
    exportInvoker.addCopiedCommentHeaders.mockImplementation(async (comments: { content: string }[]) =>
      comments.map(({ content }) => `headed ${content}`),
    )
    client.copyCommentThreads.mockImplementation(async ({ threads }: { threads: CommentThread[] }) => ({
      copiedMarkIds: threads.map((thread) => thread.markId),
      failedMarkIds: [],
    }))
  })

  afterEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  describe('New document', () => {
    test('opens a new window on doc2, creating the document in the same folder', () => {
      const { result } = renderActions()

      act(() => result.current.newDocument())

      expect(getNewWindow).toHaveBeenCalledWith(
        'http://docs.localhost/u/3/doc?mode=create&volumeId=VOLUME&parentLinkId=PARENT',
      )
    })

    test('without a parent folder, opens the bare doc2 URL, which creates the document in My files', () => {
      const { result } = renderActions({ node: { ...NODE, parentUid: undefined } as NodeEntity })

      act(() => result.current.newDocument())

      expect(getNewWindow).toHaveBeenCalledWith('http://docs.localhost/u/3/doc')
    })

    test.each([
      { who: 'a viewer', role: 'Viewer' as const, node: NODE },
      { who: 'an editor of a document shared directly', role: 'Editor' as const, node: SHARED_DIRECTLY_NODE },
    ])('for $who, opens the bare doc2 URL, which creates the document in My files', ({ role, node }) => {
      const { result } = renderActions({ role, node })

      act(() => result.current.newDocument())

      expect(getNewWindow).toHaveBeenCalledWith('http://docs.localhost/u/3/doc')
    })

    test('does nothing before the node is there', () => {
      const { result } = renderActions({ node: undefined })

      act(() => result.current.newDocument())

      expect(getNewWindow).not.toHaveBeenCalled()
    })
  })

  describe('New spreadsheet', () => {
    test('opens a window on the click, creates the sheet in the same folder, then opens it on legacy sheets', async () => {
      const { result } = renderActions()

      act(() => result.current.newSpreadsheet())

      expect(getNewWindow).toHaveBeenCalledWith()
      expect(result.current.isCreatingSpreadsheet).toBe(true)
      await waitFor(() => expect(result.current.isCreatingSpreadsheet).toBe(false))
      expect(drive.getAvailableName).toHaveBeenCalledWith(
        'VOLUME~PARENT',
        'Untitled spreadsheet 2026-11-10 09.00.00',
        'file',
      )
      expect(createDocumentNode).toHaveBeenCalledWith(
        { volumeId: 'VOLUME', linkId: 'PARENT' },
        'Untitled spreadsheet 2026-11-10 09.00.00',
        'sheet',
      )
      expect(newWindow.handle.location.assign).toHaveBeenCalledWith(
        'http://docs.localhost/u/3/sheet?mode=open&volumeId=VOLUME&linkId=SHEET',
      )
      expect(reportSpreadsheetCreated).toHaveBeenCalledExactlyOnceWith(api, 'blank')
    })

    test('takes the name Drive offers when the default one is taken', async () => {
      drive.getAvailableName.mockResolvedValue('Untitled spreadsheet 2026-11-10 09.00.00 (1)')
      const { result } = renderActions()

      act(() => result.current.newSpreadsheet())

      await waitFor(() => expect(createDocumentNode).toHaveBeenCalled())
      expect(createDocumentNode.mock.calls[0][1]).toBe('Untitled spreadsheet 2026-11-10 09.00.00 (1)')
    })

    test('without a parent folder, creates the sheet in My files', async () => {
      const { result } = renderActions({ node: { ...NODE, parentUid: undefined } as NodeEntity })

      act(() => result.current.newSpreadsheet())

      await waitFor(() => expect(createDocumentNode).toHaveBeenCalled())
      expect(createDocumentNode.mock.calls[0][0]).toEqual({ volumeId: 'MYVOLUME', linkId: 'MYFILES' })
    })

    test.each([
      { who: 'a viewer', role: 'Viewer' as const, node: NODE },
      { who: 'an editor of a document shared directly', role: 'Editor' as const, node: SHARED_DIRECTLY_NODE },
    ])('for $who, creates the sheet in My files', async ({ role, node }) => {
      const { result } = renderActions({ role, node })

      act(() => result.current.newSpreadsheet())

      await waitFor(() => expect(createDocumentNode).toHaveBeenCalled())
      expect(drive.getAvailableName.mock.calls[0][0]).toBe('MYVOLUME~MYFILES')
      expect(createDocumentNode.mock.calls[0][0]).toEqual({ volumeId: 'MYVOLUME', linkId: 'MYFILES' })
    })

    test('a failed creation closes the window and says so', async () => {
      createDocumentNode.mockRejectedValue(new Error('Offline'))
      const { result } = renderActions()

      act(() => result.current.newSpreadsheet())

      await waitFor(() => expect(result.current.isCreatingSpreadsheet).toBe(false))
      expect(newWindow.close).toHaveBeenCalled()
      expect(newWindow.handle.location.assign).not.toHaveBeenCalled()
      expect(mockCreateNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
      expect(reportSpreadsheetCreated).not.toHaveBeenCalled()
    })

    test('a second click while creating creates nothing more', async () => {
      const creation = deferred<{ volumeId: string; linkId: string }>()
      createDocumentNode.mockReturnValue(creation.promise)
      const { result } = renderActions()

      act(() => {
        result.current.newSpreadsheet()
        result.current.newSpreadsheet()
      })
      act(() => result.current.newSpreadsheet())
      await act(async () => creation.resolve({ volumeId: 'VOLUME', linkId: 'SHEET' }))

      expect(getNewWindow).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(newWindow.handle.location.assign).toHaveBeenCalledTimes(1))
    })

    test('does nothing with sheets disabled', () => {
      mockIsSheetsEnabled = false
      const { result } = renderActions()

      act(() => result.current.newSpreadsheet())

      expect(getNewWindow).not.toHaveBeenCalled()
      expect(createDocumentNode).not.toHaveBeenCalled()
    })
  })

  describe('Make a copy', () => {
    beforeEach(() => createDocumentNode.mockResolvedValue({ volumeId: 'VOLUME', linkId: 'COPY', keys: {} }))

    test('opens a window on the click, seeds a copy of what the editor holds next to the document, then opens it in doc2', async () => {
      const { result } = renderActions()

      act(() => result.current.makeACopy())

      expect(getNewWindow).toHaveBeenCalledWith()
      expect(result.current.isMakingACopy).toBe(true)
      await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
      expect(exportInvoker.exportData).toHaveBeenCalledWith('yjs')
      expect(drive.getAvailableName).toHaveBeenCalledWith('VOLUME~PARENT', 'Plans (copy 2026-11-10 09.00.00)', 'file')
      expect(createDocumentNode).toHaveBeenCalledWith(
        { volumeId: 'VOLUME', linkId: 'PARENT' },
        'Plans (copy 2026-11-10 09.00.00)',
        'doc',
      )
      expect(client.seedInitialCommit).toHaveBeenCalledWith({
        nodeMeta: { volumeId: 'VOLUME', linkId: 'COPY' },
        state: STATE,
      })
      expect(newWindow.handle.location.assign).toHaveBeenCalledWith(
        'http://docs.localhost/u/3/doc?mode=open&volumeId=VOLUME&linkId=COPY',
      )
      expect(newWindow.close).not.toHaveBeenCalled()
      expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(api, 'copy')
    })

    test.each([
      [
        'a state over the size limit',
        new SeedError('stateTooLarge', { attemptedBytes: 26_000_000, limitBytes: 25_000_000 }),
        'Document Size Limit Exceeded',
        'This document is too large to copy. Download it to keep a copy of your work.',
      ],
      [
        'a seed the Docs API refuses',
        new DocsApiError('seedInitialCommit', 422, 250003),
        'Something went wrong',
        'An error occurred while attempting to duplicate the document. Please try again.',
      ],
    ])('%s shows an error modal, and nothing opens', async (_case, error, title, message) => {
      client.seedInitialCommit.mockRejectedValue(error)
      const { result } = renderActions()

      act(() => result.current.makeACopy())

      await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
      expect(newWindow.close).toHaveBeenCalled()
      expect(newWindow.handle.location.assign).not.toHaveBeenCalled()
      expect(reportDocumentCreated).not.toHaveBeenCalled()
      renderModals(result.current)
      const modal = screen.getByRole('dialog', { hidden: true })
      expect(modal).toHaveTextContent(title)
      expect(modal).toHaveTextContent(message)
    })

    test('a failed export creates nothing and shows the error modal', async () => {
      exportInvoker.exportData.mockRejectedValue(new Error('Editor timed out'))
      const { result } = renderActions()

      act(() => result.current.makeACopy())

      await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
      expect(createDocumentNode).not.toHaveBeenCalled()
      expect(newWindow.close).toHaveBeenCalled()
      renderModals(result.current)
      expect(screen.getByRole('dialog', { hidden: true })).toHaveTextContent('Something went wrong')
    })

    test('an export that throws at once closes the window, shows the error modal and frees the next copy', async () => {
      exportInvoker.exportData.mockImplementationOnce(() => {
        throw new Error('Bridge destroyed')
      })
      const { result } = renderActions()

      act(() => result.current.makeACopy())

      await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
      expect(newWindow.close).toHaveBeenCalled()
      renderModals(result.current)
      expect(screen.getByRole('dialog', { hidden: true })).toHaveTextContent('Something went wrong')

      act(() => result.current.makeACopy())
      await waitFor(() => expect(newWindow.handle.location.assign).toHaveBeenCalledTimes(1))
    })

    test('a second click while copying copies nothing more', async () => {
      const seed = deferred<{ commitId: string }>()
      client.seedInitialCommit.mockReturnValue(seed.promise)
      const { result } = renderActions()

      act(() => {
        result.current.makeACopy()
        result.current.makeACopy()
      })
      act(() => result.current.makeACopy())
      await waitFor(() => expect(client.seedInitialCommit).toHaveBeenCalled())
      await act(async () => seed.resolve({ commitId: 'COMMIT' }))

      expect(getNewWindow).toHaveBeenCalledTimes(1)
      expect(createDocumentNode).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(newWindow.handle.location.assign).toHaveBeenCalledTimes(1))
    })

    test.each<[string, Partial<NodeEntity>, DocumentRole]>([
      ['a Viewer', {}, 'Viewer'],
      ['an Editor of a document shared directly', { membership: {} as NodeEntity['membership'] }, 'Editor'],
    ])('%s gets the copy in My files', async (_case, node, role) => {
      const { result } = renderActions({ node: { ...NODE, ...node } as NodeEntity, role })

      act(() => result.current.makeACopy())

      await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
      expect(createDocumentNode.mock.calls[0][0]).toEqual({ volumeId: 'MYVOLUME', linkId: 'MYFILES' })
    })

    test('does nothing until the editor shows the document', () => {
      const { result } = renderActions({ exportInvoker: undefined })

      act(() => result.current.makeACopy())

      expect(getNewWindow).not.toHaveBeenCalled()
      expect(exportInvoker.exportData).not.toHaveBeenCalled()
    })

    describe('with comments', () => {
      const OPEN_COMMENT = thread('MARK_A', {
        comments: [
          comment('A-1'),
          comment('A-2', { authorAddress: undefined }),
          comment('A-3', { isPlaceholder: true }),
        ],
      })
      const OPEN_SUGGESTION = thread('MARK_B', {
        type: 'suggestion',
        comments: [comment('B-1', { type: 'suggestion', content: '[{"type":"insert","content":"x"}]' })],
      })
      const RESOLVED = thread('MARK_C', { state: 'resolved' })
      const ACCEPTED = thread('MARK_D', { type: 'suggestion', state: 'accepted' })
      const BEING_CREATED = thread('MARK_E', { isPlaceholder: true })

      function prompt() {
        return screen.queryByTestId('make-a-copy-prompt')
      }

      /** Make a copy on a document with `threads`, then its question's answer, from the question's click */
      async function answer(threads: CommentThread[], withComments: boolean) {
        const { result } = renderActions({ commentThreads: threads })
        act(() => result.current.makeACopy())
        renderModals(result.current)
        if (withComments) {
          await userEvent.click(screen.getByTestId('make-a-copy-with-comments'))
        }
        await userEvent.click(screen.getByTestId('make-a-copy-confirm'))
        return result
      }

      test.each([
        ['no comments', undefined],
        ['only resolved, closed or unsaved threads', [RESOLVED, ACCEPTED, BEING_CREATED]],
      ])('a document with %s copies at once, without asking', async (_case, threads) => {
        const { result } = renderActions({ commentThreads: threads })

        act(() => result.current.makeACopy())

        expect(getNewWindow).toHaveBeenCalledWith()
        renderModals(result.current)
        expect(prompt()).not.toBeInTheDocument()
        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(exportInvoker.exportData).toHaveBeenCalledWith('yjs')
        expect(client.copyCommentThreads).not.toHaveBeenCalled()
      })

      test('a document with open threads asks first, comments off, and opens nothing until answered', async () => {
        const { result } = renderActions({ commentThreads: [OPEN_COMMENT] })

        act(() => result.current.makeACopy())

        expect(getNewWindow).not.toHaveBeenCalled()
        renderModals(result.current)
        expect(prompt()).toBeInTheDocument()
        expect(screen.getByTestId('make-a-copy-with-comments')).not.toBeChecked()
        expect(screen.getByLabelText('Copy comments and suggestions')).toBeInTheDocument()
      })

      test('Cancel copies nothing', async () => {
        const { result } = renderActions({ commentThreads: [OPEN_COMMENT] })
        act(() => result.current.makeACopy())
        const modals = renderModals(result.current)

        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

        modals.rerender(<>{result.current.modals}</>)
        expect(prompt()).not.toBeInTheDocument()
        expect(getNewWindow).not.toHaveBeenCalled()
        expect(createDocumentNode).not.toHaveBeenCalled()
      })

      test('answered without comments, copies as without threads', async () => {
        const result = await answer([OPEN_COMMENT], false)

        expect(getNewWindow).toHaveBeenCalledWith()
        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(exportInvoker.exportData).toHaveBeenCalledWith('yjs')
        expect(exportInvoker.addCopiedCommentHeaders).not.toHaveBeenCalled()
        expect(client.copyCommentThreads).not.toHaveBeenCalled()
        expect(newWindow.handle.location.assign).toHaveBeenCalledWith(
          'http://docs.localhost/u/3/doc?mode=open&volumeId=VOLUME&linkId=COPY',
        )
      })

      test('answered with comments, copies the open threads onto the copy, headed, then seeds it keeping their marks', async () => {
        const result = await answer([OPEN_COMMENT, RESOLVED, OPEN_SUGGESTION, ACCEPTED], true)

        // Opened on the question's click
        expect(getNewWindow).toHaveBeenCalledWith()
        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(exportInvoker.addCopiedCommentHeaders).toHaveBeenCalledWith([
          { content: 'text of A-1', type: 'comment', authorAddress: 'alice@proton.me', createTime: 1_772_546_700_000 },
          { content: 'text of A-2', type: 'comment', authorAddress: undefined, createTime: 1_772_546_700_000 },
          {
            content: '[{"type":"insert","content":"x"}]',
            type: 'suggestion',
            authorAddress: 'alice@proton.me',
            createTime: 1_772_546_700_000,
          },
        ])
        expect(client.copyCommentThreads).toHaveBeenCalledWith({
          nodeMeta: { volumeId: 'VOLUME', linkId: 'COPY' },
          threads: [OPEN_COMMENT, OPEN_SUGGESTION],
          content: expect.any(Function),
        })
        const { content } = client.copyCommentThreads.mock.calls[0][0]
        expect(content(OPEN_COMMENT.comments[1], OPEN_COMMENT)).toBe('headed text of A-2')
        expect(content(OPEN_SUGGESTION.comments[0], OPEN_SUGGESTION)).toBe('headed [{"type":"insert","content":"x"}]')
        // A comment still being created has no header: never copied unheaded, as the copier's own
        expect(() => content(OPEN_COMMENT.comments[2], OPEN_COMMENT)).toThrow('has no copied header')
        expect(exportInvoker.exportData).toHaveBeenCalledWith('yjs', { keepMarkIDs: ['MARK_A', 'MARK_B'] })
        expect(client.seedInitialCommit).toHaveBeenCalledWith({
          nodeMeta: { volumeId: 'VOLUME', linkId: 'COPY' },
          state: STATE,
        })
        // The threads before the first commit, which a later session loads with the document
        expect(client.copyCommentThreads.mock.invocationCallOrder[0]).toBeLessThan(
          client.seedInitialCommit.mock.invocationCallOrder[0],
        )
        expect(newWindow.handle.location.assign).toHaveBeenCalledWith(
          'http://docs.localhost/u/3/doc?mode=open&volumeId=VOLUME&linkId=COPY',
        )
        expect(mockCreateNotification).not.toHaveBeenCalled()
      })

      test("threads that fail to copy, or not saved yet, are left out of the copy and counted in the copy's notice", async () => {
        client.copyCommentThreads.mockResolvedValue({ copiedMarkIds: ['MARK_A'], failedMarkIds: ['MARK_B'] })

        const result = await answer([OPEN_COMMENT, OPEN_SUGGESTION, BEING_CREATED], true)

        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(client.copyCommentThreads.mock.calls[0][0].threads).toEqual([OPEN_COMMENT, OPEN_SUGGESTION])
        expect(exportInvoker.exportData).toHaveBeenCalledWith('yjs', { keepMarkIDs: ['MARK_A'] })
        expect(newWindow.handle.location.assign).toHaveBeenCalled()
        // Not here: the copy's window shows it, as it opens
        expect(mockCreateNotification).not.toHaveBeenCalled()

        renderActions({ node: { ...NODE, uid: 'VOLUME~COPY' } as NodeEntity })

        expect(mockCreateNotification).toHaveBeenCalledTimes(1)
        expect(mockCreateNotification).toHaveBeenCalledWith({
          type: 'warning',
          text: "2 comments or suggestions couldn't be copied, and were left out of the copy.",
        })
        renderActions({ node: { ...NODE, uid: 'VOLUME~COPY' } as NodeEntity })
        expect(mockCreateNotification).toHaveBeenCalledTimes(1)
      })

      test('a comment whose signature is invalid is copied naming no original author', async () => {
        const forged = thread('MARK_F', { comments: [comment('F-1', { verification: 'invalid' })] })

        const result = await answer([forged], true)

        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(exportInvoker.addCopiedCommentHeaders).toHaveBeenCalledWith([
          { content: 'text of F-1', type: 'comment', authorAddress: undefined, createTime: 1_772_546_700_000 },
        ])
      })

      test("an editor that heads fewer comments than it was given fails the copy before it's created", async () => {
        exportInvoker.addCopiedCommentHeaders.mockResolvedValue([])

        const result = await answer([OPEN_COMMENT], true)

        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(createDocumentNode).not.toHaveBeenCalled()
        expect(newWindow.close).toHaveBeenCalled()
      })

      test("a failure to copy the threads closes the window and shows Make a copy's error modal", async () => {
        client.copyCommentThreads.mockRejectedValue(new Error('signMessage config is missing'))

        const result = await answer([OPEN_COMMENT], true)

        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(client.seedInitialCommit).not.toHaveBeenCalled()
        expect(newWindow.close).toHaveBeenCalled()
        expect(newWindow.handle.location.assign).not.toHaveBeenCalled()
        renderModals(result.current)
        expect(screen.getByRole('dialog', { name: 'Something went wrong', hidden: true })).toBeInTheDocument()
      })

      test('a failure to head the comments creates nothing', async () => {
        exportInvoker.addCopiedCommentHeaders.mockRejectedValue(new Error('Editor timed out'))

        const result = await answer([OPEN_COMMENT], true)

        await waitFor(() => expect(result.current.isMakingACopy).toBe(false))
        expect(createDocumentNode).not.toHaveBeenCalled()
        expect(newWindow.close).toHaveBeenCalled()
      })
    })
  })

  describe('Make a copy of a revision', () => {
    const REVISION_STATE = new Uint8Array([4, 5, 6])

    beforeEach(() => createDocumentNode.mockResolvedValue({ volumeId: 'VOLUME', linkId: 'COPY', keys: {} }))

    test('seeds a copy with the given state, as Make a copy names and places it, without the editor, then opens it in doc2', async () => {
      const { result } = renderActions({ exportInvoker: undefined })

      let done!: Promise<void>
      act(() => {
        done = result.current.makeACopyOfRevision(REVISION_STATE)
      })

      expect(getNewWindow).toHaveBeenCalledWith()
      expect(result.current.isMakingACopy).toBe(true)
      await act(() => done)
      expect(result.current.isMakingACopy).toBe(false)
      expect(exportInvoker.exportData).not.toHaveBeenCalled()
      expect(createDocumentNode).toHaveBeenCalledWith(
        { volumeId: 'VOLUME', linkId: 'PARENT' },
        'Plans (copy 2026-11-10 09.00.00)',
        'doc',
      )
      expect(client.seedInitialCommit).toHaveBeenCalledWith({
        nodeMeta: { volumeId: 'VOLUME', linkId: 'COPY' },
        state: REVISION_STATE,
      })
      expect(newWindow.handle.location.assign).toHaveBeenCalledWith(
        'http://docs.localhost/u/3/doc?mode=open&volumeId=VOLUME&linkId=COPY',
      )
      expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(api, 'copy')
    })

    test('a failed seed settles without rejecting, closes the window and shows the error modal', async () => {
      client.seedInitialCommit.mockRejectedValue(new DocsApiError('seedInitialCommit', 422, 250003))
      const { result } = renderActions()

      await act(() => result.current.makeACopyOfRevision(REVISION_STATE))

      expect(newWindow.close).toHaveBeenCalled()
      expect(newWindow.handle.location.assign).not.toHaveBeenCalled()
      expect(reportDocumentCreated).not.toHaveBeenCalled()
      renderModals(result.current)
      expect(screen.getByRole('dialog', { hidden: true })).toHaveTextContent('Something went wrong')
    })

    test('copies nothing while Make a copy runs', async () => {
      const seed = deferred<{ commitId: string }>()
      client.seedInitialCommit.mockReturnValue(seed.promise)
      const { result } = renderActions()
      act(() => result.current.makeACopy())

      await act(() => result.current.makeACopyOfRevision(REVISION_STATE))
      await act(async () => seed.resolve({ commitId: 'COMMIT' }))

      expect(getNewWindow).toHaveBeenCalledTimes(1)
      expect(client.seedInitialCommit).toHaveBeenCalledTimes(1)
      expect(client.seedInitialCommit.mock.calls[0][0].state).toBe(STATE)
    })

    test("a window that refuses the copy's address is logged, and the promise still resolves", async () => {
      const error = new Error('Blocked')
      newWindow.handle.location.assign.mockImplementationOnce(() => {
        throw error
      })
      const { result } = renderActions()

      await act(() => result.current.makeACopyOfRevision(REVISION_STATE))

      expect(application.logger.error).toHaveBeenCalledWith('Failed to open the copy of the document', error)
      expect(result.current.isMakingACopy).toBe(false)
    })

    test('does nothing before the node is there', async () => {
      const { result } = renderActions({ node: undefined })

      await act(() => result.current.makeACopyOfRevision(REVISION_STATE))

      expect(getNewWindow).not.toHaveBeenCalled()
    })
  })

  describe('Move to folder', () => {
    test.each<DocumentRole>(['Admin', 'Editor'])('an %s opens the Drive move modal on the document', (role) => {
      const { result } = renderActions({ role })

      act(() => result.current.moveToFolder())

      expect(mockShowMoveItemsModal).toHaveBeenCalledWith({ drive, nodeUids: ['VOLUME~LINK'] })
    })

    test('a Viewer moves nothing, since Drive never lets a viewer move', () => {
      const { result } = renderActions({ role: 'Viewer' })

      act(() => result.current.moveToFolder())

      expect(mockShowMoveItemsModal).not.toHaveBeenCalled()
    })

    test('a document shared directly moves nothing, since it has no folder to move within', () => {
      const { result } = renderActions({ node: { ...NODE, membership: {} } as NodeEntity })

      act(() => result.current.moveToFolder())

      expect(mockShowMoveItemsModal).not.toHaveBeenCalled()
    })
  })

  describe('Open in Drive', () => {
    test("opens a window on the click, then the document's folder", async () => {
      drive.getNodeHierarchy.mockResolvedValue([
        { uid: 'VOLUME~ROOT', deprecatedShareId: 'SHARE', directRole: 'admin' },
        { ...NODE, directRole: 'admin' },
      ])
      const { result } = renderActions()

      act(() => result.current.openProtonDrive())

      expect(getNewWindow).toHaveBeenCalledWith()
      await waitFor(() =>
        expect(newWindow.handle.location.assign).toHaveBeenCalledWith('http://drive.localhost/u/3/SHARE/folder/PARENT'),
      )
      expect(drive.getNodeHierarchy).toHaveBeenCalledWith('VOLUME~LINK')
    })

    test('a document shared with the user opens Shared with me', async () => {
      drive.getNodeHierarchy.mockResolvedValue([
        { ...NODE, parentUid: undefined, directRole: 'editor', membership: {} },
      ])
      const { result } = renderActions({ node: { ...NODE, parentUid: undefined } as NodeEntity })

      act(() => result.current.openProtonDrive())

      await waitFor(() =>
        expect(newWindow.handle.location.assign).toHaveBeenCalledWith('http://drive.localhost/u/3/shared-with-me'),
      )
    })

    test('falls back to the Drive root when the folder lookup fails', async () => {
      drive.getNodeHierarchy.mockRejectedValue(new Error('Offline'))
      const { result } = renderActions()

      act(() => result.current.openProtonDrive())

      await waitFor(() => expect(newWindow.handle.location.assign).toHaveBeenCalledWith('http://drive.localhost/u/3'))
    })
  })

  describe('Move to trash', () => {
    test.each<DocumentRole>(['Admin', 'Editor'])(
      'an %s trashes the document with the Drive SDK, then sees the trashed modal with Undo',
      async (role) => {
        const gate = deferred()
        drive.trashNodes.mockImplementation(() => waitThen(gate.promise, { ok: true }))
        const { result } = renderActions({ role })

        act(() => result.current.moveToTrash())

        expect(result.current.trashState).toBe('trashing')
        expect(drive.trashNodes).toHaveBeenCalledWith(['VOLUME~LINK'])
        await act(async () => gate.resolve())
        expect(result.current.trashState).toBe('trashed')
        renderModals(result.current)
        expect(screen.getByText('Document moved to trash')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Undo', hidden: true })).toBeInTheDocument()
      },
    )

    test('a Viewer trashes nothing', () => {
      const { result } = renderActions({ role: 'Viewer' })

      act(() => result.current.moveToTrash())

      expect(drive.trashNodes).not.toHaveBeenCalled()
      expect(result.current.trashState).toBe('not_trashed')
    })

    test('a document shared directly trashes nothing, even for an Editor', () => {
      const { result } = renderActions({ node: { ...NODE, membership: {} } as NodeEntity, role: 'Editor' })

      act(() => result.current.moveToTrash())

      expect(drive.trashNodes).not.toHaveBeenCalled()
      expect(result.current.trashState).toBe('not_trashed')
    })

    test('a second click while trashing trashes once', async () => {
      const gate = deferred()
      drive.trashNodes.mockImplementation(() => waitThen(gate.promise, { ok: true }))
      const { result } = renderActions()

      act(() => {
        result.current.moveToTrash()
        result.current.moveToTrash()
      })
      act(() => result.current.moveToTrash())
      await act(async () => gate.resolve())

      expect(drive.trashNodes).toHaveBeenCalledTimes(1)
    })

    test.each([
      ['a failed result', () => results({ ok: false, error: new Error('Offline') })],
      [
        'a thrown error',
        () =>
          (async function* () {
            throw new Error('Offline')
          })(),
      ],
    ])('%s rolls back and says so', async (_case, trashNodes) => {
      drive.trashNodes.mockImplementation(trashNodes)
      const { result } = renderActions()

      act(() => result.current.moveToTrash())

      await waitFor(() => expect(result.current.trashState).toBe('not_trashed'))
      expect(mockCreateNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          text: 'An error occurred while attempting to trash the document. Please try again.',
        }),
      )
    })
  })

  describe('the trashed modal', () => {
    test('shows for a document opened trashed, with Take out of trash', () => {
      const { result } = renderActions({ node: TRASHED_NODE })

      expect(result.current.trashState).toBe('trashed')
      renderModals(result.current)
      expect(screen.getByText('Document is in trash')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Take out of trash', hidden: true })).toBeInTheDocument()
    })

    test('shows when the document gets trashed elsewhere, and goes when it gets restored elsewhere', () => {
      const { result, rerender } = renderActions()
      expect(result.current.trashState).toBe('not_trashed')

      rerender({ node: TRASHED_NODE, role: 'Admin' })
      expect(result.current.trashState).toBe('trashed')
      renderModals(result.current)
      expect(screen.getByText('Document is in trash')).toBeInTheDocument()

      rerender({ node: NODE, role: 'Admin' })
      expect(result.current.trashState).toBe('not_trashed')
    })

    test('a trash elsewhere after an Undo whose Drive event never came still shows the modal', async () => {
      const { result, rerender } = renderActions({ node: TRASHED_NODE })
      renderModals(result.current)
      await userEvent.click(screen.getByRole('button', { name: 'Take out of trash', hidden: true }))
      await waitFor(() => expect(result.current.trashState).toBe('not_trashed'))

      // Drive reads the node again, trashed again elsewhere: as trashed as the last read
      rerender({ node: { ...TRASHED_NODE } as NodeEntity, role: 'Admin' })

      expect(result.current.trashState).toBe('trashed')
    })

    test('a read of the node while trashing leaves the trash to decide', async () => {
      const gate = deferred()
      drive.trashNodes.mockImplementation(() => waitThen(gate.promise, { ok: true }))
      const { result, rerender } = renderActions()
      act(() => result.current.moveToTrash())

      rerender({ node: { ...NODE } as NodeEntity, role: 'Admin' })
      expect(result.current.trashState).toBe('trashing')
      await act(async () => gate.resolve())

      expect(result.current.trashState).toBe('trashed')
    })

    describe('a failed trash or restore trusts only a node read while it ran', () => {
      test('a trash failing after a restore whose Drive event never came stays out of the trash', async () => {
        drive.trashNodes.mockImplementation(() => results({ ok: false, error: new Error('Offline') }))
        const { result } = renderActions({ node: TRASHED_NODE })
        await restoreFromModal(result.current)
        await act(async () => {})
        expect(result.current.trashState).toBe('not_trashed')

        await act(async () => result.current.moveToTrash())

        expect(result.current.trashState).toBe('not_trashed')
      })

      test('a trash failing after a read that says trashed elsewhere shows the modal', async () => {
        const gate = deferred()
        drive.trashNodes.mockImplementation(() => waitThen(gate.promise, { ok: false, error: new Error('Gone') }))
        const { result, rerender } = renderActions()
        act(() => result.current.moveToTrash())

        rerender({ node: { ...TRASHED_NODE } as NodeEntity, role: 'Admin' })
        await act(async () => gate.resolve())

        expect(result.current.trashState).toBe('trashed')
      })

      test('a restore failing after a read that says restored elsewhere closes the modal', async () => {
        const gate = deferred()
        drive.restoreNodes.mockImplementation(() => waitThen(gate.promise, { ok: false, error: new Error('Gone') }))
        const { result, rerender } = renderActions({ node: TRASHED_NODE })
        await restoreFromModal(result.current)

        rerender({ node: { ...NODE } as NodeEntity, role: 'Admin' })
        await act(async () => gate.resolve())

        expect(result.current.trashState).toBe('not_trashed')
      })

      test('an Undo failing with no read in between stays trashed here', async () => {
        drive.restoreNodes.mockImplementation(() => results({ ok: false, error: new Error('Offline') }))
        const { result } = renderActions()
        await act(async () => result.current.moveToTrash())

        await restoreFromModal(result.current)
        await act(async () => {})

        expect(result.current.trashState).toBe('trashed')
        renderModals(result.current)
        expect(screen.getByText('Document moved to trash')).toBeInTheDocument()
      })
    })

    test('Undo restores with the Drive SDK, and the modal goes', async () => {
      const { result } = renderActions()
      await act(async () => result.current.moveToTrash())
      expect(result.current.trashState).toBe('trashed')
      const modals = renderModals(result.current)

      await userEvent.click(screen.getByRole('button', { name: 'Undo', hidden: true }))

      expect(drive.restoreNodes).toHaveBeenCalledWith(['VOLUME~LINK'])
      await waitFor(() => expect(result.current.trashState).toBe('not_trashed'))
      modals.rerender(<>{result.current.modals}</>)
      await waitFor(() => expect(screen.queryByText('Document moved to trash')).not.toBeInTheDocument())
    })

    test('restoring keeps the modal open with its button disabled, and a second click restores once', async () => {
      const gate = deferred()
      drive.restoreNodes.mockImplementation(() => waitThen(gate.promise, { ok: true }))
      const { result } = renderActions({ node: TRASHED_NODE })
      const modals = renderModals(result.current)

      await userEvent.click(screen.getByRole('button', { name: 'Take out of trash', hidden: true }))
      expect(result.current.trashState).toBe('restoring')
      modals.rerender(<>{result.current.modals}</>)
      // Its name also holds the loader's
      expect(screen.getByRole('button', { name: /^Take out of trash/, hidden: true })).toBeDisabled()
      await act(async () => gate.resolve())

      expect(drive.restoreNodes).toHaveBeenCalledTimes(1)
      expect(result.current.trashState).toBe('not_trashed')
    })

    test('a document deleted for good stays trashed, and says restoring failed', async () => {
      drive.restoreNodes.mockImplementation(() => results({ ok: false, error: new Error('Node not found') }))
      const { result } = renderActions({ node: TRASHED_NODE })
      renderModals(result.current)

      await userEvent.click(screen.getByRole('button', { name: 'Take out of trash', hidden: true }))

      await waitFor(() => expect(mockCreateNotification).toHaveBeenCalled())
      expect(result.current.trashState).toBe('trashed')
      expect(mockCreateNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          text: 'An error occurred while attempting to restore the document. Please try again.',
        }),
      )
    })

    test('in a shared folder, says only the folder owner can restore it', async () => {
      drive.restoreNodes.mockImplementation(() =>
        results({ ok: false, error: new Error('Insufficient permissions to restore') }),
      )
      const { result } = renderActions({ node: TRASHED_NODE })
      renderModals(result.current)

      await userEvent.click(screen.getByRole('button', { name: 'Take out of trash', hidden: true }))

      await waitFor(() =>
        expect(mockCreateNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            text: 'Because this document was in a shared folder, only the folder owner can restore it',
          }),
        ),
      )
      expect(result.current.trashState).toBe('trashed')
    })

    test('the owner takes it out of trash with the Drive SDK', async () => {
      const { result } = renderActions({ node: TRASHED_NODE, role: 'Admin' })
      renderModals(result.current)

      await userEvent.click(screen.getByRole('button', { name: 'Take out of trash', hidden: true }))

      expect(drive.restoreNodes).toHaveBeenCalledWith(['VOLUME~LINK'])
      await waitFor(() => expect(result.current.trashState).toBe('not_trashed'))
    })

    // Drive refuses to restore a document shared with the user, however it was shared and whatever the role
    test.each<[string, Partial<NodeEntity>, DocumentRole]>([
      ['a document shared directly', { membership: {} as NodeEntity['membership'] }, 'Admin'],
      ['a document in a shared folder', { directRole: MemberRole.Inherited }, 'Admin'],
      ['a document in a shared folder, for a Viewer', { directRole: MemberRole.Inherited }, 'Viewer'],
    ])('%s gets Go to Drive alone', (_case, node, role) => {
      const { result } = renderActions({ node: { ...TRASHED_NODE, ...node } as NodeEntity, role })
      renderModals(result.current)

      expect(screen.queryByRole('button', { name: 'Take out of trash', hidden: true })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Go to Drive', hidden: true })).toBeInTheDocument()
    })

    test('trashing a document in a shared folder offers no Undo', async () => {
      drive.trashNodes.mockImplementation(() => results({ ok: true }))
      const { result } = renderActions({
        node: { ...NODE, directRole: MemberRole.Inherited } as NodeEntity,
        role: 'Editor',
      })

      act(() => result.current.moveToTrash())

      await waitFor(() => expect(result.current.trashState).toBe('trashed'))
      renderModals(result.current)
      expect(screen.getByText('Document moved to trash')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Undo', hidden: true })).not.toBeInTheDocument()
    })

    test('Go to Drive opens the Drive root in this window', async () => {
      const { result } = renderActions({ node: TRASHED_NODE })
      renderModals(result.current)

      await userEvent.click(screen.getByRole('button', { name: 'Go to Drive', hidden: true }))

      expect(assignUrl).toHaveBeenCalledWith('http://drive.localhost/u/3')
    })

    test('Drive reporting the document as shared with the user takes the restore button away', () => {
      const { result, rerender } = renderActions({ node: TRASHED_NODE })
      const modals = renderModals(result.current)
      expect(screen.getByRole('button', { name: 'Take out of trash', hidden: true })).toBeInTheDocument()

      rerender({ node: { ...TRASHED_NODE, directRole: MemberRole.Inherited } as NodeEntity, role: 'Admin' })
      modals.rerender(<>{result.current.modals}</>)

      expect(screen.queryByRole('button', { name: 'Take out of trash', hidden: true })).not.toBeInTheDocument()
    })
  })
})

const application = {
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
} as unknown as ApplicationProviderProps['application']

function renderActions(
  options: {
    node?: NodeEntity
    role?: DocumentRole
    exportInvoker?: typeof exportInvoker | undefined
    commentThreads?: CommentThread[]
  } = {},
) {
  const initialProps = { node: 'node' in options ? options.node : NODE, role: options.role ?? 'Admin' }
  const editor = 'exportInvoker' in options ? options.exportInvoker : exportInvoker
  return renderHook(
    ({ node, role }: { node: NodeEntity | undefined; role: DocumentRole }) =>
      useDocumentFileActions({
        node,
        role,
        createDocumentNode,
        client,
        exportInvoker: editor,
        commentThreads: options.commentThreads,
      }),
    {
      initialProps,
      wrapper: ({ children }: { children: ReactNode }) => (
        <DocsSessionProvider session={session}>
          <ApplicationProvider application={application}>{children}</ApplicationProvider>
        </DocsSessionProvider>
      ),
    },
  )
}

/** Clicks the trashed modal's restore button, Undo or Take out of trash */
async function restoreFromModal(actions: DocumentFileActions) {
  const { unmount } = renderModals(actions)
  await userEvent.click(screen.getByRole('button', { name: /^(Undo|Take out of trash)$/, hidden: true }))
  unmount()
}

function renderModals(actions: DocumentFileActions) {
  return render(<>{actions.modals}</>)
}
